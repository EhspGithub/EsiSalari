import React, { useEffect, useMemo, useState } from 'react';
import {
  Home,
  Users,
  Clock,
  Sliders,
  Scale,
  FileBarChart2,
  Settings,
  Search,
  Calendar,
  UserPlus,
  DollarSign,
  FileText,
  CheckCircle2,
  Printer,
  ChevronRight,
  ChevronLeft,
  Sun,
  Moon,
  Award,
  Menu,
  X,
  FileSignature,
  Wallet,
} from 'lucide-react';
import {
  AnnualLaw,
  AttendanceRecord,
  CalculatedPayrollResult,
  DemoCleanupOptions,
  DemoCleanupReport,
  Employee,
  EmployeeContractAssignment,
  EmployeeLoan,
  EmployeeSalaryItemOverride,
  EmploymentContractTemplate,
  EndOfServiceSettlement,
  FinalizedPayslipRecord,
  FiscalYearRecord,
  SalaryItemConfig,
  SalarySettingsAuditLog,
  Workshop,
} from './types/payroll';
import {
  cleanupDemoDataSnapshot,
  getDefaultSnapshot,
  loadDatabaseFromIndexedDB,
  migrateDatabaseSnapshot,
  PayrollDatabaseSnapshot,
  saveDatabaseToIndexedDB,
} from './utils/db';
import {
  calculateMonthlyPayroll,
  getShiftRotationPercent,
  LEGAL_WEEKLY_HOURS,
  resolveContractForPeriod,
} from './utils/payrollEngine';
import { formatToman, getMonthName, toPersianDigits } from './utils/numberToPersianWords';
import { applyPayrollFinalizationToLoans } from './utils/loanEngine';
import { PayslipA4View } from './components/PayslipA4View';
import { LawsCenterView } from './components/LawsCenterView';
import { WorkshopsAndPersonnelView } from './components/WorkshopsAndPersonnelView';
import { AttendanceAndItemsView, SaveAttendanceOptions } from './components/AttendanceAndItemsView';
import { LoansAndAdvancesView } from './components/LoansAndAdvancesView';
import { SalaryItemsSettingsView } from './components/SalaryItemsSettingsView';
import { SeveranceAndSettlementView } from './components/SeveranceAndSettlementView';
import { ReportsAndTestsView } from './components/ReportsAndTestsView';
import { ContractsView } from './components/ContractsView';

type NavTabId =
  | 'dashboard'
  | 'personnel'
  | 'contracts'
  | 'attendance'
  | 'loans'
  | 'salary_items'
  | 'laws_insurance_tax'
  | 'severance'
  | 'payslip'
  | 'reports'
  | 'settings_guide';

const EMPTY_WORKSHOP_FALLBACK: Workshop = {
  id: 'ws-empty-placeholder',
  name: 'کارگاه ثبت‌نشده',
  departmentSubtitle: 'مدیریت منابع انسانی و امور کارکنان',
  employerName: '—',
  nationalId: '',
  socialSecurityCode: '',
  economicCode: '',
  phone: '',
  address: '',
  description: '',
  isActive: true,
};

export default function App() {
  const [db, setDb] = useState<PayrollDatabaseSnapshot>(() => getDefaultSnapshot());
  const [isLoaded, setIsLoaded] = useState(false);
  // صفحه شروع برنامه مستقیماً بخش «پرسنل و کارگاه» است (حذف داشبورد از منوی دسکتاپ)
  const [activeTab, setActiveTab] = useState<NavTabId>('personnel');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(false);

  const [selectedWorkshopId, setSelectedWorkshopId] = useState('ws-parsian-1');
  const [selectedYear, setSelectedYear] = useState(1404);
  const [selectedMonth, setSelectedMonth] = useState(8); // آبان ۱۴۰۴
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('emp-1023');
  const [globalSearch, setGlobalSearch] = useState('');

  // بارگذاری اولیه از پایگاه داده IndexedDB
  useEffect(() => {
    loadDatabaseFromIndexedDB().then((loaded) => {
      setDb(loaded);
      const defaultFy = loaded.fiscalYears.find((fy) => fy.isDefault && fy.isActive);
      if (defaultFy) {
        setSelectedYear(defaultFy.year);
      }
      if (loaded.workshops.length > 0) {
        setSelectedWorkshopId(loaded.workshops[0].id);
      }
      if (loaded.employees.length > 0) {
        setSelectedEmployeeId(loaded.employees[0].id);
      } else {
        setSelectedEmployeeId('');
      }
      setIsLoaded(true);
    });
  }, []);

  // ذخیره خودکار تغییرات در IndexedDB
  useEffect(() => {
    if (isLoaded) {
      saveDatabaseToIndexedDB(db);
    }
  }, [db, isLoaded]);

  // اعمال حالت تاریک / روشن
  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  const sortedFiscalYears = useMemo(
    () => [...db.fiscalYears].sort((a, b) => a.year - b.year),
    [db.fiscalYears]
  );

  const activeFiscalYear: FiscalYearRecord | undefined = useMemo(() => {
    return (
      db.fiscalYears.find((fy) => fy.year === selectedYear) ||
      db.fiscalYears.find((fy) => fy.isDefault) ||
      db.fiscalYears[0]
    );
  }, [db.fiscalYears, selectedYear]);

  const currentWorkshop: Workshop = useMemo(() => {
    return (
      db.workshops.find((w) => w.id === selectedWorkshopId) ||
      db.workshops[0] ||
      EMPTY_WORKSHOP_FALLBACK
    );
  }, [db.workshops, selectedWorkshopId]);

  // تفکیک کامل سال مالی و سال مبنای قوانین
  const currentLaw: AnnualLaw = useMemo(() => {
    const lawRefYear = activeFiscalYear?.lawReferenceYear ?? selectedYear;
    return (
      db.annualLaws[lawRefYear] ||
      db.annualLaws[selectedYear] ||
      db.annualLaws[1404]
    );
  }, [db.annualLaws, activeFiscalYear, selectedYear]);

  const availableLawYears = useMemo(
    () =>
      Object.keys(db.annualLaws)
        .map(Number)
        .sort((a, b) => a - b),
    [db.annualLaws]
  );

  // محاسبه حقوق تمام پرسنل با موتور محاسباتی مرکزی (شامل آیتم‌های سفارشی و تنظیمات فردی/دوره‌ای)
  const allPayrolls = useMemo(() => {
    return db.employees.map((emp) => {
      const finalizedId = `${emp.id}-${selectedYear}-${selectedMonth}`;
      const finalizedRecord = db.finalizedPayslips.find((fp) => fp.id === finalizedId);

      const resolvedContract = resolveContractForPeriod(
        emp,
        db.contracts,
        selectedYear,
        selectedMonth
      );

      const existingAtt = db.attendanceRecords.find(
        (a) =>
          a.employeeId === emp.id &&
          a.year === selectedYear &&
          a.month === selectedMonth
      );

      const contractWeeklyHours = resolvedContract?.weeklyWorkHours ?? LEGAL_WEEKLY_HOURS;
      const contractShiftPercent = resolvedContract
        ? getShiftRotationPercent(resolvedContract.shiftRotationType)
        : 0;

      const fallbackAtt: AttendanceRecord = existingAtt || {
        id: `att-${emp.id}-${selectedYear}-${selectedMonth}`,
        employeeId: emp.id,
        year: selectedYear,
        month: selectedMonth,
        standardMonthDays: 30,
        weeklyWorkHours: contractWeeklyHours,
        actualWorkDays: emp.isActive ? 30 : 0,
        actualWorkHours: emp.isActive ? Math.round((contractWeeklyHours / 44) * 220) : 0,
        overtimeHours: emp.id === 'emp-1023' ? 13.1 : 0,
        undertimeHours: 0,
        missionDays: 0,
        missionHours: 0,
        paidLeaveDays: 0,
        sickLeaveDays: 0,
        unpaidLeaveDays: 0,
        absenceDays: 0,
        officialHolidayDays: 1,
        weeklyPaidFridays: 4,
        fridayWorkDays: 0,
        fridayWorkHours: 0,
        nightWorkHours: 0,
        shiftWorkPercent: contractShiftPercent,
        agreedBonus: 0,
        otherBenefits: 0,
        advancePayment: emp.id === 'emp-1023' ? 1000000 : 0,
        otherDeductions: 0,
        description: `پرداخت حقوق ماه ${getMonthName(selectedMonth)} ${toPersianDigits(selectedYear)} طبق قرارداد و قوانین جاری کشور`,
      };

      const empWorkshop =
        db.workshops.find((w) => w.id === emp.workshopId) || currentWorkshop;

      return calculateMonthlyPayroll({
        employee: emp,
        workshop: empWorkshop,
        contract: resolvedContract,
        attendance: fallbackAtt,
        law: currentLaw,
        itemConfigs: db.salaryItemConfigs,
        salaryItemOverrides: db.salaryItemOverrides,
        loans: db.loans,
        finalizedRecord,
      });
    });
  }, [
    db.employees,
    db.contracts,
    db.attendanceRecords,
    db.workshops,
    db.salaryItemConfigs,
    db.salaryItemOverrides,
    db.loans,
    db.finalizedPayslips,
    selectedYear,
    selectedMonth,
    currentLaw,
    currentWorkshop,
  ]);

  const currentPayroll: CalculatedPayrollResult | undefined = useMemo(() => {
    return (
      allPayrolls.find((p) => p.employee.id === selectedEmployeeId) ||
      allPayrolls[0]
    );
  }, [allPayrolls, selectedEmployeeId]);

  // هندلرهای به‌روزرسانی پایگاه داده
  const handleSaveLaw = (year: number, updatedLaw: AnnualLaw) => {
    setDb((prev) => ({
      ...prev,
      annualLaws: {
        ...prev.annualLaws,
        [year]: updatedLaw,
      },
    }));
  };

  // مدیریت سال‌های مالی
  const handleSaveFiscalYear = (fy: FiscalYearRecord) => {
    setDb((prev) => {
      const exists = prev.fiscalYears.some((item) => item.year === fy.year);
      let nextFiscalYears = exists
        ? prev.fiscalYears.map((item) => (item.year === fy.year ? fy : item))
        : [...prev.fiscalYears, fy];

      if (fy.isDefault) {
        nextFiscalYears = nextFiscalYears.map((item) => ({
          ...item,
          isDefault: item.year === fy.year,
        }));
      }

      // اگر سال مبنای قوانین جدید انتخاب شده و هنوز در annualLaws نیست، نسخه مستقل بدون تغییر سال‌های قبلی بساز
      const nextAnnualLaws = { ...prev.annualLaws };
      if (!nextAnnualLaws[fy.lawReferenceYear]) {
        const prevLawYears = Object.keys(nextAnnualLaws)
          .map(Number)
          .sort((a, b) => a - b);
        const templateYear = prevLawYears[prevLawYears.length - 1] || 1404;
        const template = nextAnnualLaws[templateYear];
        if (template) {
          nextAnnualLaws[fy.lawReferenceYear] = {
            ...template,
            year: fy.lawReferenceYear,
            circularNumber: `نسخه قوانین سال ${toPersianDigits(fy.lawReferenceYear)} (ایجادشده از الگوی سال ${toPersianDigits(templateYear)})`,
            effectiveDate: `${fy.lawReferenceYear}/01/01`,
            updatedAt: `${fy.lawReferenceYear}/01/01`,
          };
        }
      }

      return {
        ...prev,
        fiscalYears: nextFiscalYears.sort((a, b) => a.year - b.year),
        annualLaws: nextAnnualLaws,
      };
    });
  };

  const handleSetDefaultFiscalYear = (year: number) => {
    setDb((prev) => ({
      ...prev,
      fiscalYears: prev.fiscalYears.map((fy) => ({
        ...fy,
        isDefault: fy.year === year,
        isActive: fy.year === year ? true : fy.isActive,
      })),
    }));
    setSelectedYear(year);
  };

  const handleToggleFiscalYearActive = (year: number) => {
    setDb((prev) => ({
      ...prev,
      fiscalYears: prev.fiscalYears.map((fy) =>
        fy.year === year && !fy.isDefault ? { ...fy, isActive: !fy.isActive } : fy
      ),
    }));
  };

  // پاک‌سازی هدفمند داده‌های نمونه (isSeedData === true) با حفظ کامل داده‌های واقعی کاربر
  const handleCleanupDemoData = (options: DemoCleanupOptions): DemoCleanupReport => {
    const { nextSnapshot, report } = cleanupDemoDataSnapshot(db, options);
    setDb(nextSnapshot);
    if (nextSnapshot.workshops.length > 0) {
      if (!nextSnapshot.workshops.some((w) => w.id === selectedWorkshopId)) {
        setSelectedWorkshopId(nextSnapshot.workshops[0].id);
      }
    } else {
      setSelectedWorkshopId('');
    }
    if (nextSnapshot.employees.length > 0) {
      if (!nextSnapshot.employees.some((e) => e.id === selectedEmployeeId)) {
        setSelectedEmployeeId(nextSnapshot.employees[0].id);
      }
    } else {
      setSelectedEmployeeId('');
    }
    return report;
  };

  // کارگاه‌ها
  const handleAddWorkshop = (ws: Workshop) => {
    setDb((prev) => ({
      ...prev,
      workshops: [...prev.workshops, { ...ws, isSeedData: false }],
    }));
    setSelectedWorkshopId(ws.id);
  };

  const handleUpdateWorkshop = (updatedWs: Workshop) => {
    setDb((prev) => ({
      ...prev,
      workshops: prev.workshops.map((w) =>
        w.id === updatedWs.id ? { ...updatedWs, isSeedData: false } : w
      ),
    }));
  };

  const handleToggleWorkshopActive = (wsId: string) => {
    setDb((prev) => ({
      ...prev,
      workshops: prev.workshops.map((w) =>
        w.id === wsId ? { ...w, isActive: !w.isActive } : w
      ),
    }));
  };

  const handleDeleteWorkshop = (wsId: string) => {
    setDb((prev) => {
      const hasEmployees = prev.employees.some((e) => e.workshopId === wsId);
      const hasFinalized = prev.finalizedPayslips.some((fp) => fp.workshopId === wsId);
      if (hasEmployees || hasFinalized || prev.workshops.length <= 1) {
        return prev;
      }
      const nextWorkshops = prev.workshops.filter((w) => w.id !== wsId);
      if (selectedWorkshopId === wsId && nextWorkshops[0]) {
        setSelectedWorkshopId(nextWorkshops[0].id);
      }
      return {
        ...prev,
        workshops: nextWorkshops,
      };
    });
  };

  // قراردادها
  const handleSaveContract = (contract: EmploymentContractTemplate) => {
    setDb((prev) => {
      const exists = prev.contracts.some((c) => c.id === contract.id);
      const tagged = { ...contract, isSeedData: false };
      return {
        ...prev,
        contracts: exists
          ? prev.contracts.map((c) => (c.id === contract.id ? tagged : c))
          : [tagged, ...prev.contracts],
      };
    });
  };

  const handleToggleContractActive = (contractId: string) => {
    setDb((prev) => ({
      ...prev,
      contracts: prev.contracts.map((c) =>
        c.id === contractId ? { ...c, isActive: !c.isActive } : c
      ),
    }));
  };

  const handleDeleteContract = (contractId: string) => {
    setDb((prev) => {
      const inUse = prev.employees.some(
        (e) =>
          e.currentContractId === contractId ||
          (e.contractHistory || []).some((h) => h.contractId === contractId)
      );
      if (inUse) return prev;
      return {
        ...prev,
        contracts: prev.contracts.filter((c) => c.id !== contractId),
      };
    });
  };

  // پرسنل و تاریخچه قراردادها
  const handleSaveEmployee = (emp: Employee) => {
    const tagged = { ...emp, isSeedData: false };
    setDb((prev) => {
      const exists = prev.employees.some((e) => e.id === emp.id);
      const nextEmployees = exists
        ? prev.employees.map((e) => (e.id === emp.id ? tagged : e))
        : [...prev.employees, tagged];
      return {
        ...prev,
        employees: nextEmployees,
      };
    });
    setSelectedEmployeeId(emp.id);
  };

  const handleChangeEmployeeContract = (
    empId: string,
    newContractId: string,
    startDate: string,
    endDate: string,
    note: string
  ) => {
    setDb((prev) => {
      const targetContract = prev.contracts.find((c) => c.id === newContractId);
      if (!targetContract) return prev;

      return {
        ...prev,
        employees: prev.employees.map((emp) => {
          if (emp.id !== empId) return emp;
          const ws =
            prev.workshops.find((w) => w.id === emp.workshopId) ||
            prev.workshops[0] ||
            EMPTY_WORKSHOP_FALLBACK;
          const updatedOldHistory: EmployeeContractAssignment[] = (emp.contractHistory || []).map(
            (h) => (h.status === 'active' ? { ...h, status: 'replaced' as const } : h)
          );
          const newEntry: EmployeeContractAssignment = {
            id: `his-${emp.id}-${Date.now()}`,
            contractId: targetContract.id,
            contractTitle: targetContract.title,
            contractCode: targetContract.code,
            workshopId: ws.id,
            workshopName: ws.name,
            startDate,
            endDate: endDate || targetContract.validTo,
            status: 'active',
            baseMonthlySnapshot: targetContract.baseMonthlySalary,
            weeklyWorkHoursSnapshot: targetContract.weeklyWorkHours,
            shiftRotationSnapshot: targetContract.shiftRotationType,
            note: note || 'تمدید / تغییر قرارداد کاری',
            assignedAt: startDate,
          };
          return {
            ...emp,
            currentContractId: targetContract.id,
            contractType: targetContract.contractType,
            contractStartDate: startDate,
            contractEndDate: endDate || targetContract.validTo,
            contractHistory: [...updatedOldHistory, newEntry],
          };
        }),
      };
    });
  };

  const handleToggleEmployeeActive = (empId: string) => {
    setDb((prev) => ({
      ...prev,
      employees: prev.employees.map((e) =>
        e.id === empId ? { ...e, isActive: !e.isActive } : e
      ),
    }));
  };

  const handleDeleteEmployeeWithoutHistory = (empId: string) => {
    setDb((prev) => ({
      ...prev,
      employees: prev.employees.filter((e) => e.id !== empId),
    }));
  };

  const handleEditFromPayslip = (empId: string, year: number, month: number) => {
    setSelectedEmployeeId(empId);
    setSelectedYear(year);
    setSelectedMonth(month);
    setActiveTab('attendance');
  };

  const handleSaveAttendance = (att: AttendanceRecord, options: SaveAttendanceOptions) => {
    setDb((prev) => {
      const finalizedId = `${att.employeeId}-${att.year}-${att.month}`;
      const hasExistingFinalized = prev.finalizedPayslips.some((fp) => fp.id === finalizedId);

      // در حالت ثبت موقت، هرگز فیش قطعی موجود بازنویسی نمی‌شود
      if (options.mode === 'draft' && hasExistingFinalized) {
        return prev;
      }

      // در حالت ثبت نهایی روی فیش قطعی، فقط هنگام ویرایش کنترل‌شده مجاز به جایگزینی است
      if (options.mode === 'final' && hasExistingFinalized && !options.isFinalizedEdit) {
        return prev;
      }

      // جلوگیری از ثبت کارکرد تکراری برای یک کارمند و یک دوره (سال/ماه)
      const matchingIndices = prev.attendanceRecords.reduce<number[]>((acc, a, i) => {
        if (
          a.employeeId === att.employeeId &&
          a.year === att.year &&
          a.month === att.month
        ) {
          acc.push(i);
        }
        return acc;
      }, []);

      const tagged: AttendanceRecord = {
        ...att,
        status: options.mode,
        isSubmitted: options.mode === 'final',
        isSeedData: false,
      };
      let nextList: AttendanceRecord[];

      if (matchingIndices.length > 0) {
        const keepIdx = matchingIndices[0];
        nextList = prev.attendanceRecords
          .map((item, idx) => (idx === keepIdx ? tagged : item))
          .filter((_, idx) => idx === keepIdx || !matchingIndices.includes(idx));
      } else {
        nextList = [...prev.attendanceRecords, tagged];
      }

      let nextFinalizedPayslips = prev.finalizedPayslips;
      if (options.mode === 'final' && options.payrollSnapshot) {
        const nowIso = new Date().toISOString();
        const frozenSnapshot: CalculatedPayrollResult = JSON.parse(
          JSON.stringify({
            ...options.payrollSnapshot,
            isFinalized: true,
            finalizedAt: nowIso,
          })
        );
        const finalizedRec: FinalizedPayslipRecord = {
          id: finalizedId,
          employeeId: att.employeeId,
          workshopId: options.payrollSnapshot.workshop.id,
          year: att.year,
          month: att.month,
          finalizedAt: nowIso,
          snapshot: frozenSnapshot,
          isSeedData: false,
        };
        if (hasExistingFinalized) {
          // جایگزینی درجا بدون ایجاد رکورد تکراری
          nextFinalizedPayslips = prev.finalizedPayslips.map((fp) =>
            fp.id === finalizedId ? finalizedRec : fp
          );
        } else {
          nextFinalizedPayslips = [finalizedRec, ...prev.finalizedPayslips];
        }
      }

      const nextEmployees =
        options.mode === 'final'
          ? prev.employees.map((e) =>
              e.id === att.employeeId ? { ...e, hasPayrollHistory: true } : e
            )
          : prev.employees;

      // ثبت قطعی و ضدکسر-تکراری اقساط وام و مساعده تأییدشده هنگام ثبت نهایی یا ویرایش فیش نهایی
      const nextLoans =
        options.mode === 'final'
          ? applyPayrollFinalizationToLoans(prev.loans, {
              employeeId: att.employeeId,
              year: att.year,
              month: att.month,
              payslipId: finalizedId,
              approvedDeductions: (options.payrollSnapshot?.facilityDeductions || []).map((f) => ({
                loanId: f.loanId,
                installmentId: f.installmentId,
                amount: f.amount,
              })),
              isRevision: Boolean(options.isFinalizedEdit),
              revisionReason: att.manualAdjustmentReason,
            })
          : prev.loans;

      return {
        ...prev,
        attendanceRecords: nextList,
        finalizedPayslips: nextFinalizedPayslips,
        employees: nextEmployees,
        loans: nextLoans,
      };
    });
  };

  // هندلرهای ماژول پیشرفته تنظیمات حقوق و مزایا (بخش ۴)
  const handleSaveSalaryItemConfig = (
    item: SalaryItemConfig,
    auditLog: SalarySettingsAuditLog
  ) => {
    setDb((prev) => {
      const exists = prev.salaryItemConfigs.some((c) => c.id === item.id);
      const nextConfigs = exists
        ? prev.salaryItemConfigs.map((c) => (c.id === item.id ? item : c))
        : [...prev.salaryItemConfigs, item];
      return {
        ...prev,
        salaryItemConfigs: nextConfigs,
        salarySettingsAuditLogs: [auditLog, ...prev.salarySettingsAuditLogs].slice(0, 150),
      };
    });
  };

  const handleDeleteCustomSalaryItem = (
    itemId: string,
    auditLog: SalarySettingsAuditLog
  ) => {
    setDb((prev) => {
      const target = prev.salaryItemConfigs.find((c) => c.id === itemId);
      return {
        ...prev,
        salaryItemConfigs: prev.salaryItemConfigs.filter((c) => c.id !== itemId),
        salaryItemOverrides: target
          ? prev.salaryItemOverrides.filter((ov) => ov.itemCode !== target.code)
          : prev.salaryItemOverrides,
        salarySettingsAuditLogs: [auditLog, ...prev.salarySettingsAuditLogs].slice(0, 150),
      };
    });
  };

  const handleUpdateGlobalSalaryItemConfigs = (
    configs: SalaryItemConfig[],
    auditLog?: SalarySettingsAuditLog
  ) => {
    setDb((prev) => ({
      ...prev,
      salaryItemConfigs: configs,
      salarySettingsAuditLogs: auditLog
        ? [auditLog, ...prev.salarySettingsAuditLogs].slice(0, 150)
        : prev.salarySettingsAuditLogs,
    }));
  };

  const handleApplyEmployeeOverrides = (
    nextOverrides: EmployeeSalaryItemOverride[],
    auditLog: SalarySettingsAuditLog
  ) => {
    setDb((prev) => ({
      ...prev,
      salaryItemOverrides: nextOverrides,
      salarySettingsAuditLogs: [auditLog, ...prev.salarySettingsAuditLogs].slice(0, 150),
    }));
  };

  const handleFinalizePayslip = (payroll: CalculatedPayrollResult) => {
    const finalizedId = `${payroll.employee.id}-${payroll.attendance.year}-${payroll.attendance.month}`;
    const nowIso = new Date().toISOString();
    const frozenSnapshot: CalculatedPayrollResult = JSON.parse(
      JSON.stringify({
        ...payroll,
        isFinalized: true,
        finalizedAt: nowIso,
      })
    );

    const record: FinalizedPayslipRecord = {
      id: finalizedId,
      employeeId: payroll.employee.id,
      workshopId: payroll.workshop.id,
      year: payroll.attendance.year,
      month: payroll.attendance.month,
      finalizedAt: nowIso,
      snapshot: frozenSnapshot,
      isSeedData: false,
    };

    setDb((prev) => {
      const exists = prev.finalizedPayslips.some((fp) => fp.id === finalizedId);
      if (exists) return prev;

      const nextLoans = applyPayrollFinalizationToLoans(prev.loans, {
        employeeId: payroll.employee.id,
        year: payroll.attendance.year,
        month: payroll.attendance.month,
        payslipId: finalizedId,
        approvedDeductions: (payroll.facilityDeductions || []).map((f) => ({
          loanId: f.loanId,
          installmentId: f.installmentId,
          amount: f.amount,
        })),
        isRevision: false,
      });

      const hasAtt = prev.attendanceRecords.some(
        (a) =>
          a.employeeId === payroll.employee.id &&
          a.year === payroll.attendance.year &&
          a.month === payroll.attendance.month
      );
      const nextAttendanceRecords = hasAtt
        ? prev.attendanceRecords.map((a) =>
            a.employeeId === payroll.employee.id &&
            a.year === payroll.attendance.year &&
            a.month === payroll.attendance.month
              ? { ...a, status: 'final' as const, isSubmitted: true, submittedAt: nowIso }
              : a
          )
        : [
            ...prev.attendanceRecords,
            {
              ...payroll.attendance,
              status: 'final' as const,
              isSubmitted: true,
              submittedAt: nowIso,
              isSeedData: false,
            },
          ];

      return {
        ...prev,
        finalizedPayslips: [record, ...prev.finalizedPayslips],
        attendanceRecords: nextAttendanceRecords,
        loans: nextLoans,
        employees: prev.employees.map((e) =>
          e.id === payroll.employee.id ? { ...e, hasPayrollHistory: true } : e
        ),
      };
    });
  };

  const handleAddSettlement = (s: EndOfServiceSettlement) => {
    setDb((prev) => ({
      ...prev,
      settlements: [{ ...s, isSeedData: false }, ...prev.settlements],
    }));
  };

  const handleAddLoan = (loan: EmployeeLoan) => {
    setDb((prev) => ({
      ...prev,
      loans: [{ ...loan, isSeedData: false }, ...prev.loans],
    }));
  };

  const handleUpdateLoan = (updatedLoan: EmployeeLoan) => {
    setDb((prev) => ({
      ...prev,
      loans: prev.loans.map((l) =>
        l.id === updatedLoan.id ? { ...updatedLoan, isSeedData: false } : l
      ),
    }));
  };

  // آمار واقعی برای نمای موبایل (در صورت باز شدن تب خانه در موبایل)
  const displayTotalPersonnel = db.employees.length;
  const displayActivePersonnel = db.employees.filter((e) => e.isActive).length;
  const displayMonthlyPayrollToman = allPayrolls
    .filter((p) => p.employee.isActive)
    .reduce((s, p) => s + p.grossSalary, 0);
  const displayIssuedPayslipsCount = db.finalizedPayslips.length;

  // ۱۰ گزینه دقیق منوی سایدبار مطابق ساختار نهایی نسخه v1.5.0 (افزودن ماژول مستقل مساعده‌ها و وام‌ها)
  const navItems: Array<{
    id: NavTabId;
    label: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'personnel', label: 'پرسنل و کارگاه', icon: Users },
    { id: 'contracts', label: 'مدیریت قراردادها', icon: FileSignature },
    { id: 'attendance', label: 'کارکرد و مأموریت', icon: Clock },
    { id: 'loans', label: 'مساعده‌ها و وام‌ها', icon: Wallet },
    { id: 'salary_items', label: 'تنظیمات حقوق', icon: Sliders },
    { id: 'laws_insurance_tax', label: 'بیمه، مالیات و قوانین', icon: Scale },
    { id: 'severance', label: 'سنوات و تسویه‌حساب', icon: Award },
    { id: 'payslip', label: 'فیش حقوقی', icon: Printer },
    { id: 'reports', label: 'گزارش و آمار', icon: FileBarChart2 },
    { id: 'settings_guide', label: 'تنظیمات و راهنما', icon: Settings },
  ];

  return (
    <div
      className="min-h-screen md:h-screen md:overflow-hidden flex bg-[#F4F7FB] dark:bg-slate-950 text-slate-900 dark:text-slate-100"
      dir="rtl"
    >
      {/* سایدبار اصلی سمت راست (ثابت در نسخه دسکتاپ و ویندوز) */}
      <aside
        className={`hidden md:flex md:h-screen flex-col bg-[#0E233E] text-white transition-all duration-200 shrink-0 no-print ${
          sidebarCollapsed ? 'w-20' : 'w-64'
        }`}
      >
        <div className="p-5 flex items-center justify-between border-b border-white/10">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
              <Scale className="w-6 h-6 text-sky-300" />
            </div>
            {!sidebarCollapsed && (
              <div className="leading-tight">
                <div className="font-extrabold text-[13px] text-white whitespace-nowrap">
                  سامانه جامع حقوق و دستمزد
                </div>
                <div className="font-extrabold text-sm text-sky-300 whitespace-nowrap">
                  نسیم
                </div>
              </div>
            )}
          </div>
          <button
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            title={sidebarCollapsed ? 'باز کردن منو' : 'جمع کردن منو'}
            className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 cursor-pointer"
          >
            {sidebarCollapsed ? (
              <ChevronLeft className="w-4 h-4" />
            ) : (
              <ChevronRight className="w-4 h-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1.5 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#2574F5] text-white shadow-md shadow-blue-600/25'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && (
                  <span className="whitespace-nowrap truncate">{item.label}</span>
                )}
              </button>
            );
          })}
        </nav>

        {!sidebarCollapsed && (
          <div className="p-4 border-t border-white/10 text-[11px] text-slate-400 space-y-1">
            <div className="font-bold text-slate-200">سامانه جامع حقوق و دستمزد نسیم</div>
            <div>نسخه تجاری v1.5.0</div>
          </div>
        )}
      </aside>

      {/* کشوی موبایل */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 md:hidden bg-slate-950/60 backdrop-blur-xs flex">
          <div className="w-64 bg-[#0E233E] text-white h-full flex flex-col p-4">
            <div className="flex items-center justify-between pb-4 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <Scale className="w-6 h-6 text-sky-300" />
                <span className="font-extrabold text-xs">سامانه جامع حقوق و دستمزد نسیم</span>
              </div>
              <button
                onClick={() => setMobileDrawerOpen(false)}
                className="p-1 text-slate-300"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 py-4 space-y-1.5 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileDrawerOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-bold ${
                      activeTab === item.id
                        ? 'bg-[#2574F5] text-white'
                        : 'text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      )}

      {/* بخش محتوای اصلی با هدر ثابت و اسکرول مستقل بدنه محتوا */}
      <div className="flex-1 flex flex-col min-w-0 md:h-screen md:overflow-hidden pb-16 md:pb-0">
        {/* نوار بالای صفحه (ثابت) */}
        <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 shrink-0 z-30 no-print">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileDrawerOpen(true)}
              className="md:hidden p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center">
                <Calendar className="w-5 h-5" />
              </div>
              <div className="leading-tight">
                <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                  {getMonthName(selectedMonth)} {toPersianDigits(selectedYear)}
                </div>
                <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                  <span>سال مالی:</span>
                  <select
                    value={selectedYear}
                    onChange={(e) => setSelectedYear(Number(e.target.value))}
                    className="font-bold text-blue-700 dark:text-blue-400 bg-transparent focus:outline-none cursor-pointer"
                  >
                    {sortedFiscalYears
                      .filter((fy) => fy.isActive || fy.year === selectedYear)
                      .map((fy) => (
                        <option key={fy.year} value={fy.year}>
                          {toPersianDigits(fy.year)}
                          {fy.isDefault ? ' (پیش‌فرض)' : ''}
                        </option>
                      ))}
                  </select>
                  {activeFiscalYear && activeFiscalYear.lawReferenceYear !== selectedYear && (
                    <span className="text-[10px] text-slate-400">
                      (مبنای قوانین: {toPersianDigits(activeFiscalYear.lawReferenceYear)})
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* جستجو در بخش‌ها و پرسنل */}
          <div className="flex-1 max-w-md mx-auto hidden sm:block">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => {
                  setGlobalSearch(e.target.value);
                  if (e.target.value.trim() && activeTab !== 'personnel') {
                    setActiveTab('personnel');
                  }
                }}
                placeholder="جستجو در بخش‌ها و پرسنل..."
                className="w-full pl-10 pr-4 py-2 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setDarkMode(!darkMode)}
              title="تغییر حالت روشن / تاریک"
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>

            <div className="flex items-center gap-2.5 pl-1 border-r border-slate-200 dark:border-slate-800 pr-3">
              <div className="text-left leading-tight">
                <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                  مدیر سیستم
                </div>
                <div className="text-[11px] text-slate-500">خوش آمدید!</div>
              </div>
              <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#133863] to-blue-500 text-white font-bold text-xs flex items-center justify-center shadow-xs">
                م‌س
              </div>
            </div>
          </div>
        </header>

        {/* محتوای صفحه بر اساس تب فعال — تنها ناحیه اسکرول‌شونده در دسکتاپ */}
        <main className="flex-1 md:overflow-y-auto">
          <div className="p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-6">
          {/* نمای خلاصه موبایل (در صورت انتخاب دکمه «خانه» در نوار پایین موبایل) */}
          {activeTab === 'dashboard' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div
                  onClick={() => setActiveTab('personnel')}
                  className="bg-[#EAF2FF] dark:bg-slate-900 rounded-2xl p-5 border border-blue-100 dark:border-slate-800 flex items-center justify-between cursor-pointer hover:shadow-md transition-all"
                >
                  <div className="w-12 h-12 rounded-2xl bg-[#2574F5] text-white flex items-center justify-center shadow-sm">
                    <UserPlus className="w-6 h-6" />
                  </div>
                  <div className="text-left">
                    <div className="text-xs font-bold text-slate-600 dark:text-slate-400">
                      کل پرسنل
                    </div>
                    <div className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                      {toPersianDigits(displayTotalPersonnel)} نفر
                    </div>
                  </div>
                </div>

                <div
                  onClick={() => setActiveTab('personnel')}
                  className="bg-[#FFF2E5] dark:bg-slate-900 rounded-2xl p-5 border border-orange-100 dark:border-slate-800 flex items-center justify-between cursor-pointer hover:shadow-md transition-all"
                >
                  <div className="w-12 h-12 rounded-2xl bg-[#F59E0B] text-white flex items-center justify-center shadow-sm">
                    <Users className="w-6 h-6" />
                  </div>
                  <div className="text-left">
                    <div className="text-xs font-bold text-slate-600 dark:text-slate-400">
                      پرسنل فعال
                    </div>
                    <div className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                      {toPersianDigits(displayActivePersonnel)} نفر
                    </div>
                  </div>
                </div>

                <div
                  onClick={() => setActiveTab('reports')}
                  className="bg-[#E6F8F0] dark:bg-slate-900 rounded-2xl p-5 border border-emerald-100 dark:border-slate-800 flex items-center justify-between cursor-pointer hover:shadow-md transition-all"
                >
                  <div className="w-12 h-12 rounded-2xl bg-[#10B981] text-white flex items-center justify-center shadow-sm">
                    <DollarSign className="w-6 h-6" />
                  </div>
                  <div className="text-left">
                    <div className="text-xs font-bold text-slate-600 dark:text-slate-400">
                      جمع ناخالص ماه جاری
                    </div>
                    <div className="text-xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                      {formatToman(displayMonthlyPayrollToman)}
                    </div>
                  </div>
                </div>

                <div
                  onClick={() => setActiveTab('payslip')}
                  className="bg-[#F3EEFF] dark:bg-slate-900 rounded-2xl p-5 border border-purple-100 dark:border-slate-800 flex items-center justify-between cursor-pointer hover:shadow-md transition-all"
                >
                  <div className="w-12 h-12 rounded-2xl bg-[#8B5CF6] text-white flex items-center justify-center shadow-sm">
                    <FileText className="w-6 h-6" />
                  </div>
                  <div className="text-left">
                    <div className="text-xs font-bold text-slate-600 dark:text-slate-400">
                      فیش‌های قطعی‌شده
                    </div>
                    <div className="text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                      {toPersianDigits(displayIssuedPayslipsCount)} فقره
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-[#E6F8F0] dark:bg-emerald-950/30 rounded-2xl p-5 border border-emerald-200 dark:border-emerald-900 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-[#16A34A] text-white flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                      قوانین سال {toPersianDigits(currentLaw.year)} فعال است
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      آخرین به‌روزرسانی: {toPersianDigits(currentLaw.updatedAt)}
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => setActiveTab('personnel')}
                  className="px-4 py-2 rounded-xl bg-[#163B6D] text-white text-xs font-bold cursor-pointer"
                >
                  ورود به پرسنل و کارگاه
                </button>
              </div>

              <PayslipA4View
                payroll={currentPayroll}
                allPayrolls={allPayrolls}
                selectedEmployeeId={selectedEmployeeId}
                onSelectEmployee={(id) => setSelectedEmployeeId(id)}
                onFinalizePayslip={handleFinalizePayslip}
                onEditAttendance={handleEditFromPayslip}
              />
            </div>
          )}

          {activeTab === 'personnel' && (
            <WorkshopsAndPersonnelView
              workshops={db.workshops}
              employees={db.employees}
              contracts={db.contracts}
              finalizedPayslips={db.finalizedPayslips}
              currentLaw={currentLaw}
              selectedWorkshopId={selectedWorkshopId}
              onSelectWorkshop={setSelectedWorkshopId}
              onAddWorkshop={handleAddWorkshop}
              onUpdateWorkshop={handleUpdateWorkshop}
              onToggleWorkshopActive={handleToggleWorkshopActive}
              onDeleteWorkshop={handleDeleteWorkshop}
              onSaveEmployee={handleSaveEmployee}
              onChangeEmployeeContract={handleChangeEmployeeContract}
              onToggleEmployeeActive={handleToggleEmployeeActive}
              onDeleteEmployeeWithoutHistory={handleDeleteEmployeeWithoutHistory}
              onViewPayslipForEmployee={(empId) => {
                setSelectedEmployeeId(empId);
                setActiveTab('payslip');
              }}
            />
          )}

          {activeTab === 'contracts' && (
            <ContractsView
              contracts={db.contracts}
              employees={db.employees}
              annualLaws={db.annualLaws}
              fiscalYears={db.fiscalYears}
              selectedYear={selectedYear}
              salaryItemConfigs={db.salaryItemConfigs}
              onSaveContract={handleSaveContract}
              onToggleContractActive={handleToggleContractActive}
              onDeleteContract={handleDeleteContract}
            />
          )}

          {activeTab === 'attendance' && (
            <AttendanceAndItemsView
              employees={db.employees}
              workshops={db.workshops}
              contracts={db.contracts}
              selectedEmployeeId={selectedEmployeeId}
              onSelectEmployee={setSelectedEmployeeId}
              fiscalYears={db.fiscalYears}
              selectedYear={selectedYear}
              onSelectYear={setSelectedYear}
              selectedMonth={selectedMonth}
              onSelectMonth={setSelectedMonth}
              savedAttendance={db.attendanceRecords.find(
                (a) =>
                  a.employeeId === (currentPayroll?.employee.id || selectedEmployeeId) &&
                  a.year === selectedYear &&
                  a.month === selectedMonth
              )}
              fallbackAttendance={currentPayroll?.attendance}
              onSaveAttendance={handleSaveAttendance}
              salaryItemConfigs={db.salaryItemConfigs}
              salaryItemOverrides={db.salaryItemOverrides}
              loans={db.loans}
              finalizedRecord={db.finalizedPayslips.find(
                (fp) =>
                  fp.id ===
                  `${currentPayroll?.employee.id || selectedEmployeeId}-${selectedYear}-${selectedMonth}`
              )}
              onFinalizePayslip={handleFinalizePayslip}
              onOpenLoansModule={() => setActiveTab('loans')}
              currentLaw={currentLaw}
            />
          )}

          {activeTab === 'loans' && (
            <LoansAndAdvancesView
              employees={db.employees}
              loans={db.loans}
              attendanceRecords={db.attendanceRecords}
              fiscalYears={db.fiscalYears}
              selectedYear={selectedYear}
              selectedMonth={selectedMonth}
              onAddLoan={handleAddLoan}
              onUpdateLoan={handleUpdateLoan}
              onJumpToAttendance={(empId, year, month) => {
                setSelectedEmployeeId(empId);
                setSelectedYear(year);
                setSelectedMonth(month);
                setActiveTab('attendance');
              }}
            />
          )}

          {activeTab === 'salary_items' && (
            <SalaryItemsSettingsView
              employees={db.employees}
              salaryItemConfigs={db.salaryItemConfigs}
              salaryItemOverrides={db.salaryItemOverrides}
              auditLogs={db.salarySettingsAuditLogs}
              currentLaw={currentLaw}
              fiscalYears={db.fiscalYears}
              selectedYear={selectedYear}
              selectedMonth={selectedMonth}
              onSaveSalaryItemConfig={handleSaveSalaryItemConfig}
              onDeleteCustomSalaryItem={handleDeleteCustomSalaryItem}
              onUpdateGlobalSalaryItemConfigs={handleUpdateGlobalSalaryItemConfigs}
              onApplyEmployeeOverrides={handleApplyEmployeeOverrides}
            />
          )}

          {activeTab === 'laws_insurance_tax' && (
            <LawsCenterView
              selectedYear={selectedYear}
              onSelectYear={setSelectedYear}
              annualLaws={db.annualLaws}
              fiscalYears={db.fiscalYears}
              onSaveLaw={handleSaveLaw}
            />
          )}

          {activeTab === 'severance' && (
            <SeveranceAndSettlementView
              employees={db.employees}
              contracts={db.contracts}
              currentLaw={currentLaw}
              settlements={db.settlements}
              onAddSettlement={handleAddSettlement}
              loans={db.loans}
              onAddLoan={handleAddLoan}
              onOpenLoansModule={() => setActiveTab('loans')}
            />
          )}

          {activeTab === 'payslip' && (
            <PayslipA4View
              payroll={currentPayroll}
              allPayrolls={allPayrolls}
              selectedEmployeeId={selectedEmployeeId}
              onSelectEmployee={setSelectedEmployeeId}
              onFinalizePayslip={handleFinalizePayslip}
              onEditAttendance={handleEditFromPayslip}
            />
          )}

          {(activeTab === 'reports' || activeTab === 'settings_guide') && (
            <ReportsAndTestsView
              mode={activeTab === 'reports' ? 'reports' : 'settings_guide'}
              allPayrolls={allPayrolls}
              workshops={db.workshops}
              selectedYear={selectedYear}
              selectedMonth={selectedMonth}
              dbSnapshot={db}
              onRestoreSnapshot={(snap) => setDb(migrateDatabaseSnapshot(snap))}
              fiscalYears={db.fiscalYears}
              availableLawYears={availableLawYears}
              onSaveFiscalYear={handleSaveFiscalYear}
              onSetDefaultFiscalYear={handleSetDefaultFiscalYear}
              onToggleFiscalYearActive={handleToggleFiscalYearActive}
              onSelectActiveYear={setSelectedYear}
              onCleanupDemoData={handleCleanupDemoData}
              onUpdateWorkshop={handleUpdateWorkshop}
              currentLaw={currentLaw}
              salaryItemConfigs={db.salaryItemConfigs}
            />
          )}
          </div>
        </main>

        {/* نوار ناوبری پایین ویژه نمایشگر موبایل */}
        <nav className="md:hidden fixed bottom-0 inset-x-0 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-3 py-2 flex items-center justify-around z-40 no-print">
          <button
            onClick={() => setActiveTab('dashboard')}
            className={`flex flex-col items-center gap-0.5 text-[11px] font-bold ${
              activeTab === 'dashboard' ? 'text-blue-600' : 'text-slate-500'
            }`}
          >
            <Home className="w-4 h-4" />
            <span>خانه</span>
          </button>
          <button
            onClick={() => setActiveTab('personnel')}
            className={`flex flex-col items-center gap-0.5 text-[11px] font-bold ${
              activeTab === 'personnel' ? 'text-blue-600' : 'text-slate-500'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>پرسنل</span>
          </button>
          <button
            onClick={() => setActiveTab('attendance')}
            className={`flex flex-col items-center gap-0.5 text-[11px] font-bold ${
              activeTab === 'attendance' ? 'text-blue-600' : 'text-slate-500'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>کارکرد</span>
          </button>
          <button
            onClick={() => setActiveTab('payslip')}
            className={`flex flex-col items-center gap-0.5 text-[11px] font-bold ${
              activeTab === 'payslip' ? 'text-blue-600' : 'text-slate-500'
            }`}
          >
            <Printer className="w-4 h-4" />
            <span>فیش حقوقی</span>
          </button>
          <button
            onClick={() => setActiveTab('settings_guide')}
            className={`flex flex-col items-center gap-0.5 text-[11px] font-bold ${
              activeTab === 'settings_guide' ? 'text-blue-600' : 'text-slate-500'
            }`}
          >
            <Settings className="w-4 h-4" />
            <span>تنظیمات</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
