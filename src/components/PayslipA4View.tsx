import React, { useEffect, useMemo, useState } from 'react';
import {
  Lock,
  CheckCircle2,
  FileText,
  Edit3,
  Calendar,
  FileSignature,
  Building2,
  Clock,
  Wallet,
  Info,
  RotateCcw,
  Save,
  Printer,
  FileDown,
  FileCode2,
  Image as ImageIcon,
  FileEdit,
  Loader2,
  Search,
} from 'lucide-react';
import {
  AttendanceRecord,
  CalculatedPayrollResult,
  FiscalYearRecord,
  PayslipStampAlignment,
  Workshop,
} from '../types/payroll';
import {
  formatToman,
  getMonthName,
  PERSIAN_MONTHS,
  toPersianDigits,
} from '../utils/numberToPersianWords';
import {
  getDefaultEndOfMonthJalaliDate,
  getShiftRotationLabel,
  splitPersianFullName,
} from '../utils/payrollEngine';
import { buildUnifiedPayslipNotes } from '../utils/payslipHelpers';
import {
  downloadPayslipHtml,
  downloadPayslipPdf,
  downloadPayslipPng,
  PayslipPageOrientation,
  printPayslipDesktopLayout,
} from '../utils/payslipExport';
import { PersianDatePicker } from './PersianDatePicker';

interface PayslipA4ViewProps {
  payroll?: CalculatedPayrollResult;
  allPayrolls?: CalculatedPayrollResult[];
  workshops?: Workshop[];
  fiscalYears?: FiscalYearRecord[];
  selectedYear?: number;
  onSelectYear?: (year: number) => void;
  selectedMonth?: number;
  onSelectMonth?: (month: number) => void;
  selectedEmployeeId?: string;
  onSelectEmployee?: (empId: string) => void;
  onFinalizePayslip?: (payroll: CalculatedPayrollResult) => void;
  onSaveDraftPayslip?: (payroll: CalculatedPayrollResult) => void;
  onEditAttendance?: (employeeId: string, year: number, month: number) => void;
  onRegisterAttendanceForPeriod?: (employeeId: string, year: number, month: number) => void;
  onUpdateIssueDate?: (
    employeeId: string,
    year: number,
    month: number,
    newIssueDate: string
  ) => void;
  attendanceRecords?: AttendanceRecord[];
  compactPreview?: boolean;
}

export const PayslipA4View: React.FC<PayslipA4ViewProps> = ({
  payroll: payrollProp,
  allPayrolls = [],
  workshops = [],
  fiscalYears = [],
  selectedYear,
  onSelectYear,
  selectedMonth,
  onSelectMonth,
  selectedEmployeeId,
  onSelectEmployee,
  onFinalizePayslip,
  onSaveDraftPayslip,
  onEditAttendance,
  onRegisterAttendanceForPeriod,
  onUpdateIssueDate,
  attendanceRecords = [],
  compactPreview = false,
}) => {
  const [workshopFilter, setWorkshopFilter] = useState<string>('all');
  const [payslipSearchQuery, setPayslipSearchQuery] = useState<string>('');
  const [pageOrientation, setPageOrientation] = useState<PayslipPageOrientation>('portrait');
  const [issueDateDraft, setIssueDateDraft] = useState<string>('');
  const [actionNotice, setActionNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [busyExport, setBusyExport] = useState<'print' | 'pdf' | 'html' | 'image' | null>(null);

  const filteredPayrolls = useMemo(() => {
    const validPayrolls = allPayrolls.filter(
      (p) => p.employee.isActive || p.isFinalized
    );
    const byWorkshop =
      workshopFilter === 'all'
        ? validPayrolls
        : validPayrolls.filter((p) => p.employee.workshopId === workshopFilter);
    const q = payslipSearchQuery.trim().toLowerCase();
    if (!q) return byWorkshop;
    return byWorkshop.filter(
      (p) =>
        p.employee.fullName.toLowerCase().includes(q) ||
        p.employee.personnelCode.toLowerCase().includes(q) ||
        p.employee.nationalCode.toLowerCase().includes(q) ||
        p.employee.jobTitle.toLowerCase().includes(q) ||
        p.workshop.name.toLowerCase().includes(q)
    );
  }, [allPayrolls, workshopFilter, payslipSearchQuery]);

  // بررسی اعتبار کارگر انتخاب‌شده هنگام تغییر فیلتر کارگاه، سال، ماه یا حذف/غیرفعال شدن پرسنل
  useEffect(() => {
    if (compactPreview || !onSelectEmployee) return;
    if (!selectedEmployeeId) return;
    const isStillValidInFilter = filteredPayrolls.some(
      (p) => p.employee.id === selectedEmployeeId
    );
    if (!isStillValidInFilter) {
      onSelectEmployee('');
    }
  }, [
    compactPreview,
    filteredPayrolls,
    selectedEmployeeId,
    onSelectEmployee,
    workshopFilter,
    selectedYear,
    selectedMonth,
  ]);

  // فیش معتبر برای نمایش: در حالت پیش‌نمایش فشرده از payroll ورودی و در صفحه فیش حقوقی صرفاً از پرسنل معتبر داخل فیلتر فعلی
  const activePayroll: CalculatedPayrollResult | undefined = useMemo(() => {
    if (compactPreview) return payrollProp;
    if (!selectedEmployeeId) return undefined;
    return filteredPayrolls.find((p) => p.employee.id === selectedEmployeeId);
  }, [compactPreview, payrollProp, selectedEmployeeId, filteredPayrolls]);

  useEffect(() => {
    if (activePayroll) {
      setIssueDateDraft(activePayroll.issueDate);
    } else {
      setIssueDateDraft('');
    }
  }, [
    activePayroll?.employee.id,
    activePayroll?.attendance.year,
    activePayroll?.attendance.month,
    activePayroll?.issueDate,
  ]);

  const fallbackYear = selectedYear ?? activePayroll?.attendance.year ?? payrollProp?.attendance.year ?? 1405;
  const fallbackMonth = selectedMonth ?? activePayroll?.attendance.month ?? payrollProp?.attendance.month ?? 8;

  const activeFiscalYears =
    fiscalYears.length > 0
      ? [...fiscalYears]
          .filter((fy) => fy.isActive || fy.year === fallbackYear)
          .sort((a, b) => a.year - b.year)
      : [
          {
            year: fallbackYear,
            title: `سال ${toPersianDigits(fallbackYear)}`,
            isActive: true,
            isDefault: true,
            createdAt: '',
          },
        ];

  if (!activePayroll) {
    if (compactPreview) {
      return null;
    }
    return (
      <div className="w-full space-y-5">
        <div className="space-y-4 no-print">
          <div className="bg-gradient-to-l from-[#12335D] to-[#1D4E89] dark:from-[#0F294A] dark:to-[#183C6E] text-white rounded-2xl border border-[#1E4F8A]/40 shadow-sm px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 text-sky-200 flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
                فیش حقوقی
              </h2>
            </div>
            <span className="text-[11px] font-bold text-white bg-white/15 px-2.5 py-1 rounded-lg border border-white/20 whitespace-nowrap">
              {getMonthName(fallbackMonth)} {toPersianDigits(fallbackYear)}
            </span>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-3.5">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="col-span-2 sm:col-span-1 min-w-0">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  ۱. کارگاه
                </label>
                <select
                  value={workshopFilter}
                  onChange={(e) => {
                    const nextWs = e.target.value;
                    setWorkshopFilter(nextWs);
                    if (onSelectEmployee) {
                      const nextList =
                        nextWs === 'all'
                          ? allPayrolls.filter((p) => p.employee.isActive || p.isFinalized)
                          : allPayrolls.filter(
                              (p) =>
                                p.employee.workshopId === nextWs &&
                                (p.employee.isActive || p.isFinalized)
                            );
                      const keepCurrent = nextList.some(
                        (p) => p.employee.id === selectedEmployeeId
                      );
                      if (!keepCurrent) {
                        onSelectEmployee('');
                      }
                    }
                  }}
                  className="w-full px-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                >
                  <option value="all">
                    همه کارگاه‌ها ({toPersianDigits(workshops.length || 1)})
                  </option>
                  {workshops.map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {ws.name} {!ws.isActive ? '(غیرفعال)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  ۲. سال مالی
                </label>
                <select
                  value={fallbackYear}
                  onChange={(e) => onSelectYear?.(Number(e.target.value))}
                  disabled={!onSelectYear}
                  className="w-full px-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                >
                  {activeFiscalYears.map((fy) => (
                    <option key={fy.year} value={fy.year}>
                      سال {toPersianDigits(fy.year)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  ۳. ماه محاسبه
                </label>
                <select
                  value={fallbackMonth}
                  onChange={(e) => onSelectMonth?.(Number(e.target.value))}
                  disabled={!onSelectMonth}
                  className="w-full px-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                >
                  {PERSIAN_MONTHS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({toPersianDigits(m.days)} روز)
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-span-2 lg:col-span-1 min-w-0">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  ۴. جستجوی پرسنل
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={payslipSearchQuery}
                    onChange={(e) => setPayslipSearchQuery(e.target.value)}
                    placeholder="نام، کد پرسنلی، کد ملی یا سمت..."
                    className="w-full pr-8 pl-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[#163B6D]/40"
                  />
                </div>
              </div>
            </div>

            {filteredPayrolls.length > 0 ? (
              <div className="pt-1.5">
                <div className="hidden md:block overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                        <th className="py-2.5 px-3 text-right">نام و نام خانوادگی</th>
                        <th className="py-2.5 px-3 text-right">کارگاه</th>
                        <th className="py-2.5 px-3 text-right">سمت شغلی</th>
                        <th className="py-2.5 px-3 text-center">سال</th>
                        <th className="py-2.5 px-3 text-center">ماه</th>
                        <th className="py-2.5 px-3 text-center">وضعیت فیش در این دوره</th>
                        <th className="py-2.5 px-3 text-center">عملیات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredPayrolls.map((p) => {
                        const hasSavedAtt =
                          attendanceRecords.length === 0
                            ? true
                            : attendanceRecords.some(
                                (a) =>
                                  a.employeeId === p.employee.id &&
                                  a.year === p.attendance.year &&
                                  a.month === p.attendance.month
                              );
                        return (
                          <tr
                            key={`${p.employee.id}-${p.attendance.year}-${p.attendance.month}`}
                            onClick={() => onSelectEmployee?.(p.employee.id)}
                            className="cursor-pointer transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50"
                          >
                            <td className="py-2.5 px-3">
                              <div className="font-bold text-slate-900 dark:text-white">
                                {p.employee.fullName}
                              </div>
                              <div className="text-[11px] text-slate-500 tabular-nums">
                                کد پرسنلی: {toPersianDigits(p.employee.personnelCode)}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                              {p.workshop.name}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                              {p.employee.jobTitle}
                            </td>
                            <td className="py-2.5 px-3 text-center font-extrabold tabular-nums text-[#163B6D] dark:text-sky-300">
                              {toPersianDigits(p.attendance.year)}
                            </td>
                            <td className="py-2.5 px-3 text-center font-bold text-slate-800 dark:text-slate-200">
                              {getMonthName(p.attendance.month)}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              {p.isFinalized ? (
                                <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 text-[11px] font-bold">
                                  ثبت نهایی
                                </span>
                              ) : hasSavedAtt ? (
                                <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-[11px] font-bold">
                                  ثبت موقت
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-400 text-[11px] font-bold">
                                  فاقد کارکرد ثبت‌شده
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span className="inline-block px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200">
                                مشاهده فیش
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="md:hidden grid grid-cols-1 gap-2">
                  {filteredPayrolls.map((p) => {
                    const hasSavedAtt =
                      attendanceRecords.length === 0
                        ? true
                        : attendanceRecords.some(
                            (a) =>
                              a.employeeId === p.employee.id &&
                              a.year === p.attendance.year &&
                              a.month === p.attendance.month
                          );
                    return (
                      <button
                        key={`${p.employee.id}-${p.attendance.year}-${p.attendance.month}`}
                        type="button"
                        onClick={() => onSelectEmployee?.(p.employee.id)}
                        className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 text-right flex items-center justify-between gap-2 cursor-pointer transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                            {p.employee.fullName}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            {p.workshop.name} · {p.employee.jobTitle}
                          </div>
                          <div className="text-[10.5px] text-[#163B6D] dark:text-sky-300 font-bold tabular-nums mt-0.5">
                            {getMonthName(p.attendance.month)} {toPersianDigits(p.attendance.year)}
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              p.isFinalized
                                ? 'bg-emerald-100 text-emerald-800'
                                : hasSavedAtt
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {p.isFinalized ? 'ثبت نهایی' : hasSavedAtt ? 'ثبت موقت' : 'پیش‌نویس'}
                          </span>
                          <span className="text-[10px] font-bold text-slate-400">مشاهده فیش</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 font-bold">
                هیچ پرسنلی در کارگاه انتخاب‌شده یافت نشد.
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
              <FileText className="w-7 h-7" />
            </div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              برای مشاهده فیش حقوقی، ابتدا یک پرسنل انتخاب کنید
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
              {filteredPayrolls.length > 0
                ? 'لطفاً از فهرست پرسنل بالا، روی نام کارمند موردنظر کلیک کنید تا فیش حقوقی او نمایش داده شود.'
                : 'در کارگاه انتخاب‌شده هیچ پرسنل فعالی وجود ندارد. می‌توانید فیلتر کارگاه را تغییر دهید یا در بخش «پرسنل» کارمند جدید تعریف کنید.'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  const payroll = activePayroll;
  const { employee, workshop, attendance, contract } = payroll;
  const splitName = splitPersianFullName(employee);

  const hasExplicitAttendance =
    attendanceRecords.length === 0
      ? true
      : attendanceRecords.some(
          (a) =>
            a.employeeId === employee.id &&
            a.year === attendance.year &&
            a.month === attendance.month
        );

  // لوگوی واقعی کارگاه (برای فیش‌های قطعی‌شده از اسنپ‌شات فریز‌شده خوانده می‌شود)
  const resolvedLogoDataUrl = payroll.isFinalized
    ? payroll.workshopLogoSnapshot
    : payroll.workshopLogoSnapshot ?? workshop.logoDataUrl;

  // تنظیمات مهر و امضای کارگاه
  const resolvedStampConfig = payroll.isFinalized
    ? payroll.stampAndSignatureSnapshot
    : payroll.stampAndSignatureSnapshot ?? workshop.stampAndSignature;

  const hasStampVisual = Boolean(
    resolvedStampConfig?.showStampAndSignature &&
      (resolvedStampConfig.combinedImageDataUrl ||
        resolvedStampConfig.stampImageDataUrl ||
        resolvedStampConfig.signatureImageDataUrl)
  );

  // جایگاه و اندازه لوگوی مجموعه در سربرگ فیش (پیش‌فرض: بالا، سمت چپ / اندازه 100%)
  const logoAlignment: PayslipStampAlignment =
    resolvedStampConfig?.logoAlignment ?? 'left';
  const logoScalePercent: number = Math.min(
    180,
    Math.max(60, Math.round(resolvedStampConfig?.logoScalePercent ?? 100))
  );

  // جایگاه مستقل مهر و امضای کارفرما (پیش‌فرض: راست) و امضای کارگر (پیش‌فرض: چپ)
  const employerAlignment: PayslipStampAlignment =
    resolvedStampConfig?.employerAlignment ?? 'right';
  const workerAlignment: PayslipStampAlignment =
    resolvedStampConfig?.workerAlignment ?? 'left';

  const employmentLabel =
    employee.employmentType === 'official'
      ? 'رسمی'
      : employee.employmentType === 'contractual'
      ? 'قراردادی'
      : employee.employmentType === 'project'
      ? 'پیمانی'
      : 'ساعتی';

  const contractTypeLabel =
    contract?.contractType === 'hourly' || contract?.payBasis === 'hourly'
      ? 'ساعتی'
      : contract?.contractType === 'part_time'
      ? 'پاره‌وقت'
      : contract?.contractType === 'daily'
      ? 'روزمزد'
      : 'تمام‌وقت';

  const contractMethodLabel =
    contract?.method === 'custom_employer' ? 'اختصاصی کارفرما' : 'مطابق قانون کار';

  const statutoryDeductionsTotal = payroll.workerInsurance + payroll.incomeTax;
  const otherDeductionsTotal =
    payroll.undertimeAndAbsenceDeduction + (attendance.otherDeductions || 0);
  const facilityAndAdvanceDeductionsTotal = payroll.loanDeduction + payroll.advanceDeduction;

  // ردیف‌های جدول مستقل مساعده‌ها و وام‌ها
  const facilityRows = [
    ...(payroll.facilityDeductions || []).map((fd) => ({
      id: fd.loanId,
      typeLabel: fd.facilityType === 'advance' ? 'مساعده' : 'قسط وام',
      title: fd.loanTitle,
      scheduledAmount: fd.scheduledAmount ?? fd.amount,
      deductedAmount: fd.amount,
      remainingBalance: fd.remainingBalanceAfterDeduction ?? 0,
    })),
    ...(attendance.advancePayment > 0
      ? [
          {
            id: 'manual-advance',
            typeLabel: 'مساعده موردی',
            title: 'مساعده ثبت‌شده در فرم کارکرد دوره',
            scheduledAmount: attendance.advancePayment,
            deductedAmount: attendance.advancePayment,
            remainingBalance: 0,
          },
        ]
      : []),
  ];

  const showToast = (text: string, type: 'success' | 'error' = 'success') => {
    setActionNotice({ type, text });
    setTimeout(() => setActionNotice(null), 4500);
  };

  const handleSaveCustomIssueDate = () => {
    if (!onUpdateIssueDate) return;
    const trimmed =
      issueDateDraft.trim() ||
      getDefaultEndOfMonthJalaliDate(attendance.year, attendance.month);
    onUpdateIssueDate(employee.id, attendance.year, attendance.month, trimmed);
    showToast(`تاریخ صدور فیش (${toPersianDigits(trimmed)}) ذخیره شد.`);
  };

  const handleResetIssueDateToMonthEnd = () => {
    const defaultEnd = getDefaultEndOfMonthJalaliDate(attendance.year, attendance.month);
    setIssueDateDraft(defaultEnd);
    if (onUpdateIssueDate) {
      onUpdateIssueDate(employee.id, attendance.year, attendance.month, defaultEnd);
      showToast(`تاریخ صدور فیش به روز پایانی ماه (${toPersianDigits(defaultEnd)}) بازنشانی شد.`);
    }
  };

  const handleSaveDraftClick = () => {
    if (!onSaveDraftPayslip || payroll.isFinalized) return;
    onSaveDraftPayslip(payroll);
    showToast(
      `پیش‌نویس فیش حقوقی «${employee.fullName}» برای ${getMonthName(attendance.month)} ${toPersianDigits(attendance.year)} ذخیره شد.`
    );
  };

  const handleDirectPrint = async () => {
    setBusyExport('print');
    try {
      await printPayslipDesktopLayout(payroll, hasExplicitAttendance, pageOrientation);
    } catch {
      window.print();
    } finally {
      setBusyExport(null);
    }
  };

  const handleExportPdf = async () => {
    setBusyExport('pdf');
    try {
      const res = await downloadPayslipPdf(payroll, hasExplicitAttendance, pageOrientation);
      if (res.blobUrl) {
        setTimeout(() => URL.revokeObjectURL(res.blobUrl), 15000);
      }
      if (res.status === 'saved') {
        showToast(
          res.savedPath
            ? `فایل PDF فیش حقوقی (${pageOrientation === 'portrait' ? 'A4 عمودی' : 'A4 افقی'}) با موفقیت در «${res.savedPath}» ذخیره شد.`
            : `فایل PDF فیش حقوقی (${res.fileName}) با موفقیت ذخیره شد.`
        );
      }
    } catch (err) {
      showToast(
        (err as Error)?.message || 'خطا در تولید یا ذخیره فایل PDF فیش حقوقی.',
        'error'
      );
    } finally {
      setBusyExport(null);
    }
  };

  const handleExportHtml = async () => {
    setBusyExport('html');
    try {
      const res = await downloadPayslipHtml(payroll, hasExplicitAttendance, pageOrientation);
      if (res.blobUrl) {
        setTimeout(() => URL.revokeObjectURL(res.blobUrl), 15000);
      }
      if (res.status === 'saved') {
        showToast(
          res.savedPath
            ? `فایل HTML فیش حقوقی (${pageOrientation === 'portrait' ? 'A4 عمودی' : 'A4 افقی'}) با موفقیت در «${res.savedPath}» ذخیره شد.`
            : `فایل HTML فیش حقوقی (${res.fileName}) با موفقیت ذخیره شد.`
        );
      }
    } catch (err) {
      showToast(
        (err as Error)?.message || 'خطا در تولید یا ذخیره فایل HTML فیش حقوقی.',
        'error'
      );
    } finally {
      setBusyExport(null);
    }
  };

  const handleExportPng = async () => {
    setBusyExport('image');
    try {
      const res = await downloadPayslipPng(payroll, hasExplicitAttendance, pageOrientation);
      if (res.blobUrl) {
        setTimeout(() => URL.revokeObjectURL(res.blobUrl), 15000);
      }
      if (res.status === 'saved') {
        showToast(
          res.savedPath
            ? `تصویر فیش حقوقی (${pageOrientation === 'portrait' ? 'A4 عمودی' : 'A4 افقی'}) با موفقیت در «${res.savedPath}» ذخیره شد.`
            : `تصویر فیش حقوقی (${res.fileName}) با موفقیت ذخیره شد.`
        );
      }
    } catch (err) {
      showToast(
        (err as Error)?.message || 'خطا در تولید یا ذخیره تصویر فیش حقوقی.',
        'error'
      );
    } finally {
      setBusyExport(null);
    }
  };

  const unifiedNotes = buildUnifiedPayslipNotes(
    payroll.dynamicExplanations,
    attendance.description,
    attendance.syncedAutoNotes
  );

  const renderEmployerSignatureBlock = () => (
    <div className="inline-flex flex-col items-center justify-end gap-1.5 min-h-[76px] p-2">
      {hasStampVisual && resolvedStampConfig && (
        <div className="flex items-center justify-center gap-3 mb-1">
          {resolvedStampConfig.combinedImageDataUrl ? (
            <img
              src={resolvedStampConfig.combinedImageDataUrl}
              alt="مهر و امضای کارفرما"
              className="max-h-20 max-w-[180px] w-auto h-auto object-contain"
            />
          ) : (
            <>
              {resolvedStampConfig.stampImageDataUrl && (
                <img
                  src={resolvedStampConfig.stampImageDataUrl}
                  alt="مهر کارگاه"
                  className="max-h-16 max-w-[100px] w-auto h-auto object-contain"
                />
              )}
              {resolvedStampConfig.signatureImageDataUrl && (
                <img
                  src={resolvedStampConfig.signatureImageDataUrl}
                  alt="امضای کارفرما"
                  className="max-h-16 max-w-[110px] w-auto h-auto object-contain"
                />
              )}
            </>
          )}
        </div>
      )}
      <div className="text-xs font-extrabold text-slate-900">
        مهر و امضای کارفرما ({workshop.name})
      </div>
      <div className="text-[10px] text-slate-500">تأیید واحد مالی و منابع انسانی</div>
    </div>
  );

  const renderWorkerSignatureBlock = () => (
    <div className="inline-flex flex-col items-center justify-end gap-1.5 min-h-[76px] p-2">
      <div className="h-10" aria-hidden="true" />
      <div className="text-xs font-extrabold text-slate-900">
        امضا و تأیید کارگر ({employee.fullName})
      </div>
      <div className="text-[10px] text-slate-500">گواهی رؤیت و دریافت فیش حقوقی</div>
    </div>
  );

  return (
    <div className="w-full space-y-5">
      {!compactPreview && (
        <div className="space-y-4 no-print">
          {/* کارت عنوان متمایز و کم‌ارتفاع فیش حقوقی (هماهنگ با کارت عنوان صفحه اصلی) */}
          <div className="bg-gradient-to-l from-[#12335D] to-[#1D4E89] dark:from-[#0F294A] dark:to-[#183C6E] text-white rounded-2xl border border-[#1E4F8A]/40 shadow-sm px-4 py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 text-sky-200 flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
                فیش حقوقی
              </h2>
            </div>
            <span className="text-[11px] font-bold text-white bg-white/15 px-2.5 py-1 rounded-lg border border-white/20 whitespace-nowrap">
              {getMonthName(selectedMonth ?? attendance.month)} {toPersianDigits(selectedYear ?? attendance.year)}
            </span>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-3.5">
            {/* ۴ فیلتر مرتبط: ۱. کارگاه ۲. سال ۳. ماه ۴. جستجوی مستقل */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="col-span-2 sm:col-span-1 min-w-0">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  ۱. کارگاه
                </label>
                <select
                  value={workshopFilter}
                  onChange={(e) => {
                    const nextWs = e.target.value;
                    setWorkshopFilter(nextWs);
                    if (onSelectEmployee) {
                      const nextList =
                        nextWs === 'all'
                          ? allPayrolls.filter((p) => p.employee.isActive || p.isFinalized)
                          : allPayrolls.filter(
                              (p) =>
                                p.employee.workshopId === nextWs &&
                                (p.employee.isActive || p.isFinalized)
                            );
                      const keepCurrent = nextList.some(
                        (p) => p.employee.id === selectedEmployeeId
                      );
                      if (!keepCurrent) {
                        onSelectEmployee('');
                      }
                    }
                  }}
                  className="w-full px-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                >
                  <option value="all">همه کارگاه‌ها ({toPersianDigits(workshops.length || 1)})</option>
                  {workshops.map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {ws.name} {!ws.isActive ? '(غیرفعال)' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  ۲. سال مالی
                </label>
                <select
                  value={selectedYear ?? attendance.year}
                  onChange={(e) => onSelectYear?.(Number(e.target.value))}
                  disabled={!onSelectYear}
                  className="w-full px-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                >
                  {activeFiscalYears.map((fy) => (
                    <option key={fy.year} value={fy.year}>
                      سال {toPersianDigits(fy.year)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="min-w-0">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  ۳. ماه محاسبه
                </label>
                <select
                  value={selectedMonth ?? attendance.month}
                  onChange={(e) => onSelectMonth?.(Number(e.target.value))}
                  disabled={!onSelectMonth}
                  className="w-full px-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                >
                  {PERSIAN_MONTHS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({toPersianDigits(m.days)} روز)
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-span-2 lg:col-span-1 min-w-0">
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  ۴. جستجوی پرسنل
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={payslipSearchQuery}
                    onChange={(e) => setPayslipSearchQuery(e.target.value)}
                    placeholder="نام، کد پرسنلی، کد ملی یا سمت..."
                    className="w-full pr-8 pl-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[#163B6D]/40"
                  />
                </div>
              </div>
            </div>

            {/* جدول فهرست پرسنل با ۷ ستون دقیق: نام و نام خانوادگی، کارگاه، سمت شغلی، سال، ماه، وضعیت فیش در این دوره، عملیات */}
            {filteredPayrolls.length > 0 && (
              <div className="pt-1.5">
                <div className="hidden md:block overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                  <table className="w-full text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                        <th className="py-2.5 px-3 text-right">نام و نام خانوادگی</th>
                        <th className="py-2.5 px-3 text-right">کارگاه</th>
                        <th className="py-2.5 px-3 text-right">سمت شغلی</th>
                        <th className="py-2.5 px-3 text-center">سال</th>
                        <th className="py-2.5 px-3 text-center">ماه</th>
                        <th className="py-2.5 px-3 text-center">وضعیت فیش در این دوره</th>
                        <th className="py-2.5 px-3 text-center">عملیات</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredPayrolls.map((p) => {
                        const isSelected =
                          (selectedEmployeeId || employee.id) === p.employee.id;
                        const hasSavedAtt =
                          attendanceRecords.length === 0
                            ? true
                            : attendanceRecords.some(
                                (a) =>
                                  a.employeeId === p.employee.id &&
                                  a.year === p.attendance.year &&
                                  a.month === p.attendance.month
                              );
                        return (
                          <tr
                            key={`${p.employee.id}-${p.attendance.year}-${p.attendance.month}`}
                            onClick={() => onSelectEmployee?.(p.employee.id)}
                            className={`cursor-pointer transition-colors ${
                              isSelected
                                ? 'bg-blue-50/90 dark:bg-blue-950/40 font-bold'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                            }`}
                          >
                            <td className="py-2.5 px-3">
                              <div className="font-bold text-slate-900 dark:text-white">
                                {p.employee.fullName}
                              </div>
                              <div className="text-[11px] text-slate-500 tabular-nums">
                                کد پرسنلی: {toPersianDigits(p.employee.personnelCode)}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                              {p.workshop.name}
                            </td>
                            <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                              {p.employee.jobTitle}
                            </td>
                            <td className="py-2.5 px-3 text-center font-extrabold tabular-nums text-[#163B6D] dark:text-sky-300">
                              {toPersianDigits(p.attendance.year)}
                            </td>
                            <td className="py-2.5 px-3 text-center font-bold text-slate-800 dark:text-slate-200">
                              {getMonthName(p.attendance.month)}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              {p.isFinalized ? (
                                <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 text-[11px] font-bold">
                                  ثبت نهایی
                                </span>
                              ) : hasSavedAtt ? (
                                <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-[11px] font-bold">
                                  ثبت موقت
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-400 text-[11px] font-bold">
                                  فاقد کارکرد ثبت‌شده
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span
                                className={`inline-block px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                                  isSelected
                                    ? 'bg-[#163B6D] text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
                                }`}
                              >
                                {isSelected ? 'در حال نمایش' : 'مشاهده فیش'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* کارت‌های موبایل فهرست پرسنل در صفحه فیش حقوقی */}
                <div className="md:hidden grid grid-cols-1 gap-2">
                  {filteredPayrolls.map((p) => {
                    const isSelected = (selectedEmployeeId || employee.id) === p.employee.id;
                    const hasSavedAtt =
                      attendanceRecords.length === 0
                        ? true
                        : attendanceRecords.some(
                            (a) =>
                              a.employeeId === p.employee.id &&
                              a.year === p.attendance.year &&
                              a.month === p.attendance.month
                          );
                    return (
                      <button
                        key={`${p.employee.id}-${p.attendance.year}-${p.attendance.month}`}
                        type="button"
                        onClick={() => onSelectEmployee?.(p.employee.id)}
                        className={`p-3 rounded-xl border text-right flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          isSelected
                            ? 'border-[#163B6D] bg-blue-50/80 dark:bg-blue-950/40 ring-1 ring-[#163B6D]/30'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                            {p.employee.fullName}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            {p.workshop.name} · {p.employee.jobTitle}
                          </div>
                          <div className="text-[10.5px] text-[#163B6D] dark:text-sky-300 font-bold tabular-nums mt-0.5">
                            {getMonthName(p.attendance.month)} {toPersianDigits(p.attendance.year)}
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              p.isFinalized
                                ? 'bg-emerald-100 text-emerald-800'
                                : hasSavedAtt
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {p.isFinalized ? 'ثبت نهایی' : hasSavedAtt ? 'ثبت موقت' : 'پیش‌نویس'}
                          </span>
                          <span
                            className={`text-[10px] font-bold ${
                              isSelected ? 'text-[#163B6D] dark:text-sky-300' : 'text-slate-400'
                            }`}
                          >
                            {isSelected ? 'در حال نمایش' : 'مشاهده فیش'}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* نوار ابزار کامل فیش انتخاب‌شده: اطلاعات وضعیت، تاریخ صدور، خروجی‌های واقعی (چاپ، PDF، HTML، تصویر)، ذخیره پیش‌نویس، ویرایش کارکرد و ثبت نهایی */}
          <div className="bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
            {/* ردیف ۱: مشخصات فیش انتخاب‌شده و دکمه‌های خروجی واقعی */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 truncate">
                  فیش انتخاب‌شده: {employee.fullName} ({getMonthName(attendance.month)}{' '}
                  {toPersianDigits(attendance.year)})
                </span>
                {payroll.isFinalized ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    <span>فیش نهایی</span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-[11px] font-bold">
                    <span>{hasExplicitAttendance ? 'ثبت موقت' : 'پیش‌نویس پایه'}</span>
                  </span>
                )}
              </div>

              {/* انتخاب جهت صفحه A4 خروجی/چاپ + ۴ دکمه خروجی واقعی (چاپ مستقیم، PDF، HTML، تصویر) */}
              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto">
                <div
                  className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shrink-0"
                  role="group"
                  aria-label="جهت صفحه خروجی و چاپ فیش"
                >
                  <button
                    type="button"
                    onClick={() => setPageOrientation('portrait')}
                    className={`flex-1 sm:flex-initial px-2.5 h-8 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      pageOrientation === 'portrait'
                        ? 'bg-[#163B6D] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/70'
                    }`}
                  >
                    A4 عمودی
                  </button>
                  <button
                    type="button"
                    onClick={() => setPageOrientation('landscape')}
                    className={`flex-1 sm:flex-initial px-2.5 h-8 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                      pageOrientation === 'landscape'
                        ? 'bg-[#163B6D] text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700/70'
                    }`}
                  >
                    A4 افقی
                  </button>
                </div>

                <div className="grid grid-cols-4 sm:flex sm:flex-wrap items-center gap-1.5 w-full sm:w-auto">
                  <button
                    type="button"
                    disabled={busyExport !== null}
                    onClick={handleDirectPrint}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl bg-[#163B6D] hover:bg-[#102C54] disabled:opacity-60 text-white text-[11px] sm:text-xs font-bold shadow-xs transition-colors cursor-pointer"
                  >
                    {busyExport === 'print' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <Printer className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className="truncate">چاپ</span>
                  </button>

                  <button
                    type="button"
                    disabled={busyExport !== null}
                    onClick={handleExportPdf}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-[11px] sm:text-xs font-bold shadow-xs transition-colors cursor-pointer"
                  >
                    {busyExport === 'pdf' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <FileDown className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>PDF</span>
                  </button>

                  <button
                    type="button"
                    disabled={busyExport !== null}
                    onClick={handleExportHtml}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-[11px] sm:text-xs font-bold shadow-xs transition-colors cursor-pointer"
                  >
                    {busyExport === 'html' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>HTML</span>
                  </button>

                  <button
                    type="button"
                    disabled={busyExport !== null}
                    onClick={handleExportPng}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 sm:px-3 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-[11px] sm:text-xs font-bold shadow-xs transition-colors cursor-pointer"
                  >
                    {busyExport === 'image' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span className="truncate">تصویر</span>
                  </button>
                </div>
              </div>
            </div>

            {/* ردیف ۲: تاریخ صدور فیش (با تقویم شمسی گرافیکی) + ذخیره پیش‌نویس + ویرایش کارکرد و فیش + ثبت نهایی فیش */}
            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2.5">
              {onUpdateIssueDate && (
                <div className="flex items-center justify-between sm:justify-start gap-1.5 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Calendar className="w-3.5 h-3.5 text-[#163B6D] dark:text-sky-400 shrink-0" />
                    <span className="font-bold text-slate-600 dark:text-slate-300 text-[11px] whitespace-nowrap">
                      تاریخ صدور:
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <PersianDatePicker
                      value={issueDateDraft}
                      onChange={setIssueDateDraft}
                      placeholder={getDefaultEndOfMonthJalaliDate(attendance.year, attendance.month)}
                      align="right"
                      ariaLabel="تاریخ صدور فیش حقوقی"
                      className="w-32"
                      inputClassName="py-1"
                    />
                    <button
                      type="button"
                      onClick={handleSaveCustomIssueDate}
                      title="ذخیره تاریخ صدور فیش"
                      className="px-2.5 py-1 rounded-lg bg-[#163B6D] hover:bg-[#102C54] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Save className="w-3 h-3" />
                      <span>ذخیره</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetIssueDateToMonthEnd}
                      title="بازگردانی به آخرین روز ماه"
                      className="p-1 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                {!payroll.isFinalized && onSaveDraftPayslip && (
                  <button
                    type="button"
                    onClick={handleSaveDraftClick}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl border border-sky-500 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 text-sky-800 dark:text-sky-200 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <FileEdit className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">ذخیره پیش‌نویس</span>
                  </button>
                )}

                {onEditAttendance && (
                  <button
                    type="button"
                    onClick={() => onEditAttendance(employee.id, attendance.year, attendance.month)}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl border border-amber-400 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 text-amber-900 dark:text-amber-200 text-xs font-bold transition-colors cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">ویرایش کارکرد و فیش</span>
                  </button>
                )}

                {!payroll.isFinalized && onFinalizePayslip && (
                  <button
                    type="button"
                    onClick={() => onFinalizePayslip(payroll)}
                    className="col-span-2 sm:col-span-1 inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5 shrink-0" />
                    <span>ثبت نهایی فیش</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {actionNotice && (
            <div
              className={`p-3 rounded-xl border text-xs font-bold flex items-center gap-2 ${
                actionNotice.type === 'error'
                  ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                  : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{actionNotice.text}</span>
            </div>
          )}

          {!hasExplicitAttendance && !payroll.isFinalized && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-bold flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <span className="leading-relaxed">
                برای «{employee.fullName}» در دوره {getMonthName(attendance.month)}{' '}
                {toPersianDigits(attendance.year)} هنوز کارکرد ثبت‌شده‌ای وجود ندارد؛ فیش زیر بر اساس پیش‌نویس استاندارد قرارداد محاسبه شده است.
              </span>
              {(onRegisterAttendanceForPeriod || onEditAttendance) && (
                <button
                  type="button"
                  onClick={() =>
                    (onRegisterAttendanceForPeriod || onEditAttendance)?.(
                      employee.id,
                      attendance.year,
                      attendance.month
                    )
                  }
                  className="px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold shrink-0 cursor-pointer text-center"
                >
                  ثبت کارکرد این دوره
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* سند رسمی فیش حقوقی با ۹ بخش کامل استاندارد (بخش ۱۰ پرامپت) */}
      <div
        id="printable-payslip-area"
        className="bg-white text-slate-900 rounded-2xl border-2 border-slate-300 shadow-sm overflow-hidden relative"
        dir="rtl"
      >
        <div className={`${compactPreview ? 'p-4 sm:p-5' : 'p-4 sm:p-7'} space-y-4`}>
          {/* سربرگ فیش با پشتیبانی از محل و اندازه لوگو (بالا، راست | بالا، وسط | بالا، چپ) */}
          {(() => {
            const boxH = Math.round(78 * (logoScalePercent / 100));
            const boxMaxW = Math.round(185 * (logoScalePercent / 100));
            const imgMaxH = Math.round(68 * (logoScalePercent / 100));
            const imgMaxW = Math.round(170 * (logoScalePercent / 100));

            const logoBoxNode = resolvedLogoDataUrl ? (
              <div
                style={{ height: `${boxH}px`, maxWidth: `${boxMaxW}px` }}
                className="flex items-center justify-center p-1.5 border border-slate-200 rounded-xl bg-white"
              >
                <img
                  src={resolvedLogoDataUrl}
                  alt={`لوگوی ${workshop.name}`}
                  style={{ maxHeight: `${imgMaxH}px`, maxWidth: `${imgMaxW}px` }}
                  className="w-auto h-auto object-contain"
                />
              </div>
            ) : null;

            const metaBlockNode = (
              <div className="text-xs space-y-1.5 text-slate-800">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-500">شماره فیش:</span>
                  <span className="font-extrabold tabular-nums text-slate-900">
                    {toPersianDigits(payroll.payslipNumber)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-500">تاریخ صدور فیش:</span>
                  <span className="font-extrabold tabular-nums text-[#102C54]">
                    {toPersianDigits(payroll.issueDate)}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-500">وضعیت فیش:</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-extrabold ${
                      payroll.isFinalized
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {payroll.isFinalized
                      ? 'قطعی و نهایی‌شده'
                      : hasExplicitAttendance
                      ? 'ثبت موقت (قابل ویرایش)'
                      : 'پیش‌نویس محاسباتی'}
                  </span>
                </div>
              </div>
            );

            return (
              <div className="payslip-print-header grid grid-cols-12 items-center pb-4 border-b-2 border-slate-300 gap-4">
                {/* ستون سمت راست */}
                <div className="col-span-12 sm:col-span-4 flex items-center justify-start">
                  {logoAlignment === 'right' ? (logoBoxNode || metaBlockNode) : metaBlockNode}
                </div>

                {/* ستون وسط: عنوان کارگاه (و لوگو در حالت بالا، وسط) */}
                <div className="col-span-12 sm:col-span-4 text-center space-y-1">
                  {logoAlignment === 'center' && logoBoxNode && (
                    <div className="flex justify-center mb-1.5">{logoBoxNode}</div>
                  )}
                  <div className="text-[11px] font-bold text-[#163B6D]">
                    صورت‌حساب و فیش حقوق و دستمزد ماهانه
                  </div>
                  <h2 className="text-lg sm:text-xl font-extrabold text-[#102C54] tracking-tight">
                    {workshop.name}
                  </h2>
                  <p className="text-xs font-medium text-slate-600">
                    {workshop.departmentSubtitle || 'مدیریت منابع انسانی و امور کارکنان'}
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    کد کارگاهی بیمه: {toPersianDigits(workshop.socialSecurityCode)}
                  </p>
                </div>

                {/* ستون سمت چپ */}
                <div className="col-span-12 sm:col-span-4 flex items-center justify-center sm:justify-end">
                  {logoAlignment === 'right'
                    ? logoBoxNode
                      ? metaBlockNode
                      : null
                    : logoAlignment === 'left'
                    ? logoBoxNode
                    : null}
                </div>
              </div>
            );
          })()}

          {/* بخش ۲: مشخصات پرسنل (نام، نام خانوادگی، سمت شغلی، کد ملی، واحد سازمانی، شماره پرسنلی، تاریخ استخدام، نوع استخدام، ماه و سال مربوط به فیش) */}
          <div className="rounded-xl border border-slate-300 bg-slate-50/80 p-3.5">
            <div className="text-xs font-extrabold text-[#102C54] mb-2.5 pb-1.5 border-b border-slate-200">
              مشخصات فردی و سازمانی پرسنل
            </div>
            <div className="payslip-print-personal grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
              <div>
                <span className="text-slate-500 block text-[11px]">نام:</span>
                <strong className="font-extrabold text-slate-900">{splitName.firstName}</strong>
              </div>
              <div>
                <span className="text-slate-500 block text-[11px]">نام خانوادگی:</span>
                <strong className="font-extrabold text-slate-900">{splitName.lastName}</strong>
              </div>
              <div>
                <span className="text-slate-500 block text-[11px]">سمت شغلی:</span>
                <strong className="font-bold text-slate-900">{employee.jobTitle}</strong>
              </div>
              <div>
                <span className="text-slate-500 block text-[11px]">کد ملی:</span>
                <strong className="font-bold tabular-nums text-slate-900">
                  {toPersianDigits(employee.nationalCode)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block text-[11px]">واحد سازمانی:</span>
                <strong className="font-bold text-slate-900">{employee.department}</strong>
              </div>
              <div>
                <span className="text-slate-500 block text-[11px]">شماره پرسنلی:</span>
                <strong className="font-bold tabular-nums text-slate-900">
                  {toPersianDigits(employee.personnelCode)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block text-[11px]">تاریخ استخدام:</span>
                <strong className="font-bold tabular-nums text-slate-900">
                  {toPersianDigits(employee.hireDate)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500 block text-[11px]">نوع استخدام:</span>
                <strong className="font-bold text-slate-900">{employmentLabel}</strong>
              </div>
              <div className="payslip-print-personal-span2 col-span-2 sm:col-span-1 lg:col-span-2">
                <span className="text-slate-500 block text-[11px]">ماه و سال مربوط به فیش:</span>
                <strong className="font-extrabold text-[#163B6D]">
                  {getMonthName(attendance.month)} {toPersianDigits(attendance.year)}
                </strong>
              </div>
            </div>
          </div>

          {/* بخش ۳: کادر اطلاعات قرارداد دوره محاسبه */}
          <div className="rounded-xl border border-[#C6DAF2] bg-[#EFF5FC] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 pb-1.5 border-b border-[#C6DAF2]">
              <div className="text-xs font-extrabold text-[#102C54] flex items-center gap-1.5">
                <FileSignature className="w-4 h-4 text-[#163B6D]" />
                <span>اطلاعات قرارداد معتبر در دوره محاسبه</span>
              </div>
              <span className="text-[11px] font-bold text-[#163B6D] tabular-nums">
                نرخ ساعت عادی مبنا: {formatToman(payroll.normalHourlyRate)} تومان
              </span>
            </div>
            <div className="payslip-print-contract grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 text-xs">
              <div className="payslip-print-contract-span2 col-span-2 sm:col-span-2 lg:col-span-2">
                <span className="text-slate-600 block text-[11px]">عنوان و کد قرارداد:</span>
                <strong className="font-extrabold text-[#102C54]">
                  {contract ? `${contract.title} (${contract.code})` : 'قرارداد استاندارد قانون کار'}
                </strong>
              </div>
              <div>
                <span className="text-slate-600 block text-[11px]">نوع و روش قرارداد:</span>
                <strong className="font-bold text-slate-900">
                  {contractTypeLabel} ({contractMethodLabel})
                </strong>
              </div>
              <div>
                <span className="text-slate-600 block text-[11px]">ساعات هفتگی قرارداد:</span>
                <strong className="font-bold tabular-nums text-slate-900">
                  {toPersianDigits(payroll.weeklyWorkHours)} ساعت
                </strong>
              </div>
              <div>
                <span className="text-slate-600 block text-[11px]">ساعات روزانه مبنا:</span>
                <strong className="font-bold tabular-nums text-slate-900">
                  {toPersianDigits(payroll.contractDailyWorkHours.toFixed(2))} ساعت
                </strong>
              </div>
              <div>
                <span className="text-slate-600 block text-[11px]">ضریب پاره‌وقت / کارکرد ماهانه:</span>
                <strong className="font-bold tabular-nums text-[#163B6D]">
                  {toPersianDigits((payroll.partTimeCoefficient * 100).toFixed(2))}٪ /{' '}
                  {toPersianDigits((payroll.monthlyWorkCoefficient * 100).toFixed(2))}٪
                </strong>
              </div>
              <div>
                <span className="text-slate-600 block text-[11px]">وضعیت نوبت‌کاری:</span>
                <strong className="font-bold text-slate-900">
                  {getShiftRotationLabel(contract?.shiftRotationType || 'fixed')}
                </strong>
              </div>
            </div>
          </div>

          {/* بخش ۳ و بخش ۴: جدول حقوق و مزایا (تک‌خطی و فشرده) و جدول کسورات */}
          <div className="payslip-print-tables-row grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* جدول حقوق و مزایا (۴ ستون استاندارد در دسکتاپ بدون اسکرول افقی، ستون سوم دوخطی خوانا) */}
            <div className="payslip-print-col7 lg:col-span-7 border border-slate-300 rounded-xl overflow-hidden">
              <div className="bg-[#133863] text-white text-center py-2 font-bold text-xs sm:text-sm">
                جدول حقوق و مزایا (مبنا، ضرایب اعمال‌شده و مبلغ نهایی)
              </div>
              <div className="overflow-x-auto lg:overflow-x-visible payslip-print-scroll">
                <table className="w-full text-xs border-collapse lg:table-fixed">
                  <thead>
                    <tr className="bg-[#E6EEF8] text-slate-800 border-b border-slate-300">
                      <th className="py-2 px-1 text-center border-l border-slate-300 w-8">ردیف</th>
                      <th className="py-2 px-2 text-right border-l border-slate-300 w-[31%]">
                        شرح آیتم حقوقی
                      </th>
                      <th className="py-2 px-2 text-right border-l border-slate-300 w-[43%]">
                        مبلغ مبنا و نحوه محاسبه
                      </th>
                      <th className="py-2 px-2 text-center w-[20%]">مبلغ نهایی (تومان)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {payroll.earnings.map((item, idx) => (
                      <tr key={item.code + idx} className="hover:bg-slate-50">
                        <td className="py-1.5 px-1 text-center border-l border-slate-300 tabular-nums font-medium">
                          {toPersianDigits(idx + 1)}
                        </td>
                        <td className="py-1.5 px-2 text-right border-l border-slate-300 font-bold text-slate-900">
                          {item.title}
                        </td>
                        <td className="py-1.5 px-2 text-right border-l border-slate-300 tabular-nums leading-snug">
                          <div className="text-[11px] font-bold text-slate-900">
                            مبلغ مبنا: <span className="font-extrabold">{formatToman(item.baseAmount)}</span>
                          </div>
                          <div className="text-[10px] font-semibold text-indigo-700 mt-0.5">
                            ({item.coefficientLabel || 'ضریب کارکرد: ۱۰۰٪'})
                          </div>
                        </td>
                        <td className="py-1.5 px-2 text-center tabular-nums font-extrabold text-slate-900 whitespace-nowrap">
                          {formatToman(item.amount)}
                        </td>
                      </tr>
                    ))}
                    <tr className="bg-[#D5E3F5] font-extrabold text-slate-900 border-t border-slate-300">
                      <td className="py-2 px-1 border-l border-slate-300"></td>
                      <td colSpan={2} className="py-2 px-2 text-center border-l border-slate-300">
                        جمع کل حقوق و مزایا (ناخالص)
                      </td>
                      <td className="py-2 px-2 text-center tabular-nums whitespace-nowrap">
                        {formatToman(payroll.grossSalary)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* جدول کسورات */}
            <div className="payslip-print-col5 lg:col-span-5 border border-slate-300 rounded-xl overflow-hidden">
              <div className="bg-[#133863] text-white text-center py-2 font-bold text-xs sm:text-sm">
                جدول کسورات قانونی و قراردادی
              </div>
              <div className="overflow-x-auto payslip-print-scroll">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#E6EEF8] text-slate-800 border-b border-slate-300">
                      <th className="py-2 px-1.5 text-center border-l border-slate-300 w-9">ردیف</th>
                      <th className="py-2 px-2.5 text-right border-l border-slate-300">شرح کسور</th>
                      <th className="py-2 px-2.5 text-center w-[28%]">مبلغ (تومان)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {payroll.deductions.map((ded, idx) => (
                      <tr key={ded.code + idx} className="hover:bg-slate-50">
                        <td className="py-1.5 px-1.5 text-center border-l border-slate-300 tabular-nums font-medium">
                          {toPersianDigits(idx + 1)}
                        </td>
                        <td className="py-1.5 px-2.5 text-right border-l border-slate-300 font-semibold text-slate-800">
                          {ded.title}
                        </td>
                        <td className="py-1.5 px-2.5 text-center tabular-nums font-bold text-rose-700 whitespace-nowrap">
                          {formatToman(ded.amount)}
                        </td>
                      </tr>
                    ))}
                    {payroll.deductions.length === 0 && (
                      <tr>
                        <td colSpan={3} className="py-4 text-center text-slate-400">
                          کسوری برای این دوره ثبت نشده است
                        </td>
                      </tr>
                    )}
                    <tr className="bg-[#D5E3F5] font-extrabold text-slate-900 border-t border-slate-300">
                      <td className="py-2 px-1.5 border-l border-slate-300"></td>
                      <td className="py-2 px-2.5 text-center border-l border-slate-300">
                        جمع کل کسورات
                      </td>
                      <td className="py-2 px-2.5 text-center tabular-nums text-rose-800 whitespace-nowrap">
                        {formatToman(payroll.totalDeductions)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* بخش ۵: جدول مستقل «مساعده‌ها و وام‌ها» (تمام‌عرض برای حفظ کامل خوانایی تمام ۶ ستون) */}
          <div className="border border-slate-300 rounded-xl overflow-hidden">
            <div className="bg-[#163B6D] text-white px-4 py-2 font-bold text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Wallet className="w-4 h-4" />
                <span>جدول مستقل مساعده‌ها و وام‌ها</span>
              </div>
              <span className="text-[11px] font-normal text-sky-200 tabular-nums">
                جمع کسرشده در این دوره: {formatToman(facilityAndAdvanceDeductionsTotal)} تومان
              </span>
            </div>
            <div className="overflow-x-auto payslip-print-scroll">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-[#E6EEF8] text-slate-800 border-b border-slate-300">
                    <th className="py-2 px-2.5 text-center border-l border-slate-300 w-10">ردیف</th>
                    <th className="py-2 px-3 text-center border-l border-slate-300">
                      نوع کسر (مساعده یا قسط وام)
                    </th>
                    <th className="py-2 px-3 text-right border-l border-slate-300">شرح</th>
                    <th className="py-2 px-3 text-center border-l border-slate-300">
                      مبلغ بدهی یا قسط (تومان)
                    </th>
                    <th className="py-2 px-3 text-center border-l border-slate-300">
                      مبلغ کسرشده از حقوق در این دوره (تومان)
                    </th>
                    <th className="py-2 px-3 text-center">مانده بدهی پس از کسر (تومان)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {facilityRows.length > 0 ? (
                    facilityRows.map((row, idx) => (
                      <tr key={row.id + idx} className="hover:bg-slate-50">
                        <td className="py-2 px-2.5 text-center border-l border-slate-300 tabular-nums">
                          {toPersianDigits(idx + 1)}
                        </td>
                        <td className="py-2 px-3 text-center border-l border-slate-300 font-bold text-[#163B6D]">
                          {row.typeLabel}
                        </td>
                        <td className="py-2 px-3 text-right border-l border-slate-300 font-semibold text-slate-800">
                          {row.title}
                        </td>
                        <td className="py-2 px-3 text-center border-l border-slate-300 tabular-nums font-semibold">
                          {formatToman(row.scheduledAmount)}
                        </td>
                        <td className="py-2 px-3 text-center border-l border-slate-300 tabular-nums font-extrabold text-rose-700">
                          {formatToman(row.deductedAmount)}
                        </td>
                        <td className="py-2 px-3 text-center tabular-nums font-bold text-slate-900">
                          {formatToman(row.remainingBalance)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={6} className="py-3.5 text-center text-slate-500 font-semibold">
                        موردی برای این دوره ثبت نشده است
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* بخش ۶ و بخش ۷: جدول مستقل «گزارش کارکرد ماهانه» (۷ ستون، هم‌عرض جدول حقوق و مزایا) و جدول «خلاصه پرداخت» (۵ ستون، هم‌عرض جدول کسورات) */}
          <div className="payslip-print-bottom-row grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* جدول مستقل گزارش کارکرد ماهانه (۱۴ شاخص واقعی کارکرد — هم‌عرض جدول حقوق و مزایا) */}
            <div className="payslip-print-col7 lg:col-span-7 border border-slate-300 rounded-xl overflow-hidden">
              <div className="bg-[#133863] text-white px-4 py-2 font-bold text-xs sm:text-sm flex items-center gap-2">
                <Clock className="w-4 h-4" />
                <span>جدول مستقل گزارش کارکرد ماهانه</span>
              </div>
              <div className="payslip-print-work-grid grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 gap-px bg-slate-200 text-xs">
                <div className="bg-white p-2.5">
                  <span className="text-slate-500 block text-[11px]">۱. روزهای دوره محاسبه:</span>
                  <strong className="font-extrabold tabular-nums text-slate-900">
                    {toPersianDigits(attendance.standardMonthDays)} روز
                  </strong>
                </div>
                <div className="bg-white p-2.5">
                  <span className="text-slate-500 block text-[11px]">۲. تعداد روزهای کارکرد:</span>
                  <strong className="font-extrabold tabular-nums text-slate-900">
                    {toPersianDigits(attendance.actualWorkDays)} روز (مؤثر:{' '}
                    {toPersianDigits(payroll.effectivePaidDays)})
                  </strong>
                </div>
                <div className="bg-white p-2.5">
                  <span className="text-slate-500 block text-[11px]">۳. ساعات موظفی ماه:</span>
                  <strong className="font-extrabold tabular-nums text-slate-900">
                    {toPersianDigits(payroll.monthlyDutyHours)} ساعت
                  </strong>
                </div>
                <div className="bg-white p-2.5">
                  <span className="text-slate-500 block text-[11px]">۴. ساعات حضور واقعی:</span>
                  <strong className="font-extrabold tabular-nums text-[#163B6D]">
                    {toPersianDigits(attendance.actualWorkHours)} ساعت
                  </strong>
                </div>
                <div className="bg-white p-2.5">
                  <span className="text-slate-500 block text-[11px]">۵. ساعات اضافه‌کاری:</span>
                  <strong className="font-extrabold tabular-nums text-emerald-700">
                    {toPersianDigits(attendance.overtimeHours)} ساعت
                  </strong>
                </div>
                <div className="bg-white p-2.5">
                  <span className="text-slate-500 block text-[11px]">۶. ساعات کسری کار:</span>
                  <strong className="font-extrabold tabular-nums text-rose-700">
                    {toPersianDigits(
                      Number(
                        (
                          payroll.employerCausedDeficitHours +
                          payroll.approvedDeficitHours +
                          payroll.deductibleDeficitHours +
                          payroll.unapprovedDeficitHours
                        ).toFixed(2)
                      )
                    )}{' '}
                    ساعت (کسر: {toPersianDigits(payroll.deductibleDeficitHours)})
                  </strong>
                </div>
                <div className="bg-white p-2.5">
                  <span className="text-slate-500 block text-[11px]">۷. تعداد و ساعات غیبت:</span>
                  <strong className="font-bold tabular-nums text-slate-900">
                    {toPersianDigits(attendance.absenceDays)} روز /{' '}
                    {toPersianDigits(
                      attendance.absenceHours ??
                        Number((attendance.absenceDays * payroll.contractDailyWorkHours).toFixed(2))
                    )}{' '}
                    ساعت
                  </strong>
                </div>
                <div className="bg-white p-2.5">
                  <span className="text-slate-500 block text-[11px]">۸. مرخصی با حقوق:</span>
                  <strong className="font-bold tabular-nums text-slate-900">
                    {toPersianDigits(attendance.paidLeaveDays)} روز /{' '}
                    {toPersianDigits(
                      attendance.paidLeaveHours ??
                        Number((attendance.paidLeaveDays * payroll.contractDailyWorkHours).toFixed(2))
                    )}{' '}
                    ساعت
                  </strong>
                </div>
                <div className="bg-white p-2.5">
                  <span className="text-slate-500 block text-[11px]">۹. مرخصی استعلاجی:</span>
                  <strong className="font-bold tabular-nums text-slate-900">
                    {toPersianDigits(attendance.sickLeaveDays)} روز /{' '}
                    {toPersianDigits(
                      attendance.sickLeaveHours ??
                        Number((attendance.sickLeaveDays * payroll.contractDailyWorkHours).toFixed(2))
                    )}{' '}
                    ساعت
                  </strong>
                </div>
                <div className="bg-white p-2.5">
                  <span className="text-slate-500 block text-[11px]">۱۰. مرخصی بدون حقوق:</span>
                  <strong className="font-bold tabular-nums text-slate-900">
                    {toPersianDigits(attendance.unpaidLeaveDays)} روز /{' '}
                    {toPersianDigits(
                      attendance.unpaidLeaveHours ??
                        Number((attendance.unpaidLeaveDays * payroll.contractDailyWorkHours).toFixed(2))
                    )}{' '}
                    ساعت
                  </strong>
                </div>
                <div className="bg-white p-2.5">
                  <span className="text-slate-500 block text-[11px]">۱۱. تعداد جمعه‌های دوره:</span>
                  <strong className="font-bold tabular-nums text-slate-900">
                    {toPersianDigits(attendance.weeklyPaidFridays ?? 4)} روز
                  </strong>
                </div>
                <div className="bg-white p-2.5">
                  <span className="text-slate-500 block text-[11px]">۱۲. ساعات جمعه‌کاری:</span>
                  <strong className="font-bold tabular-nums text-slate-900">
                    {toPersianDigits(attendance.fridayWorkHours)} ساعت
                  </strong>
                </div>
                <div className="bg-white p-2.5">
                  <span className="text-slate-500 block text-[11px]">۱۳. ساعات شب‌کاری:</span>
                  <strong className="font-bold tabular-nums text-slate-900">
                    {toPersianDigits(attendance.nightWorkHours)} ساعت
                  </strong>
                </div>
                <div className="payslip-print-work-span3 bg-white p-2.5 col-span-2 sm:col-span-3">
                  <span className="text-slate-500 block text-[11px]">۱۴. مأموریت (روز و ساعت):</span>
                  <strong className="font-bold tabular-nums text-slate-900">
                    {toPersianDigits(attendance.missionDays)} روز /{' '}
                    {toPersianDigits(attendance.missionHours)} ساعت
                  </strong>
                </div>
              </div>
            </div>

            {/* جدول خلاصه پرداخت (۵ ستون — هم‌عرض جدول کسورات قانونی و قراردادی) */}
            <div className="payslip-print-col5 lg:col-span-5 border border-slate-300 rounded-xl overflow-hidden">
              <div className="bg-[#133863] text-white text-center py-2 font-bold text-xs sm:text-sm">
                خلاصه پرداخت
              </div>
              <table className="w-full text-xs border-collapse">
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="py-2 px-3 font-medium text-right border-l border-slate-300 bg-slate-50">
                      جمع حقوق و مزایا
                    </td>
                    <td className="py-2 px-3 text-center tabular-nums font-bold">
                      {formatToman(payroll.grossSalary)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-medium text-right border-l border-slate-300 bg-slate-50">
                      جمع کسورات قانونی (بیمه و مالیات)
                    </td>
                    <td className="py-2 px-3 text-center tabular-nums font-semibold text-rose-700">
                      {formatToman(statutoryDeductionsTotal)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-medium text-right border-l border-slate-300 bg-slate-50">
                      جمع سایر کسورات (کسر کار و غیره)
                    </td>
                    <td className="py-2 px-3 text-center tabular-nums font-semibold text-rose-700">
                      {formatToman(otherDeductionsTotal)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-2 px-3 font-medium text-right border-l border-slate-300 bg-slate-50">
                      مبلغ مساعده و اقساط کسرشده
                    </td>
                    <td className="py-2 px-3 text-center tabular-nums font-semibold text-rose-700">
                      {formatToman(facilityAndAdvanceDeductionsTotal)}
                    </td>
                  </tr>
                  <tr className="bg-emerald-50">
                    <td className="py-2.5 px-3 font-extrabold text-right border-l border-slate-300 text-slate-900">
                      خالص پرداختی
                    </td>
                    <td className="py-2.5 px-3 text-center tabular-nums font-extrabold text-sm text-[#102C54]">
                      {formatToman(payroll.netPayable)}
                    </td>
                  </tr>
                </tbody>
              </table>
              <div className="bg-[#D5E3F5] p-2.5 text-center border-t border-slate-300 space-y-0.5">
                <div className="text-[10px] font-semibold text-slate-700">خالص پرداختی به حروف:</div>
                <div className="text-xs font-extrabold text-[#102C54] leading-relaxed">
                  {payroll.netPayableInWords}
                </div>
              </div>
            </div>
          </div>

          {/* بخش ۸: کادر توضیحات فیش (هماهنگ و بدون تکرار با فرم کارکرد) + امضاها */}
          <div className="pt-3 border-t-2 border-slate-300 space-y-4 text-xs text-slate-800">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2">
              <div className="font-extrabold text-[#102C54] flex items-center gap-1.5">
                <Info className="w-4 h-4 text-[#163B6D]" />
                <span>توضیحات فیش و شرح رویدادهای محاسباتی دوره:</span>
              </div>
              <ul className="list-disc list-inside space-y-1 text-[11px] sm:text-xs text-slate-700 leading-relaxed">
                {unifiedNotes.autoAndSyncedLines.map((line, i) => (
                  <li key={`auto-${i}`}>{line}</li>
                ))}
                {unifiedNotes.manualExtraLines.map((line, i) => (
                  <li key={`manual-${i}`} className="font-semibold text-slate-900">
                    {line}
                  </li>
                ))}
                {unifiedNotes.autoAndSyncedLines.length === 0 &&
                  unifiedNotes.manualExtraLines.length === 0 && (
                    <li>محاسبات مطابق قوانین جاری و قرارداد معتبر انجام شده است.</li>
                  )}
              </ul>
            </div>

            {/* جدول ۳ ستونی جایگاه مستقل مهر و امضای کارفرما (پیش‌فرض راست) و امضای کارگر (پیش‌فرض چپ) */}
            <div className="payslip-print-signatures grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 items-end">
              {(['right', 'center', 'left'] as PayslipStampAlignment[]).map((slot) => {
                const showEmployerHere = employerAlignment === slot;
                const showWorkerHere = workerAlignment === slot;
                return (
                  <div
                    key={slot}
                    className={`flex flex-col items-center justify-end gap-3 ${
                      slot === 'right'
                        ? 'sm:items-start'
                        : slot === 'left'
                        ? 'sm:items-end'
                        : 'sm:items-center'
                    }`}
                  >
                    {showEmployerHere && renderEmployerSignatureBlock()}
                    {showWorkerHere && renderWorkerSignatureBlock()}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* نوار پایین فیش حقوقی */}
        <div className="h-3.5 w-full bg-gradient-to-l from-[#102C54] via-[#1D4ED8] to-[#38BDF8]" />
      </div>
    </div>
  );
};
