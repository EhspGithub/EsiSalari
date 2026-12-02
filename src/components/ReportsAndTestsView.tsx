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
} from 'lucide-react';
import {
  AnnualLaw,
  CalculatedPayrollResult,
  DemoCleanupOptions,
  DemoCleanupReport,
  FiscalYearRecord,
  PayslipStampAlignment,
  SalaryItemConfig,
  Workshop,
  WorkshopPayslipAppearance,
} from '../types/payroll';
import { getDemoDataInventory, PayrollDatabaseSnapshot } from '../utils/db';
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
import { computePeriodReportRows } from '../utils/payslipHelpers';
import {
  downloadDataFileCrossPlatform,
  printPayrollPeriodReport,
} from '../utils/payslipExport';
import { validateAndReadImageFile } from '../utils/imageUpload';
import { GuideAndEducationView } from './GuideAndEducationView';

export type SettingsTabId =
  | 'backup'
  | 'fiscal_years'
  | 'payslip_appearance'
  | 'guide'
  | 'about';

interface ReportsAndTestsViewProps {
  mode: 'reports' | 'settings_guide';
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
  const [workshopFilter, setWorkshopFilter] = useState<string>('all');
  const [reportYear, setReportYear] = useState<number>(selectedYear);
  const [reportPeriodMode, setReportPeriodMode] = useState<'single' | 'range'>('single');
  const [reportMonth, setReportMonth] = useState<number>(selectedMonth);
  const [reportFromMonth, setReportFromMonth] = useState<number>(1);
  const [reportToMonth, setReportToMonth] = useState<number>(Math.max(1, selectedMonth));
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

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
    ]);
    return Array.from(years).sort((a, b) => a - b);
  }, [sortedFiscalYears, availableLawYears, selectedYear, reportYear]);

  const effectiveFromMonth = reportPeriodMode === 'single' ? reportMonth : reportFromMonth;
  const effectiveToMonth = reportPeriodMode === 'single' ? reportMonth : reportToMonth;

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

  const handleImportBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const parsed = JSON.parse(String(ev.target?.result));
        if (parsed && Array.isArray(parsed.employees) && Array.isArray(parsed.workshops)) {
          onRestoreSnapshot(parsed as PayrollDatabaseSnapshot);
          notify('بازیابی اطلاعات از فایل پشتیبان با موفقیت کامل در پایگاه داده انجام شد.');
        }
      } catch {
        notify('خطا: فرمت فایل پشتیبان معتبر نیست.');
      }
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
      endDate: `${nextYear}/12/29`,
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

  // حالت ۱: منوی مستقل «گزارش و آمار» (با فیلتر مستقل کارگاه، سال مالی و ماه / بازه چندماهه)
  if (mode === 'reports') {
    const isMultiMonth = periodReport.months.length > 1;

    return (
      <div id="printable-report-area" className="space-y-4">
        <div className="bg-gradient-to-l from-[#12335D] to-[#1D4E89] dark:from-[#0F294A] dark:to-[#183C6E] text-white rounded-2xl border border-[#1E4F8A]/40 shadow-sm px-4 py-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 text-sky-200 flex items-center justify-center shrink-0">
                <FileSpreadsheet className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
                  گزارش لیست حقوق، بیمه و مالیات ({periodReport.periodLabel})
                </h2>
                <p className="text-[11px] text-sky-100/85">
                  فیلتر مستقل سال مالی، کارگاه و بازه ماهانه ({toPersianDigits(periodReport.rows.length)} نفر)
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto no-print">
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
          </div>

          {/* نوار فیلترهای مستقل گزارش‌گیری (کارگاه، سال مالی، نوع دوره و ماه / بازه ماه) */}
          <div className="grid grid-cols-2 lg:flex lg:flex-wrap items-end gap-2 sm:gap-2.5 pt-2.5 border-t border-white/15">
            <div className="min-w-0 lg:min-w-[180px]">
              <label className="block text-[10px] font-bold text-sky-100 mb-1">
                کارگاه
              </label>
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

            <div className="col-span-2 sm:col-span-1 lg:w-auto">
              <label className="block text-[10px] font-bold text-sky-100 mb-1">
                نوع بازه زمانی
              </label>
              <div className="grid grid-cols-2 p-0.5 h-9 rounded-xl border border-white/25 bg-white dark:bg-slate-900">
                <button
                  type="button"
                  onClick={() => setReportPeriodMode('single')}
                  className={`px-2.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    reportPeriodMode === 'single'
                      ? 'bg-[#163B6D] text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  ماه مشخص
                </button>
                <button
                  type="button"
                  onClick={() => setReportPeriodMode('range')}
                  className={`px-2.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    reportPeriodMode === 'range'
                      ? 'bg-[#163B6D] text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  بازه چندماهه
                </button>
              </div>
            </div>

            {reportPeriodMode === 'single' ? (
              <div className="col-span-2 sm:col-span-1 lg:min-w-[140px]">
                <label className="block text-[10px] font-bold text-sky-100 mb-1">
                  ماه گزارش
                </label>
                <select
                  value={reportMonth}
                  onChange={(e) => setReportMonth(Number(e.target.value))}
                  className="w-full px-2.5 h-9 rounded-xl border border-white/25 bg-white dark:bg-slate-900 text-slate-900 dark:text-white text-xs font-bold"
                >
                  {PERSIAN_MONTHS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <>
                <div className="min-w-0 lg:min-w-[130px]">
                  <label className="block text-[10px] font-bold text-sky-100 mb-1">
                    از ماه
                  </label>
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
                  <label className="block text-[10px] font-bold text-sky-100 mb-1">
                    تا ماه
                  </label>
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

            <div className="col-span-2 lg:mr-auto flex items-center justify-between lg:justify-end gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 h-9 rounded-xl bg-white/15 border border-white/20 text-[11px] font-bold text-white">
                <CalendarRange className="w-3.5 h-3.5 text-sky-200 shrink-0" />
                <span>دوره فعال: {periodReport.periodLabel}</span>
              </span>
            </div>
          </div>
        </div>

        {/* کارت‌های خلاصه آماری دوره انتخاب‌شده */}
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
            <div className="text-[11px] text-emerald-800 dark:text-emerald-300">جمع خالص پرداختی</div>
            <div className="text-sm sm:text-base font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300 mt-1">
              {formatToman(totalNet)} ت
            </div>
          </div>
        </div>

        {/* جدول تجمیعی گزارش دوره انتخاب‌شده */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
          {periodReport.rows.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 space-y-2">
              <div className="font-bold text-slate-700 dark:text-slate-300">
                هیچ پرسنلی برای گزارش‌گیری در این فیلتر ثبت نشده است.
              </div>
              <p>
                در بخش «پرسنل و کارگاه» کارمند جدید تعریف کنید یا فیلتر کارگاه را تغییر دهید.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                    <th className="py-3 px-3 text-right">نام پرسنل و کارگاه</th>
                    <th className="py-3 px-3 text-center">
                      {isMultiMonth ? 'جمع کارکرد دوره' : 'ضرایب (پاره‌وقت / ماهانه)'}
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
                      <tr key={r.employee.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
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
                              ? ` (${toPersianDigits(r.monthsCount)} ماه)`
                              : ` (${toPersianDigits(r.weeklyWorkHours)} ساعت)`}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {isMultiMonth ? 'میانگین ضریب:' : 'نهایی:'}{' '}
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
                              وام: {formatToman(r.loanDeduction)} · مساعده: {formatToman(r.advanceDeduction)}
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
                          {isMultiMonth ? (
                            <span
                              className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                                r.finalizedMonthsCount === r.monthsCount
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : r.finalizedMonthsCount > 0
                                  ? 'text-sky-700 dark:text-sky-400'
                                  : 'text-slate-500'
                              }`}
                            >
                              {r.finalizedMonthsCount === r.monthsCount && <Lock className="w-3 h-3" />}
                              {toPersianDigits(r.finalizedMonthsCount)} از {toPersianDigits(r.monthsCount)} نهایی
                            </span>
                          ) : r.finalizedMonthsCount === 1 ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                              <Lock className="w-3 h-3" /> نهایی
                            </span>
                          ) : r.draftMonthsCount === 1 ? (
                            <span className="text-[11px] font-bold text-sky-700 dark:text-sky-400">
                              ثبت موقت
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-500">پیش‌نویس</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="bg-slate-100 dark:bg-slate-800 font-extrabold text-slate-900 dark:text-white border-t-2 border-slate-300">
                    <td className="py-3 px-3">جمع کل ({periodReport.periodLabel})</td>
                    <td className="py-3 px-3 text-center tabular-nums">
                      {toPersianDigits(periodReport.rows.length)} نفر
                    </td>
                    <td className="py-3 px-3 text-center tabular-nums">{formatToman(totalGross)}</td>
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
      </div>
    );
  }

  // حالت ۲: منوی یکپارچه «تنظیمات و راهنما» (۴ تب منظم: پشتیبانی و پاکسازی، سال مالی، تنظیمات ظاهر فیش حقوقی، راهنما و آموزش)
  return (
    <div className="space-y-4">
      <div className="bg-gradient-to-l from-[#12335D] to-[#1D4E89] dark:from-[#0F294A] dark:to-[#183C6E] text-white rounded-2xl border border-[#1E4F8A]/40 shadow-sm px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 text-sky-200 flex items-center justify-center shrink-0">
            <BookOpen className="w-4 h-4" />
          </div>
          <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
            تنظیمات و راهنما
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
            onClick={() => handleSelectSettingsTab('guide')}
            className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              settingsTab === 'guide'
                ? 'bg-white text-[#12335D] shadow-xs'
                : 'text-white/90 hover:bg-white/15'
            }`}
          >
            <BookOpen className="w-4 h-4 shrink-0" />
            <span>راهنما و آموزش</span>
          </button>

          <button
            type="button"
            onClick={() => handleSelectSettingsTab('about')}
            className={`inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer col-span-2 sm:col-span-1 ${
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

      {/* تب ۱: پشتیبانی، بازیابی و پاکسازی داده‌های نمونه */}
      {settingsTab === 'backup' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3.5">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Download className="w-5 h-5 text-blue-600" />
                <span>تهیه نسخه پشتیبان کامل از پایگاه داده</span>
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

      {/* تب ۴: راهنما و آموزش */}
      {settingsTab === 'guide' && (
        <GuideAndEducationView
          currentLaw={currentLaw}
          workshops={workshops}
          globalItemConfigs={salaryItemConfigs}
        />
      )}

      {/* تب ۵: درباره برنامه (About) — نمایش پویا و بلادرنگ نسخه واقعی APK نصب‌شده و وضعیت به‌روزرسانی مستقیم */}
      {settingsTab === 'about' && (
        <div className="space-y-5">
          {/* کارت اصلی معرفی و نسخه واقعی نصب‌شده */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#12335D] to-[#2574F5] text-white flex items-center justify-center shadow-md shrink-0">
                  <Smartphone className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                    اپلیکیشن حقوق و دستمزد نسیم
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
                  <span>({toPersianDigits(runtimeVersionInfo.versionName)})</span>
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-extrabold tabular-nums">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>کد ساخت (versionCode): {toPersianDigits(runtimeVersionInfo.versionCode)}</span>
                </span>
              </div>
            </div>

            {/* جدول مشخصات فنی و منشأ خوانش نسخه واقعی */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-1">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  شماره نسخه واقعی (versionName)
                </div>
                <div className="text-base font-extrabold text-slate-900 dark:text-white tabular-nums flex items-center gap-2">
                  <span dir="ltr">v{runtimeVersionInfo.versionName}</span>
                  <span className="text-xs text-blue-600 dark:text-sky-400">
                    (نسخه {toPersianDigits(runtimeVersionInfo.versionName)})
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-1">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  کد نسخه عددی اندروید (versionCode)
                </div>
                <div className="text-base font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {toPersianDigits(runtimeVersionInfo.versionCode)}{' '}
                  <span className="text-[11px] font-normal text-slate-500" dir="ltr">
                    ({runtimeVersionInfo.versionCode})
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-1">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  شناسه بسته یکتا (Application ID)
                </div>
                <div
                  className="text-xs font-extrabold text-slate-900 dark:text-white font-mono truncate"
                  dir="ltr"
                >
                  {runtimeVersionInfo.packageName}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-1">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  پلتفرم و محیط اجرای فعلی
                </div>
                <div className="text-xs font-extrabold text-[#163B6D] dark:text-sky-300">
                  {runtimeVersionInfo.platformLabel}
                </div>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-extrabold text-blue-950 dark:text-blue-200 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
                  <span>منبع استعلام پویا و بلادرنگ شماره نسخه:</span>
                </div>
                <span className="px-2.5 py-0.5 rounded-md bg-blue-100 dark:bg-blue-900/70 text-blue-900 dark:text-blue-200 text-[11px] font-bold">
                  {runtimeVersionInfo.source === 'android_package_manager'
                    ? 'PackageManager بومی اندروید'
                    : runtimeVersionInfo.source === 'tauri_package_info'
                      ? 'هسته بومی Tauri 2'
                      : runtimeVersionInfo.source === 'electron_app_getversion'
                        ? 'هسته بومی Electron'
                        : 'متادیتای زمان ساخت بسته (Build Metadata)'}
                </span>
              </div>
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                {runtimeVersionInfo.sourceLabel}. این شماره نسخه متن ثابت دستی نیست، بلکه در نسخه اندروید مستقیماً از طریق پل بومی{' '}
                <code className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-800 font-mono text-[11px]" dir="ltr">
                  NasimAndroidBridge.getInstalledPackageInfoJson()
                </code>{' '}
                از اطلاعات واقعی فایل APK نصب‌شده روی سیستم‌عامل اندروید خوانده می‌شود.
              </p>

              {(runtimeVersionInfo.deviceModel ||
                runtimeVersionInfo.androidRelease ||
                runtimeVersionInfo.firstInstallTime ||
                runtimeVersionInfo.lastUpdateTime) && (
                <div className="pt-2 border-t border-blue-200/70 dark:border-blue-800/60 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-slate-700 dark:text-slate-300">
                  {runtimeVersionInfo.deviceModel && (
                    <div>
                      <span className="font-bold">مدل دستگاه اندرویدی: </span>
                      <span dir="ltr">{runtimeVersionInfo.deviceModel}</span>
                      {runtimeVersionInfo.androidRelease
                        ? ` (Android ${runtimeVersionInfo.androidRelease})`
                        : ''}
                    </div>
                  )}
                  {runtimeVersionInfo.firstInstallTime && (
                    <div>
                      <span className="font-bold">زمان اولین نصب APK: </span>
                      <span>
                        {new Date(runtimeVersionInfo.firstInstallTime).toLocaleString('fa-IR')}
                      </span>
                    </div>
                  )}
                  {runtimeVersionInfo.lastUpdateTime && (
                    <div>
                      <span className="font-bold">زمان آخرین به‌روزرسانی APK: </span>
                      <span>
                        {new Date(runtimeVersionInfo.lastUpdateTime).toLocaleString('fa-IR')}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* کارت تضمین به‌روزرسانی مستقیم اندروید (Update بدون نیاز به Uninstall) و حفظ داده‌ها */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-emerald-200 dark:border-emerald-900/70 p-5 space-y-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 flex items-center justify-center shrink-0">
                  <RefreshCw className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    سازوکار دائمی به‌روزرسانی مستقیم اندروید (In-Place APK Update)
                  </h4>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-bold">
                    نصب نسخه‌های جدید با گزینه Update بدون نیاز به حذف (Uninstall) نسخه قبلی
                  </p>
                </div>
              </div>

              <ul className="text-xs text-slate-600 dark:text-slate-300 space-y-2 leading-relaxed list-disc list-inside">
                <li>
                  <span className="font-bold text-slate-900 dark:text-white">
                    امضای دیجیتال دائمی و یکسان (Permanent Signing Key):
                  </span>{' '}
                  تمامی نسخه‌های APK با کلید امضای اختصاصی و ثابت سامانه نسیم امضا می‌شوند تا اندروید همیشه بسته جدید را ادامه معتبر نسخه قبلی تشخیص دهد.
                </li>
                <li>
                  <span className="font-bold text-slate-900 dark:text-white">
                    افزایش خودکار کد نسخه (Strictly Increasing versionCode):
                  </span>{' '}
                  کد نسخه عددی طبق فرمول{' '}
                  <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[11px]" dir="ltr">
                    major × 10000 + minor × 100 + patch
                  </code>{' '}
                  به‌صورت خودکار از نسخه برنامه محاسبه می‌شود (در این نسخه:{' '}
                  <span className="font-bold tabular-nums">
                    {toPersianDigits(runtimeVersionInfo.versionCode)}
                  </span>
                  ).
                </li>
                <li>
                  <span className="font-bold text-slate-900 dark:text-white">
                    شناسه بسته ثابت:
                  </span>{' '}
                  شناسه{' '}
                  <code className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-[11px]" dir="ltr">
                    ir.nasim.payroll
                  </code>{' '}
                  در تمام نسخه‌ها ثابت است و هنگام اجرای فایل APK جدید، سیستم‌عامل اندروید مستقیماً دکمه{' '}
                  <span className="font-extrabold text-emerald-700 dark:text-emerald-400">
                    Update (به‌روزرسانی)
                  </span>{' '}
                  را نمایش می‌دهد.
                </li>
              </ul>

              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px] space-y-1">
                <div className="font-bold text-slate-700 dark:text-slate-300">
                  اثر انگشت گواهی امضای دائمی APK (SHA-256 Certificate Fingerprint):
                </div>
                <div
                  className="font-mono text-[10px] text-slate-600 dark:text-slate-400 break-all select-all"
                  dir="ltr"
                >
                  {runtimeVersionInfo.signingSha256}
                </div>
              </div>
            </div>

            {/* کارت وضعیت پایگاه داده محلی و تضمین حفظ ۱۰۰٪ اطلاعات در به‌روزرسانی‌ها */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 flex items-center justify-center shrink-0">
                    <Database className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      حفظ خودکار اطلاعات کاربر در به‌روزرسانی‌ها
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      معماری ذخیره‌سازی دوگانه IndexedDB + LocalStorage Mirror
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleExportBackupFile}
                  className="px-3 py-1.5 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>پشتیبان فوری</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <div className="text-[11px] text-slate-500">کارگاه‌های ثبت‌شده</div>
                  <div className="text-base font-extrabold tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {toPersianDigits(dbSnapshot.workshops.length)}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <div className="text-[11px] text-slate-500">پرسنل سامانه</div>
                  <div className="text-base font-extrabold tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {toPersianDigits(dbSnapshot.employees.length)}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <div className="text-[11px] text-slate-500">قراردادهای کاری</div>
                  <div className="text-base font-extrabold tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {toPersianDigits(dbSnapshot.contracts.length)}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <div className="text-[11px] text-slate-500">سوابق کارکرد ماهانه</div>
                  <div className="text-base font-extrabold tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {toPersianDigits(dbSnapshot.attendanceRecords.length)}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <div className="text-[11px] text-slate-500">فیش‌های نهایی‌شده</div>
                  <div className="text-base font-extrabold tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {toPersianDigits(dbSnapshot.finalizedPayslips.length)}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <div className="text-[11px] text-slate-500">وام، مساعده و سال مالی</div>
                  <div className="text-base font-extrabold tabular-nums text-slate-900 dark:text-white mt-0.5">
                    {toPersianDigits(dbSnapshot.loans.length)} وام ·{' '}
                    {toPersianDigits(dbSnapshot.fiscalYears.length)} سال
                  </div>
                </div>
              </div>

              {upgradeHistory.length > 0 && (
                <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-[11px] space-y-1.5">
                  <div className="font-extrabold text-emerald-900 dark:text-emerald-200">
                    تاریخچه ارتقا و تأیید حفظ داده‌ها در این دستگاه:
                  </div>
                  <div className="space-y-1 max-h-28 overflow-y-auto">
                    {upgradeHistory.slice(0, 5).map((item, idx) => (
                      <div
                        key={`${item.toVersion}-${idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 text-slate-700 dark:text-slate-300"
                      >
                        <span>
                          {item.fromVersion ? (
                            <>
                              ارتقا از <strong dir="ltr">v{item.fromVersion}</strong> به{' '}
                              <strong dir="ltr">v{item.toVersion}</strong> (کد{' '}
                              {toPersianDigits(item.toVersionCode)})
                            </>
                          ) : (
                            <>
                              نصب/تأیید نسخه <strong dir="ltr">v{item.toVersion}</strong> (کد{' '}
                              {toPersianDigits(item.toVersionCode)})
                            </>
                          )}
                        </span>
                        <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                          حفظ کامل ({toPersianDigits(item.preservedWorkshops)} کارگاه،{' '}
                          {toPersianDigits(item.preservedEmployees)} پرسنل،{' '}
                          {toPersianDigits(item.preservedAttendance)} کارکرد)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* شناسنامه طراحی و توسعه */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="space-y-0.5">
              <div className="font-extrabold text-slate-900 dark:text-white">
                طراحی و معماری سامانه: دکتر (مهندس) حسن‌پور
              </div>
              <div className="text-slate-500">
                منطبق بر قانون کار جمهوری اسلامی ایران، بخشنامه‌های شورای عالی کار، سازمان تأمین اجتماعی و جدول مالیاتی پلکانی
              </div>
            </div>
            <div className="text-[11px] font-bold text-[#163B6D] dark:text-sky-300 tabular-nums" dir="ltr">
              NasimPayroll v{runtimeVersionInfo.versionName} (Build {runtimeVersionInfo.versionCode})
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
                  <input
                    type="number"
                    min={1395}
                    max={1450}
                    disabled={editingFiscalYear !== null}
                    value={fyForm.year}
                    onChange={(e) => {
                      const yr = Number(e.target.value);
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
                  <input
                    type="text"
                    value={fyForm.startDate}
                    onChange={(e) => setFyForm({ ...fyForm, startDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">تاریخ پایان سال مالی</label>
                  <input
                    type="text"
                    value={fyForm.endDate}
                    onChange={(e) => setFyForm({ ...fyForm, endDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 tabular-nums"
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
