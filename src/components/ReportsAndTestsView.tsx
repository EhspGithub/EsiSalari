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
} from 'lucide-react';
import { CalculatedPayrollResult, Workshop } from '../types/payroll';
import { PayrollDatabaseSnapshot } from '../utils/db';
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
}) => {
  const [section, setSection] = useState<'reports' | 'backup' | 'tests'>(initialSection);
  const [workshopFilter, setWorkshopFilter] = useState<string>('all');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  React.useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const filteredPayrolls = useMemo(() => {
    if (workshopFilter === 'all') return allPayrolls;
    return allPayrolls.filter((p) => p.workshop.id === workshopFilter);
  }, [allPayrolls, workshopFilter]);

  const passedCount = testResults.filter((t) => t.passed).length;
  const totalTests = testResults.length;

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
    setStatusMsg('فایل پشتیبان استاندارد با موفقیت دانلود شد.');
    setTimeout(() => setStatusMsg(null), 5000);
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
          setStatusMsg('بازیابی اطلاعات از فایل پشتیبان با موفقیت کامل در پایگاه داده انجام شد.');
          setTimeout(() => setStatusMsg(null), 5000);
        }
      } catch {
        setStatusMsg('خطا: فرمت فایل پشتیبان معتبر نیست.');
      }
    };
    reader.readAsText(file);
  };

  const totalGross = filteredPayrolls.reduce((s, p) => s + p.grossSalary, 0);
  const totalWorkerIns = filteredPayrolls.reduce((s, p) => s + p.workerInsurance, 0);
  const totalEmployerIns = filteredPayrolls.reduce(
    (s, p) => s + p.employerInsurance + p.unemploymentInsurance,
    0
  );
  const totalTax = filteredPayrolls.reduce((s, p) => s + p.incomeTax, 0);
  const totalNet = filteredPayrolls.reduce((s, p) => s + p.netPayable, 0);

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
            <span>گزارش جامع لیست حقوق، بیمه و مالیات (به تفکیک کارگاه)</span>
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
            <span>پشتیبان‌گیری و بازیابی پایگاه داده</span>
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
              تست و ممیزی خودکار ({toPersianDigits(passedCount)}/{toPersianDigits(totalTests)})
            </span>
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
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>خروجی Excel (CSV)</span>
            </button>
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>چاپ / PDF</span>
            </button>
          </div>
        )}
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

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
        </div>
      )}

      {section === 'backup' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Download className="w-5 h-5 text-blue-600" />
              <span>تهیه نسخه پشتیبان کامل از پایگاه داده</span>
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              کلیه اطلاعات کارگاه‌ها، قراردادها، پرونده پرسنل و تاریخچه قراردادها، کارکردها، قوانین سالانه، فیش‌های قطعی‌شده، وام‌ها و تسویه‌حساب‌ها در پایگاه داده محلی امن نگهداری می‌شوند.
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
              فایل پشتیبان استاندارد تهیه‌شده را انتخاب کنید تا کلیه جداول و سوابق حقوقی با حفظ سازگاری نسخه‌های قبلی فوراً بازیابی شوند.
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
      )}

      {section === 'tests' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                ممیزی و تست خودکار کنترل صحت محاسبات (۱۰ سناریوی الزامی بخش نهم)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                تمامی سناریوها به‌صورت زنده روی موتور محاسباتی مرکزی اجرا و صحت‌سنجی شده‌اند.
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
    </div>
  );
};
