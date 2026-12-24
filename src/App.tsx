import { nativePlatform } from './utils/payrollStorage';
import { ArchiveContext, ArchiveControl } from './components/ArchiveButton';
import { ArchivePanel } from './components/Archive';
import { loanRemovalBlock, setLoanDeleted, archivedPeriods, employeeDependencies, lockedPeriod, periodId, protectedPeriod, setPayslipDeleted, setArchived } from './utils/archive';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Home,
  Users,
  Clock,
  Sliders,
  ShieldCheck,
  FileBarChart2,
  Settings,
  Calendar,
  Printer,
  ChevronRight,
  ChevronLeft,
  Sun,
  Moon,
  Award,
  X,
  FileSignature,
  Wallet,
  Building2,
  LayoutGrid,
  Info,
  BookOpen,
  Database,
} from 'lucide-react';
import nasimIconImg from './assets/brand/nasim-icon.png';
import nasimMarkImg from './assets/brand/nasim-mark.png';
import {
  AnnualLaw,
  AttendanceDeletionAuditLog,
  AttendanceRecord,
  CalculatedPayrollResult,
  ContractInsuranceOptions,
  DemoCleanupOptions,
  DemoCleanupReport,
  Employee,
  EmployeeContractAssignment,
  EmployeeGroup,
  EmployeeLoan,
  EmployeeSalaryChangeHistoryEntry,
  EmployeeSalaryItemOverride,
  EmploymentContractTemplate,
  EndOfServiceSettlement,
  FinalizedPayslipRecord,
  FiscalYearRecord,
  PayslipPaymentRevisionEntry,
  SalaryItemConfig,
  SalarySettingsAuditLog,
  SmsDispatchLog,
  SmsSettingsConfig,
  Workshop,
} from './types/payroll';
import {
  cleanupDemoDataSnapshot,
  flushDatabaseSave,
  getDefaultSnapshot,
  loadPayrollDatabase,
  hasPendingNativeWrite,
  readPayrollSnapshot,
  PayrollDatabaseSnapshot,
  scheduleDatabaseSave,
} from './utils/db';
import { ErrorBoundary } from './components/ErrorBoundary';
import {
  calculateContractPartTimeCoefficient,
  calculateMonthlyDutyBreakdown,
  calculateMonthlyPayroll,
  checkContractAssignmentDependencies,
  getContractDailyWorkHours,
  getContractWorkingDaysList,
  getDefaultWorkingDaysList,
  getShiftRotationPercent,
  LEGAL_WEEKLY_HOURS,
  reconcileEmployeeContractState,
  resolveAnnualLawForPeriod,
  resolveContractAssignmentForPeriod,
  resolveContractForPeriod,
  resolveSalaryItemConfigsForYear,
  syncEmployeeOverridesForTaxExemptionStatus,
  resetSalaryOverrides,
  resetEmployeeWorkHoursSharedRates,
  inheritCopiedFlags,
} from './utils/payrollEngine';
import { formatToman, getMonthName, toPersianDigits } from './utils/numberToPersianWords';
import {
  applyPayrollFinalizationToLoans,
} from './utils/loanEngine';
import {
  calculateSmsSegments,
  checkSmsDeliveryStatus,
  describeSmsLogStatuses,
  dispatchSmsViaGateway,
  getDefaultSmsSettings,
  normalizeIranianMobile,
  renderPayrollSmsTemplate,
  syncActiveProviderProfile,
} from './utils/smsService';
import { PayslipA4View } from './components/PayslipA4View';
import { LawsCenterView } from './components/LawsCenterView';
import { WorkshopsAndPersonnelView } from './components/WorkshopsAndPersonnelView';
import { AttendanceAndItemsView, SaveAttendanceOptions } from './components/AttendanceAndItemsView';
import { LoansAndAdvancesView } from './components/LoansAndAdvancesView';
import { SalaryItemsSettingsView } from './components/SalaryItemsSettingsView';
import { SeveranceAndSettlementView } from './components/SeveranceAndSettlementView';
import { ReportsAndTestsView, SettingsTabId } from './components/ReportsAndTestsView';
import { ContractsView } from './components/ContractsView';
import { SmartNumberInput } from './components/SmartNumberInput';
import {
  AppRuntimeVersionInfo,
  getInitialAppRuntimeInfo,
  recordAndVerifyAppUpgrade,
  resolveNativeAppRuntimeInfo,
  UpgradeHistoryEntry,
} from './utils/appVersion';
import {
  AutoBackupSettings,
  loadAutoBackupSettings,
  resolveInitialNativeBackupPath,
  runAutoBackupCycle,
  saveAutoBackupSettings,
  selectAutoBackupFolder,
} from './utils/autoBackup';

type NavTabId =
  | 'dashboard'
  | 'personnel'
  | 'workshops'
  | 'contracts'
  | 'attendance'
  | 'loans'
  | 'payslip'
  | 'salary_items'
  | 'laws_insurance_tax'
  | 'severance'
  | 'reports'
  | 'settings'
  | 'guide'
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
  const initialNativeData = useRef<PayrollDatabaseSnapshot | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTabId>('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => { mainRef.current?.scrollTo(0, 0); }, [activeTab]);
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [attendanceOpenFormSignal, setAttendanceOpenFormSignal] = useState(0);
  const [attendanceResetListSignal, setAttendanceResetListSignal] = useState(0);
  const [payslipResetSignal, setPayslipResetSignal] = useState(0);
  const [highlightedAttendanceTarget, setHighlightedAttendanceTarget] = useState<{
    employeeId: string;
    year: number;
    month: number;
    signal: number;
  } | null>(null);
  const [darkMode, setDarkMode] = useState(false);

  const [selectedWorkshopId, setSelectedWorkshopId] = useState('ws-parsian-1');
  const [selectedYear, setSelectedYear] = useState(1405);
  const [selectedMonth, setSelectedMonth] = useState(8); // آبان ۱۴۰۵
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('emp-1023');
  const [requestedSettingsTab, setRequestedSettingsTab] = useState<SettingsTabId | undefined>(
    undefined
  );
  const [appVersionInfo, setAppVersionInfo] = useState<AppRuntimeVersionInfo>(() =>
    getInitialAppRuntimeInfo()
  );
  const [upgradeHistory, setUpgradeHistory] = useState<UpgradeHistoryEntry[]>([]);

  // ناوبری مستقیم از قراردادها به پرونده پرسنلی کارمند
  const [externalOpenEmployeeId, setExternalOpenEmployeeId] = useState<{
    employeeId: string;
    signal: number;
  } | null>(null);

  // تنظیمات پشتیبان‌گیری خودکار و اعلان بازشدن برنامه
  const [autoBackupSettings, setAutoBackupSettings] = useState<AutoBackupSettings>(() =>
    loadAutoBackupSettings()
  );
  const [popupIntervalInput, setPopupIntervalInput] = useState<string>(() =>
    String(loadAutoBackupSettings().intervalMinutes)
  );
  const [showStartupBackupToast, setShowStartupBackupToast] = useState<boolean>(true);

  const dbRef = useRef<PayrollDatabaseSnapshot>(db);
  useEffect(() => {
    dbRef.current = db;
  }, [db]);

  const autoBackupSettingsRef = useRef<AutoBackupSettings>(autoBackupSettings);
  useEffect(() => {
    autoBackupSettingsRef.current = autoBackupSettings;
    setPopupIntervalInput(String(autoBackupSettings.intervalMinutes));
  }, [autoBackupSettings]);

  // استعلام نسخه واقعی نصب‌شده از پل بومی (PackageManager اندروید / Tauri 2 / Electron) و بارگذاری دیتابیس
  useEffect(() => {
    let active = true;
    Promise.all([
      loadPayrollDatabase(),
      resolveNativeAppRuntimeInfo(),
      resolveInitialNativeBackupPath(loadAutoBackupSettings()),
    ]).then(([loaded, runtimeInfo, resolvedBackupCfg]) => {
      if (!active) return;
      setAppVersionInfo(runtimeInfo);
      setAutoBackupSettings((prev) =>
        saveAutoBackupSettings({
          ...prev,
          storagePath: resolvedBackupCfg.storagePath,
          storageMode: resolvedBackupCfg.storageMode,
        })
      );
      const { history } = recordAndVerifyAppUpgrade({
        currentVersion: runtimeInfo.versionName,
        currentVersionCode: runtimeInfo.versionCode,
        previousDbVersion: loaded.version,
        counts: {
          workshops: loaded.workshops.length,
          employees: loaded.employees.length,
          contracts: loaded.contracts.length,
          attendance: loaded.attendanceRecords.length,
          payslips: loaded.finalizedPayslips.length,
        },
      });
      setUpgradeHistory(history);
      if (nativePlatform()) initialNativeData.current = loaded;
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
    }).catch(() => {
      if (active) setLoadFailed(true);
    });
    return () => {
      active = false;
    };
  }, []);

  // زمان‌بندی اجرای پشتیبان‌گیری خودکار در پس‌زمینه هنگام باز بودن برنامه (واکنش فوری به سوییچ و عدد دقیقه)
  useEffect(() => {
    if (!isLoaded || !autoBackupSettings.enabled) return;
    const validMinutes = Math.max(1, Math.min(1440, Number(autoBackupSettings.intervalMinutes) || 15));
    const intervalMs = validMinutes * 60 * 1000;
    const timer = window.setInterval(() => {
      const currentCfg = autoBackupSettingsRef.current;
      if (!currentCfg.enabled) return;
      void runAutoBackupCycle(dbRef.current, currentCfg).then((res) => {
        setAutoBackupSettings(res.updatedSettings);
      });
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isLoaded, autoBackupSettings.enabled, autoBackupSettings.intervalMinutes]);

  const handleUpdateAutoBackupSettings = (next: AutoBackupSettings) => {
    const saved = saveAutoBackupSettings(next);
    setAutoBackupSettings(saved);
  };

  const handleSelectAutoBackupFolder = async () => {
    const res = await selectAutoBackupFolder(autoBackupSettingsRef.current);
    setAutoBackupSettings(res.updatedSettings);
  };

  const handleRunAutoBackupNow = async () => {
    const res = await runAutoBackupCycle(dbRef.current, autoBackupSettingsRef.current);
    setAutoBackupSettings(res.updatedSettings);
  };

  // SQLite starts a write immediately. Browser writes keep their existing debounce.
  useEffect(() => {
    if (isLoaded && db !== initialNativeData.current) {
      initialNativeData.current = null;
      scheduleDatabaseSave(db, 180, setSaveFailed);
    }
  }, [db, isLoaded]);

  // تضمین ذخیره فوری تغییرات صف‌شده هنگام خروج از صفحه یا مخفی شدن تب
  useEffect(() => {
    const handleFlush = (event: BeforeUnloadEvent) => {
      flushDatabaseSave();
      if (hasPendingNativeWrite()) {
        event.preventDefault();
        event.returnValue = true;
      }
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushDatabaseSave();
      }
    };
    window.addEventListener('beforeunload', handleFlush);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', handleFlush);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      flushDatabaseSave();
    };
  }, []);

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

  // استخراج خودکار قوانین سالانه متناسب با سال هر دوره (پشتیبانی کامل از قراردادهای چندساله)
  const currentLaw: AnnualLaw = useMemo(() => {
    return resolveAnnualLawForPeriod(selectedYear, db.annualLaws, db.fiscalYears);
  }, [db.annualLaws, db.fiscalYears, selectedYear]);

  const availableLawYears = useMemo(
    () =>
      Object.keys(db.annualLaws)
        .map(Number)
        .sort((a, b) => a - b),
    [db.annualLaws]
  );

  // آیتم‌های حقوق و مزایای سال مالی انتخاب‌شده (با انطباق خودکار اقلام قانونی از قانون همان سال)
  const activeSalaryItemConfigs = useMemo(() => {
    return resolveSalaryItemConfigsForYear(
      selectedYear,
      db.salaryItemConfigsByYear,
      db.salaryItemConfigs,
      currentLaw
    );
  }, [db.salaryItemConfigsByYear, db.salaryItemConfigs, selectedYear, currentLaw]);

  // محاسبه حقوق تمام پرسنل با موتور محاسباتی مرکزی (ایندکس O(1) + کوتاه‌مدار فیش نهایی بدون محاسبه تکراری)
  const currentEmployees = useMemo(() => db.employees.filter(e => !e.archivedAt), [db.employees]);
  const allPayrolls = useMemo(() => {
    const workshopById = new Map<string, Workshop>();
    for (const w of db.workshops) {
      workshopById.set(w.id, w);
    }
    const finalizedByEmpId = new Map<string, FinalizedPayslipRecord>();
    for (const fp of db.finalizedPayslips) {
      if (fp.year === selectedYear && fp.month === selectedMonth) {
        finalizedByEmpId.set(fp.employeeId, fp);
      }
    }
    const attendanceByEmpId = new Map<string, AttendanceRecord>();
    for (const a of db.attendanceRecords) {
      if (a.year === selectedYear && a.month === selectedMonth) {
        attendanceByEmpId.set(a.employeeId, a);
      }
    }

    const excluded = archivedPeriods(db);
    return currentEmployees.filter(emp => !excluded.has(periodId({
      employeeId: emp.id, year: selectedYear, month: selectedMonth,
    }))).map((emp) => {
      const finalizedRecord = finalizedByEmpId.get(emp.id);
      if (finalizedRecord?.snapshot) {
        return {
          ...finalizedRecord.snapshot,
          // تمام ارقام مالی، کارکرد، قرارداد و وضعیت بیمه فیش نهایی منجمد می‌مانند؛ فقط شماره موبایل تماس از پرونده اصلی شخص (بر اساس شناسه یکتای emp.id) به‌روز خوانده می‌شود
          employee: {
            ...finalizedRecord.snapshot.employee,
            mobile: emp.mobile,
          },
          isFinalized: true,
          finalizedAt: finalizedRecord.finalizedAt,
        };
      }

      const resolvedAssignment = resolveContractAssignmentForPeriod(
        emp,
        selectedYear,
        selectedMonth
      );
      const resolvedContract = resolveContractForPeriod(
        emp,
        db.contracts,
        selectedYear,
        selectedMonth
      );

      const existingAtt = attendanceByEmpId.get(emp.id);

      let attForCalc: AttendanceRecord;
      if (existingAtt) {
        attForCalc = existingAtt;
      } else {
        const contractWeeklyHours = resolvedContract?.weeklyWorkHours ?? LEGAL_WEEKLY_HOURS;
        const contractShiftPercent = resolvedContract
          ? getShiftRotationPercent(resolvedContract.shiftRotationType)
          : 0;
        const contractDailyHours = getContractDailyWorkHours(resolvedContract, currentLaw, emp);
        const contractWorkingDays = getContractWorkingDaysList(resolvedContract, emp);
        const fallbackCalendar = calculateMonthlyDutyBreakdown({
          year: selectedYear,
          month: selectedMonth,
          dailyWorkHours: contractDailyHours,
          workingDaysList: contractWorkingDays,
          officialHolidayDays: 0,
          contractStartDate:
            resolvedAssignment?.startDate || resolvedContract?.validFrom || emp.contractStartDate,
          contractEndDate:
            resolvedAssignment?.endDate || resolvedContract?.validTo || emp.contractEndDate,
          hireDate: emp.hireDate || emp.startDate,
        });

        attForCalc = {
          id: `att-${emp.id}-${selectedYear}-${selectedMonth}`,
          employeeId: emp.id,
          year: selectedYear,
          month: selectedMonth,
          standardMonthDays: fallbackCalendar.monthDays,
          calculationBaseDays: fallbackCalendar.monthDays,
          weeklyWorkHours: contractWeeklyHours,
          actualWorkDays: emp.isActive ? fallbackCalendar.employedDays : 0,
          monthlyDutyHours: emp.isActive ? fallbackCalendar.monthlyDutyHours : 0,
          scheduledWorkHours: emp.isActive ? fallbackCalendar.monthlyDutyHours : 0,
          actualWorkHours: emp.isActive ? fallbackCalendar.monthlyDutyHours : 0,
          overtimeHours: 0,
          undertimeHours: 0,
          missionDays: 0,
          missionHours: 0,
          paidLeaveDays: 0,
          sickLeaveDays: 0,
          unpaidLeaveDays: 0,
          absenceDays: 0,
          officialHolidayDays: 0,
          weeklyPaidFridays: fallbackCalendar.calendarFridaysCount,
          fridayWorkDays: 0,
          fridayWorkHours: 0,
          nightWorkHours: 0,
          shiftWorkPercent: contractShiftPercent,
          agreedBonus: 0,
          otherBenefits: 0,
          advancePayment: 0,
          otherDeductions: 0,
          description: `پرداخت حقوق ماه ${getMonthName(selectedMonth)} ${toPersianDigits(selectedYear)} طبق قرارداد و قوانین جاری کشور`,
        };
      }

      const empWorkshop = workshopById.get(emp.workshopId) || currentWorkshop;

      return calculateMonthlyPayroll({
        employee: emp,
        workshop: empWorkshop,
        contract: resolvedContract,
        contractAssignment: resolvedAssignment,
        attendance: attForCalc,
        law: currentLaw,
        itemConfigs: activeSalaryItemConfigs,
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
    activeSalaryItemConfigs,
    db.salaryItemOverrides,
    db.loans,
    db.finalizedPayslips,
    selectedYear,
    selectedMonth,
    currentLaw,
    currentWorkshop,
  ]);

  // فهرست فیش‌های دارای کارکرد ثبت‌شده (ثبت موقت یا ثبت نهایی) در تمام ماه‌های سال انتخابی برای منوی «فیش حقوقی»
  const payrollsForYear = React.useCallback((selectedYear: number) => {
    const currentLaw = resolveAnnualLawForPeriod(selectedYear, db.annualLaws, db.fiscalYears);
    const activeSalaryItemConfigs = resolveSalaryItemConfigsForYear(
      selectedYear, db.salaryItemConfigsByYear, db.salaryItemConfigs, currentLaw
    );
    const workshopById = new Map<string, Workshop>();
    for (const w of db.workshops) {
      workshopById.set(w.id, w);
    }

    const monthsByEmpId = new Map<string, Set<number>>();
    const attendanceByKey = new Map<string, AttendanceRecord>();
    for (const a of db.attendanceRecords) {
      if (a.year !== selectedYear || a.archivedAt) continue;
      attendanceByKey.set(`${a.employeeId}-${a.month}`, a);
      let set = monthsByEmpId.get(a.employeeId);
      if (!set) {
        set = new Set<number>();
        monthsByEmpId.set(a.employeeId, set);
      }
      set.add(a.month);
    }

    const finalizedByKey = new Map<string, FinalizedPayslipRecord>();
    for (const fp of db.finalizedPayslips) {
      if (fp.year !== selectedYear) continue;
      finalizedByKey.set(`${fp.employeeId}-${fp.month}`, fp);
      let set = monthsByEmpId.get(fp.employeeId);
      if (!set) {
        set = new Set<number>();
        monthsByEmpId.set(fp.employeeId, set);
      }
      set.add(fp.month);
    }

    const results: CalculatedPayrollResult[] = [];
    for (const emp of db.employees) {
      const monthSet = monthsByEmpId.get(emp.id);
      if (!monthSet || monthSet.size === 0) continue;

      const sortedMonths = Array.from(monthSet).sort((a, b) => b - a);
      const empWorkshop = workshopById.get(emp.workshopId) || currentWorkshop;

      for (const month of sortedMonths) {
        const key = `${emp.id}-${month}`;
        const finalizedRecord = finalizedByKey.get(key);
        if (finalizedRecord?.archivedAt || finalizedRecord?.payslipDeletedAt || attendanceByKey.get(key)?.payslipDeletedAt) continue;
        if (finalizedRecord?.snapshot) {
          results.push({
            ...finalizedRecord.snapshot,
            // حفظ کامل ارقام مالی منجمد فیش صادرشده و همگام‌سازی زنده شماره موبایل از پرونده اصلی پرسنل
            employee: {
              ...finalizedRecord.snapshot.employee,
              mobile: emp.mobile,
            },
            isFinalized: true,
            finalizedAt: finalizedRecord.finalizedAt,
          });
          continue;
        }

        const resolvedAssignment = resolveContractAssignmentForPeriod(
          emp,
          selectedYear,
          month
        );
        const resolvedContract = resolveContractForPeriod(
          emp,
          db.contracts,
          selectedYear,
          month
        );
        const existingAtt = attendanceByKey.get(key);

        let attForCalc: AttendanceRecord;
        if (existingAtt) {
          attForCalc = existingAtt;
        } else {
          const contractWeeklyHours = resolvedContract?.weeklyWorkHours ?? LEGAL_WEEKLY_HOURS;
          const contractShiftPercent = resolvedContract
            ? getShiftRotationPercent(resolvedContract.shiftRotationType)
            : 0;
          const contractDailyHours = getContractDailyWorkHours(resolvedContract, currentLaw, emp);
          const contractWorkingDays = getContractWorkingDaysList(resolvedContract, emp);
          const fallbackCalendar = calculateMonthlyDutyBreakdown({
            year: selectedYear,
            month,
            dailyWorkHours: contractDailyHours,
            workingDaysList: contractWorkingDays,
            officialHolidayDays: 0,
            contractStartDate:
              resolvedAssignment?.startDate || resolvedContract?.validFrom || emp.contractStartDate,
            contractEndDate:
              resolvedAssignment?.endDate || resolvedContract?.validTo || emp.contractEndDate,
            hireDate: emp.hireDate || emp.startDate,
          });

          attForCalc = {
            id: `att-${emp.id}-${selectedYear}-${month}`,
            employeeId: emp.id,
            year: selectedYear,
            month,
            standardMonthDays: fallbackCalendar.monthDays,
            calculationBaseDays: fallbackCalendar.monthDays,
            weeklyWorkHours: contractWeeklyHours,
            actualWorkDays: emp.isActive ? fallbackCalendar.employedDays : 0,
            monthlyDutyHours: emp.isActive ? fallbackCalendar.monthlyDutyHours : 0,
            scheduledWorkHours: emp.isActive ? fallbackCalendar.monthlyDutyHours : 0,
            actualWorkHours: emp.isActive ? fallbackCalendar.monthlyDutyHours : 0,
            overtimeHours: 0,
            undertimeHours: 0,
            missionDays: 0,
            missionHours: 0,
            paidLeaveDays: 0,
            sickLeaveDays: 0,
            unpaidLeaveDays: 0,
            absenceDays: 0,
            officialHolidayDays: 0,
            weeklyPaidFridays: fallbackCalendar.calendarFridaysCount,
            fridayWorkDays: 0,
            fridayWorkHours: 0,
            nightWorkHours: 0,
            shiftWorkPercent: contractShiftPercent,
            agreedBonus: 0,
            otherBenefits: 0,
            advancePayment: 0,
            otherDeductions: 0,
            description: `پرداخت حقوق ماه ${getMonthName(month)} ${toPersianDigits(selectedYear)} طبق قرارداد و قوانین جاری کشور`,
          };
        }

        results.push(
          calculateMonthlyPayroll({
            employee: emp,
            workshop: empWorkshop,
            contract: resolvedContract,
            contractAssignment: resolvedAssignment,
            attendance: attForCalc,
            law: currentLaw,
            itemConfigs: activeSalaryItemConfigs,
            salaryItemOverrides: db.salaryItemOverrides,
            loans: db.loans,
            finalizedRecord,
          })
        );
      }
    }
    // فیش‌های واردشده با پرونده ناموجود از نسخه زمان صدور قابل مشاهده‌اند.
    const knownEmployees = new Set(db.employees.map(e => e.id));
    for (const fp of finalizedByKey.values()) {
      if (!knownEmployees.has(fp.employeeId) && !fp.payslipDeletedAt && !fp.archivedAt && fp.snapshot) {
        results.push({ ...fp.snapshot, isFinalized: true, finalizedAt: fp.finalizedAt });
      }
    }
    return results;
  }, [
    db.employees,
    db.contracts,
    db.attendanceRecords,
    db.workshops,
    db.salaryItemConfigsByYear, db.salaryItemConfigs,
    db.salaryItemOverrides,
    db.loans,
    db.finalizedPayslips,
    db.annualLaws, db.fiscalYears,
    currentWorkshop,
  ]);

  // بررسی اعتبار کارگر انتخاب‌شده: اگر کارگر حذف شده یا غیرفعال شده (و فیش نهایی در دوره جاری ندارد)، انتخاب پاک شود
  useEffect(() => {
    if (!isLoaded || !selectedEmployeeId) return;
    const found = allPayrolls.find((p) => p.employee.id === selectedEmployeeId);
    if (!found || (!found.employee.isActive && !found.isFinalized)) {
      setSelectedEmployeeId('');
    }
  }, [isLoaded, allPayrolls, selectedEmployeeId]);

  const currentPayroll: CalculatedPayrollResult | undefined = useMemo(() => {
    if (!selectedEmployeeId) return undefined;
    const found = allPayrolls.find((p) => p.employee.id === selectedEmployeeId);
    if (!found) return undefined;
    if (!found.employee.isActive && !found.isFinalized) return undefined;
    return found;
  }, [allPayrolls, selectedEmployeeId]);

  // هندلرهای به‌روزرسانی پایگاه داده
  const handleSaveLaw = (year: number, updatedLaw: AnnualLaw) => {
    setDb((prev) => ({
      ...prev,
      annualLaws: {
        ...prev.annualLaws,
        [year]: { ...updatedLaw, seniorityTable: prev.annualLaws[year]?.seniorityTable },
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
            seniorityTable: undefined,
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
    const current = dbRef.current;
    const hasEmployees = current.employees.some((e) => e.workshopId === wsId);
    const hasFinalized = current.finalizedPayslips.some((fp) => fp.workshopId === wsId);
    if (hasEmployees || hasFinalized || current.workshops.length <= 1) {
      return;
    }
    const nextFallbackWsId = current.workshops.find((w) => w.id !== wsId)?.id;
    setDb((prev) => {
      const stillHasEmployees = prev.employees.some((e) => e.workshopId === wsId);
      const stillHasFinalized = prev.finalizedPayslips.some((fp) => fp.workshopId === wsId);
      if (stillHasEmployees || stillHasFinalized || prev.workshops.length <= 1) {
        return prev;
      }
      return {
        ...prev,
        workshops: prev.workshops.filter((w) => w.id !== wsId),
      };
    });
    if (selectedWorkshopId === wsId && nextFallbackWsId) {
      setSelectedWorkshopId(nextFallbackWsId);
    }
  };

  // قراردادها
  const handleSaveContract = (contract: EmploymentContractTemplate) => {
    setDb((prev) => {
      const exists = prev.contracts.some((c) => c.id === contract.id);
      const daysList =
        contract.workingDaysList && contract.workingDaysList.length > 0
          ? [...contract.workingDaysList]
          : getDefaultWorkingDaysList(contract.workingDaysPerWeek || 6);
      const partTimeCoeff = Number(
        calculateContractPartTimeCoefficient(contract.weeklyWorkHours).toFixed(4)
      );
      const tagged: EmploymentContractTemplate = {
        ...contract,
        workingDaysList: daysList,
        workingDaysPerWeek: daysList.length,
        partTimeCoefficient: partTimeCoeff,
        isSeedData: false,
      };

      const nextContracts = exists
        ? prev.contracts.map((c) => (c.id === contract.id ? tagged : c))
        : [tagged, ...prev.contracts];

      // اگر قالب قرارداد موجود ویرایش شده، مشخصات فنی اسنپ‌شات قرارداد فعالِ پرسنل متصل را همگام کن
      // اما تاریخ شروع و پایان اختصاصی قرارداد هر شخص (در فیلد شخص و تاریخچه قرارداد) دست‌نخورده حفظ می‌شود
      const nextEmployees = exists
        ? prev.employees.map((emp) => {
            if (emp.currentContractId !== tagged.id) return emp;
            return {
              ...emp,
              contractType: tagged.contractType,
              contractStartDate: emp.contractStartDate || tagged.validFrom,
              contractEndDate: emp.contractEndDate || tagged.validTo,
              contractHistory: (emp.contractHistory || []).map((h) =>
                h.status === 'active' && h.contractId === tagged.id
                  ? {
                      ...h,
                      contractTitle: tagged.title,
                      contractCode: tagged.code,
                      startDate: h.startDate || tagged.validFrom,
                      endDate: h.endDate || tagged.validTo,
                      weeklyWorkHoursSnapshot: tagged.weeklyWorkHours,
                      dailyWorkHoursSnapshot: tagged.dailyWorkHours,
                      workingDaysPerWeekSnapshot: daysList.length,
                      workingDaysListSnapshot: daysList,
                      partTimeCoefficientSnapshot: partTimeCoeff,
                      payBasisSnapshot:
                        tagged.payBasis ||
                        (tagged.contractType === 'hourly' ? 'hourly' : 'monthly'),
                      shiftPatternSnapshot: tagged.shiftPattern || 'fixed_morning',
                      shiftRotationSnapshot: tagged.shiftRotationType,
                      methodSnapshot: tagged.method,
                      contractTypeSnapshot: tagged.contractType,
                      referenceYearSnapshot: tagged.referenceYear,
                      hourlyRateSnapshot: tagged.hourlyRate,
                      baseMonthlySnapshot: tagged.baseMonthlySalary,
                      seniorityMonthlySnapshot: tagged.seniorityMonthlySalary,
                      housingSnapshot: tagged.housingOverride,
                      grocerySnapshot: tagged.groceryOverride,
                      marriageSnapshot: tagged.marriageOverride,
                      specialConditionsSnapshot: tagged.specialConditions,
                      contractBodyTextSnapshot: tagged.contractBodyText,
                    }
                  : h
              ),
            };
          })
        : prev.employees;

      return {
        ...prev,
        contracts: nextContracts,
        employees: nextEmployees,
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
    if (dbRef.current.finalizedPayslips.some(p => p.snapshot?.contract?.id === contractId)) return false;
    setDb((prev) => {
      const inUse = prev.employees.some(
        (e) =>
          e.currentContractId === contractId ||
          (e.contractHistory || []).some((h) => h.contractId === contractId)
      );
      if (inUse || prev.finalizedPayslips.some(p => p.snapshot?.contract?.id === contractId)) return prev;
      return {
        ...prev,
        contracts: prev.contracts.filter((c) => c.id !== contractId),
      };
    });
    return true;
  };

  // پرسنل و تاریخچه قراردادها
  const handleSaveEmployee = (emp: Employee) => {
    const tagged = { ...emp, isSeedData: false };
    setDb((prev) => {
      const existingEmp = prev.employees.find((e) => e.id === emp.id);
      const nextEmployees = existingEmp
        ? prev.employees.map((e) => (e.id === emp.id ? tagged : e))
        : [...prev.employees, tagged];
      const configsForActiveYear = resolveSalaryItemConfigsForYear(
        selectedYear,
        prev.salaryItemConfigsByYear,
        prev.salaryItemConfigs,
        prev.annualLaws[selectedYear] || currentLaw
      );
      const nextOverrides = syncEmployeeOverridesForTaxExemptionStatus({
        overrides: prev.salaryItemOverrides || [],
        employee: tagged,
        previousStatus: existingEmp?.taxExemptionStatus,
        itemConfigs: configsForActiveYear,
        activeYear: selectedYear,
      });
      return {
        ...prev,
        employees: nextEmployees,
        salaryItemOverrides: nextOverrides,
      };
    });
    setSelectedEmployeeId(emp.id);
  };

  // مدیریت گروه‌های پرسنلی (تعریف، ویرایش نام، حذف امن بدون حذف پرسنل)
  const handleAddEmployeeGroup = (
    name: string
  ): { ok: boolean; error?: string; group?: EmployeeGroup } => {
    const trimmed = name.trim();
    if (!trimmed) {
      return { ok: false, error: 'لطفاً نام گروه را وارد کنید.' };
    }
    const normalized = trimmed.replace(/\s+/g, ' ');
    const currentGroups = db.employeeGroups || [];
    if (
      currentGroups.some(
        (g) => g.name.trim().replace(/\s+/g, ' ').toLowerCase() === normalized.toLowerCase()
      )
    ) {
      return {
        ok: false,
        error: `گروهی با نام «${normalized}» قبلاً ثبت شده است. امکان ثبت نام تکراری وجود ندارد.`,
      };
    }
    const newGroup: EmployeeGroup = {
      id: `grp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: normalized,
      createdAt: new Date().toISOString().slice(0, 10),
    };
    setDb((prev) => ({
      ...prev,
      employeeGroups: [...(prev.employeeGroups || []), newGroup],
    }));
    return { ok: true, group: newGroup };
  };

  const handleUpdateEmployeeGroup = (
    id: string,
    newName: string
  ): { ok: boolean; error?: string } => {
    const trimmed = newName.trim();
    if (!trimmed) {
      return { ok: false, error: 'نام گروه نمی‌تواند خالی باشد.' };
    }
    const normalized = trimmed.replace(/\s+/g, ' ');
    const currentGroups = db.employeeGroups || [];
    if (
      currentGroups.some(
        (g) =>
          g.id !== id &&
          g.name.trim().replace(/\s+/g, ' ').toLowerCase() === normalized.toLowerCase()
      )
    ) {
      return {
        ok: false,
        error: `گروه دیگری با نام «${normalized}» وجود دارد.`,
      };
    }
    setDb((prev) => ({
      ...prev,
      employeeGroups: (prev.employeeGroups || []).map((g) =>
        g.id === id
          ? {
              ...g,
              name: normalized,
              updatedAt: new Date().toISOString().slice(0, 10),
            }
          : g
      ),
    }));
    return { ok: true };
  };

  const handleDeleteEmployeeGroup = (
    id: string,
    reassignToGroupId?: string | null
  ): { ok: boolean; error?: string } => {
    setDb((prev) => {
      const nextGroups = (prev.employeeGroups || []).filter((g) => g.id !== id);
      const validReassignId =
        reassignToGroupId && nextGroups.some((g) => g.id === reassignToGroupId)
          ? reassignToGroupId
          : undefined;
      const nextEmployees = prev.employees.map((emp) =>
        emp.groupId === id
          ? {
              ...emp,
              groupId: validReassignId,
            }
          : emp
      );
      return {
        ...prev,
        employeeGroups: nextGroups,
        employees: nextEmployees,
      };
    });
    return { ok: true };
  };

  const handleChangeEmployeeContract = (
    empId: string,
    newContractId: string,
    startDate: string,
    endDate: string,
    note: string,
    insuranceOptions?: ContractInsuranceOptions
  ) => {
    setDb((prev) => {
      const targetContract = prev.contracts.find((c) => c.id === newContractId && !c.archivedAt);
      if (!targetContract) return prev;

      const resolvedStart = startDate || targetContract.validFrom;
      const resolvedEnd = endDate || targetContract.validTo;
      const daysList =
        targetContract.workingDaysList && targetContract.workingDaysList.length > 0
          ? [...targetContract.workingDaysList]
          : getDefaultWorkingDaysList(targetContract.workingDaysPerWeek || 6);
      const partTimeCoeff = Number(
        calculateContractPartTimeCoefficient(targetContract.weeklyWorkHours).toFixed(4)
      );
      const effectiveInsuranceApplied =
        insuranceOptions !== undefined ? insuranceOptions.insuranceApplied : true;
      const effectiveInsuranceBasis = effectiveInsuranceApplied
        ? 'statutory'
        : insuranceOptions?.insuranceBasis || 'statutory_exemption';
      const effectiveInsuranceReason = effectiveInsuranceApplied
        ? undefined
        : (insuranceOptions?.insuranceReason || '').trim() || undefined;

      return {
        ...prev,
        employees: prev.employees.map((emp) => {
          if (emp.id !== empId) return emp;
          const ws = emp.workshopId
            ? prev.workshops.find((w) => w.id === emp.workshopId)
            : undefined;
          const updatedOldHistory: EmployeeContractAssignment[] = (emp.contractHistory || []).map(
            (h) => (h.status === 'active' ? { ...h, status: 'replaced' as const } : h)
          );
          const newEntry: EmployeeContractAssignment = {
            id: `his-${emp.id}-${Date.now()}`,
            contractId: targetContract.id,
            contractTitle: targetContract.title,
            contractCode: targetContract.code,
            workshopId: ws?.id || '',
            workshopName: ws?.name || 'تعیین نشده',
            startDate: resolvedStart,
            endDate: resolvedEnd,
            status: 'active',
            insuranceApplied: effectiveInsuranceApplied,
            completeInsuranceMonth: effectiveInsuranceApplied && !!insuranceOptions?.completeInsuranceMonth,
            insuranceBasis: effectiveInsuranceBasis,
            insuranceReason: effectiveInsuranceReason,
            itemRulesSnapshot: targetContract.itemRules
              ? targetContract.itemRules.map((r) => ({ ...r }))
              : undefined,
            workHoursConfigSnapshot: emp.workHoursConfig
              ? { ...emp.workHoursConfig }
              : undefined,
            baseMonthlySnapshot: targetContract.baseMonthlySalary,
            weeklyWorkHoursSnapshot: targetContract.weeklyWorkHours,
            dailyWorkHoursSnapshot: targetContract.dailyWorkHours,
            workingDaysPerWeekSnapshot: daysList.length,
            workingDaysListSnapshot: daysList,
            partTimeCoefficientSnapshot: partTimeCoeff,
            payBasisSnapshot:
              targetContract.payBasis ||
              (targetContract.contractType === 'hourly' ? 'hourly' : 'monthly'),
            shiftPatternSnapshot: targetContract.shiftPattern || 'fixed_morning',
            shiftRotationSnapshot: targetContract.shiftRotationType,
            methodSnapshot: targetContract.method,
            contractTypeSnapshot: targetContract.contractType,
            referenceYearSnapshot: targetContract.referenceYear,
            hourlyRateSnapshot: targetContract.hourlyRate,
            seniorityMonthlySnapshot: targetContract.seniorityMonthlySalary,
            housingSnapshot: targetContract.housingOverride,
            grocerySnapshot: targetContract.groceryOverride,
            marriageSnapshot: targetContract.marriageOverride,
            specialConditionsSnapshot: targetContract.specialConditions,
            contractBodyTextSnapshot: targetContract.contractBodyText,
            employeeFullNameSnapshot: emp.fullName,
            fatherNameSnapshot: emp.fatherName,
            nationalCodeSnapshot: emp.nationalCode,
            idNumberSnapshot: emp.idNumber,
            birthDateSnapshot: emp.birthDate,
            personnelCodeSnapshot: emp.personnelCode,
            jobTitleSnapshot: emp.jobTitle,
            departmentSnapshot: emp.department,
            maritalStatusSnapshot: emp.maritalStatus,
            childrenCountSnapshot: emp.childrenCount,
            employerNameSnapshot: ws?.employerName || '',
            workshopSocialSecurityCodeSnapshot: ws?.socialSecurityCode || '',
            workshopNationalIdSnapshot: ws?.nationalId || '',
            workshopAddressSnapshot: ws?.address || '',
            workshopPhoneSnapshot: ws?.phone || '',
            note: note || 'تمدید / تغییر قرارداد کاری',
            assignedAt: resolvedStart,
          };
          return {
            ...emp,
            currentContractId: targetContract.id,
            contractType: targetContract.contractType,
            contractStartDate: resolvedStart,
            contractEndDate: resolvedEnd,
            contractHistory: [...updatedOldHistory, newEntry],
          };
        }),
      };
    });
  };

  // ویرایش مستقیم تاریخ شروع، تاریخ پایان، وضعیت و وضعیت بیمه یک رکورد در تاریخچه قرارداد پرسنل (صرفاً برای همین پرسنل)
  const handleUpdateEmployeeContractAssignment = (
    empId: string,
    assignmentId: string,
    updates: {
      startDate: string;
      endDate: string;
      status: EmployeeContractAssignment['status'];
      note?: string;
      insuranceApplied?: boolean;
      completeInsuranceMonth?: boolean;
      insuranceBasis?: EmployeeContractAssignment['insuranceBasis'];
      insuranceReason?: string;
    }
  ) => {
    setDb((prev) => ({
      ...prev,
      employees: prev.employees.map((emp) => {
        if (emp.id !== empId) return emp;
        const nowIso = new Date().toISOString();
        const nextHistory: EmployeeContractAssignment[] = (emp.contractHistory || []).map((h) => {
          if (h.id === assignmentId) {
            const nextInsuranceApplied =
              updates.insuranceApplied !== undefined
                ? updates.insuranceApplied
                : h.insuranceApplied !== false;
            const nextInsuranceBasis = nextInsuranceApplied
              ? 'statutory'
              : updates.insuranceBasis || h.insuranceBasis || 'statutory_exemption';
            const nextInsuranceReason = nextInsuranceApplied
              ? undefined
              : (updates.insuranceReason !== undefined
                  ? updates.insuranceReason
                  : h.insuranceReason || ''
                ).trim() || undefined;
            return {
              ...h,
              startDate: updates.startDate.trim(),
              endDate: updates.endDate.trim(),
              status: updates.status,
              note: updates.note !== undefined ? updates.note : h.note,
              insuranceApplied: nextInsuranceApplied,
              completeInsuranceMonth: nextInsuranceApplied && (updates.completeInsuranceMonth ?? h.completeInsuranceMonth),
              insuranceBasis: nextInsuranceBasis,
              insuranceReason: nextInsuranceReason,
              updatedAt: nowIso,
            };
          }
          // اگر این سابقه به «فعال» تغییر داده شد، سایر سوابق فعال قبلی همین پرسنل به «جایگزین‌شده» تغییر کنند تا تعارض رخ ندهد
          if (updates.status === 'active' && h.status === 'active') {
            return { ...h, status: 'replaced' as const, updatedAt: nowIso };
          }
          return h;
        });
        return reconcileEmployeeContractState({ ...emp, contractHistory: nextHistory }, prev.contracts);
      }),
    }));
  };

  // حذف ایمن (در صورت نبود وابستگی مالی/کارکردی) یا ابطال کنترل‌شده (cancelled) یک رکورد در تاریخچه قرارداد پرسنل
  const handleDeleteOrCancelEmployeeContractAssignment = (
    empId: string,
    assignmentId: string,
    mode: 'delete' | 'cancel',
    cancellationReason?: string
  ) => {
    setDb((prev) => ({
      ...prev,
      employees: prev.employees.map((emp) => {
        if (emp.id !== empId) return emp;
        const target = (emp.contractHistory || []).find((h) => h.id === assignmentId);
        if (!target) return emp;

        const dep = checkContractAssignmentDependencies({
          employeeId: emp.id,
          assignment: target,
          finalizedPayslips: prev.finalizedPayslips,
          attendanceRecords: prev.attendanceRecords,
        });

        const nowIso = new Date().toISOString();
        let nextHistory: EmployeeContractAssignment[];

        if (mode === 'delete' && !dep.hasDependencies) {
          nextHistory = (emp.contractHistory || []).filter((h) => h.id !== assignmentId);
          // اگر سابقه حذف‌شده «فعال» بوده و سابقه قبلی جایگزین‌شده وجود دارد، آخرین سابقه جایگزین‌شده مجدداً فعال شود
          const hasAnyActive = nextHistory.some((h) => h.status === 'active');
          if (target.status === 'active' && !hasAnyActive && nextHistory.length > 0) {
            for (let i = nextHistory.length - 1; i >= 0; i--) {
              if (nextHistory[i].status === 'replaced') {
                nextHistory = nextHistory.map((h, idx) =>
                  idx === i ? { ...h, status: 'active' as const, updatedAt: nowIso } : h
                );
                break;
              }
            }
          }
        } else {
          // ابطال کنترل‌شده با حفظ کامل سوابق فیش‌ها و گزارش‌های مالی
          nextHistory = (emp.contractHistory || []).map((h) =>
            h.id === assignmentId
              ? {
                  ...h,
                  status: 'cancelled' as const,
                  cancelledAt: nowIso,
                  cancellationReason:
                    (cancellationReason || '').trim() || 'ابطال کنترل‌شده با حفظ سوابق مالی',
                  updatedAt: nowIso,
                }
              : h
          );
        }

        return reconcileEmployeeContractState({ ...emp, contractHistory: nextHistory }, prev.contracts);
      }),
    }));
  };

  const handleToggleEmployeeActive = (empId: string) => {
    const target = dbRef.current.employees.find((e) => e.id === empId);
    const willBeInactive = target ? target.isActive : false;
    setDb((prev) => ({
      ...prev,
      employees: prev.employees.map((e) =>
        e.id === empId ? { ...e, isActive: !e.isActive } : e
      ),
    }));
    if (willBeInactive && selectedEmployeeId === empId) {
      setSelectedEmployeeId('');
    }
  };

  const handleDeleteEmployeeWithoutHistory = (
    empId: string
  ): { deleted: boolean; deactivated: boolean; reason?: string } => {
    const current = dbRef.current;
    const target = current.employees.find((e) => e.id === empId);
    const reason = target ? employeeDependencies(current, target) : 'پرونده یافت نشد';
    if (reason) return { deleted: false, deactivated: false, reason };
    setDb(prev => {
      const employee = prev.employees.find(e => e.id === empId);
      if (!employee || employeeDependencies(prev, employee)) return prev;
      return { ...prev, employees: prev.employees.filter(e => e.id !== empId) };
    });
    if (selectedEmployeeId === empId) {
      setSelectedEmployeeId('');
    }
    return { deleted: true, deactivated: false };
  };

  const handleOpenAttendanceFormFromPayslip = (empId: string, year: number, month: number) => {
    setSelectedEmployeeId(empId);
    setSelectedYear(year);
    setSelectedMonth(month);
    setHighlightedAttendanceTarget({
      employeeId: empId,
      year,
      month,
      signal: Date.now(),
    });
    setAttendanceResetListSignal(0);
    setAttendanceOpenFormSignal((s) => s + 1);
    setActiveTab('attendance');
  };

  const handleSavePayslipDraft = (payroll: CalculatedPayrollResult) => {
    handleSaveAttendance(
      {
        ...payroll.attendance,
        status: 'draft',
        isSubmitted: false,
        isSeedData: false,
      },
      { mode: 'draft' }
    );
  };

  const handleUpdatePayslipIssueDate = (
    empId: string,
    year: number,
    month: number,
    newIssueDate: string
  ) => {
    setDb((prev) => {
      if (lockedPeriod(prev, {employeeId: empId, year, month})) return prev;
      const hasAtt = prev.attendanceRecords.some(
        (a) => a.employeeId === empId && a.year === year && a.month === month
      );
      let nextAttendanceRecords: AttendanceRecord[];
      if (hasAtt) {
        nextAttendanceRecords = prev.attendanceRecords.map((a) =>
          a.employeeId === empId && a.year === year && a.month === month
            ? { ...a, customIssueDate: newIssueDate }
            : a
        );
      } else {
        const targetPayroll = allPayrolls.find(
          (p) =>
            p.employee.id === empId &&
            p.attendance.year === year &&
            p.attendance.month === month
        );
        if (!targetPayroll) return prev;
        nextAttendanceRecords = [
          ...prev.attendanceRecords,
          {
            ...targetPayroll.attendance,
            customIssueDate: newIssueDate,
            status: 'draft',
            isSeedData: false,
          },
        ];
      }

      const finalizedId = `${empId}-${year}-${month}`;
      const nextFinalizedPayslips = prev.finalizedPayslips.map((fp) =>
        fp.id === finalizedId
          ? {
              ...fp,
              snapshot: {
                ...fp.snapshot,
                issueDate: newIssueDate,
                attendance: {
                  ...fp.snapshot.attendance,
                  customIssueDate: newIssueDate,
                },
              },
            }
          : fp
      );

      return {
        ...prev,
        attendanceRecords: nextAttendanceRecords,
        finalizedPayslips: nextFinalizedPayslips,
      };
    });
  };

  const handleSaveAttendance = (att: AttendanceRecord, options: SaveAttendanceOptions) => {
    setDb((prev) => {
      if (lockedPeriod(prev, att)) return prev;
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
        const existingFin = prev.finalizedPayslips.find((fp) => fp.id === finalizedId);
        const finalizedRec: FinalizedPayslipRecord = {
          id: finalizedId,
          employeeId: att.employeeId,
          workshopId: options.payrollSnapshot.workshop.id,
          year: att.year,
          month: att.month,
          finalizedAt: nowIso,
          snapshot: frozenSnapshot,
          payment: existingFin?.payment,
          isSeedData: false,
        };
        if (hasExistingFinalized) {
          // جایگزینی درجا بدون ایجاد رکورد تکراری (با حفظ سابقه مستقل پرداخت در صورت وجود)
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

  // فقط پیش‌نویس بدون وابستگی قابل حذف است.
  const handleDeleteAttendanceRecord = (
    empId: string,
    year: number,
    month: number,
    reason?: string
  ) => {
    setDb((prev) => {
      const period = {employeeId: empId, year, month};
      if (protectedPeriod(prev, period)) return prev;
      const emp = prev.employees.find(e => e.id === empId);
      const ws = prev.workshops.find(w => w.id === emp?.workshopId);
      const nowIso = new Date().toISOString();
      const nextAttendanceRecords = prev.attendanceRecords.filter(a => periodId(a) !== periodId(period));
      const auditEntry: AttendanceDeletionAuditLog = {
        id: `att-del-${empId}-${year}-${month}-${Date.now()}`,
        employeeId: empId,
        employeeName: emp?.fullName || 'کارمند',
        personnelCode: emp?.personnelCode || '—',
        workshopName: ws?.name || '—',
        year,
        month,
        deletedAt: nowIso,
        deletedBy: 'مدیر سیستم',
        previousStatus: 'draft',
        hadFinalizedPayslip: false,
        reversedLoanDeductionTotal: 0,
        reason: reason?.trim() || undefined,
      };

      return {
        ...prev,
        attendanceRecords: nextAttendanceRecords,
        attendanceDeletionAuditLogs: [
          auditEntry,
          ...(prev.attendanceDeletionAuditLogs || []),
        ],
      };
    });
  };

  /**
   * بروزرسانی گروهی محاسبات کارکردهای انتخاب‌شده بر اساس آخرین مقادیر مرجع قانونی و تنظیمات حقوق
   */
  const handleBatchRefreshAttendanceCalculations = (
    items: Array<{
      attendance: AttendanceRecord;
      payrollSnapshot: CalculatedPayrollResult;
    }>
  ) => {
    if (!items || items.length === 0) return;
    setDb((prev) => {
      const nowIso = new Date().toISOString();
      let nextAttendance = [...prev.attendanceRecords];
      let nextFinalized = [...prev.finalizedPayslips];
      let nextLoans = [...prev.loans];
      const finalizedEmployeeIds = new Set<string>();

      for (const item of items) {
        const att = item.attendance;
        if (lockedPeriod(prev, att)) continue;
        const isFinal = att.status === 'final' || att.isSubmitted;
        const normalizedAtt: AttendanceRecord = {
          ...att,
          status: isFinal ? 'final' : 'draft',
          payslipDraftStatus: isFinal ? 'final' : 'draft',
          isSubmitted: Boolean(isFinal),
          submittedAt: isFinal ? att.submittedAt || nowIso : att.submittedAt,
          isSeedData: false,
        };

        const idx = nextAttendance.findIndex(
          (a) =>
            a.employeeId === normalizedAtt.employeeId &&
            a.year === normalizedAtt.year &&
            a.month === normalizedAtt.month
        );
        if (idx >= 0) {
          nextAttendance[idx] = normalizedAtt;
        } else {
          nextAttendance.push(normalizedAtt);
        }

        const finalizedId = `${normalizedAtt.employeeId}-${normalizedAtt.year}-${normalizedAtt.month}`;
        const existingFinIdx = nextFinalized.findIndex((fp) => fp.id === finalizedId);

        if (isFinal || existingFinIdx >= 0) {
          finalizedEmployeeIds.add(normalizedAtt.employeeId);
          const emp = prev.employees.find((e) => e.id === normalizedAtt.employeeId);
          const ws = prev.workshops.find((w) => w.id === emp?.workshopId);
          const frozenSnapshot: CalculatedPayrollResult = {
            ...item.payrollSnapshot,
            attendance: normalizedAtt,
            workshopLogoSnapshot: ws?.logoDataUrl ?? null,
            stampAndSignatureSnapshot: ws?.stampAndSignature
              ? { ...ws.stampAndSignature }
              : null,
            isFinalized: true,
            finalizedAt: nowIso,
          };
          const existingPayment = existingFinIdx >= 0 ? nextFinalized[existingFinIdx]?.payment : undefined;
          const finRecord: FinalizedPayslipRecord = {
            id: finalizedId,
            employeeId: normalizedAtt.employeeId,
            workshopId: emp?.workshopId || item.payrollSnapshot.workshop.id,
            year: normalizedAtt.year,
            month: normalizedAtt.month,
            finalizedAt: nowIso,
            snapshot: frozenSnapshot,
            payment: existingPayment,
            isSeedData: false,
          };
          if (existingFinIdx >= 0) {
            nextFinalized[existingFinIdx] = finRecord;
          } else {
            nextFinalized = [finRecord, ...nextFinalized];
          }

          nextLoans = applyPayrollFinalizationToLoans(nextLoans, {
            employeeId: normalizedAtt.employeeId,
            year: normalizedAtt.year,
            month: normalizedAtt.month,
            payslipId: finalizedId,
            approvedDeductions: (item.payrollSnapshot.facilityDeductions || []).map((f) => ({
              loanId: f.loanId,
              installmentId: f.installmentId,
              amount: f.amount,
            })),
            isRevision: true,
            revisionReason:
              normalizedAtt.manualAdjustmentReason ||
              'بروزرسانی محاسبات بر اساس آخرین مقادیر مرجع قانونی و تنظیمات حقوق',
          });
        }
      }

      const nextEmployees = prev.employees.map((e) =>
        finalizedEmployeeIds.has(e.id) ? { ...e, hasPayrollHistory: true } : e
      );

      return {
        ...prev,
        attendanceRecords: nextAttendance,
        finalizedPayslips: nextFinalized,
        loans: nextLoans,
        employees: nextEmployees,
      };
    });
  };

  // هندلرهای ماژول تنظیم حقوق و ساعت کار (منوی شماره ۷)
  const handleUpdateSalaryItemConfig = (updated: SalaryItemConfig) => {
    setDb((prev) => {
      const exists = prev.salaryItemConfigs.some((c) => c.id === updated.id);
      const nextGlobal = exists
        ? prev.salaryItemConfigs.map((c) => (c.id === updated.id ? updated : c))
        : [...prev.salaryItemConfigs, updated];

      const yr = updated.syncedLawYear || selectedYear;
      const prevYearList = prev.salaryItemConfigsByYear?.[yr] || prev.salaryItemConfigs;
      const existsInYr = prevYearList.some((c) => c.id === updated.id);
      const nextYrList = existsInYr
        ? prevYearList.map((c) => (c.id === updated.id ? updated : c))
        : [...prevYearList, updated];

      return {
        ...prev,
        salaryItemConfigs: nextGlobal,
        salaryItemConfigsByYear: {
          ...(prev.salaryItemConfigsByYear || {}),
          [yr]: nextYrList,
        },
      };
    });
  };

  const handleAddSalaryItemConfig = (newConfig: SalaryItemConfig) => {
    setDb((prev) => {
      const nextGlobal = [...prev.salaryItemConfigs, newConfig];
      const nextByYear: Record<number, SalaryItemConfig[]> = {
        ...(prev.salaryItemConfigsByYear || {}),
      };
      for (const yrStr of Object.keys(nextByYear)) {
        const yr = Number(yrStr);
        if (!Number.isFinite(yr)) continue;
        if (!nextByYear[yr].some((c) => c.code === newConfig.code)) {
          nextByYear[yr] = [...nextByYear[yr], newConfig];
        }
      }
      return {
        ...prev,
        salaryItemConfigs: nextGlobal,
        salaryItemConfigsByYear: nextByYear,
      };
    });
  };

  const handleDeleteSalaryItemConfig = (id: string) => {
    setDb((prev) => {
      const target = prev.salaryItemConfigs.find((c) => c.id === id);
      const nextGlobal = prev.salaryItemConfigs.filter((c) => c.id !== id);
      const nextByYear: Record<number, SalaryItemConfig[]> = {};
      for (const [yrStr, list] of Object.entries(prev.salaryItemConfigsByYear || {})) {
        nextByYear[Number(yrStr)] = list.filter((c) => c.id !== id);
      }
      return {
        ...prev,
        salaryItemConfigs: nextGlobal,
        salaryItemConfigsByYear: nextByYear,
        salaryItemOverrides: target
          ? prev.salaryItemOverrides.filter((ov) => ov.itemCode !== target.code)
          : prev.salaryItemOverrides,
      };
    });
  };

  const handleSyncYearConfigsFromLaw = (year: number, syncedConfigs: SalaryItemConfig[]) => {
    setDb((prev) => ({
      ...prev,
      salaryItemOverrides: inheritCopiedFlags(prev.salaryItemOverrides, year,
        prev.salaryItemConfigsByYear?.[year] ?? prev.salaryItemConfigs),
      salaryItemConfigs: year === selectedYear ? syncedConfigs : prev.salaryItemConfigs,
      salaryItemConfigsByYear: {
        ...(prev.salaryItemConfigsByYear || {}),
        [year]: syncedConfigs,
      },
    }));
  };

  const handleSaveBulkOverrides = (
    newOverrides: EmployeeSalaryItemOverride[],
    updatedGlobalConfigs: SalaryItemConfig[] | null,
    logEntry: SalarySettingsAuditLog,
    historyEntries?: EmployeeSalaryChangeHistoryEntry[]
  ) => {
    setDb((prev) => {
      const nextOverrides = [...prev.salaryItemOverrides];
      for (const incoming of newOverrides) {
        const idx = nextOverrides.findIndex(
          (ov) =>
            ov.id === incoming.id ||
            (ov.employeeId === incoming.employeeId &&
              ov.itemCode === incoming.itemCode &&
              ov.year === incoming.year &&
              ov.scopeType === incoming.scopeType)
        );
        if (idx >= 0) {
          nextOverrides[idx] = incoming;
        } else {
          nextOverrides.push(incoming);
        }
      }

      const prevHistory = prev.employeeSalaryChangeHistory || [];
      const nextHistory =
        historyEntries && historyEntries.length > 0
          ? [...historyEntries, ...prevHistory]
          : prevHistory;

      return {
        ...prev,
        salaryItemConfigs: updatedGlobalConfigs || prev.salaryItemConfigs,
        salaryItemOverrides: nextOverrides,
        employeeSalaryChangeHistory: nextHistory,
        salarySettingsAuditLogs: [logEntry, ...prev.salarySettingsAuditLogs].slice(0, 150),
      };
    });
  };

  const handleDeleteOverride = (overrideId: string) => {
    setDb((prev) => ({
      ...prev,
      salaryItemOverrides: prev.salaryItemOverrides.filter((ov) => ov.id !== overrideId),
    }));
  };

  const handleSaveEmployeeWorkHours = (
    employeeId: string,
    workHoursConfig: Employee['workHoursConfig'],
    overrideSync?: {
      upsertedOverrides: EmployeeSalaryItemOverride[];
      removedOverrideIds: string[];
      historyEntries?: EmployeeSalaryChangeHistoryEntry[];
    }
  ) => {
    setDb((prev) => {
      let nextOverrides = prev.salaryItemOverrides;
      let nextHistory = prev.employeeSalaryChangeHistory || [];
      if (overrideSync) {
        const removeSet = new Set(overrideSync.removedOverrideIds);
        nextOverrides = nextOverrides.filter((ov) => !removeSet.has(ov.id));
        for (const incoming of overrideSync.upsertedOverrides) {
          const idx = nextOverrides.findIndex(
            (ov) =>
              ov.id === incoming.id ||
              (ov.employeeId === incoming.employeeId &&
                ov.itemCode === incoming.itemCode &&
                ov.year === incoming.year &&
                ov.scopeType === incoming.scopeType)
          );
          if (idx >= 0) {
            nextOverrides[idx] = incoming;
          } else {
            nextOverrides.push(incoming);
          }
        }
        if (overrideSync.historyEntries && overrideSync.historyEntries.length > 0) {
          nextHistory = [...overrideSync.historyEntries, ...nextHistory];
        }
      }

      return {
        ...prev,
        employees: prev.employees.map((emp) =>
          emp.id === employeeId ? { ...emp, workHoursConfig } : emp
        ),
        salaryItemOverrides: nextOverrides,
        employeeSalaryChangeHistory: nextHistory,
      };
    });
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
      if (lockedPeriod(prev, payroll.attendance)) return prev;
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
              ? { ...a, insuranceCompletionSnapshot: payroll.insuranceCompletion, status: 'final' as const, isSubmitted: true, submittedAt: nowIso }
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

  /**
   * ثبت مستقل پرداخت حقوق برای یک فیش نهایی‌شده (کاملاً جدا از وضعیت ثبت نهایی و تاریخ صدور فیش)
   */
  const handleRegisterPayslipPayment = (
    payslipId: string,
    payload: { paidAtJalali: string; note?: string }
  ): { ok: boolean; error?: string } => {
    const target = db.finalizedPayslips.find((fp) => fp.id === payslipId);
    if (!target) {
      return {
        ok: false,
        error: 'فقط برای فیش‌های حقوقی ثبت نهایی‌شده می‌توان پرداخت ثبت کرد.',
      };
    }
    if (target.payment?.status === 'paid') {
      return {
        ok: false,
        error: 'پرداخت این فیش قبلاً ثبت شده است. برای اصلاح تاریخ پرداخت از گزینه «جزئیات و اصلاح پرداخت» استفاده کنید.',
      };
    }

    const nowIso = new Date().toISOString();
    setDb((prev) => ({
      ...prev,
      finalizedPayslips: prev.finalizedPayslips.map((fp) => {
        if (fp.id !== payslipId || fp.payment?.status === 'paid') return fp;
        return {
          ...fp,
          payment: {
            status: 'paid',
            paidAtJalali: payload.paidAtJalali.trim(),
            recordedAt: nowIso,
            recordedBy: 'مدیر سیستم',
            paidAmount: fp.snapshot.netPayable,
            note: payload.note?.trim() || undefined,
            revisionHistory: [],
          },
        };
      }),
    }));

    return { ok: true };
  };

  /**
   * اصلاح کنترل‌شده تاریخ یا توضیحات پرداخت با ثبت کامل در تاریخچه ممیزی (بدون تغییر در اسنپ‌شات مالی فیش)
   */
  const handleUpdatePayslipPayment = (
    payslipId: string,
    payload: { paidAtJalali: string; note?: string; reason: string }
  ): { ok: boolean; error?: string } => {
    const target = db.finalizedPayslips.find((fp) => fp.id === payslipId);
    if (!target || target.payment?.status !== 'paid') {
      return {
        ok: false,
        error: 'رکورد پرداخت معتبری برای این فیش یافت نشد.',
      };
    }

    const nowIso = new Date().toISOString();
    const revEntry: PayslipPaymentRevisionEntry = {
      id: `pay-rev-${payslipId}-${Date.now()}`,
      editedAt: nowIso,
      editedBy: 'مدیر سیستم',
      reason: payload.reason.trim(),
      previousPaidAtJalali: target.payment.paidAtJalali,
      newPaidAtJalali: payload.paidAtJalali.trim(),
      previousNote: target.payment.note,
      newNote: payload.note?.trim() || undefined,
    };

    setDb((prev) => ({
      ...prev,
      finalizedPayslips: prev.finalizedPayslips.map((fp) => {
        if (fp.id !== payslipId || !fp.payment) return fp;
        return {
          ...fp,
          payment: {
            ...fp.payment,
            paidAtJalali: payload.paidAtJalali.trim(),
            note: payload.note?.trim() || undefined,
            revisionHistory: [revEntry, ...(fp.payment.revisionHistory || [])],
          },
        };
      }),
    }));

    return { ok: true };
  };

  const handleUpdateSmsSettings = (next: SmsSettingsConfig) => {
    setDb((prev) => ({
      ...prev,
      smsSettings: syncActiveProviderProfile({
        ...getDefaultSmsSettings(),
        ...next,
      }),
    }));
  };

  const appendSmsLog = (entry: SmsDispatchLog) => {
    setDb((prev) => ({
      ...prev,
      smsHistory: [entry, ...(prev.smsHistory || [])].slice(0, 500),
    }));
  };

  const handleSendPaymentSms = async (
    payroll: CalculatedPayrollResult,
    paidAtJalali: string,
    options?: { isResend?: boolean; recipientMobileOverride?: string }
  ): Promise<{ ok: boolean; message: string }> => {
    const activeSms = db.smsSettings || getDefaultSmsSettings();
    const payslipId = `${payroll.employee.id}-${payroll.attendance.year}-${payroll.attendance.month}`;
    // استعلام لحظه‌ای آخرین شماره موبایل از پرونده اصلی پرسنل بر اساس شناسه یکتای شخص (با پشتیبانی از شماره مقصد ویرایش‌شده موقت برای همین ارسال)
    const liveEmployee = db.employees.find((e) => e.id === payroll.employee.id);
    const effectiveRawMobile =
      (options?.recipientMobileOverride && options.recipientMobileOverride.trim()) ||
      liveEmployee?.mobile?.trim() ||
      payroll.employee.mobile?.trim() ||
      '';

    const renderedText = renderPayrollSmsTemplate(
      activeSms.templateText,
      payroll,
      paidAtJalali
    );
    const segs = calculateSmsSegments(renderedText);
    const mobileInfo = normalizeIranianMobile(effectiveRawMobile);
    const previousAttempts = (db.smsHistory || []).filter((l) => l.payslipId === payslipId).length;
    const nowIso = new Date().toISOString();

    const result = await dispatchSmsViaGateway(activeSms, {
      mobile: effectiveRawMobile,
      message: renderedText,
    });

    const statusMeta = describeSmsLogStatuses(result.status, result.sendStatus);

    const logEntry: SmsDispatchLog = {
      id: `sms-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      payslipId,
      employeeId: payroll.employee.id,
      employeeName: liveEmployee?.fullName || payroll.employee.fullName,
      year: payroll.attendance.year,
      month: payroll.attendance.month,
      mobile: mobileInfo.valid ? mobileInfo.localDisplay : effectiveRawMobile || 'ثبت‌نشده',
      message: renderedText,
      charCount: segs.charCount,
      segmentCount: segs.segmentCount,
      providerId: activeSms.providerId,
      status: result.status,
      sendStatus: result.sendStatus,
      deliveryStatusLabel: statusMeta.deliveryLabel,
      providerMessageId: result.providerMessageId,
      providerResultMessage: result.providerResultMessage,
      errorMessage: result.errorMessage,
      sentAt: nowIso,
      isResend: Boolean(options?.isResend || previousAttempts > 0),
      attemptNumber: previousAttempts + 1,
    };

    appendSmsLog(logEntry);

    if (result.ok) {
      return {
        ok: true,
        message:
          result.providerResultMessage ||
          `پیامک اطلاع‌رسانی پرداخت برای «${payroll.employee.fullName}» به شماره ${
            mobileInfo.valid ? toPersianDigits(mobileInfo.localDisplay) : effectiveRawMobile
          } با موفقیت به سرویس پیامکی ارسال شد.`,
      };
    }

    return {
      ok: false,
      message:
        result.errorMessage ||
        'ارسال پیامک ناموفق بود و در تاریخچه برای تلاش مجدد ثبت شد.',
    };
  };

  const handleSendTestSms = async (params: {
    mobile: string;
    message: string;
    employeeName: string;
  }): Promise<{ ok: boolean; message: string }> => {
    const activeSms = db.smsSettings || getDefaultSmsSettings();
    const segs = calculateSmsSegments(params.message);
    const mobileInfo = normalizeIranianMobile(params.mobile);
    const nowIso = new Date().toISOString();

    const result = await dispatchSmsViaGateway(activeSms, {
      mobile: params.mobile,
      message: params.message,
    });

    const statusMeta = describeSmsLogStatuses(result.status, result.sendStatus);

    const logEntry: SmsDispatchLog = {
      id: `sms-test-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      employeeName: params.employeeName || 'گیرنده آزمایشی',
      mobile: mobileInfo.valid ? mobileInfo.localDisplay : params.mobile,
      message: params.message,
      charCount: segs.charCount,
      segmentCount: segs.segmentCount,
      providerId: activeSms.providerId,
      status: result.status,
      sendStatus: result.sendStatus,
      deliveryStatusLabel: statusMeta.deliveryLabel,
      providerMessageId: result.providerMessageId,
      providerResultMessage: result.providerResultMessage,
      errorMessage: result.errorMessage,
      sentAt: nowIso,
      isTest: true,
      attemptNumber: 1,
    };

    appendSmsLog(logEntry);

    return {
      ok: result.ok,
      message: result.ok
        ? result.providerResultMessage || 'پیامک آزمایشی با موفقیت به درگاه تحویل داده شد.'
        : result.errorMessage || 'ارسال پیامک آزمایشی ناموفق بود.',
    };
  };

  const handleResendSmsLog = async (
    log: SmsDispatchLog
  ): Promise<{ ok: boolean; message: string }> => {
    const activeSms = db.smsSettings || getDefaultSmsSettings();
    const nowIso = new Date().toISOString();
    // اگر رکورد مربوط به یک پرسنل مشخص است، در صورت ثبت شماره جدید در پرونده پرسنل، آخرین شماره معتبر یا شماره ثبت‌شده در لاگ استفاده می‌شود
    const liveEmp = log.employeeId ? db.employees.find((e) => e.id === log.employeeId) : undefined;
    const targetMobile = liveEmp?.mobile?.trim() || log.mobile;
    const mobileInfo = normalizeIranianMobile(targetMobile);

    const result = await dispatchSmsViaGateway(activeSms, {
      mobile: targetMobile,
      message: log.message,
    });

    const statusMeta = describeSmsLogStatuses(result.status, result.sendStatus);

    const newLog: SmsDispatchLog = {
      ...log,
      id: `sms-resend-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      mobile: mobileInfo.valid ? mobileInfo.localDisplay : targetMobile,
      providerId: activeSms.providerId,
      status: result.status,
      sendStatus: result.sendStatus,
      deliveryStatusLabel: statusMeta.deliveryLabel,
      providerMessageId: result.providerMessageId,
      providerResultMessage: result.providerResultMessage,
      errorMessage: result.errorMessage,
      deliveryStatusText: undefined,
      deliveryCheckedAt: undefined,
      sentAt: nowIso,
      isResend: true,
      attemptNumber: (log.attemptNumber || 1) + 1,
    };

    appendSmsLog(newLog);

    return {
      ok: result.ok,
      message: result.ok
        ? `ارسال مجدد پیامک برای «${log.employeeName}» با موفقیت انجام شد.`
        : result.errorMessage || 'ارسال مجدد پیامک ناموفق بود.',
    };
  };

  const handleCheckSmsDeliveryStatus = async (
    log: SmsDispatchLog
  ): Promise<{ ok: boolean; message: string }> => {
    const activeSms = db.smsSettings || getDefaultSmsSettings();
    const res = await checkSmsDeliveryStatus(
      activeSms,
      log.providerMessageId || '',
      log.providerId
    );
    const nowIso = new Date().toISOString();
    const statusMeta = describeSmsLogStatuses(res.status, log.sendStatus || 'sent');

    setDb((prev) => ({
      ...prev,
      smsHistory: (prev.smsHistory || []).map((item) =>
        item.id === log.id
          ? {
              ...item,
              status: res.status,
              sendStatus: item.sendStatus || 'sent',
              deliveryStatusLabel: statusMeta.deliveryLabel,
              deliveryStatusText: res.deliveryStatusText,
              deliveryCheckedAt: nowIso,
              errorMessage:
                res.status === 'delivery_failed' || res.status === 'failed'
                  ? res.deliveryStatusText
                  : item.errorMessage,
            }
          : item
      ),
    }));

    return {
      ok: res.ok,
      message: res.deliveryStatusText,
    };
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

  // ۱۲ گزینه دقیق منوی اصلی سامانه طبق مرحله چهارم اصلاحات
  const navItems: Array<{
    id: NavTabId;
    order: number;
    label: string;
    shortTitle: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'personnel', order: 1, label: 'پرسنل و اشخاص', shortTitle: 'پرسنل و اشخاص', icon: Users },
    { id: 'workshops', order: 2, label: 'تعریف کارگاه', shortTitle: 'تعریف کارگاه', icon: Building2 },
    { id: 'contracts', order: 3, label: 'تعریف قراردادها', shortTitle: 'تعریف قراردادها', icon: FileSignature },
    { id: 'attendance', order: 4, label: 'ثبت کارکرد', shortTitle: 'ثبت کارکرد', icon: Clock },
    { id: 'loans', order: 5, label: 'مساعده - وام', shortTitle: 'مساعده - وام', icon: Wallet },
    { id: 'payslip', order: 6, label: 'فیش حقوقی', shortTitle: 'فیش حقوقی', icon: Printer },
    { id: 'salary_items', order: 7, label: 'تنظیم حقوق و ساعت کار', shortTitle: 'تنظیم حقوق و ساعت کار', icon: Sliders },
    { id: 'laws_insurance_tax', order: 8, label: 'مرجع قوانین و نرخ‌ها', shortTitle: 'مرجع قوانین و نرخ‌ها', icon: ShieldCheck },
    { id: 'severance', order: 9, label: 'سنوات و تسویه حساب', shortTitle: 'سنوات و تسویه حساب', icon: Award },
    { id: 'reports', order: 10, label: 'گزارش و آمار', shortTitle: 'گزارش و آمار', icon: FileBarChart2 },
    { id: 'settings', order: 11, label: 'تنظیمات', shortTitle: 'تنظیمات', icon: Settings },
    { id: 'guide', order: 12, label: 'راهنما', shortTitle: 'راهنما', icon: BookOpen },
  ];

  useEffect(() => {
    if (!mobileMoreOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMoreOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [mobileMoreOpen]);

  const handleSelectNavTab = (tabId: NavTabId) => {
    if (tabId === 'attendance') {
      setHighlightedAttendanceTarget(null);
      setAttendanceOpenFormSignal(0);
      setAttendanceResetListSignal((s) => s + 1);
    }
    if (tabId === 'payslip') {
      setPayslipResetSignal((s) => s + 1);
    }
    setActiveTab(tabId);
  };

  if (!isLoaded) {
    return (
      <main dir="rtl" className="grid min-h-[100dvh] place-items-center bg-slate-50 p-5 text-slate-800">
        <div className="max-w-md rounded-2xl bg-white p-6 text-sm leading-7 shadow" role={loadFailed ? 'alert' : 'status'}>
          {loadFailed ? <>
            <h1 className="font-bold text-rose-700">بارگذاری اطلاعات انجام نشد</h1>
            <p>برای حفاظت از سوابق، ذخیره خودکار متوقف شد. دسترسی به حافظه را بررسی کنید و بدون پاک کردن داده‌های برنامه دوباره تلاش کنید.</p>
            <button onClick={() => window.location.reload()} className="mt-3 rounded-xl bg-blue-700 px-4 py-2 text-white">تلاش دوباره</button>
          </> : nativePlatform() ? 'در حال بررسی پایگاه داده و انتقال سوابق در صورت نیاز… برنامه را باز نگه دارید.' : 'در حال بارگذاری اطلاعات…'}
        </div>
      </main>
    );
  }

  return (
    <div
      className="h-[100dvh] md:h-screen overflow-hidden flex bg-[#F4F7FB] dark:bg-slate-950 text-slate-900 dark:text-slate-100"
      dir="rtl"
    >
      {/* سایدبار اصلی سمت راست (ثابت در نسخه دسکتاپ و ویندوز) */}
      <aside
        className={`hidden md:flex md:h-screen flex-col bg-[#0E233E] text-white transition-all duration-200 shrink-0 no-print ${
          sidebarCollapsed ? 'w-20' : 'w-64'
        }`}
      >
        <div className="px-4 py-4 flex items-center justify-between border-b border-white/10">
          <div
            onClick={() => setActiveTab('dashboard')}
            className="flex items-center gap-2.5 overflow-hidden cursor-pointer"
          >
            <img
              src={nasimIconImg}
              alt="لوگوی حقوق و دستمزد نسیم"
              className="w-10 h-10 rounded-xl shadow-xs shrink-0 object-contain"
            />
            {!sidebarCollapsed && (
              <div className="leading-tight min-w-0">
                <div className="font-extrabold text-[13px] text-white whitespace-nowrap">
                  حقوق و دستمزد
                </div>
                <div className="font-extrabold text-sm text-[#7CCBF5] whitespace-nowrap">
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

        <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              activeTab === item.id ||
              (item.id === 'settings' && activeTab === 'settings_guide');
            return (
              <button
                key={item.id}
                onClick={() => handleSelectNavTab(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#2574F5] text-white shadow-md shadow-blue-600/25'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && (
                  <span className="whitespace-nowrap truncate">
                    {item.label}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {!sidebarCollapsed && (
          <div className="px-3 py-3 border-t border-white/10 text-[11px] text-slate-300 space-y-2.5">
            <button
              type="button"
              onClick={() => {
                setRequestedSettingsTab('about');
                setActiveTab('settings');
              }}
              className="w-full text-right inline-flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/15 text-[11px] text-sky-300 font-bold transition-colors cursor-pointer"
              title="مشاهده نسخه نصب‌شده و درباره برنامه"
            >
              <span className="tabular-nums" dir="ltr">
                v{appVersionInfo.versionName}
              </span>
              <span className="inline-flex items-center gap-1 text-[10px] text-sky-200">
                <Info className="w-3 h-3" />
                <span>درباره برنامه</span>
              </span>
            </button>
            <div
              className="px-1 pt-2 border-t border-white/10 text-center space-y-0.5"
              title="طراحی و توسعه: اسلام حسن‌پور — پزشک و مهندس نرم‌افزار"
            >
              <div className="text-[11px] font-bold text-slate-100 tracking-tight">
                طراحی و توسعه: اسلام حسن‌پور
              </div>
              <div className="text-[10px] text-slate-400">
                پزشک و مهندس نرم‌افزار
              </div>
            </div>
          </div>
        )}
      </aside>

      {/* بخش محتوای اصلی با هدر ثابت و یکپارچه در تمام منوها (موبایل و دسکتاپ) */}
      <div className="flex-1 flex flex-col min-w-0 h-[100dvh] md:h-screen overflow-hidden pb-16 md:pb-0">
        {/* هدر یکپارچه با پس‌زمینه ملایم غیرسفید (ثابت در بالای صفحه در موبایل و دسکتاپ هنگام اسکرول) */}
        <header className="sticky top-0 bg-[#E5EEF9] dark:bg-slate-900 border-b border-[#C6D7EE] dark:border-slate-800 px-3 sm:px-5 py-2.5 shrink-0 z-40 no-print">
          {/* هدر دسکتاپ */}
          <div className="hidden md:flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                title="صفحه اصلی (درگاه منوها)"
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-extrabold transition-colors cursor-pointer bg-[#163B6D] hover:bg-[#102C54] text-white shadow-xs"
              >
                <Home className="w-4 h-4" />
                <span>خانه</span>
              </button>

              <div className="flex items-center gap-2 bg-white/80 dark:bg-slate-800/90 border border-[#C6D7EE] dark:border-slate-700 rounded-xl px-2.5 py-1.5">
                <Calendar className="w-4 h-4 text-[#163B6D] dark:text-sky-400 shrink-0" />
                <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                  سال مالی:
                </span>
                <select
                  aria-label="انتخاب سال مالی"
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="text-xs font-extrabold text-[#163B6D] dark:text-sky-300 bg-transparent focus:outline-none cursor-pointer"
                >
                  {sortedFiscalYears
                    .filter((fy) => fy.isActive || fy.year === selectedYear)
                    .map((fy) => (
                      <option key={fy.year} value={fy.year} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                        {toPersianDigits(fy.year)}
                      </option>
                    ))}
                </select>
                {activeFiscalYear && activeFiscalYear.lawReferenceYear !== selectedYear && (
                  <span className="text-[10px] text-slate-500 whitespace-nowrap">
                    (قوانین {toPersianDigits(activeFiscalYear.lawReferenceYear)})
                  </span>
                )}
              </div>
            </div>

            {/* سمت چپ هدر دسکتاپ: تغییر تم و مدیر سیستم، خوش‌آمدید */}
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                onClick={() => setDarkMode(!darkMode)}
                title="تغییر حالت روشن / تاریک"
                className="p-2 rounded-xl bg-white/80 dark:bg-slate-800 border border-[#C6D7EE] dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 cursor-pointer"
              >
                {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
              </button>

              <div className="flex items-center gap-2 border-r border-[#BDD0E8] dark:border-slate-700 pr-2.5">
                <div className="text-left leading-tight">
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white whitespace-nowrap">
                    مدیر سیستم، خوش‌آمدید
                  </div>
                </div>
                <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-[#133863] to-blue-500 text-white font-bold text-[11px] flex items-center justify-center shadow-xs shrink-0">
                  م‌س
                </div>
              </div>
            </div>
          </div>

          {/* هدر موبایل: فشرده، تک‌خطی، بدون تکرار عنوان «خانه» */}
          <div className="flex md:hidden items-center justify-between gap-2 flex-nowrap">
            <div className="flex items-center gap-1.5 bg-white/85 dark:bg-slate-800 border border-[#C6D7EE] dark:border-slate-700 rounded-lg px-2 py-1 shrink-0">
              <Calendar className="w-3.5 h-3.5 text-[#163B6D] dark:text-sky-400 shrink-0" />
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 whitespace-nowrap">
                سال مالی:
              </span>
              <select
                aria-label="انتخاب سال مالی"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="text-xs font-extrabold text-[#163B6D] dark:text-sky-300 bg-transparent focus:outline-none cursor-pointer"
              >
                {sortedFiscalYears
                  .filter((fy) => fy.isActive || fy.year === selectedYear)
                  .map((fy) => (
                    <option key={fy.year} value={fy.year} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                      {toPersianDigits(fy.year)}
                    </option>
                  ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 min-w-0">
              <button
                onClick={() => setDarkMode(!darkMode)}
                title="تغییر حالت روشن / تاریک"
                className="p-1.5 rounded-lg bg-white/85 dark:bg-slate-800 border border-[#C6D7EE] dark:border-slate-700 text-slate-600 dark:text-slate-300 shrink-0 cursor-pointer"
              >
                {darkMode ? <Sun className="w-3.5 h-3.5 text-amber-400" /> : <Moon className="w-3.5 h-3.5" />}
              </button>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[11px] font-extrabold text-slate-800 dark:text-slate-100 whitespace-nowrap truncate">
                  مدیر سیستم، خوش‌آمدید
                </span>
                <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-[#133863] to-blue-500 text-white font-bold text-[10px] flex items-center justify-center shrink-0">
                  م‌س
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* محتوای صفحه بر اساس تب فعال — ناحیه اسکرول‌شونده مستقل زیر هدر ثابت در موبایل و دسکتاپ */}
        {saveFailed && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 bg-rose-100 p-3 text-xs font-bold leading-6 text-rose-950 no-print">
            <span>ذخیره تغییرات تأیید نشد. پیش از بستن برنامه از بخش تنظیمات فایل پشتیبان بگیرید و فضای ذخیره‌سازی را بررسی کنید.</span>
            <button className="rounded-lg bg-rose-800 px-3 py-1 text-white" onClick={() => scheduleDatabaseSave(db, 0, setSaveFailed)}>تلاش دوباره</button>
          </div>
        )}
        <main ref={mainRef} className="flex-1 overflow-y-auto overflow-x-hidden">
          <div className="p-3 sm:p-5 max-w-[1440px] w-full mx-auto space-y-4">
          <ErrorBoundary
            resetKey={activeTab}
            onResetToHome={() => setActiveTab('dashboard')}
            title="خطای غیرمنتظره در نمایش این بخش"
          >
          <ArchiveContext.Provider value={(collection, key, restore) => {
            const date = restore ? undefined : new Date().toISOString();
            setDb(prev => setArchived(prev, collection, key, date));
          }}>
          <ArchiveControl.Provider value={<ArchivePanel key={activeTab} tab={activeTab} db={db}/>}>
          {/* صفحه اصلی («خانه»): کارت عنوان باریک و متمایز + شبکه ۴ ستونه دسکتاپ / ۳ ستونه موبایل */}
          {activeTab === 'dashboard' && (
            <div className="space-y-4">
              <div className="bg-gradient-to-l from-[#193F70] to-[#0E254A] text-white rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 shadow-sm border border-[#1E4F8A]/40 flex items-center gap-3">
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white/10 border border-white/15 p-1.5 flex items-center justify-center shrink-0">
                  <img
                    src={nasimMarkImg}
                    alt="نشان حقوق و دستمزد نسیم"
                    className="w-full h-full object-contain"
                  />
                </div>
                <h1 className="text-sm sm:text-base font-extrabold tracking-tight text-white whitespace-nowrap truncate">
                  حقوق و دستمزد نسیم
                </h1>
              </div>

              {/* چیدمان ۴ ستونه در دسکتاپ و ۳ ستونه در موبایل بدون عناوین اضافی «بخش ۱» */}
              <div className="grid grid-cols-3 md:grid-cols-4 gap-2.5 sm:gap-3.5">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectNavTab(item.id)}
                      className="group bg-white dark:bg-slate-900 hover:bg-[#EDF4FC] dark:hover:bg-slate-800/80 border border-slate-200/90 dark:border-slate-800 hover:border-[#2574F5] rounded-2xl p-2.5 sm:p-4 flex flex-col items-center justify-center text-center gap-2 sm:gap-2.5 shadow-xs hover:shadow-md transition-all cursor-pointer min-h-[88px] sm:min-h-[104px]"
                    >
                      <div className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl bg-[#EAF2FC] dark:bg-slate-800 group-hover:bg-[#163B6D] text-[#163B6D] dark:text-sky-300 group-hover:text-white flex items-center justify-center transition-colors shrink-0">
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="text-[11px] sm:text-xs font-extrabold text-slate-900 dark:text-white leading-snug">
                        {item.label}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'personnel' && (
            <WorkshopsAndPersonnelView
              mode="personnel"
              workshops={db.workshops}
              employees={db.employees}
              employeeGroups={db.employeeGroups || []}
              contracts={db.contracts}
              finalizedPayslips={db.finalizedPayslips}
              attendanceRecords={db.attendanceRecords}
              currentLaw={currentLaw}
              selectedYear={selectedYear}
              selectedWorkshopId={selectedWorkshopId}
              onSelectWorkshop={setSelectedWorkshopId}
              onAddWorkshop={handleAddWorkshop}
              onUpdateWorkshop={handleUpdateWorkshop}
              onToggleWorkshopActive={handleToggleWorkshopActive}
              onDeleteWorkshop={handleDeleteWorkshop}
              onSaveEmployee={handleSaveEmployee}
              onChangeEmployeeContract={handleChangeEmployeeContract}
              onUpdateEmployeeContractAssignment={handleUpdateEmployeeContractAssignment}
              onDeleteOrCancelEmployeeContractAssignment={handleDeleteOrCancelEmployeeContractAssignment}
              onToggleEmployeeActive={handleToggleEmployeeActive}
              onDeleteEmployeeWithoutHistory={handleDeleteEmployeeWithoutHistory}
              onNavigateToContracts={() => handleSelectNavTab('contracts')}
              onNavigateToGroupSettings={() => {
                setRequestedSettingsTab('employee_groups');
                setActiveTab('settings');
              }}
              externalOpenEmployeeId={externalOpenEmployeeId}
            />
          )}

          {activeTab === 'workshops' && (
            <WorkshopsAndPersonnelView
              mode="workshops"
              workshops={db.workshops}
              employees={db.employees}
              employeeGroups={db.employeeGroups || []}
              contracts={db.contracts}
              finalizedPayslips={db.finalizedPayslips}
              attendanceRecords={db.attendanceRecords}
              currentLaw={currentLaw}
              selectedYear={selectedYear}
              selectedWorkshopId={selectedWorkshopId}
              onSelectWorkshop={setSelectedWorkshopId}
              onAddWorkshop={handleAddWorkshop}
              onUpdateWorkshop={handleUpdateWorkshop}
              onToggleWorkshopActive={handleToggleWorkshopActive}
              onDeleteWorkshop={handleDeleteWorkshop}
              onSaveEmployee={handleSaveEmployee}
              onChangeEmployeeContract={handleChangeEmployeeContract}
              onUpdateEmployeeContractAssignment={handleUpdateEmployeeContractAssignment}
              onDeleteOrCancelEmployeeContractAssignment={handleDeleteOrCancelEmployeeContractAssignment}
              onToggleEmployeeActive={handleToggleEmployeeActive}
              onDeleteEmployeeWithoutHistory={handleDeleteEmployeeWithoutHistory}
              onNavigateToGroupSettings={() => {
                setRequestedSettingsTab('employee_groups');
                setActiveTab('settings');
              }}
            />
          )}

          {activeTab === 'contracts' && (
            <ContractsView
              contracts={db.contracts}
              employees={db.employees}
              workshops={db.workshops}
              annualLaws={db.annualLaws}
              fiscalYears={db.fiscalYears}
              selectedYear={selectedYear}
              salaryItemConfigs={activeSalaryItemConfigs}
              onSaveContract={handleSaveContract}
              onToggleContractActive={handleToggleContractActive}
              onDeleteContract={handleDeleteContract}
              onOpenEmployeeDossier={(empId) => {
                setExternalOpenEmployeeId({ employeeId: empId, signal: Date.now() });
                setActiveTab('personnel');
              }}
            />
          )}

          {activeTab === 'attendance' && (
            <AttendanceAndItemsView
              employees={currentEmployees}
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
              salaryItemConfigs={activeSalaryItemConfigs}
              salaryItemConfigsByYear={db.salaryItemConfigsByYear}
              salaryItemOverrides={db.salaryItemOverrides}
              loans={db.loans}
              finalizedRecord={db.finalizedPayslips.find(
                (fp) =>
                  fp.id ===
                  `${currentPayroll?.employee.id || selectedEmployeeId}-${selectedYear}-${selectedMonth}`
              )}
              allAttendanceRecords={db.attendanceRecords}
              canDelete={a => !protectedPeriod(db, a)}
              allFinalizedPayslips={db.finalizedPayslips}
              openFormSignal={attendanceOpenFormSignal}
              resetListSignal={attendanceResetListSignal}
              highlightedTarget={highlightedAttendanceTarget}
              onClearHighlight={() => setHighlightedAttendanceTarget(null)}
              onFinalizePayslip={handleFinalizePayslip}
              onOpenLoansModule={() => setActiveTab('loans')}
              currentLaw={currentLaw}
              annualLaws={db.annualLaws}
              onDeleteAttendance={handleDeleteAttendanceRecord}
              onBatchRefreshCalculations={handleBatchRefreshAttendanceCalculations}
              deletionAuditLogs={db.attendanceDeletionAuditLogs || []}
            />
          )}

          {activeTab === 'loans' && (
            <LoansAndAdvancesView
              employees={db.employees}
              loans={db.loans}
              attendanceRecords={db.attendanceRecords.filter(a => !a.archivedAt)}
              fiscalYears={db.fiscalYears}
              selectedYear={selectedYear}
              selectedMonth={selectedMonth}
              onAddLoan={handleAddLoan}
              onUpdateLoan={handleUpdateLoan}
              deletedLoans={db.deletedLoans ?? []}
              onChangeDeleted={(id, deleted) => {
                const block = deleted && loanRemovalBlock(db, id);
                if (block) return window.alert(block);
                setDb(prev => setLoanDeleted(prev, id, deleted));
              }}
              onJumpToAttendance={(empId, year, month) => {
                setSelectedEmployeeId(empId);
                setSelectedYear(year);
                setSelectedMonth(month);
                setAttendanceOpenFormSignal((s) => s + 1);
                setActiveTab('attendance');
              }}
            />
          )}

          {activeTab === 'salary_items' && (
            <SalaryItemsSettingsView
              configs={activeSalaryItemConfigs}
              salaryItemConfigsByYear={db.salaryItemConfigsByYear}
              employees={currentEmployees}
              workshops={db.workshops}
              contracts={db.contracts}
              annualLaws={db.annualLaws}
              activeYear={selectedYear}
              overrides={db.salaryItemOverrides}
              changeHistory={db.employeeSalaryChangeHistory || []}
              auditLogs={db.salarySettingsAuditLogs}
              onUpdateConfig={handleUpdateSalaryItemConfig}
              onAddConfig={handleAddSalaryItemConfig}
              onDeleteConfig={handleDeleteSalaryItemConfig}
              onSaveBulkOverrides={handleSaveBulkOverrides}
              onResetOverrides={(year, ids, log, code) => setDb(prev => ({
                ...prev,
                employees: resetEmployeeWorkHoursSharedRates(
                  prev.employees,
                  ids,
                  code,
                  prev.contracts,
                  prev.annualLaws[year]
                ),
                salaryItemOverrides: resetSalaryOverrides(prev.salaryItemOverrides, year, ids, code),
                salarySettingsAuditLogs: [log, ...prev.salarySettingsAuditLogs].slice(0, 150),
              }))}
              onDeleteOverride={handleDeleteOverride}
              onSyncYearConfigsFromLaw={handleSyncYearConfigsFromLaw}
              onSaveEmployeeWorkHours={handleSaveEmployeeWorkHours}
            />
          )}

          {activeTab === 'laws_insurance_tax' && (
            <LawsCenterView
              laws={db.annualLaws}
              activeYear={selectedYear}
              onUpdateLaw={handleSaveLaw}
              onSelectYear={setSelectedYear}
            />
          )}

          {activeTab === 'severance' && (
            <SeveranceAndSettlementView
              periodYear={selectedYear}
              annualLaws={db.annualLaws}
              onSaveTable={(year, seniorityTable) => setDb(prev => ({ ...prev, annualLaws: {
                ...prev.annualLaws, [year]: { ...prev.annualLaws[year], seniorityTable },
              } }))}
              employees={currentEmployees}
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
              payrollsForYear={payrollsForYear}
              employees={currentEmployees}
              finalizedPayslips={db.finalizedPayslips}
              smsSettings={db.smsSettings || getDefaultSmsSettings()}
              smsHistory={db.smsHistory || []}
              resetSignal={payslipResetSignal}
              workshops={db.workshops}
              fiscalYears={db.fiscalYears}
              selectedYear={selectedYear}
              onSelectYear={setSelectedYear}
              selectedMonth={selectedMonth}
              onSelectMonth={setSelectedMonth}
              selectedEmployeeId={selectedEmployeeId}
              onSelectEmployee={setSelectedEmployeeId}
              onFinalizePayslip={handleFinalizePayslip}
              onSaveDraftPayslip={handleSavePayslipDraft}
              onEditAttendance={handleOpenAttendanceFormFromPayslip}
              onChangeDeleted={(key, deleted) => {
                const date = deleted ? new Date().toISOString() : undefined;
                setDb(prev => setPayslipDeleted(prev, key, date));
              }}
              onRegisterAttendanceForPeriod={handleOpenAttendanceFormFromPayslip}
              onUpdateIssueDate={handleUpdatePayslipIssueDate}
              onRegisterPayment={handleRegisterPayslipPayment}
              onUpdatePayment={handleUpdatePayslipPayment}
              onSendPaymentSms={handleSendPaymentSms}
              onOpenSmsSettings={() => {
                setRequestedSettingsTab('sms');
                setActiveTab('settings');
              }}
              attendanceRecords={db.attendanceRecords}
            />
          )}

          {(activeTab === 'reports' ||
            activeTab === 'settings' ||
            activeTab === 'guide' ||
            activeTab === 'settings_guide') && (
            <ReportsAndTestsView
              mode={
                activeTab === 'reports'
                  ? 'reports'
                  : activeTab === 'guide'
                  ? 'guide'
                  : 'settings'
              }
              allPayrolls={allPayrolls}
              workshops={db.workshops}
              selectedYear={selectedYear}
              selectedMonth={selectedMonth}
              dbSnapshot={db}
              onRestoreSnapshot={(snap) => setDb(readPayrollSnapshot(snap))}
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
              initialSettingsTab={requestedSettingsTab}
              onSettingsTabChange={setRequestedSettingsTab}
              appVersionInfo={appVersionInfo}
              upgradeHistory={upgradeHistory}
              autoBackupSettings={autoBackupSettings}
              onUpdateAutoBackupSettings={handleUpdateAutoBackupSettings}
              onSelectAutoBackupFolder={handleSelectAutoBackupFolder}
              onRunAutoBackupNow={handleRunAutoBackupNow}
              smsSettings={db.smsSettings || getDefaultSmsSettings()}
              smsHistory={db.smsHistory || []}
              onUpdateSmsSettings={handleUpdateSmsSettings}
              onSendTestSms={handleSendTestSms}
              onResendSmsLog={handleResendSmsLog}
              onCheckSmsDeliveryStatus={handleCheckSmsDeliveryStatus}
              employeeGroups={db.employeeGroups || []}
              onAddEmployeeGroup={handleAddEmployeeGroup}
              onUpdateEmployeeGroup={handleUpdateEmployeeGroup}
              onDeleteEmployeeGroup={handleDeleteEmployeeGroup}
            />
          )}
          </ArchiveControl.Provider>
          </ArchiveContext.Provider>
          </ErrorBoundary>
          </div>
        </main>

        {/* پاپ‌آپ کنترلی پشتیبان‌گیری خودکار هنگام بازشدن برنامه در پایین سمت چپ */}
        {isLoaded && showStartupBackupToast && (
          <div
            className="fixed bottom-16 md:bottom-4 left-4 z-40 max-w-[calc(100vw-2rem)] max-h-[calc(100dvh-5rem)] overflow-y-auto w-[310px] sm:w-[345px] bg-[#0E233E] text-white rounded-2xl border border-sky-400/30 shadow-xl p-3.5 text-xs space-y-3 no-print"
            dir="rtl"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-sky-500/20 border border-sky-400/30 flex items-center justify-center shrink-0">
                  <Database className="w-4 h-4 text-sky-300" />
                </div>
                <span className="font-extrabold text-white text-xs sm:text-[13px] truncate">
                  پشتیبان‌گیری خودکار
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {/* سوییچ دوحالته (Toggle Switch) فعال و غیرفعال کردن پشتیبان‌گیری خودکار */}
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoBackupSettings.enabled}
                  aria-label="سوییچ فعال‌سازی پشتیبان‌گیری خودکار"
                  onClick={() =>
                    handleUpdateAutoBackupSettings({
                      ...autoBackupSettings,
                      enabled: !autoBackupSettings.enabled,
                    })
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                    autoBackupSettings.enabled
                      ? 'bg-emerald-500 border-emerald-400'
                      : 'bg-slate-600 border-slate-500'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                      autoBackupSettings.enabled ? '-translate-x-5.5' : '-translate-x-0.5'
                    }`}
                  />
                </button>

                <button
                  type="button"
                  aria-label="بستن اعلان پشتیبان‌گیری"
                  onClick={() => setShowStartupBackupToast(false)}
                  className="w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 text-slate-200 flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* فیلد عددی فاصله زمانی پشتیبان‌گیری فقط در حالت فعال بودن سوییچ (با حفظ مقدار قبلی در حالت غیرفعال) */}
            {autoBackupSettings.enabled ? (
              <div className="bg-white/5 border border-white/10 rounded-xl p-2.5 flex items-center justify-between gap-2">
                <label
                  htmlFor="popup-auto-backup-interval"
                  className="text-[11px] font-bold text-sky-100 cursor-pointer"
                >
                  فاصله زمانی پشتیبان‌گیری (دقیقه)
                </label>
                <div className="flex items-center gap-1.5 shrink-0">
                  <SmartNumberInput
                    id="popup-auto-backup-interval"
                    allowDecimal={false}
                    min={1}
                    max={1440}
                    value={Number(popupIntervalInput) || autoBackupSettings.intervalMinutes || 15}
                    onChange={(val) => {
                      const parsed = Math.max(1, Math.min(1440, Math.round(val) || 1));
                      setPopupIntervalInput(String(parsed));
                      if (parsed !== autoBackupSettings.intervalMinutes) {
                        handleUpdateAutoBackupSettings({
                          ...autoBackupSettings,
                          intervalMinutes: parsed,
                        });
                      }
                    }}
                    className="w-16 h-7 px-2 rounded-lg bg-[#09182C] border border-sky-400/40 text-white font-extrabold text-xs text-center tabular-nums focus:outline-none focus:ring-2 focus:ring-sky-400"
                  />
                  <span className="text-[10.5px] text-slate-300 font-bold">دقیقه</span>
                </div>
              </div>
            ) : (
              <div className="bg-white/5 border border-white/10 rounded-xl px-2.5 py-2 text-[11px] text-amber-200/90 font-semibold">
                پشتیبان‌گیری خودکار غیرفعال است (مقدار ذخیره‌شده: {toPersianDigits(autoBackupSettings.intervalMinutes)} دقیقه)
              </div>
            )}

            {/* مسیر ذخیره‌سازی پشتیبان به‌صورت خوانا */}
            <div className="bg-white/5 border border-white/10 rounded-xl px-2.5 py-2 space-y-1">
              <div className="text-[10px] font-bold text-sky-200">مسیر ذخیره‌سازی پشتیبان:</div>
              <div
                dir="ltr"
                className="text-[10.5px] text-slate-200 font-mono break-all leading-snug"
              >
                {autoBackupSettings.storagePath}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => {
                  setRequestedSettingsTab('backup');
                  setActiveTab('settings');
                  setShowStartupBackupToast(false);
                }}
                className="px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-[11px] font-bold cursor-pointer transition-colors"
              >
                تنظیمات پشتیبان‌گیری
              </button>
            </div>
          </div>
        )}

        {/* شیت منوی «سایر» در موبایل جهت دسترسی سریع به سایر بخش‌ها */}
        {mobileMoreOpen && (
          <div
            className="md:hidden fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end"
            onClick={() => setMobileMoreOpen(false)}
          >
            <div
              className="w-full max-h-[95dvh] overflow-y-auto overscroll-contain bg-white dark:bg-slate-900 rounded-t-2xl border-t border-slate-200 dark:border-slate-800 p-4 space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
                <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                  دسترسی سریع به سایر بخش‌های سامانه
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMoreOpen(false)}
                  aria-label="بستن"
                  className="w-7 h-7 rounded-full bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        handleSelectNavTab(item.id);
                        setMobileMoreOpen(false);
                      }}
                      className={`p-3 rounded-xl border flex flex-col items-center justify-center text-center gap-1.5 text-[11px] font-bold ${
                        isActive
                          ? 'border-[#2574F5] bg-blue-50 dark:bg-blue-950/50 text-[#163B6D] dark:text-sky-300'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <Icon className="w-4 h-4 text-[#163B6D] dark:text-sky-400" />
                      <span className="leading-tight">{item.shortTitle}</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={() => {
                  setRequestedSettingsTab('about');
                  setActiveTab('settings');
                  setMobileMoreOpen(false);
                }}
                className="w-full p-2.5 rounded-xl bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 flex items-center justify-between text-xs font-extrabold text-[#163B6D] dark:text-sky-300 cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Info className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>درباره برنامه</span>
                </span>
                <span className="tabular-nums" dir="ltr">
                  v{appVersionInfo.versionName}
                </span>
              </button>
              <div className="text-center pt-1.5 border-t border-slate-200 dark:border-slate-800 space-y-0.5">
                <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200">
                  طراحی و توسعه: اسلام حسن‌پور
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">
                  پزشک و مهندس نرم‌افزار
                </div>
              </div>
            </div>
          </div>
        )}

        {/* نوار ناوبری ثابت پایین صفحه در موبایل با ۵ گزینه استاندارد: ۱. خانه ۲. پرسنل ۳. کارکرد ۴. فیش حقوقی ۵. سایر */}
        <nav className="md:hidden fixed bottom-0 inset-x-0 [&>button]:min-w-11 [&>button]:min-h-11 [&>button]:justify-center bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 px-2 py-2 flex items-center justify-around z-40 no-print">
          <button
            type="button"
            onClick={() => {
              setMobileMoreOpen(false);
              setActiveTab('dashboard');
            }}
            className={`flex flex-col items-center gap-0.5 text-[11px] font-bold cursor-pointer ${
              activeTab === 'dashboard' && !mobileMoreOpen ? 'text-blue-600' : 'text-slate-500'
            }`}
          >
            <Home className="w-4 h-4" />
            <span>خانه</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileMoreOpen(false);
              setActiveTab('personnel');
            }}
            className={`flex flex-col items-center gap-0.5 text-[11px] font-bold cursor-pointer ${
              activeTab === 'personnel' && !mobileMoreOpen ? 'text-blue-600' : 'text-slate-500'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>پرسنل و اشخاص</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileMoreOpen(false);
              handleSelectNavTab('attendance');
            }}
            className={`flex flex-col items-center gap-0.5 text-[11px] font-bold cursor-pointer ${
              activeTab === 'attendance' && !mobileMoreOpen ? 'text-blue-600' : 'text-slate-500'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>کارکرد</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileMoreOpen(false);
              handleSelectNavTab('payslip');
            }}
            className={`flex flex-col items-center gap-0.5 text-[11px] font-bold cursor-pointer ${
              activeTab === 'payslip' && !mobileMoreOpen ? 'text-blue-600' : 'text-slate-500'
            }`}
          >
            <Printer className="w-4 h-4" />
            <span>فیش حقوقی</span>
          </button>
          <button
            type="button"
            onClick={() => setMobileMoreOpen((prev) => !prev)}
            className={`flex flex-col items-center gap-0.5 text-[11px] font-bold cursor-pointer ${
              mobileMoreOpen ||
              (activeTab !== 'dashboard' &&
                activeTab !== 'personnel' &&
                activeTab !== 'attendance' &&
                activeTab !== 'payslip')
                ? 'text-blue-600'
                : 'text-slate-500'
            }`}
          >
            <LayoutGrid className="w-4 h-4" />
            <span>سایر</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
