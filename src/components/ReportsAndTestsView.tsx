import { nativePlatform } from '../utils/payrollStorage';
import React, { useEffect, useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Printer,
  Database,
  Upload,
  Download,
  CheckCircle2,
  Lock,
  AlertTriangle,
  Trash2,
  CalendarRange,
  Plus,
  Edit3,
  Power,
  Star,
  X,
  Info,
  BookOpen,
  Stamp,
  AlignRight,
  AlignCenter,
  AlignLeft,
  ShieldCheck,
  Smartphone,
  RefreshCw,
  Layers,
  UserCheck,
  User,
  FolderOpen,
  Clock,
  Eye,
  FileText,
  Building2,
  Briefcase,
  MessageSquare,
  Users,
  ArrowUpCircle,
} from 'lucide-react';
import {
  AnnualLaw,
  CalculatedPayrollResult,
  DemoCleanupOptions,
  DemoCleanupReport,
  EmployeeGroup,
  FiscalYearRecord,
  PayslipStampAlignment,
  SalaryItemConfig,
  SmsDispatchLog,
  SmsSettingsConfig,
  Workshop,
  WorkshopPayslipAppearance,
} from '../types/payroll';
import { getDemoDataInventory, PayrollDatabaseSnapshot } from '../utils/db';
import { PersianDatePicker } from './PersianDatePicker';
import { SmartNumberInput } from './SmartNumberInput';
import {
  AppRuntimeVersionInfo,
  getInitialAppRuntimeInfo,
  UpgradeHistoryEntry,
} from '../utils/appVersion';
import {
  formatToman,
  getMonthName,
  PERSIAN_MONTHS,
  toPersianDigits,
} from '../utils/numberToPersianWords';
import { getJalaliMonthLength } from '../utils/jalaliCalendar';
import {
  classifyIndividualReportEarnings,
  computePeriodReportRows,
} from '../utils/payslipHelpers';
import {
  downloadDataFileCrossPlatform,
  downloadIndividualPersonnelReportPdf,
  IndividualMonthlyRowData,
  IndividualPersonnelReportPrintData,
  PayslipPageOrientation,
  printIndividualPersonnelReport,
  printPayrollPeriodReport,
  printPayslipDesktopLayout,
} from '../utils/payslipExport';
import {
  AutoBackupSettings,
  AutoBackupVaultEntry,
  listAutoBackupVaultEntries,
} from '../utils/autoBackup';
import { validateAndReadImageFile } from '../utils/imageUpload';
import { GuideAndEducationView } from './GuideAndEducationView';
import { PayslipA4View } from './PayslipA4View';
import { SmsSettingsView } from './SmsSettingsView';
import { AutoUpdateSettingsView } from './AutoUpdateSettingsView';
import { getDefaultSmsSettings } from '../utils/smsService';
import nasimIconImg from '../assets/brand/nasim-icon.png';

export type SettingsTabId =
  | 'backup'
  | 'fiscal_years'
  | 'payslip_appearance'
  | 'employee_groups'
  | 'sms'
  | 'updates'
  | 'guide'
  | 'about';

interface ReportsAndTestsViewProps {
  mode: 'reports' | 'settings' | 'guide' | 'settings_guide';
  allPayrolls: CalculatedPayrollResult[];
  workshops: Workshop[];
  selectedYear: number;
  selectedMonth: number;
  dbSnapshot: PayrollDatabaseSnapshot;
  onRestoreSnapshot: (snap: PayrollDatabaseSnapshot) => void;
  fiscalYears: FiscalYearRecord[];
  availableLawYears: number[];
  onSaveFiscalYear: (fy: FiscalYearRecord) => void;
  onSetDefaultFiscalYear: (year: number) => void;
  onToggleFiscalYearActive: (year: number) => void;
  onSelectActiveYear: (year: number) => void;
  onCleanupDemoData: (options: DemoCleanupOptions) => DemoCleanupReport;
  onUpdateWorkshop: (ws: Workshop) => void;
  currentLaw: AnnualLaw;
  salaryItemConfigs: SalaryItemConfig[];
  initialSettingsTab?: SettingsTabId;
  onSettingsTabChange?: (tab: SettingsTabId) => void;
  appVersionInfo?: AppRuntimeVersionInfo;
  upgradeHistory?: UpgradeHistoryEntry[];
  autoBackupSettings?: AutoBackupSettings;
  onUpdateAutoBackupSettings?: (next: AutoBackupSettings) => void;
  onSelectAutoBackupFolder?: () => Promise<void>;
  onRunAutoBackupNow?: () => Promise<void>;
  smsSettings?: SmsSettingsConfig;
  smsHistory?: SmsDispatchLog[];
  onUpdateSmsSettings?: (next: SmsSettingsConfig) => void;
  onSendTestSms?: (params: {
    mobile: string;
    message: string;
    employeeName: string;
  }) => Promise<{ ok: boolean; message: string }>;
  onResendSmsLog?: (log: SmsDispatchLog) => Promise<{ ok: boolean; message: string }>;
  onCheckSmsDeliveryStatus?: (log: SmsDispatchLog) => Promise<{ ok: boolean; message: string }>;
  employeeGroups?: EmployeeGroup[];
  onAddEmployeeGroup?: (name: string) => { ok: boolean; error?: string; group?: EmployeeGroup };
  onUpdateEmployeeGroup?: (id: string, newName: string) => { ok: boolean; error?: string };
  onDeleteEmployeeGroup?: (
    id: string,
    reassignToGroupId?: string | null
  ) => { ok: boolean; error?: string };
}

const DEFAULT_STAMP_APPEARANCE: WorkshopPayslipAppearance = {
  showStampAndSignature: false,
  alignment: 'right',
  logoAlignment: 'left',
  logoScalePercent: 100,
  employerAlignment: 'right',
  workerAlignment: 'left',
};

export const ReportsAndTestsView: React.FC<ReportsAndTestsViewProps> = ({
  mode,
  allPayrolls,
  workshops,
  selectedYear,
  selectedMonth,
  dbSnapshot,
  onRestoreSnapshot,
  fiscalYears,
  availableLawYears,
  onSaveFiscalYear,
  onSetDefaultFiscalYear,
  onToggleFiscalYearActive,
  onSelectActiveYear,
  onCleanupDemoData,
  onUpdateWorkshop,
  currentLaw,
  salaryItemConfigs,
  initialSettingsTab,
  onSettingsTabChange,
  appVersionInfo,
  upgradeHistory = [],
  autoBackupSettings,
  onUpdateAutoBackupSettings,
  onSelectAutoBackupFolder,
  onRunAutoBackupNow,
  smsSettings,
  smsHistory = [],
  onUpdateSmsSettings,
  onSendTestSms,
  onResendSmsLog,
  onCheckSmsDeliveryStatus,
  employeeGroups = [],
  onAddEmployeeGroup,
  onUpdateEmployeeGroup,
  onDeleteEmployeeGroup,
}) => {
  const [settingsTab, setSettingsTab] = useState<SettingsTabId>(
    initialSettingsTab || 'backup'
  );
  const runtimeVersionInfo = useMemo(
    () => appVersionInfo || getInitialAppRuntimeInfo(),
    [appVersionInfo]
  );

  useEffect(() => {
    if (initialSettingsTab) {
      setSettingsTab(initialSettingsTab);
    }
  }, [initialSettingsTab]);

  const handleSelectSettingsTab = (tab: SettingsTabId) => {
    setSettingsTab(tab);
    onSettingsTabChange?.(tab);
  };

  // وضعیت تب‌های منوی «گزارش و آمار» (تب ۱: گزارش کلی | تب ۲: گزارش فردی پرسنل)
  const [reportSubTab, setReportSubTab] = useState<'general' | 'individual'>('general');

  // فیلترهای تب اول (گزارش کلی)
  const [workshopFilter, setWorkshopFilter] = useState<string>('all');
  const [reportYear, setReportYear] = useState<number>(selectedYear);
  const [reportPeriodMode, setReportPeriodMode] = useState<'all' | 'single' | 'range'>('all');
  const [reportMonth, setReportMonth] = useState<number>(selectedMonth);
  const [reportFromMonth, setReportFromMonth] = useState<number>(1);
  const [reportToMonth, setReportToMonth] = useState<number>(12);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // فیلترهای تب دوم (گزارش فردی پرسنل)
  const [indivEmployeeId, setIndivEmployeeId] = useState<string>(
    dbSnapshot.employees[0]?.id || ''
  );
  const [indivYear, setIndivYear] = useState<number>(selectedYear);
  const [indivPeriodMode, setIndivPeriodMode] = useState<'all' | 'single' | 'range'>('all');
  const [indivMonth, setIndivMonth] = useState<number>(selectedMonth);
  const [indivFromMonth, setIndivFromMonth] = useState<number>(1);
  const [indivToMonth, setIndivToMonth] = useState<number>(12);
  const [selectedMonthlyPayslipDetail, setSelectedMonthlyPayslipDetail] =
    useState<IndividualMonthlyRowData | null>(null);
  const [detailPrintOrientation, setDetailPrintOrientation] =
    useState<PayslipPageOrientation>('portrait');

  useEffect(() => {
    if (
      dbSnapshot.employees.length > 0 &&
      !dbSnapshot.employees.some((e) => e.id === indivEmployeeId)
    ) {
      setIndivEmployeeId(dbSnapshot.employees[0].id);
    }
  }, [dbSnapshot.employees, indivEmployeeId]);

  // فهرست آخرین فایل‌های پشتیبان خودکار ذخیره شده در مخزن داخلی برنامه
  const [vaultBackups, setVaultBackups] = useState<AutoBackupVaultEntry[]>([]);
  useEffect(() => {
    if (mode === 'settings' || mode === 'settings_guide') {
      listAutoBackupVaultEntries().then(setVaultBackups).catch(() => {});
    }
  }, [mode, settingsTab, autoBackupSettings?.lastSuccessAt, autoBackupSettings?.lastAttemptAt]);

  // انتخاب کارگاه در تب «تنظیمات ظاهر فیش حقوقی»
  const [appearanceWorkshopId, setAppearanceWorkshopId] = useState<string>(
    workshops[0]?.id || ''
  );
  const [appearanceError, setAppearanceError] = useState<string | null>(null);

  // وضعیت مودال پاک‌سازی اطلاعات پیش‌فرض
  const [showCleanupModal, setShowCleanupModal] = useState(false);
  const [cleanupConfirmed, setCleanupConfirmed] = useState(false);
  const [cleanupOptions, setCleanupOptions] = useState<DemoCleanupOptions>({
    clearWorkshops: true,
    clearEmployees: true,
    clearContracts: true,
    clearAttendance: true,
    clearLoans: true,
    clearSettlements: true,
    clearPayslips: true,
  });
  const [lastCleanupReport, setLastCleanupReport] = useState<DemoCleanupReport | null>(null);
  const [settingsIntervalInput, setSettingsIntervalInput] = useState<string>(() =>
    String(autoBackupSettings?.intervalMinutes ?? 15)
  );

  useEffect(() => {
    if (autoBackupSettings) {
      setSettingsIntervalInput(String(autoBackupSettings.intervalMinutes));
    }
  }, [autoBackupSettings?.intervalMinutes]);

  // وضعیت فرم افزودن / ویرایش سال مالی
  const [showFiscalModal, setShowFiscalModal] = useState(false);
  const [editingFiscalYear, setEditingFiscalYear] = useState<number | null>(null);
  const [fyForm, setFyForm] = useState<FiscalYearRecord>({
    year: 1406,
    title: 'سال مالی ۱۴۰۶',
    startDate: '1406/01/01',
    endDate: '1406/12/29',
    lawReferenceYear: 1405,
    isActive: true,
    isDefault: false,
    isClosed: false,
    createdAt: new Date().toISOString().slice(0, 10),
  });

  // وضعیت تب «ثبت گروه» پرسنل
  const [newGroupName, setNewGroupName] = useState<string>('');
  const [groupFormError, setGroupFormError] = useState<string | null>(null);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editingGroupName, setEditingGroupName] = useState<string>('');
  const [groupDeleteTarget, setGroupDeleteTarget] = useState<EmployeeGroup | null>(null);
  const [groupDeleteReassignId, setGroupDeleteReassignId] = useState<string>('');

  const demoInventory = useMemo(() => getDemoDataInventory(dbSnapshot), [dbSnapshot]);

  const sortedFiscalYears = useMemo(
    () => [...fiscalYears].sort((a, b) => a.year - b.year),
    [fiscalYears]
  );

  const reportYearOptions = useMemo(() => {
    const years = new Set<number>([
      ...sortedFiscalYears.map((fy) => fy.year),
      ...availableLawYears,
      selectedYear,
      reportYear,
      indivYear,
    ]);
    return Array.from(years).sort((a, b) => a - b);
  }, [sortedFiscalYears, availableLawYears, selectedYear, reportYear, indivYear]);

  const effectiveFromMonth =
    reportPeriodMode === 'all' ? 1 : reportPeriodMode === 'single' ? reportMonth : reportFromMonth;
  const effectiveToMonth =
    reportPeriodMode === 'all' ? 12 : reportPeriodMode === 'single' ? reportMonth : reportToMonth;

  const periodReport = useMemo(
    () =>
      computePeriodReportRows({
        dbSnapshot,
        reportYear,
        fromMonth: effectiveFromMonth,
        toMonth: effectiveToMonth,
        workshopFilter,
        fallbackLaw: currentLaw,
      }),
    [dbSnapshot, reportYear, effectiveFromMonth, effectiveToMonth, workshopFilter, currentLaw]
  );

  // محاسبه دقیق داده‌های تب دوم: «گزارش فردی پرسنل»
  const indivEffectiveFromMonth =
    indivPeriodMode === 'all' ? 1 : indivPeriodMode === 'single' ? indivMonth : indivFromMonth;
  const indivEffectiveToMonth =
    indivPeriodMode === 'all' ? 12 : indivPeriodMode === 'single' ? indivMonth : indivToMonth;

  const individualReportData = useMemo<IndividualPersonnelReportPrintData | null>(() => {
    const targetEmp =
      dbSnapshot.employees.find((e) => e.id === indivEmployeeId) || dbSnapshot.employees[0];
    if (!targetEmp) return null;

    const empWorkshop =
      dbSnapshot.workshops.find((w) => w.id === targetEmp.workshopId) ||
      dbSnapshot.workshops[0];
    const empContract = dbSnapshot.contracts.find((c) => c.id === targetEmp.currentContractId);

    const periodSummary = computePeriodReportRows({
      dbSnapshot,
      reportYear: indivYear,
      fromMonth: indivEffectiveFromMonth,
      toMonth: indivEffectiveToMonth,
      workshopFilter: 'all',
      fallbackLaw: currentLaw,
      employeeIdFilter: targetEmp.id,
    });

    const empRow = periodSummary.rows[0];
    const sourceDetails = empRow ? empRow.monthlyDetails : [];

    const attendanceByMonth = new Map<number, PayrollDatabaseSnapshot['attendanceRecords'][number]>();
    for (const a of dbSnapshot.attendanceRecords) {
      if (a.employeeId === targetEmp.id && a.year === indivYear) {
        attendanceByMonth.set(a.month, a);
      }
    }

    const monthlyRows: IndividualMonthlyRowData[] = sourceDetails.map((detail) => {
      const m = detail.attendance.month;
      const { basePay, allowances, overtimeAndOther } = classifyIndividualReportEarnings(
        detail.earnings,
        detail.payableBaseSalary
      );

      const existingAtt = attendanceByMonth.get(m);
      const isFinalized = Boolean(detail.isFinalized);
      const isPayslipDraft = !isFinalized && existingAtt?.payslipDraftStatus === 'draft';
      const isAttendanceFinal =
        !isFinalized &&
        !isPayslipDraft &&
        (existingAtt?.status === 'final' || Boolean(existingAtt?.isSubmitted));

      const statusLabel = isFinalized
        ? existingAtt ? 'فیش حقوقی ثبت نهایی' : 'فیش نهایی · رکورد کارکرد یافت نشد'
        : isPayslipDraft
        ? 'فیش حقوقی ثبت موقت'
        : isAttendanceFinal
        ? 'کارکرد ثبت نهایی'
        : 'کارکرد ثبت موقت';

      return {
        year: indivYear,
        month: m,
        monthName: getMonthName(m),
        effectivePaidDays: detail.effectivePaidDays,
        basePay,
        allowances,
        overtimeAndOther,
        grossSalary: detail.grossSalary,
        workerInsurance: detail.workerInsurance,
        incomeTax: detail.incomeTax,
        loanAndAdvance: detail.loanDeduction + detail.advanceDeduction,
        totalDeductions: detail.totalDeductions,
        netPayable: detail.netPayable,
        isFinalized,
        hasDraftAttendance: Boolean(existingAtt) && !isFinalized,
        statusLabel,
        payrollResult: detail,
      };
    });

    const totals = {
      basePay: monthlyRows.reduce((s, r) => s + r.basePay, 0),
      allowances: monthlyRows.reduce((s, r) => s + r.allowances, 0),
      overtimeAndOther: monthlyRows.reduce((s, r) => s + r.overtimeAndOther, 0),
      grossSalary: monthlyRows.reduce((s, r) => s + r.grossSalary, 0),
      totalDeductions: monthlyRows.reduce((s, r) => s + r.totalDeductions, 0),
      loanAndAdvance: monthlyRows.reduce((s, r) => s + r.loanAndAdvance, 0),
      netPayable: monthlyRows.reduce((s, r) => s + r.netPayable, 0),
      // مبلغ واقعاً پرداخت‌شده فقط از فیش‌های واقعاً نهایی‌شده (isFinalized === true) استخراج می‌شود
      actualPaidAmount: monthlyRows
        .filter((r) => r.isFinalized)
        .reduce((s, r) => s + r.netPayable, 0),
      finalizedMonthsCount: monthlyRows.filter((r) => r.isFinalized).length,
    };

    const periodLabel =
      indivPeriodMode === 'all'
        ? `همه ماه‌ها — سال ${toPersianDigits(indivYear)}`
        : periodSummary.periodLabel;

    return {
      employeeCode: targetEmp.personnelCode,
      employeeName: targetEmp.fullName,
      jobTitle: targetEmp.jobTitle,
      nationalCode: targetEmp.nationalCode,
      workshopName: empRow?.workshop.name || empWorkshop?.name || '—',
      contractTitle: empRow?.contractTitle || empContract?.title || '—',
      year: indivYear,
      periodLabel,
      totals,
      monthlyRows,
    };
  }, [
    dbSnapshot,
    indivEmployeeId,
    indivYear,
    indivPeriodMode,
    indivEffectiveFromMonth,
    indivEffectiveToMonth,
    currentLaw,
  ]);

  const filteredPayrolls = useMemo(() => {
    if (workshopFilter === 'all') return allPayrolls;
    return allPayrolls.filter((p) => p.workshop.id === workshopFilter);
  }, [allPayrolls, workshopFilter]);

  const selectedAppearanceWorkshop = useMemo(() => {
    return (
      workshops.find((w) => w.id === appearanceWorkshopId) ||
      workshops[0]
    );
  }, [workshops, appearanceWorkshopId]);

  const currentAppearance: WorkshopPayslipAppearance =
    selectedAppearanceWorkshop?.stampAndSignature || DEFAULT_STAMP_APPEARANCE;

  const notify = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 6000);
  };

  const updateWorkshopAppearance = (
    updater: (prev: WorkshopPayslipAppearance) => WorkshopPayslipAppearance,
    noticeText?: string
  ) => {
    if (!selectedAppearanceWorkshop) return;
    const prevAppearance =
      selectedAppearanceWorkshop.stampAndSignature || DEFAULT_STAMP_APPEARANCE;
    const nextAppearance = updater(prevAppearance);
    onUpdateWorkshop({
      ...selectedAppearanceWorkshop,
      stampAndSignature: nextAppearance,
    });
    if (noticeText) {
      notify(noticeText);
    }
  };

  const handleAppearanceImageUpload = async (
    target: 'stamp' | 'signature' | 'combined',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedAppearanceWorkshop) return;
    setAppearanceError(null);
    const res = await validateAndReadImageFile(file);
    if (!res.ok) {
      setAppearanceError(res.error);
      return;
    }

    updateWorkshopAppearance(
      (prev) => {
        if (target === 'stamp') {
          return {
            ...prev,
            showStampAndSignature: true,
            stampImageDataUrl: res.dataUrl,
            stampFileName: res.fileName,
          };
        }
        if (target === 'signature') {
          return {
            ...prev,
            showStampAndSignature: true,
            signatureImageDataUrl: res.dataUrl,
            signatureFileName: res.fileName,
          };
        }
        return {
          ...prev,
          showStampAndSignature: true,
          combinedImageDataUrl: res.dataUrl,
          combinedFileName: res.fileName,
        };
      },
      target === 'stamp'
        ? `تصویر مهر کارگاه «${selectedAppearanceWorkshop.name}» ذخیره شد.`
        : target === 'signature'
        ? `تصویر امضای کارفرما برای «${selectedAppearanceWorkshop.name}» ذخیره شد.`
        : `تصویر ترکیبی مهر و امضا برای «${selectedAppearanceWorkshop.name}» ذخیره شد.`
    );
  };

  const handleExportExcelCsv = () => {
    const headers = [
      'سال مالی',
      'بازه گزارش',
      'تعداد ماه',
      'کد پرسنلی',
      'نام و نام خانوادگی',
      'کارگاه محل اشتغال',
      'قرارداد کاری',
      'کد ملی',
      'شماره بیمه',
      'کارکرد مؤثر (روز)',
      'میانگین ضریب نهایی',
      'حقوق ناخالص (تومان)',
      'مشمول بیمه',
      'بیمه سهم کارگر (۷٪)',
      'بیمه سهم کارفرما (۲۰٪)',
      'بیمه بیکاری (۳٪)',
      'مالیات حقوق',
      'کسر قسط وام (تومان)',
      'کسر مساعده (تومان)',
      'جمع کسورات',
      'خالص پرداختی (تومان)',
      'وضعیت فیش در دوره',
    ];

    const rows = periodReport.rows.map((r) => {
      const statusText =
        r.monthsCount === 1
          ? r.finalizedMonthsCount === 1
            ? 'نهایی'
            : r.draftMonthsCount === 1
            ? 'ثبت موقت'
            : 'پیش‌نویس'
          : `${r.finalizedMonthsCount} از ${r.monthsCount} نهایی`;

      return [
        periodReport.year,
        periodReport.periodLabel,
        r.monthsCount,
        r.employee.personnelCode,
        r.employee.fullName,
        r.workshop.name,
        r.contractTitle,
        r.employee.nationalCode,
        r.employee.insuranceNumber,
        r.totalEffectivePaidDays,
        Number(r.averageFinalCoefficient.toFixed(4)),
        r.grossSalary,
        r.insurableSalary,
        r.workerInsurance,
        r.employerInsurance,
        r.unemploymentInsurance,
        r.incomeTax,
        r.loanDeduction,
        r.advanceDeduction,
        r.totalDeductions,
        r.netPayable,
        statusText,
      ];
    });

    const csvContent =
      '\uFEFF' +
      [headers.join(','), ...rows.map((r) => r.map((c) => `"${c}"`).join(','))].join('\n');

    const defaultFileName = `Payroll-Report-${periodReport.year}-${periodReport.fromMonth}-${periodReport.toMonth}.csv`;
    downloadDataFileCrossPlatform({
      content: csvContent,
      defaultFileName,
      format: 'csv',
      mimeType: 'text/csv;charset=utf-8;',
    })
      .then((res) => {
        if (res.status === 'saved') {
          notify(
            res.savedPath
              ? `فایل اکسل گزارش حقوق با موفقیت در «${res.savedPath}» ذخیره شد.`
              : `فایل اکسل گزارش حقوق (${res.fileName}) با موفقیت دانلود شد.`
          );
        }
      })
      .catch(() => {
        notify('خطا در ذخیره فایل اکسل گزارش حقوق.');
      });
  };

  const handleExportBackupFile = () => {
    const jsonStr = JSON.stringify(dbSnapshot, null, 2);
    const defaultFileName = `NasimPayroll-Backup-${selectedYear}-${selectedMonth}.json`;
    downloadDataFileCrossPlatform({
      content: jsonStr,
      defaultFileName,
      format: 'json',
      mimeType: 'application/json;charset=utf-8',
    })
      .then((res) => {
        if (res.status === 'saved') {
          notify(
            res.savedPath
              ? `فایل پشتیبان استاندارد با موفقیت در «${res.savedPath}» ذخیره شد.`
              : `فایل پشتیبان استاندارد (${res.fileName}) با موفقیت دانلود شد.`
          );
        }
      })
      .catch(() => {
        notify('خطا در ذخیره فایل پشتیبان در حافظه دستگاه.');
      });
  };

  const confirmRestore = (snapshot: PayrollDatabaseSnapshot) => window.confirm(
    'بازیابی این نسخه جایگزین اطلاعات فعلی همه کارگاه‌ها می‌شود. پیش از ادامه از اطلاعات فعلی پشتیبان بگیرید.\n' +
    'تعداد پرسنل نسخه انتخابی: ' + toPersianDigits(snapshot.employees.length) +
    '، فیش قطعی: ' + toPersianDigits(snapshot.finalizedPayslips?.length ?? 0) + ' — ادامه می‌دهید؟'
  );

  const handleImportBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result));
        if (parsed && typeof parsed === 'object' && Array.isArray(parsed.employees) && Array.isArray(parsed.workshops)) {
          if (!confirmRestore(parsed)) return;
          onRestoreSnapshot(parsed as PayrollDatabaseSnapshot);
          notify('اطلاعات پشتیبان بارگذاری شد.');
        } else {
          notify('خطا: ساختار فایل انتخاب‌شده با فرمت استاندارد پشتیبان سامانه نسیم مطابقت ندارد (لیست پرسنل یا کارگاه یافت نشد).');
        }
      } catch {
        notify('خطا: فرمت فایل پشتیبان معتبر نیست و قابل خواندن نمی‌باشد.');
      }
    };
    reader.onerror = () => {
      notify('خطا در خواندن فایل پشتیبان از حافظه دستگاه.');
    };
    reader.readAsText(file);
  };

  const handleExecuteDemoCleanup = () => {
    if (!cleanupConfirmed) return;
    const report = onCleanupDemoData(cleanupOptions);
    setLastCleanupReport(report);
    setShowCleanupModal(false);
    setCleanupConfirmed(false);
    const totalRemoved =
      report.removedWorkshops +
      report.removedEmployees +
      report.removedContracts +
      report.removedAttendance +
      report.removedLoans +
      report.removedSettlements +
      report.removedPayslips;
    notify(
      `پاک‌سازی داده‌های پیش‌فرض با موفقیت انجام شد (${toPersianDigits(totalRemoved)} رکورد نمونه حذف شد و کلیه داده‌های واقعی کاربر بدون تغییر حفظ گردیدند).`
    );
  };

  const openAddFiscalYearModal = () => {
    const maxYear = Math.max(1405, ...fiscalYears.map((f) => f.year));
    const nextYear = maxYear + 1;
    setEditingFiscalYear(null);
    setFyForm({
      year: nextYear,
      title: `سال مالی ${toPersianDigits(nextYear)}`,
      startDate: `${nextYear}/01/01`,
      endDate: `${nextYear}/12/${String(getJalaliMonthLength(nextYear, 12)).padStart(2, '0')}`,
      lawReferenceYear: availableLawYears[availableLawYears.length - 1] || 1405,
      isActive: true,
      isDefault: false,
      isClosed: false,
      createdAt: `${nextYear}/01/01`,
    });
    setShowFiscalModal(true);
  };

  const openEditFiscalYearModal = (fy: FiscalYearRecord) => {
    setEditingFiscalYear(fy.year);
    setFyForm({ ...fy });
    setShowFiscalModal(true);
  };

  const handleSubmitFiscalYear = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fyForm.year || fyForm.year < 1390 || fyForm.year > 1450) {
      notify('لطفاً شماره سال مالی معتبر (مثلاً ۱۴۰۶) وارد نمایید.');
      return;
    }
    onSaveFiscalYear({
      ...fyForm,
      title: fyForm.title.trim() || `سال مالی ${toPersianDigits(fyForm.year)}`,
    });
    setShowFiscalModal(false);
    notify(
      editingFiscalYear
        ? `تنظیمات سال مالی ${toPersianDigits(fyForm.year)} به‌روزرسانی شد.`
        : `سال مالی جدید ${toPersianDigits(fyForm.year)} بدون تغییر در سال‌های قبلی اضافه شد و اکنون در تمام بخش‌های سامانه قابل انتخاب است.`
    );
  };

  const totalGross = periodReport.totals.grossSalary;
  const totalWorkerIns = periodReport.totals.workerInsurance;
  const totalEmployerIns = periodReport.totals.employerAndUnemploymentIns;
  const totalTax = periodReport.totals.incomeTax;
  const totalLoansAndAdvances = periodReport.totals.loansAndAdvances;
  const totalDeductionsSum = periodReport.totals.totalDeductions;
  const totalNet = periodReport.totals.netPayable;

  // حفظ سازگاری با مقدار قبلی در صورت استفاده
  void filteredPayrolls;

  const selectableLawYears = useMemo(() => {
    const s = new Set<number>([...availableLawYears, fyForm.year]);
    return Array.from(s).sort((a, b) => a - b);
  }, [availableLawYears, fyForm.year]);

  const handlePrintReport = () => {
    if (periodReport.rows.length === 0) return;
    const selectedWs = workshops.find((w) => w.id === workshopFilter);
    const workshopLabel =
      workshopFilter === 'all' || !selectedWs ? 'همه کارگاه‌ها' : selectedWs.name;
    void printPayrollPeriodReport({
      periodReport,
      workshopLabel,
    });
  };

  const handleExportIndividualExcelCsv = () => {
    if (!individualReportData) return;
    const headers = [
      'کد پرسنلی',
      'نام و نام خانوادگی',
      'کارگاه',
      'سمت شغلی',
      'سال مالی',
      'بازه انتخابی',
      'ماه',
      'کارکرد مؤثر (روز)',
      'حقوق پایه (تومان)',
      'مزایا (تومان)',
      'اضافه‌کاری و سایر پرداختی‌ها (تومان)',
      'حقوق و مزایا ناخالص (تومان)',
      'بیمه سهم کارگر (تومان)',
      'مالیات حقوق (تومان)',
      'مساعده و وام (تومان)',
      'جمع کسورات (تومان)',
      'خالص پرداختی (تومان)',
      'وضعیت ثبت فیش',
    ];

    const rows = individualReportData.monthlyRows.map((r) => [
      individualReportData.employeeCode,
      individualReportData.employeeName,
      individualReportData.workshopName,
      individualReportData.jobTitle,
      individualReportData.year,
      individualReportData.periodLabel,
      r.monthName,
      r.effectivePaidDays,
      r.basePay,
      r.allowances,
      r.overtimeAndOther,
      r.grossSalary,
      r.workerInsurance,
      r.incomeTax,
      r.loanAndAdvance,
      r.totalDeductions,
      r.netPayable,
      r.statusLabel,
    ]);

    const csvContent =
      '\uFEFF' +
      [headers.join(','), ...rows.map((r) => r.map((c) => `"${c}"`).join(','))].join('\n');

    const safeName = individualReportData.employeeName.replace(/\s+/g, '-');
    const defaultFileName = `Individual-Report-${individualReportData.employeeCode}-${safeName}-${individualReportData.year}.csv`;
    downloadDataFileCrossPlatform({
      content: csvContent,
      defaultFileName,
      format: 'csv',
      mimeType: 'text/csv;charset=utf-8;',
    })
      .then((res) => {
        if (res.status === 'saved') {
          notify(`فایل اکسل گزارش فردی «${individualReportData.employeeName}» با موفقیت ذخیره شد.`);
        }
      })
      .catch(() => {
        notify('خطا در ذخیره فایل اکسل گزارش فردی.');
      });
  };

  const handleExportIndividualPdf = () => {
    if (!individualReportData) return;
    downloadIndividualPersonnelReportPdf(individualReportData)
      .then((res) => {
        if (res.status === 'saved') {
          notify(`فایل PDF گزارش فردی «${individualReportData.employeeName}» با موفقیت ذخیره شد.`);
        }
      })
      .catch(() => {
        notify('خطا در تولید فایل PDF گزارش فردی.');
      });
  };

  const handlePrintIndividualReport = () => {
    if (!individualReportData) return;
    void printIndividualPersonnelReport(individualReportData);
  };

  // حالت ۱: منوی مستقل «گزارش و آمار» (با دو تب: ۱. گزارش کلی | ۲. گزارش فردی پرسنل)
  if (mode === 'reports') {
    const isMultiMonth = periodReport.months.length > 1;
    const generalDropdownValue =
      reportPeriodMode === 'all'
        ? 'all'
        : reportPeriodMode === 'single'
        ? String(reportMonth)
        : 'range';
    const indivDropdownValue =
      indivPeriodMode === 'all'
        ? 'all'
        : indivPeriodMode === 'single'
        ? String(indivMonth)
        : 'range';

    return (
      <div id="printable-report-area" className="space-y-4">
        <div className="bg-gradient-to-l from-[#12335D] to-[#1D4E89] dark:from-[#0F294A] dark:to-[#183C6E] text-white rounded-2xl border border-[#1E4F8A]/40 shadow-sm px-4 py-3 space-y-3">
          {/* سطر اول: عنوان کادر بالای صفحه (صرفاً «گزارش کلی» یا «گزارش فردی پرسنل») + انتخاب تب + دکمه‌های خروجی */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 text-sky-200 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-4 h-4" />
              </div>
              <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
                {reportSubTab === 'general' ? 'گزارش کلی' : 'گزارش فردی پرسنل'}
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-between sm:justify-end no-print">
              {/* سوئیچر تب اول و دوم گزارش و آمار */}
              <div className="grid grid-cols-2 p-1 bg-white/10 rounded-xl border border-white/15 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setReportSubTab('general')}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                    reportSubTab === 'general'
                      ? 'bg-white text-[#12335D] shadow-xs'
                      : 'text-white/90 hover:bg-white/15'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                  <span>گزارش کلی</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReportSubTab('individual')}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap ${
                    reportSubTab === 'individual'
                      ? 'bg-white text-[#12335D] shadow-xs'
                      : 'text-white/90 hover:bg-white/15'
                  }`}
                >
                  <User className="w-3.5 h-3.5 shrink-0" />
                  <span>گزارش فردی پرسنل</span>
                </button>
              </div>

              {reportSubTab === 'general' ? (
                <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={handleExportExcelCsv}
                    disabled={periodReport.rows.length === 0}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white border border-emerald-400/30 text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-4 h-4 shrink-0" />
                    <span>خروجی Excel (CSV)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintReport}
                    disabled={periodReport.rows.length === 0}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-50 text-white border border-white/25 text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    <Printer className="w-4 h-4 shrink-0" />
                    <span>چاپ گزارش</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-3 sm:flex items-center gap-1.5 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={handleExportIndividualExcelCsv}
                    disabled={!individualReportData || individualReportData.monthlyRows.length === 0}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white border border-emerald-400/30 text-[11px] sm:text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                    <span>خروجی Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportIndividualPdf}
                    disabled={!individualReportData || individualReportData.monthlyRows.length === 0}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-white border border-sky-400/30 text-[11px] sm:text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    <FileText className="w-3.5 h-3.5 shrink-0" />
                    <span>خروجی PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintIndividualReport}
                    disabled={!individualReportData || individualReportData.monthlyRows.length === 0}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl bg-white/15 hover:bg-white/25 disabled:opacity-50 text-white border border-white/25 text-[11px] sm:text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5 shrink-0" />
                    <span>چاپ گزارش</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* نوار فیلترهای تب اول: گزارش کلی */}
          {reportSubTab === 'general' && (
            <div className="grid grid-cols-2 lg:flex lg:flex-wrap items-end gap-2 sm:gap-2.5 pt-2.5 border-t border-white/15">
              <div className="min-w-0 lg:min-w-[180px]">
                <label className="block text-[10px] font-bold text-sky-100 mb-1">کارگاه</label>
                <select
                  value={workshopFilter}
                  onChange={(e) => setWorkshopFilter(e.target.value)}
                  className="w-full px-2.5 h-9 rounded-xl border border-white/25 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-bold"
                >
                  <option value="all">همه کارگاه‌ها ({toPersianDigits(workshops.length)})</option>
                  {workshops.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0 lg:min-w-[115px]">
                <label className="block text-[10px] font-bold text-sky-100 mb-1">
                  سال مالی گزارش
                </label>
                <select
                  value={reportYear}
                  onChange={(e) => setReportYear(Number(e.target.value))}
                  className="w-full px-2.5 h-9 rounded-xl border border-white/25 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-bold"
                >
                  {reportYearOptions.map((yr) => (
                    <option key={yr} value={yr}>
                      سال {toPersianDigits(yr)}
                    </option>
                  ))}
                </select>
              </div>

              {/* منوی کشویی انتخاب دوره (همه ماه‌ها + فروردین تا اسفند) */}
              <div className="min-w-0 lg:min-w-[155px]">
                <label className="block text-[10px] font-bold text-sky-100 mb-1">
                  انتخاب دوره
                </label>
                <select
                  value={generalDropdownValue}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === 'all') {
                      setReportPeriodMode('all');
                    } else if (val !== 'range') {
                      setReportPeriodMode('single');
                      setReportMonth(Number(val));
                    }
                  }}
                  className="w-full px-2.5 h-9 rounded-xl border border-white/25 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-bold"
                >
                  {reportPeriodMode === 'range' && (
                    <option value="range" disabled>
                      بازه چندماهه
                    </option>
                  )}
                  <option value="all">همه ماه‌ها</option>
                  {PERSIAN_MONTHS.map((m) => (
                    <option key={m.id} value={String(m.id)}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* دکمه مستقل «بازه چندماهه» */}
              <div className="min-w-0 lg:w-auto">
                <label className="block text-[10px] font-bold text-sky-100 mb-1">
                  بازه دلخواه
                </label>
                <button
                  type="button"
                  onClick={() => setReportPeriodMode('range')}
                  className={`w-full lg:w-auto px-3.5 h-9 rounded-xl border text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center justify-center gap-1.5 ${
                    reportPeriodMode === 'range'
                      ? 'bg-white text-[#12335D] border-white shadow-xs'
                      : 'bg-white/15 hover:bg-white/25 text-white border-white/25'
                  }`}
                >
                  <CalendarRange className="w-3.5 h-3.5 shrink-0" />
                  <span>بازه چندماهه</span>
                </button>
              </div>

              {reportPeriodMode === 'range' && (
                <>
                  <div className="min-w-0 lg:min-w-[130px]">
                    <label className="block text-[10px] font-bold text-sky-100 mb-1">از ماه</label>
                    <select
                      value={reportFromMonth}
                      onChange={(e) => {
                        const nextFrom = Number(e.target.value);
                        setReportFromMonth(nextFrom);
                        if (nextFrom > reportToMonth) {
                          setReportToMonth(nextFrom);
                        }
                      }}
                      className="w-full px-2.5 h-9 rounded-xl border border-white/25 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-bold"
                    >
                      {PERSIAN_MONTHS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="min-w-0 lg:min-w-[130px]">
                    <label className="block text-[10px] font-bold text-sky-100 mb-1">تا ماه</label>
                    <select
                      value={reportToMonth}
                      onChange={(e) => {
                        const nextTo = Number(e.target.value);
                        setReportToMonth(nextTo);
                        if (nextTo < reportFromMonth) {
                          setReportFromMonth(nextTo);
                        }
                      }}
                      className="w-full px-2.5 h-9 rounded-xl border border-white/25 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-bold"
                    >
                      {PERSIAN_MONTHS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
            </div>
          )}

          {/* نوار فیلترهای تب دوم: گزارش فردی پرسنل */}
          {reportSubTab === 'individual' && (
            <div className="grid grid-cols-2 lg:flex lg:flex-wrap items-end gap-2 sm:gap-2.5 pt-2.5 border-t border-white/15">
              <div className="col-span-2 sm:col-span-1 lg:min-w-[240px]">
                <label className="block text-[10px] font-bold text-sky-100 mb-1">
                  انتخاب پرسنل
                </label>
                <select
                  value={indivEmployeeId}
                  onChange={(e) => {
                    setIndivEmployeeId(e.target.value);
                    setSelectedMonthlyPayslipDetail(null);
                  }}
                  className="w-full px-2.5 h-9 rounded-xl border border-white/25 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-bold"
                >
                  {dbSnapshot.employees.map((emp) => {
                    const ws = workshops.find((w) => w.id === emp.workshopId);
                    return (
                      <option key={emp.id} value={emp.id}>
                        کد {toPersianDigits(emp.personnelCode)} — {emp.fullName} (
                        {ws?.name || 'بدون کارگاه'})
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="min-w-0 lg:min-w-[115px]">
                <label className="block text-[10px] font-bold text-sky-100 mb-1">
                  انتخاب سال مالی
                </label>
                <select
                  value={indivYear}
                  onChange={(e) => {
                    setIndivYear(Number(e.target.value));
                    setSelectedMonthlyPayslipDetail(null);
                  }}
                  className="w-full px-2.5 h-9 rounded-xl border border-white/25 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-bold"
                >
                  {reportYearOptions.map((yr) => (
                    <option key={yr} value={yr}>
                      سال {toPersianDigits(yr)}
                    </option>
                  ))}
                </select>
              </div>

              {/* منوی کشویی انتخاب دوره (همه ماه‌ها + فروردین تا اسفند) */}
              <div className="min-w-0 lg:min-w-[155px]">
                <label className="block text-[10px] font-bold text-sky-100 mb-1">
                  انتخاب دوره
                </label>
                <select
                  value={indivDropdownValue}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSelectedMonthlyPayslipDetail(null);
                    if (val === 'all') {
                      setIndivPeriodMode('all');
                    } else if (val !== 'range') {
                      setIndivPeriodMode('single');
                      setIndivMonth(Number(val));
                    }
                  }}
                  className="w-full px-2.5 h-9 rounded-xl border border-white/25 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-bold"
                >
                  {indivPeriodMode === 'range' && (
                    <option value="range" disabled>
                      بازه چندماهه
                    </option>
                  )}
                  <option value="all">همه ماه‌ها</option>
                  {PERSIAN_MONTHS.map((m) => (
                    <option key={m.id} value={String(m.id)}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* دکمه مستقل «بازه چندماهه» */}
              <div className="min-w-0 lg:w-auto">
                <label className="block text-[10px] font-bold text-sky-100 mb-1">
                  بازه دلخواه
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setIndivPeriodMode('range');
                    setSelectedMonthlyPayslipDetail(null);
                  }}
                  className={`w-full lg:w-auto px-3.5 h-9 rounded-xl border text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center justify-center gap-1.5 ${
                    indivPeriodMode === 'range'
                      ? 'bg-white text-[#12335D] border-white shadow-xs'
                      : 'bg-white/15 hover:bg-white/25 text-white border-white/25'
                  }`}
                >
                  <CalendarRange className="w-3.5 h-3.5 shrink-0" />
                  <span>بازه چندماهه</span>
                </button>
              </div>

              {indivPeriodMode === 'range' && (
                <>
                  <div className="min-w-0 lg:min-w-[130px]">
                    <label className="block text-[10px] font-bold text-sky-100 mb-1">از ماه</label>
                    <select
                      value={indivFromMonth}
                      onChange={(e) => {
                        const nextFrom = Number(e.target.value);
                        setIndivFromMonth(nextFrom);
                        if (nextFrom > indivToMonth) {
                          setIndivToMonth(nextFrom);
                        }
                        setSelectedMonthlyPayslipDetail(null);
                      }}
                      className="w-full px-2.5 h-9 rounded-xl border border-white/25 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-bold"
                    >
                      {PERSIAN_MONTHS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="min-w-0 lg:min-w-[130px]">
                    <label className="block text-[10px] font-bold text-sky-100 mb-1">تا ماه</label>
                    <select
                      value={indivToMonth}
                      onChange={(e) => {
                        const nextTo = Number(e.target.value);
                        setIndivToMonth(nextTo);
                        if (nextTo < indivFromMonth) {
                          setIndivFromMonth(nextTo);
                        }
                        setSelectedMonthlyPayslipDetail(null);
                      }}
                      className="w-full px-2.5 h-9 rounded-xl border border-white/25 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-bold"
                    >
                      {PERSIAN_MONTHS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        {statusMsg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2 no-print">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {/* محتوای تب اول: گزارش کلی */}
        {reportSubTab === 'general' && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3 text-xs">
              <div className="p-3 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500">جمع ناخالص حقوق</div>
                <div className="text-sm sm:text-base font-extrabold tabular-nums text-slate-900 dark:text-white mt-1">
                  {formatToman(totalGross)} ت
                </div>
              </div>
              <div className="p-3 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500">بیمه سهم کارگر (۷٪)</div>
                <div className="text-sm sm:text-base font-extrabold tabular-nums text-rose-600 mt-1">
                  {formatToman(totalWorkerIns)} ت
                </div>
              </div>
              <div className="p-3 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500">بیمه کارفرما + بیکاری</div>
                <div className="text-sm sm:text-base font-extrabold tabular-nums text-[#163B6D] dark:text-sky-300 mt-1">
                  {formatToman(totalEmployerIns)} ت
                </div>
              </div>
              <div className="p-3 sm:p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                <div className="text-[11px] text-slate-500">جمع مالیات حقوق</div>
                <div className="text-sm sm:text-base font-extrabold tabular-nums text-rose-600 mt-1">
                  {formatToman(totalTax)} ت
                </div>
              </div>
              <div className="p-3 sm:p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 col-span-2 lg:col-span-1">
                <div className="text-[11px] text-emerald-800 dark:text-emerald-300">
                  جمع خالص پرداختی
                </div>
                <div className="text-sm sm:text-base font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300 mt-1">
                  {formatToman(totalNet)} ت
                </div>
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
              {periodReport.rows.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 space-y-2">
                  <div className="font-bold text-slate-700 dark:text-slate-300">
                    {reportPeriodMode === 'single'
                      ? 'برای این ماه سابقه‌ای ثبت نشده است.'
                      : 'در دوره انتخاب‌شده هیچ سابقه کارکرد یا فیش حقوقی معتبری ثبت نشده است.'}
                  </div>
                  <p>
                    فقط ماه‌هایی که دارای کارکرد (ثبت موقت / نهایی) یا فیش حقوقی (ثبت موقت / نهایی) هستند در گزارش محاسبه و نمایش داده می‌شوند.
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                        <th className="py-3 px-3 text-right">نام پرسنل و کارگاه</th>
                        <th className="py-3 px-3 text-center">
                          {isMultiMonth ? 'جمع کارکرد ثبت‌شده' : 'کارکرد و ضرایب'}
                        </th>
                        <th className="py-3 px-3 text-center">حقوق ناخالص</th>
                        <th className="py-3 px-3 text-center">بیمه کارگر (۷٪)</th>
                        <th className="py-3 px-3 text-center">بیمه کارفرما + بیکاری</th>
                        <th className="py-3 px-3 text-center">مالیات</th>
                        <th className="py-3 px-3 text-center">وام و مساعده</th>
                        <th className="py-3 px-3 text-center">جمع کسورات</th>
                        <th className="py-3 px-3 text-center">خالص پرداختی</th>
                        <th className="py-3 px-3 text-center">وضعیت</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {periodReport.rows.map((r) => {
                        const facilityTotal = r.loanDeduction + r.advanceDeduction;
                        return (
                          <tr
                            key={r.employee.id}
                            className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                          >
                            <td className="py-3 px-3">
                              <div className="font-bold text-slate-900 dark:text-white">
                                {r.employee.fullName}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {r.workshop.name} · {r.contractCode}
                              </div>
                            </td>
                            <td className="py-3 px-3 text-center tabular-nums">
                              <div className="font-semibold">
                                {toPersianDigits(r.totalEffectivePaidDays)} روز
                                {isMultiMonth
                                  ? ` (${toPersianDigits(r.monthsCount)} ماه ثبت‌شده)`
                                  : ` (${toPersianDigits(r.totalActualWorkHours)} ساعت)`}
                              </div>
                              <div className="text-[10px] text-slate-500">
                                {isMultiMonth ? 'میانگین ضریب:' : 'ضریب نهایی:'}{' '}
                                {toPersianDigits((r.averageFinalCoefficient * 100).toFixed(1))}٪
                              </div>
                            </td>
                            <td className="py-3 px-3 text-center tabular-nums font-bold">
                              {formatToman(r.grossSalary)}
                            </td>
                            <td className="py-3 px-3 text-center tabular-nums text-rose-600 font-semibold">
                              {formatToman(r.workerInsurance)}
                            </td>
                            <td className="py-3 px-3 text-center tabular-nums text-slate-600 dark:text-slate-400">
                              {formatToman(r.employerInsurance + r.unemploymentInsurance)}
                            </td>
                            <td className="py-3 px-3 text-center tabular-nums text-rose-600 font-semibold">
                              {formatToman(r.incomeTax)}
                            </td>
                            <td className="py-3 px-3 text-center tabular-nums text-rose-600 font-semibold">
                              <div>{facilityTotal > 0 ? formatToman(facilityTotal) : '۰'}</div>
                              {r.loanDeduction > 0 && r.advanceDeduction > 0 && (
                                <div className="text-[10px] text-slate-500 font-normal">
                                  وام: {formatToman(r.loanDeduction)} · مساعده:{' '}
                                  {formatToman(r.advanceDeduction)}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 text-center tabular-nums text-rose-700 font-bold">
                              {formatToman(r.totalDeductions)}
                            </td>
                            <td className="py-3 px-3 text-center tabular-nums font-extrabold text-emerald-700 dark:text-emerald-400">
                              {formatToman(r.netPayable)}
                            </td>
                            <td className="py-3 px-3 text-center whitespace-nowrap">
                              {r.monthsCount > 1 ? (
                                <span
                                  className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                                    r.finalizedMonthsCount === r.monthsCount
                                      ? 'text-emerald-700 dark:text-emerald-400'
                                      : r.finalizedMonthsCount > 0
                                      ? 'text-sky-700 dark:text-sky-400'
                                      : 'text-amber-700 dark:text-amber-400'
                                  }`}
                                >
                                  {r.finalizedMonthsCount === r.monthsCount && (
                                    <Lock className="w-3 h-3" />
                                  )}
                                  {toPersianDigits(r.finalizedMonthsCount)} از{' '}
                                  {toPersianDigits(r.monthsCount)} نهایی
                                </span>
                              ) : r.finalizedMonthsCount === 1 ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                                  <Lock className="w-3 h-3" /> ثبت نهایی
                                </span>
                              ) : (
                                <span className="text-[11px] font-bold text-sky-700 dark:text-sky-400">
                                  ثبت موقت
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      <tr className="bg-slate-100 dark:bg-slate-800 font-extrabold text-slate-900 dark:text-white border-t-2 border-slate-300">
                        <td className="py-3 px-3">جمع کل در بازه انتخاب‌شده</td>
                        <td className="py-3 px-3 text-center tabular-nums">
                          {toPersianDigits(periodReport.rows.length)} نفر
                        </td>
                        <td className="py-3 px-3 text-center tabular-nums">
                          {formatToman(totalGross)}
                        </td>
                        <td className="py-3 px-3 text-center tabular-nums text-rose-600">
                          {formatToman(totalWorkerIns)}
                        </td>
                        <td className="py-3 px-3 text-center tabular-nums">
                          {formatToman(totalEmployerIns)}
                        </td>
                        <td className="py-3 px-3 text-center tabular-nums text-rose-600">
                          {formatToman(totalTax)}
                        </td>
                        <td className="py-3 px-3 text-center tabular-nums text-rose-600">
                          {formatToman(totalLoansAndAdvances)}
                        </td>
                        <td className="py-3 px-3 text-center tabular-nums">
                          {formatToman(totalDeductionsSum)}
                        </td>
                        <td className="py-3 px-3 text-center tabular-nums text-emerald-700 dark:text-emerald-400">
                          {formatToman(totalNet)}
                        </td>
                        <td className="py-3 px-3 text-center">—</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}

        {/* محتوای تب دوم: گزارش فردی پرسنل */}
        {reportSubTab === 'individual' && (
          <div className="space-y-4">
            {!individualReportData ? (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center text-xs text-slate-500">
                هیچ کارمندی در پایگاه داده یافت نشد. ابتدا در بخش «پرسنل» کارمند تعریف نمایید.
              </div>
            ) : (
              <>
                {/* کادر مشخصات فردی در بالای گزارش فردی */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-3 sm:gap-5">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-extrabold tabular-nums">
                        کد پرسنلی: {toPersianDigits(individualReportData.employeeCode)}
                      </span>
                      <span className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                        {individualReportData.employeeName}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-semibold">
                      <Building2 className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>کارگاه:</span>
                      <strong className="text-slate-900 dark:text-white">
                        {individualReportData.workshopName}
                      </strong>
                    </div>
                    <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-semibold">
                      <Briefcase className="w-4 h-4 text-slate-400 shrink-0" />
                      <span>سمت شغلی:</span>
                      <strong className="text-slate-900 dark:text-white">
                        {individualReportData.jobTitle}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* کارت‌های خلاصه مالی برای پرسنل انتخاب‌شده در بازه انتخابی */}
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5 text-xs">
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500">حقوق پایه</div>
                    <div className="text-sm font-extrabold tabular-nums text-slate-900 dark:text-white mt-1">
                      {formatToman(individualReportData.totals.basePay)} ت
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500">مزایا</div>
                    <div className="text-sm font-extrabold tabular-nums text-slate-900 dark:text-white mt-1">
                      {formatToman(individualReportData.totals.allowances)} ت
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500">اضافه‌کاری و سایر پرداختی‌ها</div>
                    <div className="text-sm font-extrabold tabular-nums text-slate-900 dark:text-white mt-1">
                      {formatToman(individualReportData.totals.overtimeAndOther)} ت
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500">جمع کسورات</div>
                    <div className="text-sm font-extrabold tabular-nums text-rose-600 mt-1">
                      {formatToman(individualReportData.totals.totalDeductions)} ت
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                    <div className="text-[11px] text-slate-500">مساعده و وام</div>
                    <div className="text-sm font-extrabold tabular-nums text-rose-600 mt-1">
                      {formatToman(individualReportData.totals.loanAndAdvance)} ت
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
                    <div className="text-[11px] text-emerald-800 dark:text-emerald-300 font-bold">
                      خالص قابل پرداخت
                    </div>
                    <div className="text-sm font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300 mt-1">
                      {formatToman(individualReportData.totals.netPayable)} ت
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 col-span-2 sm:col-span-2 lg:col-span-1">
                    <div className="text-[11px] text-[#163B6D] dark:text-sky-300 font-bold">
                      مبلغ واقعاً پرداخت‌شده
                    </div>
                    {individualReportData.totals.finalizedMonthsCount > 0 ? (
                      <>
                        <div className="text-sm font-extrabold tabular-nums text-[#163B6D] dark:text-sky-200 mt-1">
                          {formatToman(individualReportData.totals.actualPaidAmount)} ت
                        </div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          از {toPersianDigits(individualReportData.totals.finalizedMonthsCount)} فیش ثبت نهایی‌شده
                        </div>
                      </>
                    ) : (
                      <div className="text-[11px] font-extrabold text-amber-700 dark:text-amber-300 mt-1">
                        ثبت نشده (فاقد فیش نهایی)
                      </div>
                    )}
                  </div>
                </div>

                {/* جدول عملکرد حقوق ماه به ماه */}
                <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                      جدول عملکرد حقوق ماه به ماه - {individualReportData.employeeName}
                    </h3>
                  </div>

                  {individualReportData.monthlyRows.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-500 space-y-1.5 border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                      <div className="font-bold text-slate-700 dark:text-slate-300">
                        {indivPeriodMode === 'single'
                          ? 'برای این ماه سابقه‌ای ثبت نشده است'
                          : 'در بازه انتخاب‌شده هیچ سابقه کارکرد یا فیش حقوقی برای این پرسنل ثبت نشده است'}
                      </div>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[780px] text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                            <th className="py-3 px-2.5 text-center w-16">سال</th>
                            <th className="py-3 px-2.5 text-center w-24">ماه</th>
                            <th className="py-3 px-2.5 text-center">کارکرد ماه</th>
                            <th className="py-3 px-2.5 text-center">حقوق پایه</th>
                            <th className="py-3 px-2.5 text-center">مزایا و اضافه‌کاری</th>
                            <th className="py-3 px-2.5 text-center">حقوق و مزایا (ناخالص)</th>
                            <th className="py-3 px-2.5 text-center">کسورات</th>
                            <th className="py-3 px-2.5 text-center">خالص پرداختی</th>
                            <th className="py-3 px-2.5 text-center">وضعیت</th>
                            <th className="py-3 px-2.5 text-center w-24">جزئیات</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {individualReportData.monthlyRows.map((row) => {
                            const isSelected = selectedMonthlyPayslipDetail?.month === row.month;
                            return (
                              <tr
                                key={`${row.year}-${row.month}`}
                                onClick={() => setSelectedMonthlyPayslipDetail(row)}
                                className={`cursor-pointer transition-colors ${
                                  isSelected
                                    ? 'bg-blue-50/70 dark:bg-blue-950/40'
                                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                                }`}
                              >
                                <td className="py-3 px-2.5 text-center tabular-nums font-bold text-slate-700 dark:text-slate-300 w-16 whitespace-nowrap">
                                  {toPersianDigits(row.year)}
                                </td>
                                <td className="py-3 px-2.5 text-center font-extrabold text-slate-900 dark:text-white w-24 whitespace-nowrap">
                                  {row.monthName}
                                </td>
                                <td className="py-3 px-2.5 text-center tabular-nums font-semibold whitespace-nowrap">
                                  {toPersianDigits(row.effectivePaidDays)} روز
                                </td>
                                <td className="py-3 px-2.5 text-center tabular-nums">
                                  {formatToman(row.basePay)}
                                </td>
                                <td className="py-3 px-2.5 text-center tabular-nums">
                                  {formatToman(row.allowances + row.overtimeAndOther)}
                                </td>
                                <td className="py-3 px-2.5 text-center tabular-nums font-bold text-slate-900 dark:text-white">
                                  {formatToman(row.grossSalary)}
                                </td>
                                <td className="py-3 px-2.5 text-center tabular-nums text-rose-600 font-semibold">
                                  {formatToman(row.totalDeductions)}
                                </td>
                                <td className="py-3 px-2.5 text-center tabular-nums font-extrabold text-emerald-700 dark:text-emerald-400">
                                  {formatToman(row.netPayable)}
                                </td>
                                <td className="py-3 px-2.5 text-center whitespace-nowrap">
                                  {row.isFinalized ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                                      <Lock className="w-3 h-3" /> {row.statusLabel}
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 text-[11px] font-bold">
                                      {row.statusLabel}
                                    </span>
                                  )}
                                </td>
                                <td className="py-3 px-2.5 text-center w-24">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedMonthlyPayslipDetail(row);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold text-[11px] cursor-pointer whitespace-nowrap"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    <span>جزئیات</span>
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                          {/* سطر جمع کل در بازه انتخاب‌شده (بدون پرانتز اضافی) */}
                          <tr className="bg-slate-100 dark:bg-slate-800 font-extrabold text-slate-900 dark:text-white border-t-2 border-slate-300">
                            <td colSpan={2} className="py-3 px-2.5 text-right whitespace-nowrap">
                              جمع کل در بازه انتخاب‌شده
                            </td>
                            <td className="py-3 px-2.5 text-center tabular-nums whitespace-nowrap">
                              {toPersianDigits(
                                Number(
                                  individualReportData.monthlyRows
                                    .reduce((s, r) => s + r.effectivePaidDays, 0)
                                    .toFixed(1)
                                )
                              )}{' '}
                              روز ({toPersianDigits(individualReportData.monthlyRows.length)} ماه)
                            </td>
                            <td className="py-3 px-2.5 text-center tabular-nums">
                              {formatToman(individualReportData.totals.basePay)}
                            </td>
                            <td className="py-3 px-2.5 text-center tabular-nums">
                              {formatToman(
                                individualReportData.totals.allowances +
                                  individualReportData.totals.overtimeAndOther
                              )}
                            </td>
                            <td className="py-3 px-2.5 text-center tabular-nums">
                              {formatToman(individualReportData.totals.grossSalary)}
                            </td>
                            <td className="py-3 px-2.5 text-center tabular-nums text-rose-600">
                              {formatToman(individualReportData.totals.totalDeductions)}
                            </td>
                            <td className="py-3 px-2.5 text-center tabular-nums text-emerald-700 dark:text-emerald-400">
                              {formatToman(individualReportData.totals.netPayable)}
                            </td>
                            <td className="py-3 px-2.5 text-center tabular-nums whitespace-nowrap">
                              {toPersianDigits(individualReportData.totals.finalizedMonthsCount)} ماه نهایی
                            </td>
                            <td className="py-3 px-2.5 text-center">—</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* نمایش فیش حقوقی کامل همان ماه با کلیک روی دکمه «جزئیات» (هماهنگ با قالب اصلی منوی فیش حقوقی) */}
                {selectedMonthlyPayslipDetail && (
                  <div className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-[#163B6D]/30 dark:border-sky-500/40 p-4 sm:p-5 space-y-4 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800 no-print">
                      <div>
                        <h4 className="text-xs sm:text-sm font-extrabold text-[#163B6D] dark:text-sky-300">
                          فیش حقوقی کامل ماه {selectedMonthlyPayslipDetail.monthName}{' '}
                          {toPersianDigits(selectedMonthlyPayslipDetail.year)} —{' '}
                          {individualReportData.employeeName}
                        </h4>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          شماره فیش:{' '}
                          <span className="font-mono font-bold">
                            {toPersianDigits(selectedMonthlyPayslipDetail.payrollResult.payslipNumber)}
                          </span>{' '}
                          · وضعیت: {selectedMonthlyPayslipDetail.statusLabel}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                          <button
                            type="button"
                            onClick={() => setDetailPrintOrientation('portrait')}
                            className={`px-2.5 h-8 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                              detailPrintOrientation === 'portrait'
                                ? 'bg-[#163B6D] text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            A4 عمودی
                          </button>
                          <button
                            type="button"
                            onClick={() => setDetailPrintOrientation('landscape')}
                            className={`px-2.5 h-8 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                              detailPrintOrientation === 'landscape'
                                ? 'bg-[#163B6D] text-white shadow-xs'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            A4 افقی
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void printPayslipDesktopLayout(
                              selectedMonthlyPayslipDetail.payrollResult,
                              selectedMonthlyPayslipDetail.hasDraftAttendance ||
                                selectedMonthlyPayslipDetail.isFinalized,
                              detailPrintOrientation
                            )
                          }
                          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>چاپ فیش حقوقی</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedMonthlyPayslipDetail(null)}
                          className="w-8 h-8 rounded-full bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/70 text-rose-600 flex items-center justify-center cursor-pointer"
                          title="بستن فیش حقوقی"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* رندر کامل فیش حقوقی ۹بخشی استاندارد همان ماه */}
                    <PayslipA4View
                      payroll={selectedMonthlyPayslipDetail.payrollResult}
                      attendanceRecords={dbSnapshot.attendanceRecords}
                      compactPreview={true}
                    />
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    );
  }

  // حالت ۲: منوی مستقل شماره ۱۲ «راهنما»
  if (mode === 'guide') {
    return (
      <div className="space-y-4">
        <div className="bg-gradient-to-l from-[#12335D] to-[#1D4E89] dark:from-[#0F294A] dark:to-[#183C6E] text-white rounded-2xl border border-[#1E4F8A]/40 shadow-sm px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 text-sky-200 flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
                راهنما و آموزش حقوق و دستمزد نسیم
              </h2>
            </div>
          </div>
        </div>

        <GuideAndEducationView
          currentLaw={currentLaw}
          workshops={workshops}
          globalItemConfigs={salaryItemConfigs}
        />
      </div>
    );
  }

  // حالت ۳: منوی شماره ۱۱ «تنظیمات» (پشتیبانی، سال مالی، تنظیمات ظاهر فیش حقوقی، درباره برنامه)
  return (
    <div className="space-y-4">
      <div className="bg-gradient-to-l from-[#12335D] to-[#1D4E89] dark:from-[#0F294A] dark:to-[#183C6E] text-white rounded-2xl border border-[#1E4F8A]/40 shadow-sm px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 text-sky-200 flex items-center justify-center shrink-0">
            <Database className="w-4 h-4" />
          </div>
          <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
            تنظیمات سامانه
          </h2>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 p-1 bg-white/10 rounded-xl border border-white/15 w-full lg:w-auto">
          <button
            type="button"
            onClick={() => handleSelectSettingsTab('backup')}
            className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              settingsTab === 'backup'
                ? 'bg-white text-[#12335D] shadow-xs'
                : 'text-white/90 hover:bg-white/15'
            }`}
          >
            <Database className="w-4 h-4 shrink-0" />
            <span>پشتیبانی، پاکسازی و نمونه</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectSettingsTab('fiscal_years')}
            className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              settingsTab === 'fiscal_years'
                ? 'bg-white text-[#12335D] shadow-xs'
                : 'text-white/90 hover:bg-white/15'
            }`}
          >
            <CalendarRange className="w-4 h-4 shrink-0" />
            <span>سال مالی</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectSettingsTab('payslip_appearance')}
            className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              settingsTab === 'payslip_appearance'
                ? 'bg-white text-[#12335D] shadow-xs'
                : 'text-white/90 hover:bg-white/15'
            }`}
          >
            <Stamp className="w-4 h-4 shrink-0" />
            <span>تنظیمات ظاهر فیش حقوقی</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectSettingsTab('employee_groups')}
            className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              settingsTab === 'employee_groups'
                ? 'bg-white text-[#12335D] shadow-xs'
                : 'text-white/90 hover:bg-white/15'
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span>ثبت گروه</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectSettingsTab('sms')}
            className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              settingsTab === 'sms'
                ? 'bg-white text-[#12335D] shadow-xs'
                : 'text-white/90 hover:bg-white/15'
            }`}
          >
            <MessageSquare className="w-4 h-4 shrink-0" />
            <span>تنظیمات پیامک (SMS)</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectSettingsTab('updates')}
            className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              settingsTab === 'updates'
                ? 'bg-white text-[#12335D] shadow-xs'
                : 'text-white/90 hover:bg-white/15'
            }`}
          >
            <ArrowUpCircle className="w-4 h-4 shrink-0" />
            <span>بروزرسانی</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectSettingsTab('about')}
            className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              settingsTab === 'about'
                ? 'bg-white text-[#12335D] shadow-xs'
                : 'text-white/90 hover:bg-white/15'
            }`}
          >
            <Info className="w-4 h-4 shrink-0" />
            <span>درباره برنامه (About)</span>
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* تب ۱: پشتیبانی، بازیابی، پشتیبان‌گیری خودکار و پاکسازی داده‌های نمونه */}
      {settingsTab === 'backup' && (
        <div className="space-y-5">
          {/* بخش جدید: پشتیبان‌گیری خودکار و مدیریت محل ذخیره بکاپ */}
          {autoBackupSettings && onUpdateAutoBackupSettings && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-[#163B6D]/25 dark:border-sky-500/30 p-5 space-y-4 shadow-xs">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#163B6D] dark:text-sky-300 flex items-center justify-center shrink-0">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                      <span>پشتیبان‌گیری خودکار</span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                          autoBackupSettings.enabled
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {autoBackupSettings.enabled ? 'فعال' : 'غیرفعال'}
                      </span>
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5 max-w-2xl leading-relaxed">
                      در زمان باز بودن برنامه، مطابق فاصله زمانی تعیین‌شده بدون مسدود کردن رابط کاربری و با نام‌گذاری تاریخ و زمان، از کل پایگاه داده نسخه پشتیبان امن تهیه می‌شود.
                    </p>
                  </div>
                </div>

                {onRunAutoBackupNow && (
                  <button
                    type="button"
                    onClick={() => void onRunAutoBackupNow()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>اجرای فوری پشتیبان‌گیری خودکار</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
                {/* ستون ۱: سوییچ دوحالته فعال‌سازی و فاصله زمانی */}
                <div className="lg:col-span-5 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-slate-900 dark:text-white">
                      پشتیبان‌گیری خودکار
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={autoBackupSettings.enabled}
                      aria-label="سوییچ فعال‌سازی پشتیبان‌گیری خودکار"
                      onClick={() => {
                        const nextEnabled = !autoBackupSettings.enabled;
                        onUpdateAutoBackupSettings({
                          ...autoBackupSettings,
                          enabled: nextEnabled,
                        });
                        notify(
                          nextEnabled
                            ? `پشتیبان‌گیری خودکار (هر ${toPersianDigits(autoBackupSettings.intervalMinutes)} دقیقه) فعال شد.`
                            : 'پشتیبان‌گیری خودکار غیرفعال شد (مقدار فاصله زمانی حفظ گردید).'
                        );
                      }}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                        autoBackupSettings.enabled
                          ? 'bg-emerald-500 border-emerald-400'
                          : 'bg-slate-300 dark:bg-slate-700 border-slate-400 dark:border-slate-600'
                      }`}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                          autoBackupSettings.enabled ? '-translate-x-5.5' : '-translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>

                  {autoBackupSettings.enabled ? (
                    <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-700">
                      <label className="block font-bold text-slate-700 dark:text-slate-200">
                        فاصله زمانی پشتیبان‌گیری (دقیقه):
                      </label>
                      <div className="flex items-center gap-2">
                        <SmartNumberInput
                          min={1}
                          max={1440}
                          allowDecimal={false}
                          value={Number(settingsIntervalInput) || autoBackupSettings.intervalMinutes || 15}
                          onChange={(val) => {
                            const safeVal = Math.max(1, Math.min(1440, Math.round(val) || 1));
                            setSettingsIntervalInput(String(safeVal));
                            onUpdateAutoBackupSettings({
                              ...autoBackupSettings,
                              intervalMinutes: safeVal,
                            });
                          }}
                          className="w-24 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-extrabold text-center tabular-nums"
                        />
                        <span className="text-slate-500 font-semibold">دقیقه</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {[5, 10, 15, 30, 60].map((minVal) => (
                          <button
                            key={minVal}
                            type="button"
                            onClick={() => {
                              setSettingsIntervalInput(String(minVal));
                              onUpdateAutoBackupSettings({
                                ...autoBackupSettings,
                                intervalMinutes: minVal,
                              });
                              notify(
                                `فاصله زمانی پشتیبان‌گیری خودکار روی هر ${toPersianDigits(minVal)} دقیقه تنظیم شد.`
                              );
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
                              autoBackupSettings.intervalMinutes === minVal
                                ? 'bg-[#163B6D] text-white'
                                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                            }`}
                          >
                            هر {toPersianDigits(minVal)} دقیقه
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400 font-semibold">
                      پشتیبان‌گیری خودکار غیرفعال است. مقدار قبلی فاصله زمانی ({toPersianDigits(autoBackupSettings.intervalMinutes)} دقیقه) حفظ شده است و با فعال‌سازی مجدد سوییچ اعمال خواهد شد.
                    </div>
                  )}
                </div>

                {/* ستون ۲: تعیین محل ذخیره فایل‌های پشتیبان و وضعیت آخرین اجرا */}
                <div className="lg:col-span-7 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3.5 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-extrabold text-slate-900 dark:text-white">
                        مسیر فعلی ذخیره‌سازی بکاپ‌ها (پوشه پیش‌فرض: Nasim Backups):
                      </span>
                      {onSelectAutoBackupFolder && (
                        <button
                          type="button"
                          onClick={() => void onSelectAutoBackupFolder()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold cursor-pointer"
                        >
                          <FolderOpen className="w-3.5 h-3.5" />
                          <span>انتخاب پوشه ذخیره‌سازی</span>
                        </button>
                      )}
                    </div>
                    <div
                      dir="ltr"
                      className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[11px] text-slate-700 dark:text-slate-200 break-all"
                    >
                      {autoBackupSettings.storagePath}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-700">
                    <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                      <div className="text-[10px] text-slate-500">وضعیت آخرین پشتیبان‌گیری خودکار:</div>
                      <div className="mt-1 font-extrabold">
                        {autoBackupSettings.lastStatus === 'success' ? (
                          <span className="text-emerald-700 dark:text-emerald-400">
                            موفق ({autoBackupSettings.lastFileName || 'فایل کامل JSON'})
                          </span>
                        ) : autoBackupSettings.lastStatus === 'error' ? (
                          <span className="text-rose-600 dark:text-rose-400">
                            ناموفق: {autoBackupSettings.lastError || 'خطا در مسیر ذخیره‌سازی'}
                          </span>
                        ) : (
                          <span className="text-slate-500">در انتظار اولین چرخه زمان‌بندی</span>
                        )}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                      <div className="text-[10px] text-slate-500">تاریخ و ساعت آخرین پشتیبان‌گیری موفق:</div>
                      <div className="mt-1 font-extrabold text-slate-900 dark:text-white tabular-nums">
                        {autoBackupSettings.lastSuccessAt
                          ? toPersianDigits(autoBackupSettings.lastSuccessAt)
                          : 'هنوز ثبت نشده'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* فهرست آخرین فایل‌های پشتیبان خودکار تهیه‌شده با امکان دانلود یا بازیابی فوری */}
              {vaultBackups.length > 0 && (
                <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <div className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                    آخرین نسخه‌های پشتیبان خودکار ثبت‌شده (با نام‌گذاری زمانی بدون بازنویسی نسخه‌های قبلی):
                  </div>
                  <div className="max-h-44 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl bg-slate-50/50 dark:bg-slate-800/40 text-xs">
                    {vaultBackups.slice(0, 5).map((item) => (
                      <div
                        key={item.id}
                        className="p-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-bold text-[11px] text-slate-900 dark:text-white truncate">
                            {item.fileName}
                          </div>
                          <div className="text-[10px] text-slate-500 tabular-nums">
                            زمان: {toPersianDigits(item.persianTimestamp)} · حجم:{' '}
                            {toPersianDigits(Math.max(1, Math.round(item.sizeBytes / 1024)))} کیلوبایت ·{' '}
                            {toPersianDigits(item.employeeCount)} پرسنل
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              void downloadDataFileCrossPlatform({
                                content: item.jsonContent,
                                defaultFileName: item.fileName,
                                format: 'json',
                                mimeType: 'application/json;charset=utf-8',
                              });
                            }}
                            className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold text-[11px] cursor-pointer"
                          >
                            دانلود فایل
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              try {
                                const parsed = JSON.parse(item.jsonContent);
                                if (
                                  parsed &&
                                  typeof parsed === 'object' &&
                                  Array.isArray(parsed.employees) &&
                                  Array.isArray(parsed.workshops)
                                ) {
                                  if (!confirmRestore(parsed)) return;
                                  onRestoreSnapshot(parsed as PayrollDatabaseSnapshot);
                                  notify(`اطلاعات از نسخه پشتیبان خودکار «${item.fileName}» با موفقیت بازیابی شد.`);
                                } else {
                                  notify('خطا: ساختار این نسخه پشتیبان معتبر نیست و بازیابی انجام نشد.');
                                }
                              } catch {
                                notify('خطا در بازیابی این نسخه پشتیبان.');
                              }
                            }}
                            className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-bold text-[11px] cursor-pointer"
                          >
                            بازیابی این نسخه
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3.5">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Download className="w-5 h-5 text-blue-600" />
                <span>تهیه نسخه پشتیبان دستی از پایگاه داده</span>
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                کلیه اطلاعات کارگاه‌ها (شامل لوگو و مهر و امضا)، سال‌های مالی، قراردادها، پرونده پرسنل، کارکردها، تنظیمات حقوق، قوانین سالانه، فیش‌های نهایی‌شده، وام‌ها و تسویه‌حساب‌ها در فایل JSON امن ذخیره می‌شوند.
              </p>
              <button
                type="button"
                onClick={handleExportBackupFile}
                className="px-4 py-2.5 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>دانلود فایل پشتیبان (.json)</span>
              </button>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3.5">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Upload className="w-5 h-5 text-emerald-600" />
                <span>بازیابی اطلاعات از فایل پشتیبان</span>
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                فایل پشتیبان استاندارد تهیه‌شده را انتخاب کنید تا کلیه جداول و سوابق حقوقی با حفظ سازگاری کامل با نسخه‌های قبلی فوراً بازیابی شوند.
              </p>
              <label className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>انتخاب فایل پشتیبان و بازیابی اطلاعات</span>
                <input
                  type="file"
                  accept=".json"
                  onChange={handleImportBackupFile}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-rose-200 dark:border-rose-900/60 p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                    مدیریت اطلاعات پیش‌فرض و پاک‌سازی داده‌های نمونه
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 max-w-2xl leading-relaxed">
                    کاربرانی که قصد دارند سامانه را از صفر و صرفاً با کارگاه‌ها و پرسنل واقعی خود شروع کنند، می‌توانند کلیه داده‌های نمونه را بدون آسیب به اطلاعات واقعی پاک‌سازی نمایند.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setCleanupConfirmed(false);
                  setShowCleanupModal(true);
                }}
                disabled={demoInventory.totalDemoItems === 0}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-45 text-white text-xs font-bold shadow-sm cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>پاک‌سازی اطلاعات پیش‌فرض</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] text-slate-500">کارگاه‌های نمونه</div>
                <div className="text-lg font-extrabold tabular-nums mt-0.5 text-slate-900 dark:text-white">
                  {toPersianDigits(demoInventory.demoWorkshops.length)}
                </div>
                <div className="text-[10px] text-emerald-700 dark:text-emerald-400">
                  واقعی: {toPersianDigits(demoInventory.realWorkshopsCount)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] text-slate-500">پرسنل نمونه</div>
                <div className="text-lg font-extrabold tabular-nums mt-0.5 text-slate-900 dark:text-white">
                  {toPersianDigits(demoInventory.demoEmployees.length)}
                </div>
                <div className="text-[10px] text-emerald-700 dark:text-emerald-400">
                  واقعی: {toPersianDigits(demoInventory.realEmployeesCount)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] text-slate-500">قراردادهای نمونه</div>
                <div className="text-lg font-extrabold tabular-nums mt-0.5 text-slate-900 dark:text-white">
                  {toPersianDigits(demoInventory.demoContracts.length)}
                </div>
                <div className="text-[10px] text-emerald-700 dark:text-emerald-400">
                  واقعی: {toPersianDigits(demoInventory.realContractsCount)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] text-slate-500">کارکردهای نمونه</div>
                <div className="text-lg font-extrabold tabular-nums mt-0.5 text-slate-900 dark:text-white">
                  {toPersianDigits(demoInventory.demoAttendance.length)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] text-slate-500">وام‌های نمونه</div>
                <div className="text-lg font-extrabold tabular-nums mt-0.5 text-slate-900 dark:text-white">
                  {toPersianDigits(demoInventory.demoLoans.length)}
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <div className="text-[11px] text-slate-500">تسویه‌حساب نمونه</div>
                <div className="text-lg font-extrabold tabular-nums mt-0.5 text-slate-900 dark:text-white">
                  {toPersianDigits(demoInventory.demoSettlements.length)}
                </div>
              </div>
            </div>

            {demoInventory.totalDemoItems === 0 && (
              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  تمامی داده‌های نمونه پیش‌فرض پاک‌سازی شده‌اند و سامانه آماده ثبت اطلاعات واقعی شماست.
                </span>
              </div>
            )}

            {lastCleanupReport && (
              <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs space-y-1.5">
                <div className="font-extrabold text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                  <Info className="w-4 h-4" />
                  <span>گزارش آخرین عملیات پاک‌سازی اطلاعات پیش‌فرض:</span>
                </div>
                <div className="text-slate-700 dark:text-slate-300 tabular-nums">
                  حذف‌شده: {toPersianDigits(lastCleanupReport.removedWorkshops)} کارگاه ·{' '}
                  {toPersianDigits(lastCleanupReport.removedEmployees)} کارمند ·{' '}
                  {toPersianDigits(lastCleanupReport.removedContracts)} قرارداد ·{' '}
                  {toPersianDigits(lastCleanupReport.removedAttendance)} کارکرد ·{' '}
                  {toPersianDigits(lastCleanupReport.removedLoans)} وام ·{' '}
                  {toPersianDigits(lastCleanupReport.removedSettlements)} تسویه‌حساب
                </div>
                {lastCleanupReport.preservedDependencies.length > 0 && (
                  <ul className="list-disc list-inside text-amber-800 dark:text-amber-300 space-y-0.5">
                    {lastCleanupReport.preservedDependencies.map((dep, i) => (
                      <li key={i}>{dep}</li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* تب ۲: مدیریت سال مالی */}
      {settingsTab === 'fiscal_years' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
                <CalendarRange className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  مدیریت سال مالی
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  افزودن سال‌های مالی جدید (مانند ۱۴۰۶ و سال‌های آتی)، تنظیم سال پیش‌فرض و اتصال مستقل هر سال مالی به سال مبنای قوانین.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={openAddFiscalYearModal}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>افزودن سال مالی جدید</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2.5 px-3 text-right">سال مالی و عنوان</th>
                  <th className="py-2.5 px-3 text-center">بازه تاریخ</th>
                  <th className="py-2.5 px-3 text-center">سال مبنای قوانین مرتبط</th>
                  <th className="py-2.5 px-3 text-center">وضعیت</th>
                  <th className="py-2.5 px-3 text-center">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {sortedFiscalYears.map((fy) => {
                  const isCurrent = fy.year === selectedYear;
                  return (
                    <tr key={fy.year} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-extrabold text-slate-900 dark:text-white tabular-nums">
                            {toPersianDigits(fy.year)}
                          </span>
                          <span className="text-slate-600 dark:text-slate-300 font-semibold">
                            — {fy.title}
                          </span>
                          {fy.isDefault && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                              پیش‌فرض
                            </span>
                          )}
                          {isCurrent && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                              سال فعال جاری
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center tabular-nums text-slate-600 dark:text-slate-400">
                        {toPersianDigits(fy.startDate)} تا {toPersianDigits(fy.endDate)}
                      </td>
                      <td className="py-3 px-3 text-center tabular-nums font-bold text-[#163B6D] dark:text-sky-300">
                        قوانین سال {toPersianDigits(fy.lawReferenceYear)}
                      </td>
                      <td className="py-3 px-3 text-center">
                        {fy.isActive ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                            فعال
                          </span>
                        ) : (
                          <span className="text-amber-600 font-bold">غیرفعال</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {!isCurrent && fy.isActive && (
                            <button
                              type="button"
                              onClick={() => {
                                onSelectActiveYear(fy.year);
                                notify(`سال مالی فعال سامانه به ${toPersianDigits(fy.year)} تغییر یافت.`);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 text-[11px] font-bold cursor-pointer"
                            >
                              انتخاب فعال
                            </button>
                          )}
                          {!fy.isDefault && fy.isActive && (
                            <button
                              type="button"
                              onClick={() => {
                                onSetDefaultFiscalYear(fy.year);
                                notify(`سال مالی ${toPersianDigits(fy.year)} به‌عنوان سال پیش‌فرض تنظیم شد.`);
                              }}
                              title="تنظیم به‌عنوان سال پیش‌فرض"
                              className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 cursor-pointer"
                            >
                              <Star className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditFiscalYearModal(fy)}
                            title="ویرایش سال مالی"
                            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleFiscalYearActive(fy.year)}
                            disabled={fy.isDefault}
                            title={
                              fy.isDefault
                                ? 'سال پیش‌فرض قابل غیرفعال‌سازی نیست'
                                : 'فعال/غیرفعال کردن'
                            }
                            className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 disabled:opacity-40 cursor-pointer"
                          >
                            <Power className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* تب ۳: تنظیمات ظاهر فیش حقوقی (مهر، امضا و تصویر ترکیبی به تفکیک هر کارگاه) */}
      {settingsTab === 'payslip_appearance' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-[#163B6D] dark:text-sky-300 flex items-center justify-center shrink-0">
                <Stamp className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  تنظیمات ظاهر فیش حقوقی (مهر و امضای کارگاه)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  بارگذاری تصویر مهر، امضا یا تصویر ترکیبی مهر و امضا برای درج در پاورقی فیش حقوقی (پیش‌نمایش، چاپ مستقیم، PDF و تصویر PNG).
                </p>
              </div>
            </div>

            {workshops.length > 0 && (
              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-slate-600 dark:text-slate-300">کارگاه:</span>
                <select
                  value={selectedAppearanceWorkshop?.id || ''}
                  onChange={(e) => {
                    setAppearanceWorkshopId(e.target.value);
                    setAppearanceError(null);
                  }}
                  className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                >
                  {workshops.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {!selectedAppearanceWorkshop ? (
            <div className="py-10 text-center text-xs text-slate-500">
              ابتدا در بخش «پرسنل و کارگاه» حداقل یک کارگاه تعریف نمایید تا بتوانید مهر و امضای آن را تنظیم کنید.
            </div>
          ) : (
            <div className="space-y-5">
              {appearanceError && (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{appearanceError}</span>
                </div>
              )}

              {/* تنظیم محل قرارگیری و اندازه لوگوی مجموعه در سربرگ فیش حقوقی */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                      محل قرارگیری لوگوی مجموعه در سربرگ فیش حقوقی
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      محل و اندازه انتخاب‌شده در پیش‌نمایش فیش، چاپ مستقیم، PDF، HTML و تصویر اعمال می‌شود.
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs">
                    {(
                      [
                        { id: 'right', label: 'بالا، راست', Icon: AlignRight },
                        { id: 'center', label: 'بالا، وسط', Icon: AlignCenter },
                        { id: 'left', label: 'بالا، چپ', Icon: AlignLeft },
                      ] as Array<{
                        id: PayslipStampAlignment;
                        label: string;
                        Icon: React.FC<{ className?: string }>;
                      }>
                    ).map(({ id, label, Icon }) => {
                      const activeLogoAlign = currentAppearance.logoAlignment ?? 'left';
                      return (
                        <button
                          key={id}
                          type="button"
                          onClick={() =>
                            updateWorkshopAppearance(
                              (prev) => ({
                                ...prev,
                                logoAlignment: id,
                              }),
                              `محل قرارگیری لوگوی مجموعه در سربرگ فیش به «${label}» تغییر یافت.`
                            )
                          }
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                            activeLogoAlign === id
                              ? 'bg-[#163B6D] text-white shadow-xs'
                              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* تنظیم اندازه لوگو در سربرگ فیش حقوقی (اسلایدر و مقادیر آماده از ۶۰٪ تا ۱۸۰٪) */}
                {(() => {
                  const activeLogoScale = Math.min(
                    180,
                    Math.max(60, Math.round(currentAppearance.logoScalePercent ?? 100))
                  );
                  return (
                    <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-extrabold text-slate-800 dark:text-slate-100">
                            اندازه لوگوی مجموعه در سربرگ فیش:
                          </span>{' '}
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-[#163B6D] dark:text-sky-300 font-extrabold tabular-nums">
                            {toPersianDigits(activeLogoScale)}٪
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          {(
                            [
                              { val: 80, label: 'کوچک (۸۰٪)' },
                              { val: 100, label: 'استاندارد (۱۰۰٪)' },
                              { val: 125, label: 'بزرگ (۱۲۵٪)' },
                              { val: 150, label: 'خیلی بزرگ (۱۵۰٪)' },
                            ] as const
                          ).map((preset) => (
                            <button
                              key={preset.val}
                              type="button"
                              onClick={() =>
                                updateWorkshopAppearance(
                                  (prev) => ({
                                    ...prev,
                                    logoScalePercent: preset.val,
                                  }),
                                  `اندازه لوگوی سربرگ فیش روی ${toPersianDigits(preset.val)}٪ تنظیم شد.`
                                )
                              }
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                                activeLogoScale === preset.val
                                  ? 'bg-[#163B6D] text-white'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                              }`}
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="text-[10.5px] font-bold text-slate-500 tabular-nums shrink-0">
                          ۶۰٪
                        </span>
                        <input
                          type="range"
                          min={60}
                          max={180}
                          step={5}
                          value={activeLogoScale}
                          aria-label="اندازه لوگوی مجموعه در سربرگ فیش"
                          onChange={(e) => {
                            const nextScale = Math.min(
                              180,
                              Math.max(60, Number(e.target.value) || 100)
                            );
                            updateWorkshopAppearance((prev) => ({
                              ...prev,
                              logoScalePercent: nextScale,
                            }));
                          }}
                          className="w-full accent-[#163B6D] cursor-pointer"
                        />
                        <span className="text-[10.5px] font-bold text-slate-500 tabular-nums shrink-0">
                          ۱۸۰٪
                        </span>
                      </div>
                    </div>
                  );
                })()}

                {/* پیش‌نمایش زنده سربرگ فیش با محل و اندازه انتخاب‌شده لوگو */}
                <div className="p-3.5 rounded-xl bg-white text-slate-900 border border-slate-300 space-y-2" dir="rtl">
                  <div className="text-[11px] font-bold text-slate-500">
                    پیش‌نمایش زنده سربرگ فیش حقوقی «{selectedAppearanceWorkshop.name}»:
                  </div>
                  {(() => {
                    const activeLogoAlign = currentAppearance.logoAlignment ?? 'left';
                    const activeLogoScale = Math.min(
                      180,
                      Math.max(60, Math.round(currentAppearance.logoScalePercent ?? 100))
                    );
                    const scaleFactor = activeLogoScale / 100;
                    const boxH = Math.round(78 * scaleFactor);
                    const boxMaxW = Math.round(185 * scaleFactor);
                    const imgMaxH = Math.round(68 * scaleFactor);
                    const imgMaxW = Math.round(170 * scaleFactor);

                    const logoNode = selectedAppearanceWorkshop.logoDataUrl ? (
                      <div
                        style={{ height: `${boxH}px`, maxWidth: `${boxMaxW}px` }}
                        className="flex items-center justify-center p-1.5 border border-slate-200 rounded-xl bg-white"
                      >
                        <img
                          src={selectedAppearanceWorkshop.logoDataUrl}
                          alt={`لوگوی ${selectedAppearanceWorkshop.name}`}
                          style={{ maxHeight: `${imgMaxH}px`, maxWidth: `${imgMaxW}px` }}
                          className="w-auto h-auto object-contain"
                        />
                      </div>
                    ) : null;

                    const metaNode = (
                      <div className="text-[11px] space-y-1 text-slate-700">
                        <div>
                          <span className="text-slate-500">شماره فیش:</span>{' '}
                          <strong className="tabular-nums">۱۴۰۴۰۸-۱۰۲۴</strong>
                        </div>
                        <div>
                          <span className="text-slate-500">تاریخ صدور فیش:</span>{' '}
                          <strong className="tabular-nums text-[#102C54]">۱۴۰۴/۰۸/۳۰</strong>
                        </div>
                      </div>
                    );

                    const titleNode = (
                      <div className="text-center space-y-0.5">
                        {activeLogoAlign === 'center' && logoNode && (
                          <div className="flex justify-center mb-1.5">{logoNode}</div>
                        )}
                        <div className="text-[10px] font-bold text-[#163B6D]">
                          صورت‌حساب و فیش حقوق و دستمزد ماهانه
                        </div>
                        <div className="text-sm font-extrabold text-[#102C54]">
                          {selectedAppearanceWorkshop.name}
                        </div>
                        <div className="text-[10.5px] text-slate-500">
                          {selectedAppearanceWorkshop.departmentSubtitle || 'مدیریت منابع انسانی و امور کارکنان'}
                        </div>
                      </div>
                    );

                    return (
                      <div className="grid grid-cols-12 items-center gap-3 pt-2 border-t border-slate-200">
                        <div className="col-span-12 sm:col-span-4 flex items-center justify-start">
                          {activeLogoAlign === 'right' ? (logoNode || metaNode) : metaNode}
                        </div>
                        <div className="col-span-12 sm:col-span-4">{titleNode}</div>
                        <div className="col-span-12 sm:col-span-4 flex items-center justify-center sm:justify-end">
                          {activeLogoAlign === 'right'
                            ? logoNode
                              ? metaNode
                              : null
                            : activeLogoAlign === 'left'
                            ? logoNode
                            : null}
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* فعال‌سازی و جایگاه مستقل نمایش مهر و امضای کارفرما و امضای کارگر (بخش ۱۱ پرامپت) */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-4">
                <label className="flex items-center gap-2.5 text-xs font-extrabold text-slate-900 dark:text-white cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(currentAppearance.showStampAndSignature)}
                    onChange={(e) =>
                      updateWorkshopAppearance(
                        (prev) => ({ ...prev, showStampAndSignature: e.target.checked }),
                        e.target.checked
                          ? 'نمایش تصویر مهر و امضای کارفرما در فیش حقوقی فعال شد.'
                          : 'نمایش تصویر مهر و امضای کارفرما در فیش حقوقی غیرفعال شد.'
                      )
                    }
                    className="w-4 h-4 accent-[#163B6D] cursor-pointer"
                  />
                  <span>نمایش تصویر مهر و امضای بارگذاری‌شده کارفرما در فیش حقوقی</span>
                </label>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-slate-200 dark:border-slate-700">
                  {/* ۱. جایگاه مهر و امضای کارفرما (پیش‌فرض: سمت راست) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                    <div>
                      <span className="font-extrabold text-slate-800 dark:text-slate-100 block">
                        ۱. جایگاه مهر و امضای کارفرما:
                      </span>
                      <span className="text-[10px] text-slate-500">پیش‌فرض: سمت راست فیش</span>
                    </div>
                    <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                      {(
                        [
                          { id: 'right', label: 'راست', Icon: AlignRight },
                          { id: 'center', label: 'وسط', Icon: AlignCenter },
                          { id: 'left', label: 'چپ', Icon: AlignLeft },
                        ] as Array<{
                          id: PayslipStampAlignment;
                          label: string;
                          Icon: React.FC<{ className?: string }>;
                        }>
                      ).map(({ id, label, Icon }) => {
                        const activeEmployerAlign = currentAppearance.employerAlignment ?? 'right';
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() =>
                              updateWorkshopAppearance(
                                (prev) => ({
                                  ...prev,
                                  alignment: id,
                                  employerAlignment: id,
                                }),
                                `جایگاه مهر و امضای کارفرما به «${label}» تنظیم شد.`
                              )
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-bold cursor-pointer ${
                              activeEmployerAlign === id
                                ? 'bg-[#163B6D] text-white'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* ۲. جایگاه امضا و تأیید کارگر (پیش‌فرض: سمت چپ) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-white dark:bg-slate-900 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                    <div>
                      <span className="font-extrabold text-slate-800 dark:text-slate-100 block">
                        ۲. جایگاه امضا و تأیید کارگر:
                      </span>
                      <span className="text-[10px] text-slate-500">پیش‌فرض: سمت چپ فیش</span>
                    </div>
                    <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                      {(
                        [
                          { id: 'right', label: 'راست', Icon: AlignRight },
                          { id: 'center', label: 'وسط', Icon: AlignCenter },
                          { id: 'left', label: 'چپ', Icon: AlignLeft },
                        ] as Array<{
                          id: PayslipStampAlignment;
                          label: string;
                          Icon: React.FC<{ className?: string }>;
                        }>
                      ).map(({ id, label, Icon }) => {
                        const activeWorkerAlign = currentAppearance.workerAlignment ?? 'left';
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() =>
                              updateWorkshopAppearance(
                                (prev) => ({
                                  ...prev,
                                  workerAlignment: id,
                                }),
                                `جایگاه امضا و تأیید کارگر به «${label}» تنظیم شد.`
                              )
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-bold cursor-pointer ${
                              activeWorkerAlign === id
                                ? 'bg-[#163B6D] text-white'
                                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                            }`}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* سه کارت آپلود: مهر، امضا، تصویر ترکیبی */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
                {(
                  [
                    {
                      key: 'stamp' as const,
                      title: 'تصویر مهر کارگاه',
                      hint: 'PNG با پس‌زمینه شفاف بهترین کیفیت را دارد',
                      dataUrl: currentAppearance.stampImageDataUrl,
                      fileName: currentAppearance.stampFileName,
                      onRemove: () =>
                        updateWorkshopAppearance(
                          (prev) => ({
                            ...prev,
                            stampImageDataUrl: undefined,
                            stampFileName: undefined,
                          }),
                          'تصویر مهر کارگاه حذف شد.'
                        ),
                    },
                    {
                      key: 'signature' as const,
                      title: 'تصویر امضای کارفرما',
                      hint: 'در کنار مهر کارگاه در پاورقی فیش قرار می‌گیرد',
                      dataUrl: currentAppearance.signatureImageDataUrl,
                      fileName: currentAppearance.signatureFileName,
                      onRemove: () =>
                        updateWorkshopAppearance(
                          (prev) => ({
                            ...prev,
                            signatureImageDataUrl: undefined,
                            signatureFileName: undefined,
                          }),
                          'تصویر امضای کارفرما حذف شد.'
                        ),
                    },
                    {
                      key: 'combined' as const,
                      title: 'تصویر ترکیبی مهر و امضا (اولویت نمایش)',
                      hint: 'در صورت بارگذاری، به‌جای تصاویر جداگانه نمایش داده می‌شود',
                      dataUrl: currentAppearance.combinedImageDataUrl,
                      fileName: currentAppearance.combinedFileName,
                      onRemove: () =>
                        updateWorkshopAppearance(
                          (prev) => ({
                            ...prev,
                            combinedImageDataUrl: undefined,
                            combinedFileName: undefined,
                          }),
                          'تصویر ترکیبی مهر و امضا حذف شد.'
                        ),
                    },
                  ]
                ).map((box) => (
                  <div
                    key={box.key}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="font-extrabold text-slate-900 dark:text-white">
                        {box.title}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">{box.hint}</div>
                    </div>

                    {box.dataUrl ? (
                      <div className="space-y-2.5">
                        <div className="h-28 rounded-lg border border-slate-200 bg-white p-2 flex items-center justify-center">
                          <img
                            src={box.dataUrl}
                            alt={box.title}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                        <div className="text-[10px] text-slate-500 truncate">
                          {box.fileName || 'تصویر بارگذاری‌شده'}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="text-center py-1.5 px-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 hover:bg-blue-100 font-bold cursor-pointer">
                            جایگزینی
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={(e) => handleAppearanceImageUpload(box.key, e)}
                              className="hidden"
                            />
                          </label>
                          <button
                            type="button"
                            onClick={box.onRemove}
                            className="py-1.5 px-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 hover:bg-rose-100 font-bold cursor-pointer"
                          >
                            حذف
                          </button>
                        </div>
                      </div>
                    ) : (
                      <label className="h-28 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:border-blue-500 flex flex-col items-center justify-center gap-1.5 text-slate-600 dark:text-slate-300 font-bold cursor-pointer transition-colors">
                        <Upload className="w-5 h-5 text-[#163B6D] dark:text-sky-400" />
                        <span>بارگذاری تصویر (PNG/JPG/WEBP)</span>
                        <span className="text-[10px] font-normal text-slate-400">حداکثر ۲ مگابایت</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={(e) => handleAppearanceImageUpload(box.key, e)}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>
                ))}
              </div>

              {/* پیش‌نمایش زنده پاورقی فیش حقوقی با جایگاه مستقل کارفرما و کارگر */}
              <div className="p-4 rounded-xl bg-white text-slate-900 border border-slate-300 space-y-3" dir="rtl">
                <div className="text-[11px] font-bold text-slate-500">
                  پیش‌نمایش زنده چیدمان مهر و امضای کارفرما و امضای کارگر در پاورقی فیش «{selectedAppearanceWorkshop.name}»:
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-slate-200 items-end">
                  {(['right', 'center', 'left'] as PayslipStampAlignment[]).map((slot) => {
                    const empAlign = currentAppearance.employerAlignment ?? 'right';
                    const wrkAlign = currentAppearance.workerAlignment ?? 'left';
                    const showEmp = empAlign === slot;
                    const showWrk = wrkAlign === slot;
                    const slotLabel = slot === 'right' ? 'سمت راست' : slot === 'center' ? 'وسط' : 'سمت چپ';
                    return (
                      <div
                        key={slot}
                        className={`p-3 rounded-lg border border-dashed border-slate-200 min-h-[84px] flex flex-col justify-end gap-2 ${
                          slot === 'right'
                            ? 'items-start'
                            : slot === 'left'
                            ? 'items-end'
                            : 'items-center'
                        }`}
                      >
                        {showEmp && (
                          <div className="inline-flex flex-col items-center gap-1">
                            {currentAppearance.showStampAndSignature &&
                              (currentAppearance.combinedImageDataUrl ||
                                currentAppearance.stampImageDataUrl ||
                                currentAppearance.signatureImageDataUrl) && (
                                <div className="flex items-center gap-2 mb-1">
                                  {currentAppearance.combinedImageDataUrl ? (
                                    <img
                                      src={currentAppearance.combinedImageDataUrl}
                                      alt="مهر و امضا"
                                      className="max-h-16 max-w-[150px] object-contain"
                                    />
                                  ) : (
                                    <>
                                      {currentAppearance.stampImageDataUrl && (
                                        <img
                                          src={currentAppearance.stampImageDataUrl}
                                          alt="مهر"
                                          className="max-h-14 max-w-[85px] object-contain"
                                        />
                                      )}
                                      {currentAppearance.signatureImageDataUrl && (
                                        <img
                                          src={currentAppearance.signatureImageDataUrl}
                                          alt="امضا"
                                          className="max-h-14 max-w-[95px] object-contain"
                                        />
                                      )}
                                    </>
                                  )}
                                </div>
                              )}
                            <span className="text-xs font-extrabold text-slate-900">
                              مهر و امضای کارفرما ({selectedAppearanceWorkshop.name})
                            </span>
                            <span className="text-[10px] text-slate-500">جایگاه: {slotLabel}</span>
                          </div>
                        )}
                        {showWrk && (
                          <div className="inline-flex flex-col items-center gap-1">
                            <span className="text-xs font-extrabold text-slate-900">
                              امضا و تأیید کارگر
                            </span>
                            <span className="text-[10px] text-slate-500">جایگاه: {slotLabel}</span>
                          </div>
                        )}
                        {!showEmp && !showWrk && (
                          <span className="text-[10px] text-slate-400">({slotLabel} — خالی)</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <p className="text-[11px] text-slate-500">
                توجه: تغییرات مهر و امضا روی فیش‌های جاری و آینده اعمال می‌شود و اسنپ‌شات فیش‌های نهایی‌شده قبلی بدون تغییر باقی می‌ماند.
              </p>
            </div>
          )}
        </div>
      )}

      {/* تب ثبت گروه پرسنل */}
      {settingsTab === 'employee_groups' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#163B6D] dark:text-sky-300 flex items-center justify-center shrink-0">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                    مدیریت و ثبت گروه‌های پرسنلی
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 max-w-2xl leading-relaxed">
                    در این بخش می‌توانید گروه‌های پرسنلی دلخواه سازمان یا کارگاه خود را تعریف، ویرایش یا مدیریت کنید تا هنگام ثبت و ویرایش مشخصات پرسنل در فیلد «گروه» قابل انتخاب باشند.
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-[#163B6D] dark:text-sky-300 text-xs font-extrabold">
                <span>تعداد گروه‌های ثبت‌شده:</span>
                <span>{toPersianDigits(employeeGroups.length)}</span>
              </span>
            </div>

            {/* فرم ایجاد گروه جدید */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setGroupFormError(null);
                const trimmed = newGroupName.trim();
                if (!trimmed) {
                  setGroupFormError('لطفاً نام گروه را وارد کنید.');
                  return;
                }
                if (!onAddEmployeeGroup) return;
                const res = onAddEmployeeGroup(trimmed);
                if (!res.ok) {
                  setGroupFormError(res.error || 'خطا در ثبت گروه.');
                  return;
                }
                setNewGroupName('');
                notify(`گروه «${trimmed}» با موفقیت ثبت شد.`);
              }}
              className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3"
            >
              <label
                htmlFor="new-employee-group-name"
                className="block text-xs font-extrabold text-slate-800 dark:text-slate-200"
              >
                ثبت گروه جدید
              </label>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                <input
                  id="new-employee-group-name"
                  type="text"
                  value={newGroupName}
                  onChange={(e) => {
                    setNewGroupName(e.target.value);
                    if (groupFormError) setGroupFormError(null);
                  }}
                  placeholder="نام گروه پرسنلی را وارد کنید..."
                  className="flex-1 h-10 px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-extrabold shadow-xs cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>ثبت گروه</span>
                </button>
              </div>
              {groupFormError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>{groupFormError}</span>
                </div>
              )}
            </form>

            {/* فهرست گروه‌های ثبت‌شده */}
            {employeeGroups.length === 0 ? (
              <div className="p-8 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/30 text-center space-y-2">
                <div className="w-11 h-11 rounded-2xl bg-slate-200/70 dark:bg-slate-800 text-slate-500 flex items-center justify-center mx-auto">
                  <Users className="w-5 h-5" />
                </div>
                <div className="text-xs sm:text-sm font-extrabold text-slate-700 dark:text-slate-200">
                  هنوز هیچ گروه پرسنلی ثبت نشده است
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
                  از فرم بالا اولین گروه پرسنلی را ایجاد کنید تا در فرم ثبت و ویرایش مشخصات پرسنل قابل انتخاب باشد.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-xs text-right">
                  <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-extrabold border-b border-slate-200 dark:border-slate-700">
                    <tr>
                      <th className="py-3 px-3.5 w-14 text-center">ردیف</th>
                      <th className="py-3 px-3.5">نام گروه</th>
                      <th className="py-3 px-3.5 text-center w-40">تعداد پرسنل عضو</th>
                      <th className="py-3 px-3.5 text-center w-48">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {employeeGroups.map((grp, idx) => {
                      const memberCount = dbSnapshot.employees.filter(
                        (emp) => emp.groupId === grp.id
                      ).length;
                      const isEditing = editingGroupId === grp.id;

                      return (
                        <tr
                          key={grp.id}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-3 px-3.5 text-center font-bold text-slate-500 tabular-nums">
                            {toPersianDigits(idx + 1)}
                          </td>
                          <td className="py-3 px-3.5">
                            {isEditing ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="text"
                                  value={editingGroupName}
                                  onChange={(e) => {
                                    setEditingGroupName(e.target.value);
                                    if (groupFormError) setGroupFormError(null);
                                  }}
                                  className="flex-1 min-w-[180px] h-9 px-3 rounded-lg border border-blue-400 dark:border-blue-600 bg-white dark:bg-slate-900 text-xs font-extrabold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                                  autoFocus
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    const trimmed = editingGroupName.trim();
                                    if (!trimmed) {
                                      setGroupFormError('نام گروه نمی‌تواند خالی باشد.');
                                      return;
                                    }
                                    if (!onUpdateEmployeeGroup) return;
                                    const res = onUpdateEmployeeGroup(grp.id, trimmed);
                                    if (!res.ok) {
                                      setGroupFormError(res.error || 'خطا در ویرایش نام گروه.');
                                      return;
                                    }
                                    setEditingGroupId(null);
                                    setEditingGroupName('');
                                    setGroupFormError(null);
                                    notify(
                                      `نام گروه به «${trimmed}» تغییر یافت و برای پرسنل عضو به‌روزرسانی شد.`
                                    );
                                  }}
                                  className="px-3 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                                >
                                  ذخیره
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingGroupId(null);
                                    setEditingGroupName('');
                                    setGroupFormError(null);
                                  }}
                                  className="px-3 h-9 rounded-lg bg-slate-200 hover:bg-slate-300 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                                >
                                  انصراف
                                </button>
                              </div>
                            ) : (
                              <span className="font-extrabold text-slate-900 dark:text-white text-xs sm:text-sm">
                                {grp.name}
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-center">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold tabular-nums ${
                                memberCount > 0
                                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800/60'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {toPersianDigits(memberCount)} نفر
                            </span>
                          </td>
                          <td className="py-3 px-3.5 text-center">
                            <div className="inline-flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingGroupId(grp.id);
                                  setEditingGroupName(grp.name);
                                  setGroupFormError(null);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 font-bold text-[11px] cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>ویرایش</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setGroupDeleteTarget(grp);
                                  setGroupDeleteReassignId('');
                                  setGroupFormError(null);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-bold text-[11px] cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>حذف</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* مودال تأیید حذف گروه با مدیریت امن پرسنل عضو */}
          {groupDeleteTarget && (
            <div
              className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
              onClick={() => setGroupDeleteTarget(null)}
            >
              <div
                className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-5 space-y-4 shadow-xl"
                onClick={(e) => e.stopPropagation()}
              >
                {(() => {
                  const memberEmployees = dbSnapshot.employees.filter(
                    (emp) => emp.groupId === groupDeleteTarget.id
                  );
                  const otherGroups = employeeGroups.filter(
                    (g) => g.id !== groupDeleteTarget.id
                  );
                  return (
                    <>
                      <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                        <div className="flex items-center gap-2.5">
                          <div className="w-9 h-9 rounded-xl bg-rose-100 dark:bg-rose-950/70 text-rose-600 flex items-center justify-center shrink-0">
                            <AlertTriangle className="w-5 h-5" />
                          </div>
                          <div>
                            <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                              حذف گروه «{groupDeleteTarget.name}»
                            </h4>
                            <p className="text-[11px] text-slate-500 mt-0.5">
                              تأیید عملیات حذف گروه پرسنلی
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setGroupDeleteTarget(null)}
                          className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-600 flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      {memberEmployees.length > 0 ? (
                        <div className="space-y-3 text-xs">
                          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 space-y-1.5">
                            <div className="font-extrabold">
                              توجه: {toPersianDigits(memberEmployees.length)} نفر از پرسنل عضو این گروه هستند.
                            </div>
                            <p className="text-[11px] leading-relaxed">
                              حذف گروه هیچ‌یک از اطلاعات پرسنل، قراردادها، کارکرد یا فیش‌های حقوقی را حذف نمی‌کند. می‌توانید گروه این افراد را خالی کنید یا آن‌ها را به گروه دیگری منتقل نمایید:
                            </p>
                          </div>

                          <div className="space-y-1.5">
                            <label className="block font-bold text-slate-700 dark:text-slate-200">
                              وضعیت گروه برای {toPersianDigits(memberEmployees.length)} پرسنل عضو پس از حذف:
                            </label>
                            <select
                              value={groupDeleteReassignId}
                              onChange={(e) => setGroupDeleteReassignId(e.target.value)}
                              className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-white"
                            >
                              <option value="">بدون گروه (برداشتن انتساب گروه از این پرسنل)</option>
                              {otherGroups.map((og) => (
                                <option key={og.id} value={og.id}>
                                  انتقال به گروه: {og.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          هیچ پرسنلی به گروه «{groupDeleteTarget.name}» متصل نیست. آیا از حذف این گروه اطمینان دارید؟
                        </p>
                      )}

                      <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() => setGroupDeleteTarget(null)}
                          className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                        >
                          انصراف
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!onDeleteEmployeeGroup) return;
                            const targetName = groupDeleteTarget.name;
                            const res = onDeleteEmployeeGroup(
                              groupDeleteTarget.id,
                              groupDeleteReassignId || null
                            );
                            if (res.ok) {
                              setGroupDeleteTarget(null);
                              setGroupDeleteReassignId('');
                              notify(`گروه «${targetName}» با موفقیت حذف شد.`);
                            } else {
                              setGroupFormError(res.error || 'خطا در حذف گروه.');
                            }
                          }}
                          className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer"
                        >
                          تأیید و حذف گروه
                        </button>
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          )}
        </div>
      )}

      {/* تب تنظیمات پیامک (SMS) و تاریخچه ارسال */}
      {settingsTab === 'sms' && onUpdateSmsSettings && onSendTestSms && onResendSmsLog && onCheckSmsDeliveryStatus && (
        <SmsSettingsView
          smsSettings={smsSettings || getDefaultSmsSettings()}
          smsHistory={smsHistory}
          samplePayrolls={allPayrolls}
          onUpdateSmsSettings={onUpdateSmsSettings}
          onSendTestSms={onSendTestSms}
          onResendSmsLog={onResendSmsLog}
          onCheckDeliveryStatus={onCheckSmsDeliveryStatus}
        />
      )}

      {/* تب بروزرسانی هوشمند برنامه */}
      {settingsTab === 'updates' && (
        <AutoUpdateSettingsView
          appVersionInfo={runtimeVersionInfo}
          dbSnapshot={dbSnapshot}
          onRestoreSnapshot={onRestoreSnapshot}
          onRunAutoBackupNow={onRunAutoBackupNow}
          upgradeHistory={upgradeHistory}
        />
      )}

      {/* تب ۴: راهنما و آموزش */}
      {settingsTab === 'guide' && (
        <GuideAndEducationView
          currentLaw={currentLaw}
          workshops={workshops}
          globalItemConfigs={salaryItemConfigs}
        />
      )}

      {/* تب ۵: درباره برنامه (About) */}
      {settingsTab === 'about' && (
        <div className="space-y-4">
          {/* کارت ۱: معرفی برنامه و نسخه نصب‌شده */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3.5">
                <img
                  src={nasimIconImg}
                  alt="لوگوی حقوق و دستمزد نسیم"
                  className="w-12 h-12 rounded-2xl shadow-md shrink-0 object-contain"
                />
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                    حقوق و دستمزد نسیم
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    مدیریت چندکارگاهی پرسنل، قراردادها، کارکرد، مساعده و وام، محاسبه قانونی حقوق و صدور فیش ۹بخشی
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-[#163B6D] dark:text-sky-300 text-xs font-extrabold tabular-nums">
                  <span>نسخه نصب‌شده:</span>
                  <span dir="ltr">v{runtimeVersionInfo.versionName}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold">
                  {runtimeVersionInfo.platformLabel}
                </span>
              </div>
            </div>

            {/* راهنمای کوتاه و ساده به‌روزرسانی برنامه */}
            <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/70 flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0 mt-0.5">
                <RefreshCw className="w-4 h-4" />
              </div>
              <div className="space-y-1">
                <h4 className="text-xs sm:text-sm font-extrabold text-emerald-950 dark:text-emerald-200">
                  به‌روزرسانی برنامه
                </h4>
                <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                  با انتشار هر نسخه جدید، می‌توانید فایل نصب جدید را دانلود کرده و مستقیماً روی نسخه قبلی نصب کنید. نیازی به حذف نسخه قبلی نیست و اطلاعات و تنظیمات برنامه نیز حفظ خواهند شد.
                </p>
              </div>
            </div>
          </div>

          {/* کارت ۲: طراحی، معماری و معرفی سازنده برنامه */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-3.5">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-[#163B6D] dark:text-sky-300 flex items-center justify-center shrink-0">
                <UserCheck className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  طراحی و توسعه نرم‌افزار: اسلام حسن‌پور
                </h4>
                <p className="text-xs font-bold text-[#163B6D] dark:text-sky-300">
                  اسلام حسن‌پور — پزشک و مهندس نرم‌افزار
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  منطبق بر قانون کار، بخشنامه‌های شورای عالی کار، سازمان تأمین اجتماعی و جدول مالیاتی پلکانی
                </p>
              </div>
            </div>
          </div>

          {/* کارت ۳: فناوری‌های توسعه برنامه (مستندسازی واقعی ساختار پروژه) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2.5 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-[#163B6D] dark:text-sky-300 flex items-center justify-center shrink-0">
                <Layers className="w-4 h-4" />
              </div>
              <div>
                <h4 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  فناوری‌های توسعه برنامه
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  نسخه‌های دسکتاپ، موبایل و وب از یک هسته رابط کاربری و موتور محاسباتی مشترک استفاده می‌کنند.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 space-y-1">
                <div className="font-extrabold text-slate-900 dark:text-white">
                  رابط کاربری (UI)
                </div>
                <div className="text-[#163B6D] dark:text-sky-300 font-bold" dir="ltr">
                  React 19 · Tailwind CSS 4 · Lucide
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  پیاده‌سازی رابط کاربری سریع، مدرن و کاملاً واکنش‌گرا برای نمایشگرهای موبایل و دسکتاپ.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 space-y-1">
                <div className="font-extrabold text-slate-900 dark:text-white">
                  زبان‌های برنامه‌نویسی
                </div>
                <div className="text-[#163B6D] dark:text-sky-300 font-bold" dir="ltr">
                  TypeScript · Rust · Java
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  TypeScript برای هسته مشترک و محاسبات حقوق، Rust برای لایه بومی ویندوز و Java برای پل بومی اندروید.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 space-y-1">
                <div className="font-extrabold text-slate-900 dark:text-white">
                  فناوری نسخه دسکتاپ (ویندوز)
                </div>
                <div className="text-[#163B6D] dark:text-sky-300 font-bold" dir="ltr">
                  Tauri 2 (WebView2) · Electron
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  ساخت فایل نصب سبک و بومی ویندوز با دسترسی مستقیم به پنجره ذخیره فایل سیستم‌عامل.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 space-y-1">
                <div className="font-extrabold text-slate-900 dark:text-white">
                  فناوری نسخه موبایل (اندروید و آیفون)
                </div>
                <div className="text-[#163B6D] dark:text-sky-300 font-bold" dir="ltr">
                  Capacitor 6 · Android SDK
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  اجرای هسته مشترک در قالب اپلیکیشن بومی موبایل همراه با ذخیره مستقیم فایل‌ها و چاپ بومی.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 space-y-1">
                <div className="font-extrabold text-slate-900 dark:text-white">
                  مدیریت و ذخیره‌سازی اطلاعات (Database)
                </div>
                <div className="text-[#163B6D] dark:text-sky-300 font-bold" dir="ltr">
                  {nativePlatform() ? 'SQLite' : 'IndexedDB · LocalStorage'}
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  ذخیره‌سازی کاملاً آفلاین و پایدار روی دستگاه کاربر به‌همراه پشتیبان‌گیری و بازیابی JSON.
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 space-y-1">
                <div className="font-extrabold text-slate-900 dark:text-white">
                  ساخت پروژه و تولید خروجی‌ها
                </div>
                <div className="text-[#163B6D] dark:text-sky-300 font-bold" dir="ltr">
                  Vite 8 · esbuild · jsPDF · html-to-image
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  کامپایل سریع نسخه وب/آفلاین و تولید دقیق فیش حقوقی در قالب‌های PDF، تصویر PNG، HTML و اکسل.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* مودال تأیید پاک‌سازی اطلاعات پیش‌فرض */}
      {showCleanupModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => setShowCleanupModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-xl w-full p-4 sm:p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                    تأیید پاک‌سازی اطلاعات پیش‌فرض (داده‌های نمونه)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    فقط رکوردهای دارای برچسب نمونه حذف می‌شوند و داده‌های واقعی ثبت‌شده توسط شما هرگز حذف نخواهند شد.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="بستن"
                onClick={() => setShowCleanupModal(false)}
                className="w-7 h-7 rounded-full bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="font-bold text-blue-900 dark:text-blue-200">
                توصیه امنیتی: پیش از پاک‌سازی یک نسخه پشتیبان کامل تهیه کنید.
              </span>
              <button
                type="button"
                onClick={handleExportBackupFile}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#163B6D] text-white font-bold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>تهیه پشتیبان فوری</span>
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="font-extrabold text-slate-800 dark:text-slate-200">
                انتخاب دسته‌بندی داده‌های نمونه برای پاک‌سازی:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {(
                  [
                    {
                      key: 'clearWorkshops' as const,
                      label: `کارگاه‌های نمونه (${toPersianDigits(demoInventory.demoWorkshops.length)} مورد)`,
                    },
                    {
                      key: 'clearEmployees' as const,
                      label: `پرسنل نمونه (${toPersianDigits(demoInventory.demoEmployees.length)} نفر)`,
                    },
                    {
                      key: 'clearContracts' as const,
                      label: `قراردادهای نمونه (${toPersianDigits(demoInventory.demoContracts.length)} مورد)`,
                    },
                    {
                      key: 'clearAttendance' as const,
                      label: `کارکردهای نمونه (${toPersianDigits(demoInventory.demoAttendance.length)} مورد)`,
                    },
                    {
                      key: 'clearLoans' as const,
                      label: `وام‌های نمونه (${toPersianDigits(demoInventory.demoLoans.length)} مورد)`,
                    },
                    {
                      key: 'clearSettlements' as const,
                      label: `تسویه‌حساب نمونه (${toPersianDigits(demoInventory.demoSettlements.length)} مورد)`,
                    },
                  ]
                ).map((opt) => (
                  <label
                    key={opt.key}
                    className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-bold cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={cleanupOptions[opt.key]}
                      onChange={(e) =>
                        setCleanupOptions((prev) => ({
                          ...prev,
                          [opt.key]: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-rose-600"
                    />
                    <span>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-900 dark:text-rose-200 cursor-pointer">
              <input
                type="checkbox"
                checked={cleanupConfirmed}
                onChange={(e) => setCleanupConfirmed(e.target.checked)}
                className="w-4 h-4 accent-rose-600 mt-0.5 shrink-0"
              />
              <span>
                تأیید می‌کنم که داده‌های نمونه پیش‌فرض انتخاب‌شده حذف شوند (اطلاعات واقعی ثبت‌شده توسط من و قوانین سالانه محفوظ می‌مانند).
              </span>
            </label>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowCleanupModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="button"
                disabled={!cleanupConfirmed}
                onClick={handleExecuteDemoCleanup}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-45 text-white text-xs font-bold cursor-pointer"
              >
                اجرای پاک‌سازی اطلاعات پیش‌فرض
              </button>
            </div>
          </div>
        </div>
      )}

      {/* مودال افزودن / ویرایش سال مالی */}
      {showFiscalModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowFiscalModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-lg w-full p-4 sm:p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-200 dark:border-slate-800 gap-2">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                {editingFiscalYear
                  ? `ویرایش سال مالی ${toPersianDigits(editingFiscalYear)}`
                  : 'افزودن سال مالی جدید'}
              </h3>
              <button
                type="button"
                aria-label="بستن"
                onClick={() => setShowFiscalModal(false)}
                className="w-7 h-7 rounded-full bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitFiscalYear} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold mb-1">شماره سال مالی (شمسی) *</label>
                  <SmartNumberInput
                    min={1395}
                    max={1450}
                    allowDecimal={false}
                    disabled={editingFiscalYear !== null}
                    value={fyForm.year}
                    onChange={(val) => {
                      const yr = Math.round(val);
                      setFyForm({
                        ...fyForm,
                        year: yr,
                        title: `سال مالی ${toPersianDigits(yr)}`,
                        startDate: `${yr}/01/01`,
                        endDate: `${yr}/12/29`,
                      });
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold tabular-nums disabled:opacity-60"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">عنوان سال مالی *</label>
                  <input
                    type="text"
                    value={fyForm.title}
                    onChange={(e) => setFyForm({ ...fyForm, title: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">تاریخ شروع سال مالی</label>
                  <PersianDatePicker
                    value={fyForm.startDate}
                    onChange={(val) => setFyForm({ ...fyForm, startDate: val })}
                    ariaLabel="تاریخ شروع سال مالی"
                    inputClassName="py-2 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">تاریخ پایان سال مالی</label>
                  <PersianDatePicker
                    value={fyForm.endDate}
                    onChange={(val) => setFyForm({ ...fyForm, endDate: val })}
                    ariaLabel="تاریخ پایان سال مالی"
                    inputClassName="py-2 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold mb-1">
                  سال مبنای قوانین و بخشنامه مرتبط (قابل تفکیک از سال مالی)
                </label>
                <select
                  value={fyForm.lawReferenceYear}
                  onChange={(e) =>
                    setFyForm({ ...fyForm, lawReferenceYear: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                >
                  {selectableLawYears.map((yr) => (
                    <option key={yr} value={yr}>
                      بخشنامه و قوانین سال {toPersianDigits(yr)}
                      {yr === fyForm.year && !availableLawYears.includes(yr)
                        ? ' (ایجاد نسخه قوانین جدید از روی سال قبل)'
                        : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-4 pt-1">
                <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={fyForm.isActive}
                    onChange={(e) => setFyForm({ ...fyForm, isActive: e.target.checked })}
                    className="w-4 h-4 accent-emerald-600"
                  />
                  <span>سال مالی فعال باشد</span>
                </label>
                <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={fyForm.isDefault}
                    onChange={(e) => setFyForm({ ...fyForm, isDefault: e.target.checked })}
                    className="w-4 h-4 accent-amber-600"
                  />
                  <span>تنظیم به‌عنوان سال مالی پیش‌فرض</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowFiscalModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-bold cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white font-bold cursor-pointer"
                >
                  {editingFiscalYear ? 'ذخیره تغییرات سال مالی' : 'ثبت سال مالی جدید'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
