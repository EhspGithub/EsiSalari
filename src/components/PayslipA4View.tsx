import React from 'react';
import { Printer, FileCode2, Lock, CheckCircle2 } from 'lucide-react';
import { CalculatedPayrollResult } from '../types/payroll';
import { formatToman, getMonthName, toPersianDigits } from '../utils/numberToPersianWords';

interface PayslipA4ViewProps {
  payroll: CalculatedPayrollResult;
  allPayrolls?: CalculatedPayrollResult[];
  selectedEmployeeId?: string;
  onSelectEmployee?: (empId: string) => void;
  onFinalizePayslip?: (payroll: CalculatedPayrollResult) => void;
  compactPreview?: boolean;
}

export const PayslipA4View: React.FC<PayslipA4ViewProps> = ({
  payroll,
  allPayrolls = [],
  selectedEmployeeId,
  onSelectEmployee,
  onFinalizePayslip,
  compactPreview = false,
}) => {
  const { employee, workshop, attendance, contract } = payroll;

  const employmentLabel =
    employee.employmentType === 'official'
      ? 'رسمی'
      : employee.employmentType === 'contractual'
      ? 'قراردادی'
      : employee.employmentType === 'project'
      ? 'پیمانی'
      : 'ساعتی';

  const handlePrintA4 = () => {
    window.print();
  };

  const handleDownloadStandalonePayslipHtml = () => {
    const el = document.getElementById('printable-payslip-area');
    if (!el) return;

    const htmlContent = `<!doctype html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>فیش حقوقی ${employee.fullName} - ${getMonthName(attendance.month)} ${toPersianDigits(attendance.year)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    body { font-family: 'Vazirmatn', Tahoma, sans-serif; direction: rtl; background: #f1f5f9; padding: 24px; }
    @media print { body { background: white; padding: 0; } .no-print { display: none !important; } }
  </style>
</head>
<body>
  <div class="max-w-5xl mx-auto mb-4 flex justify-between items-center no-print">
    <h1 class="font-bold text-slate-800">نسخه HTML مستقل فیش حقوقی</h1>
    <button onclick="window.print()" class="px-4 py-2 bg-blue-900 text-white rounded-lg font-medium cursor-pointer">چاپ فیش (A4)</button>
  </div>
  <div class="max-w-5xl mx-auto">${el.outerHTML}</div>
</body>
</html>`;

    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Payslip-${employee.personnelCode}-${attendance.year}-${attendance.month}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const showCoefficientStrip =
    payroll.partTimeCoefficient < 1 ||
    payroll.monthlyWorkCoefficient < 1 ||
    attendance.shiftWorkPercent > 0 ||
    Boolean(contract);

  return (
    <div className="w-full">
      {!compactPreview && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 no-print">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              انتخاب پرسنل جهت مشاهده و چاپ فیش:
            </span>
            {allPayrolls.length > 0 && onSelectEmployee && (
              <select
                value={selectedEmployeeId || employee.id}
                onChange={(e) => onSelectEmployee(e.target.value)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {allPayrolls.map((p) => (
                  <option key={p.employee.id} value={p.employee.id}>
                    {p.employee.fullName} (کد پرسنلی: {toPersianDigits(p.employee.personnelCode)} - {p.employee.jobTitle})
                    {p.isFinalized ? ' [قطعی]' : ''}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {payroll.isFinalized ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-xs font-bold">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>فیش قطعی و قفل‌شده</span>
              </span>
            ) : (
              onFinalizePayslip && (
                <button
                  onClick={() => onFinalizePayslip(payroll)}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Lock className="w-4 h-4" />
                  <span>ثبت قطعی و قفل فیش</span>
                </button>
              )
            )}
            <button
              onClick={handleDownloadStandalonePayslipHtml}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <FileCode2 className="w-4 h-4 text-blue-600" />
              <span>دانلود فیش HTML</span>
            </button>
            <button
              onClick={handlePrintA4}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-semibold shadow-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Printer className="w-4 h-4" />
              <span>چاپ مستقیم / PDF (A4)</span>
            </button>
          </div>
        </div>
      )}

      {/* قالب رسمی فیش حقوقی A4 - منطبق با تصویر مرجع */}
      <div
        id="printable-payslip-area"
        className="bg-white text-slate-900 rounded-2xl border border-slate-300 shadow-sm overflow-hidden relative"
        dir="rtl"
      >
        <div className={`${compactPreview ? 'p-5' : 'p-7'}`}>
          {/* ردیف سربرگ: QR Code و شماره فیش در راست، عنوان شرکت در وسط، لوگوی چرخ‌دنده و برگ در چپ */}
          <div className="grid grid-cols-12 items-center pb-4 border-b border-slate-300 gap-4">
            <div className="col-span-12 sm:col-span-4 flex items-center gap-3">
              <div className="w-16 h-16 p-1 border border-slate-300 rounded bg-white shrink-0 flex items-center justify-center">
                <svg viewBox="0 0 100 100" className="w-full h-full fill-slate-900">
                  <path d="M5,5 h30 v30 h-30 z M12,12 v16 h16 v-16 z M16,16 h8 v8 h-8 z" />
                  <path d="M65,5 h30 v30 h-30 z M72,12 v16 h16 v-16 z M76,16 h8 v8 h-8 z" />
                  <path d="M5,65 h30 v30 h-30 z M12,72 v16 h16 v-16 z M16,76 h8 v8 h-8 z" />
                  <rect x="42" y="8" width="8" height="8" />
                  <rect x="52" y="16" width="6" height="12" />
                  <rect x="40" y="28" width="10" height="6" />
                  <rect x="8" y="42" width="12" height="6" />
                  <rect x="26" y="44" width="10" height="10" />
                  <rect x="44" y="44" width="14" height="14" />
                  <rect x="64" y="42" width="10" height="8" />
                  <rect x="80" y="46" width="14" height="8" />
                  <rect x="42" y="66" width="8" height="16" />
                  <rect x="56" y="64" width="14" height="8" />
                  <rect x="76" y="66" width="16" height="10" />
                  <rect x="54" y="80" width="12" height="14" />
                  <rect x="74" y="82" width="20" height="12" />
                </svg>
              </div>
              <div className="text-xs space-y-1.5 text-slate-800">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-600">شماره فیش:</span>
                  <span className="font-bold tabular-nums tracking-tight">
                    {toPersianDigits(payroll.payslipNumber)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-600">تاریخ صدور:</span>
                  <span className="font-bold tabular-nums">
                    {toPersianDigits(payroll.issueDate)}
                  </span>
                </div>
                {payroll.isFinalized && (
                  <div className="text-[10px] font-bold text-emerald-700">
                    وضعیت: قطعی و بایگانی‌شده
                  </div>
                )}
              </div>
            </div>

            <div className="col-span-12 sm:col-span-5 text-center space-y-1">
              <h2 className="text-xl sm:text-2xl font-extrabold text-[#102C54] tracking-tight">
                {workshop.name}
              </h2>
              <p className="text-xs sm:text-sm font-medium text-slate-600">
                {workshop.departmentSubtitle || 'مدیریت منابع انسانی و رفاه کارکنان'}
              </p>
            </div>

            <div className="col-span-12 sm:col-span-3 flex justify-end">
              <div className="w-16 h-16 flex items-center justify-center">
                <svg viewBox="0 0 120 120" className="w-16 h-16">
                  <defs>
                    <linearGradient id="gearGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#1D4ED8" />
                      <stop offset="100%" stopColor="#163B6D" />
                    </linearGradient>
                    <linearGradient id="leafGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#38BDF8" />
                      <stop offset="100%" stopColor="#0284C7" />
                    </linearGradient>
                  </defs>
                  <circle cx="56" cy="56" r="34" fill="none" stroke="url(#gearGrad)" strokeWidth="11" strokeDasharray="12 7" />
                  <circle cx="56" cy="56" r="26" fill="none" stroke="#163B6D" strokeWidth="6" />
                  <path d="M52,85 C52,58 78,42 104,42 C96,70 78,88 52,85 Z" fill="url(#leafGrad)" />
                  <path d="M46,85 C30,68 28,46 42,32 C54,48 54,68 46,85 Z" fill="#1E40AF" opacity="0.9" />
                </svg>
              </div>
            </div>
          </div>

          {/* مشخصات کارمند در ۳ ستون */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-3.5 px-2 text-xs sm:text-[13px] border-b border-slate-200 bg-slate-50/60">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between sm:justify-start sm:gap-3">
                <span className="text-slate-600 font-medium">نام و نام خانوادگی:</span>
                <span className="font-bold text-slate-900">{employee.fullName}</span>
              </div>
              <div className="flex items-center justify-between sm:justify-start sm:gap-3">
                <span className="text-slate-600 font-medium">کد ملی:</span>
                <span className="font-bold tabular-nums text-slate-900">
                  {toPersianDigits(employee.nationalCode)}
                </span>
              </div>
              <div className="flex items-center justify-between sm:justify-start sm:gap-3">
                <span className="text-slate-600 font-medium">شماره پرسنلی:</span>
                <span className="font-bold tabular-nums text-slate-900">
                  {toPersianDigits(employee.personnelCode.replace(/^0+/, '') || employee.personnelCode)}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between sm:justify-start sm:gap-3">
                <span className="text-slate-600 font-medium">سمت شغلی:</span>
                <span className="font-bold text-slate-900">{employee.jobTitle}</span>
              </div>
              <div className="flex items-center justify-between sm:justify-start sm:gap-3">
                <span className="text-slate-600 font-medium">واحد سازمانی:</span>
                <span className="font-bold text-slate-900">{employee.department}</span>
              </div>
              <div className="flex items-center justify-between sm:justify-start sm:gap-3">
                <span className="text-slate-600 font-medium">شماره بیمه:</span>
                <span className="font-bold tabular-nums text-slate-900">
                  {toPersianDigits(employee.insuranceNumber || '—')}
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between sm:justify-start sm:gap-3">
                <span className="text-slate-600 font-medium">ماه و سال:</span>
                <span className="font-bold text-slate-900">
                  {getMonthName(attendance.month)} {toPersianDigits(attendance.year)}
                </span>
              </div>
              <div className="flex items-center justify-between sm:justify-start sm:gap-3">
                <span className="text-slate-600 font-medium">نوع استخدام:</span>
                <span className="font-bold text-slate-900">{employmentLabel}</span>
              </div>
              <div className="flex items-center justify-between sm:justify-start sm:gap-3">
                <span className="text-slate-600 font-medium">تاریخ استخدام:</span>
                <span className="font-bold tabular-nums text-slate-900">
                  {toPersianDigits(employee.hireDate)}
                </span>
              </div>
            </div>
          </div>

          {/* نوار شفافیت قرارداد و سه ضریب مستقل محاسباتی */}
          {showCoefficientStrip && (
            <div className="mt-3 px-3 py-2 rounded-lg bg-[#EFF5FC] border border-[#C6DAF2] flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] text-slate-800">
              {contract && (
                <div>
                  <span className="text-slate-600">قرارداد: </span>
                  <strong className="text-[#102C54]">{contract.title}</strong>
                  <span className="text-slate-500 mr-1 font-mono">({contract.code})</span>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
                <span>
                  ساعت هفتگی: <strong>{toPersianDigits(payroll.weeklyWorkHours)}</strong>
                </span>
                <span>
                  ضریب پاره‌وقت:{' '}
                  <strong className="text-[#163B6D]">
                    {toPersianDigits((payroll.partTimeCoefficient * 100).toFixed(2))}٪
                  </strong>
                </span>
                <span>
                  ضریب ماهانه ({toPersianDigits(payroll.effectivePaidDays)}/{toPersianDigits(attendance.standardMonthDays)}):{' '}
                  <strong className="text-emerald-700">
                    {toPersianDigits((payroll.monthlyWorkCoefficient * 100).toFixed(2))}٪
                  </strong>
                </span>
                <span>
                  ضریب نهایی:{' '}
                  <strong className="text-slate-900">
                    {toPersianDigits((payroll.finalCoefficient * 100).toFixed(2))}٪
                  </strong>
                </span>
              </div>
            </div>
          )}

          {/* سه جدول اصلی کنار هم */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 mt-4 items-start">
            {/* جدول ۱: حقوق و مزایا */}
            <div className="lg:col-span-5 border border-slate-300 rounded-lg overflow-hidden">
              <div className="bg-[#133863] text-white text-center py-2 font-bold text-sm">
                حقوق و مزایا
              </div>
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#E6EEF8] text-slate-800 border-b border-slate-300">
                    <th className="py-2 px-2 text-center border-l border-slate-300 w-10">ردیف</th>
                    <th className="py-2 px-3 text-center border-l border-slate-300">عنوان و ضریب</th>
                    <th className="py-2 px-3 text-center">مبلغ (تومان)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {payroll.earnings.map((item, idx) => (
                    <tr key={item.code + idx} className="hover:bg-slate-50">
                      <td className="py-2 px-2 text-center border-l border-slate-300 tabular-nums font-medium">
                        {toPersianDigits(idx + 1)}
                      </td>
                      <td className="py-2 px-3 text-center border-l border-slate-300">
                        <div className="font-semibold text-slate-900">{item.title}</div>
                        {item.baseAmount > 0 && item.baseAmount !== item.amount && (
                          <div className="text-[10px] text-slate-500 mt-0.5 tabular-nums">
                            مبنا: {formatToman(item.baseAmount)} · {item.coefficientLabel}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-3 text-center tabular-nums font-semibold">
                        {formatToman(item.amount)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-[#D5E3F5] font-bold text-slate-900 border-t border-slate-300">
                    <td className="py-2.5 px-2 border-l border-slate-300"></td>
                    <td className="py-2.5 px-3 text-center border-l border-slate-300">
                      جمع حقوق و مزایا
                    </td>
                    <td className="py-2.5 px-3 text-center tabular-nums">
                      {formatToman(payroll.grossSalary)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* جدول ۲: کسورات */}
            <div className="lg:col-span-4 border border-slate-300 rounded-lg overflow-hidden">
              <div className="bg-[#133863] text-white text-center py-2 font-bold text-sm">
                کسورات
              </div>
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#E6EEF8] text-slate-800 border-b border-slate-300">
                    <th className="py-2 px-2 text-center border-l border-slate-300 w-10">ردیف</th>
                    <th className="py-2 px-3 text-center border-l border-slate-300">عنوان</th>
                    <th className="py-2 px-3 text-center">مبلغ (تومان)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {payroll.deductions.map((ded, idx) => (
                    <tr key={ded.code + idx} className="hover:bg-slate-50">
                      <td className="py-2 px-2 text-center border-l border-slate-300 tabular-nums font-medium">
                        {toPersianDigits(idx + 1)}
                      </td>
                      <td className="py-2 px-3 text-center border-l border-slate-300 font-medium">
                        {ded.title}
                      </td>
                      <td className="py-2 px-3 text-center tabular-nums font-semibold">
                        {formatToman(ded.amount)}
                      </td>
                    </tr>
                  ))}
                  {payroll.deductions.length === 0 && (
                    <tr>
                      <td colSpan={3} className="py-3 text-center text-slate-400">
                        کسوری ثبت نشده است
                      </td>
                    </tr>
                  )}
                  <tr className="bg-[#D5E3F5] font-bold text-slate-900 border-t border-slate-300">
                    <td className="py-2.5 px-2 border-l border-slate-300"></td>
                    <td className="py-2.5 px-3 text-center border-l border-slate-300">
                      جمع کسورات
                    </td>
                    <td className="py-2.5 px-3 text-center tabular-nums">
                      {formatToman(payroll.totalDeductions)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* جدول ۳: خلاصه پرداخت */}
            <div className="lg:col-span-3 border border-slate-300 rounded-lg overflow-hidden">
              <div className="bg-[#133863] text-white text-center py-2 font-bold text-sm">
                خلاصه پرداخت
              </div>
              <table className="w-full text-xs border-collapse">
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="py-2.5 px-3 font-medium text-center border-l border-slate-300 bg-slate-50">
                      جمع ناخالص حقوق
                    </td>
                    <td className="py-2.5 px-3 text-center tabular-nums font-bold">
                      {formatToman(payroll.grossSalary)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-medium text-center border-l border-slate-300 bg-slate-50">
                      سهم بیمه کارفرما
                    </td>
                    <td className="py-2.5 px-3 text-center tabular-nums font-semibold text-slate-700">
                      {formatToman(payroll.employerInsurance)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2.5 px-3 font-medium text-center border-l border-slate-300 bg-slate-50">
                      جمع کسورات
                    </td>
                    <td className="py-2.5 px-3 text-center tabular-nums font-bold text-rose-700">
                      {formatToman(payroll.totalDeductions)}
                    </td>
                  </tr>
                  <tr className="bg-emerald-50/70">
                    <td className="py-2.5 px-3 font-extrabold text-center border-l border-slate-300 text-slate-900">
                      خالص پرداختی
                    </td>
                    <td className="py-2.5 px-3 text-center tabular-nums font-extrabold text-sm text-[#102C54]">
                      {formatToman(payroll.netPayable)}
                    </td>
                  </tr>
                </tbody>
              </table>
              <div className="bg-[#D5E3F5] p-3 text-center border-t border-slate-300 space-y-1">
                <div className="text-[11px] font-semibold text-slate-700">به حروف:</div>
                <div className="text-xs font-extrabold text-[#102C54] leading-relaxed">
                  {payroll.netPayableInWords}
                </div>
              </div>
            </div>
          </div>

          {/* پاورقی فیش */}
          <div className="mt-5 pt-3 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-700">
            <div className="font-medium max-w-2xl">
              <span className="font-bold">توضیحات: </span>
              {attendance.description ||
                `پرداخت حقوق ماه ${getMonthName(attendance.month)} ${toPersianDigits(attendance.year)} طبق قوانین جاری کشور (کارکرد مؤثر: ${toPersianDigits(payroll.effectivePaidDays)} روز)`}
            </div>
            <div className="flex items-center gap-12 pl-6">
              <div className="text-center">
                <span className="font-bold text-slate-900">امضاء کارمند</span>
              </div>
              <div className="text-center">
                <span className="font-bold text-slate-900">امضاء کارفرما</span>
              </div>
            </div>
          </div>
        </div>

        {/* نوار موجی آبی پایین فیش حقوقی */}
        <div className="h-4 w-full bg-gradient-to-l from-[#102C54] via-[#1D4ED8] to-[#38BDF8]" />
      </div>
    </div>
  );
};
