import React, { useMemo, useState } from 'react';
import {
  FileSpreadsheet,
  Printer,
  Database,
  Upload,
  Download,
  CheckCircle2,
  ShieldCheck,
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
} from 'lucide-react';
import {
  CalculatedPayrollResult,
  DemoCleanupOptions,
  DemoCleanupReport,
  FiscalYearRecord,
  Workshop,
} from '../types/payroll';
import { getDemoDataInventory, PayrollDatabaseSnapshot } from '../utils/db';
import { ScenarioTestResult } from '../utils/payrollEngine';
import { formatToman, getMonthName, toPersianDigits } from '../utils/numberToPersianWords';

interface ReportsAndTestsViewProps {
  allPayrolls: CalculatedPayrollResult[];
  workshops: Workshop[];
  selectedYear: number;
  selectedMonth: number;
  dbSnapshot: PayrollDatabaseSnapshot;
  onRestoreSnapshot: (snap: PayrollDatabaseSnapshot) => void;
  testResults: ScenarioTestResult[];
  initialSection?: 'reports' | 'backup' | 'tests';
  fiscalYears: FiscalYearRecord[];
  availableLawYears: number[];
  onSaveFiscalYear: (fy: FiscalYearRecord) => void;
  onSetDefaultFiscalYear: (year: number) => void;
  onToggleFiscalYearActive: (year: number) => void;
  onSelectActiveYear: (year: number) => void;
  onCleanupDemoData: (options: DemoCleanupOptions) => DemoCleanupReport;
}

export const ReportsAndTestsView: React.FC<ReportsAndTestsViewProps> = ({
  allPayrolls,
  workshops,
  selectedYear,
  selectedMonth,
  dbSnapshot,
  onRestoreSnapshot,
  testResults,
  initialSection = 'reports',
  fiscalYears,
  availableLawYears,
  onSaveFiscalYear,
  onSetDefaultFiscalYear,
  onToggleFiscalYearActive,
  onSelectActiveYear,
  onCleanupDemoData,
}) => {
  const [section, setSection] = useState<'reports' | 'backup' | 'tests'>(initialSection);
  const [workshopFilter, setWorkshopFilter] = useState<string>('all');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // وضعیت مودال پاک‌سازی اطلاعات پیش‌فرض (بخش ۱)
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

  // وضعیت فرم افزودن / ویرایش سال مالی (بخش ۲)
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

  React.useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const demoInventory = useMemo(() => getDemoDataInventory(dbSnapshot), [dbSnapshot]);

  const sortedFiscalYears = useMemo(
    () => [...fiscalYears].sort((a, b) => a.year - b.year),
    [fiscalYears]
  );

  const filteredPayrolls = useMemo(() => {
    if (workshopFilter === 'all') return allPayrolls;
    return allPayrolls.filter((p) => p.workshop.id === workshopFilter);
  }, [allPayrolls, workshopFilter]);

  const passedCount = testResults.filter((t) => t.passed).length;
  const totalTests = testResults.length;

  const notify = (msg: string) => {
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 6000);
  };

  const handleExportExcelCsv = () => {
    const headers = [
      'کد پرسنلی',
      'نام و نام خانوادگی',
      'کارگاه محل اشتغال',
      'قرارداد کاری',
      'کد ملی',
      'شماره بیمه',
      'ضریب پاره‌وقت',
      'ضریب کارکرد ماهانه',
      'ضریب نهایی',
      'کارکرد مؤثر (روز)',
      'حقوق ناخالص (تومان)',
      'مشمول بیمه',
      'بیمه سهم کارگر (۷٪)',
      'بیمه سهم کارفرما (۲۰٪)',
      'بیمه بیکاری (۳٪)',
      'مالیات حقوق',
      'جمع کسورات',
      'خالص پرداختی (تومان)',
      'وضعیت فیش',
    ];

    const rows = filteredPayrolls.map((p) => [
      p.employee.personnelCode,
      p.employee.fullName,
      p.workshop.name,
      p.contract?.title || '—',
      p.employee.nationalCode,
      p.employee.insuranceNumber,
      p.partTimeCoefficient,
      p.monthlyWorkCoefficient,
      p.finalCoefficient,
      p.effectivePaidDays,
      p.grossSalary,
      p.insurableSalary,
      p.workerInsurance,
      p.employerInsurance,
      p.unemploymentInsurance,
      p.incomeTax,
      p.totalDeductions,
      p.netPayable,
      p.isFinalized ? 'قطعی' : 'پیشنویس',
    ]);

    const csvContent =
      '\uFEFF' +
      [headers.join(','), ...rows.map((r) => r.map((c) => `"${c}"`).join(','))].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Payroll-Report-${selectedYear}-${selectedMonth}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportBackupFile = () => {
    const jsonStr = JSON.stringify(dbSnapshot, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ParsianPayroll-Backup-${selectedYear}-${selectedMonth}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('فایل پشتیبان استاندارد با موفقیت دانلود شد.');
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

  const totalGross = filteredPayrolls.reduce((s, p) => s + p.grossSalary, 0);
  const totalWorkerIns = filteredPayrolls.reduce((s, p) => s + p.workerInsurance, 0);
  const totalEmployerIns = filteredPayrolls.reduce(
    (s, p) => s + p.employerInsurance + p.unemploymentInsurance,
    0
  );
  const totalTax = filteredPayrolls.reduce((s, p) => s + p.incomeTax, 0);
  const totalNet = filteredPayrolls.reduce((s, p) => s + p.netPayable, 0);

  const selectableLawYears = useMemo(() => {
    const s = new Set<number>([...availableLawYears, fyForm.year]);
    return Array.from(s).sort((a, b) => a - b);
  }, [availableLawYears, fyForm.year]);

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
          <button
            onClick={() => setSection('reports')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              section === 'reports'
                ? 'bg-[#163B6D] text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>گزارش جامع لیست حقوق، بیمه و مالیات</span>
          </button>
          <button
            onClick={() => setSection('tests')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              section === 'tests'
                ? 'bg-[#163B6D] text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <ShieldCheck className="w-4 h-4" />
            <span>
              تست‌ها و کنترل محاسبات ({toPersianDigits(passedCount)}/{toPersianDigits(totalTests)})
            </span>
          </button>
          <button
            onClick={() => setSection('backup')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              section === 'backup'
                ? 'bg-[#163B6D] text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Database className="w-4 h-4" />
            <span>پشتیبانی، پاک‌سازی نمونه و سال مالی</span>
          </button>
        </div>

        {section === 'reports' && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={workshopFilter}
              onChange={(e) => setWorkshopFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
            >
              <option value="all">همه کارگاه‌ها ({toPersianDigits(workshops.length)})</option>
              {workshops.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>

            <button
              onClick={handleExportExcelCsv}
              disabled={filteredPayrolls.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>خروجی Excel (CSV)</span>
            </button>
            <button
              onClick={() => window.print()}
              disabled={filteredPayrolls.length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#163B6D] hover:bg-[#102C54] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>چاپ گزارش</span>
            </button>
          </div>
        )}
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* بخش گزارش‌ها */}
      {section === 'reports' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              جدول تجمیعی حقوق، بیمه تأمین اجتماعی و مالیات — {getMonthName(selectedMonth)}{' '}
              {toPersianDigits(selectedYear)}
            </h3>
            <span className="text-xs text-slate-500">
              تعداد رکوردها: {toPersianDigits(filteredPayrolls.length)} نفر
            </span>
          </div>

          {filteredPayrolls.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 space-y-2">
              <div className="font-bold text-slate-700 dark:text-slate-300">
                هیچ پرسنلی برای گزارش‌گیری در این فیلتر ثبت نشده است.
              </div>
              <p>
                در بخش «پرسنل و کارگاه» کارمند جدید تعریف کنید تا جدول حقوق و دستمزد به‌صورت خودکار محاسبه شود.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                    <th className="py-3 px-3 text-right">نام پرسنل و کارگاه</th>
                    <th className="py-3 px-3 text-center">ضرایب (پاره‌وقت / ماهانه)</th>
                    <th className="py-3 px-3 text-center">حقوق ناخالص</th>
                    <th className="py-3 px-3 text-center">بیمه کارگر (۷٪)</th>
                    <th className="py-3 px-3 text-center">بیمه کارفرما + بیکاری</th>
                    <th className="py-3 px-3 text-center">مالیات</th>
                    <th className="py-3 px-3 text-center">جمع کسورات</th>
                    <th className="py-3 px-3 text-center">خالص پرداختی</th>
                    <th className="py-3 px-3 text-center">وضعیت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredPayrolls.map((p) => (
                    <tr key={p.employee.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {p.employee.fullName}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {p.workshop.name} · {p.contract?.code || '—'}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center tabular-nums">
                        <div className="font-semibold">
                          {toPersianDigits(p.effectivePaidDays)} روز ({toPersianDigits(p.weeklyWorkHours)} ساعت)
                        </div>
                        <div className="text-[10px] text-slate-500">
                          نهایی: {toPersianDigits((p.finalCoefficient * 100).toFixed(1))}٪
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center tabular-nums font-bold">
                        {formatToman(p.grossSalary)}
                      </td>
                      <td className="py-3 px-3 text-center tabular-nums text-rose-600 font-semibold">
                        {formatToman(p.workerInsurance)}
                      </td>
                      <td className="py-3 px-3 text-center tabular-nums text-slate-600 dark:text-slate-400">
                        {formatToman(p.employerInsurance + p.unemploymentInsurance)}
                      </td>
                      <td className="py-3 px-3 text-center tabular-nums text-rose-600 font-semibold">
                        {formatToman(p.incomeTax)}
                      </td>
                      <td className="py-3 px-3 text-center tabular-nums text-rose-700 font-bold">
                        {formatToman(p.totalDeductions)}
                      </td>
                      <td className="py-3 px-3 text-center tabular-nums font-extrabold text-emerald-700 dark:text-emerald-400">
                        {formatToman(p.netPayable)}
                      </td>
                      <td className="py-3 px-3 text-center">
                        {p.isFinalized ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                            <Lock className="w-3 h-3" /> قطعی
                          </span>
                        ) : (
                          <span className="text-[11px] text-slate-500">پیشنویس</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-100 dark:bg-slate-800 font-extrabold text-slate-900 dark:text-white border-t-2 border-slate-300">
                    <td className="py-3 px-3">جمع کل فیلتر فعلی</td>
                    <td className="py-3 px-3 text-center">—</td>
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
                    <td className="py-3 px-3 text-center tabular-nums">
                      {formatToman(totalGross - totalNet)}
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
      )}

      {/* بخش پشتیبانی و تنظیمات: ۱) پشتیبان‌گیری ۲) پاک‌سازی داده‌های پیش‌فرض ۳) مدیریت سال مالی */}
      {section === 'backup' && (
        <div className="space-y-6">
          {/* ۱. پشتیبان‌گیری و بازیابی پایگاه داده */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Download className="w-5 h-5 text-blue-600" />
                <span>تهیه نسخه پشتیبان کامل از پایگاه داده</span>
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                کلیه اطلاعات کارگاه‌ها، سال‌های مالی، قراردادها، پرونده پرسنل، کارکردها، تنظیمات حقوق و مزایا، قوانین سالانه، فیش‌های قطعی‌شده، وام‌ها و تسویه‌حساب‌ها در فایل JSON امن ذخیره می‌شوند.
              </p>
              <button
                onClick={handleExportBackupFile}
                className="px-5 py-2.5 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>دانلود فایل پشتیبان (.json)</span>
              </button>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Upload className="w-5 h-5 text-emerald-600" />
                <span>بازیابی اطلاعات از فایل پشتیبان</span>
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                فایل پشتیبان استاندارد تهیه‌شده را انتخاب کنید تا کلیه جداول و سوابق حقوقی با حفظ سازگاری نسخه‌های قبلی (v1.0 و v1.1) فوراً بازیابی شوند.
              </p>
              <label className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer">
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

          {/* ۲. مدیریت سال مالی (بخش ۲ اصلاحیه) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
                  <CalendarRange className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    مدیریت سال مالی
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    افزودن سال‌های مالی جدید (مانند ۱۴۰۶ و سال‌های آتی)، تنظیم سال پیش‌فرض و اتصال مستقل هر سال مالی به سال مبنای قوانین بدون تغییر در سوابق سال‌های قبل.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={openAddFiscalYearModal}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold shadow-sm cursor-pointer"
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
                          <div className="flex items-center gap-2">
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
                              title={fy.isDefault ? 'سال پیش‌فرض قابل غیرفعال‌سازی نیست' : 'فعال/غیرفعال کردن'}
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

          {/* ۳. مدیریت اطلاعات پیش‌فرض و پاک‌سازی داده‌های نمونه (بخش ۱ اصلاحیه) */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-rose-200 dark:border-rose-900/60 p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    مدیریت اطلاعات پیش‌فرض و پاک‌سازی داده‌های نمونه
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 max-w-2xl leading-relaxed">
                    کاربرانی که قصد دارند سامانه را از صفر و صرفاً با کارگاه‌ها و پرسنل واقعی خود شروع کنند، می‌توانند کلیه داده‌های پیش‌فرض (نمونه) را بدون آسیب به اطلاعات واقعی خود پاک‌سازی نمایند.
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

            {/* آمار تفکیکی داده‌های نمونه در برابر داده‌های واقعی */}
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
              <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  تمامی داده‌های نمونه پیش‌فرض پاک‌سازی شده‌اند و سامانه در حالت پاک و آماده ثبت اطلاعات واقعی شماست.
                </span>
              </div>
            )}

            {lastCleanupReport && (
              <div className="p-4 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs space-y-2">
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

      {/* بخش تست‌ها و کنترل محاسبات */}
      {section === 'tests' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                تست‌ها و کنترل خودکار صحت محاسبات ({toPersianDigits(totalTests)} سناریوی الزامی)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                تمامی سناریوها شامل ضرایب سه‌گانه، نوبت‌کاری، آیتم‌های سفارشی، جداسازی کارمند/ماه و فرمول‌ها به‌صورت زنده روی موتور محاسباتی مرکزی بررسی می‌شوند.
              </p>
            </div>
            <span
              className={`text-xs font-extrabold ${
                passedCount === totalTests
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              نتیجه کل: {toPersianDigits(passedCount)} از {toPersianDigits(totalTests)} سناریو موفق
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2.5 px-3 text-center w-14">شماره</th>
                  <th className="py-2.5 px-3 text-right">عنوان سناریوی تست</th>
                  <th className="py-2.5 px-3 text-right">معیار مورد انتظار</th>
                  <th className="py-2.5 px-3 text-right">خروجی واقعی موتور محاسباتی</th>
                  <th className="py-2.5 px-3 text-center">وضعیت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {testResults.map((tr) => (
                  <tr
                    key={tr.id}
                    className={
                      tr.passed
                        ? 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        : 'bg-rose-50/70 dark:bg-rose-950/30'
                    }
                  >
                    <td className="py-2.5 px-3 text-center font-bold tabular-nums">
                      {toPersianDigits(tr.id)}
                    </td>
                    <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-white">
                      {tr.title}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                      {tr.expectedSummary}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-slate-800 dark:text-slate-200">
                      {tr.actualSummary}
                    </td>
                    <td className="py-2.5 px-3 text-center">
                      {tr.passed ? (
                        <span className="text-emerald-700 dark:text-emerald-400 font-extrabold">
                          ✓ موفق
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-700 dark:text-rose-400 font-extrabold">
                          <AlertTriangle className="w-3.5 h-3.5" /> ناموفق
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* مودال تأیید پاک‌سازی اطلاعات پیش‌فرض */}
      {showCleanupModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-xl w-full p-6 space-y-5">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    تأیید پاک‌سازی اطلاعات پیش‌فرض (داده‌های نمونه)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    فقط رکوردهای دارای برچسب نمونه حذف می‌شوند و داده‌های واقعی ثبت‌شده توسط شما هرگز حذف نخواهند شد.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowCleanupModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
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
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                {editingFiscalYear
                  ? `ویرایش سال مالی ${toPersianDigits(editingFiscalYear)}`
                  : 'افزودن سال مالی جدید'}
              </h3>
              <button
                type="button"
                onClick={() => setShowFiscalModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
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
