import { usePeriodSort } from './PeriodSort';
import { contractPeriod, earningCoefficient, insuranceDaysText, insuranceDaysTitle } from '../utils/payrollDisplay';
import { ArchiveButton, ArchiveTrigger } from './ArchiveButton';
import { periodId } from '../utils/archive';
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
  CreditCard,
  MessageSquare,
  Send,
  History,
  X,
  WifiOff,
  Check,
} from 'lucide-react';
import {
  AttendanceRecord,
  CalculatedPayrollResult,
  Employee,
  FinalizedPayslipRecord,
  FiscalYearRecord,
  PayslipStampAlignment,
  SmsDispatchLog,
  SmsSettingsConfig,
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
import { getTodayJalaliDateString } from '../utils/jalaliCalendar';
import {
  calculateSmsSegments,
  getPaymentSmsDisplayStatus,
  normalizeIranianMobile,
  renderPayrollSmsTemplate,
} from '../utils/smsService';
import { payrollFooterNotes } from '../utils/payslipHelpers';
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
  payrollsForYear?: (year: number) => CalculatedPayrollResult[];
  registeredYearPayrolls?: CalculatedPayrollResult[];
  employees?: Employee[];
  finalizedPayslips?: FinalizedPayslipRecord[];
  smsSettings?: SmsSettingsConfig;
  smsHistory?: SmsDispatchLog[];
  resetSignal?: number;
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
  onChangeDeleted?: (key: string, deleted: boolean) => void;
  onEditAttendance?: (employeeId: string, year: number, month: number) => void;
  onRegisterAttendanceForPeriod?: (employeeId: string, year: number, month: number) => void;
  onUpdateIssueDate?: (
    employeeId: string,
    year: number,
    month: number,
    newIssueDate: string
  ) => void;
  onRegisterPayment?: (
    payslipId: string,
    payload: { paidAtJalali: string; note?: string }
  ) => { ok: boolean; error?: string };
  onUpdatePayment?: (
    payslipId: string,
    payload: { paidAtJalali: string; note?: string; reason: string }
  ) => { ok: boolean; error?: string };
  onSendPaymentSms?: (
    payroll: CalculatedPayrollResult,
    paidAtJalali: string,
    options?: { isResend?: boolean; recipientMobileOverride?: string }
  ) => Promise<{ ok: boolean; message: string }>;
  onOpenSmsSettings?: () => void;
  attendanceRecords?: AttendanceRecord[];
  compactPreview?: boolean;
}

export const PayslipA4View: React.FC<PayslipA4ViewProps> = ({
  payroll: payrollProp,
  allPayrolls = [],
  payrollsForYear,
  registeredYearPayrolls: providedPayrolls,
  employees = [],
  finalizedPayslips = [],
  smsSettings,
  smsHistory = [],
  resetSignal = 0,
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
  onChangeDeleted,
  onEditAttendance,
  onRegisterAttendanceForPeriod,
  onUpdateIssueDate,
  onRegisterPayment,
  onUpdatePayment,
  onSendPaymentSms,
  onOpenSmsSettings,
  attendanceRecords = [],
  compactPreview = false,
}) => {
  const [workshopFilter, setWorkshopFilter] = useState<string>('all');
  const [allYears, setAllYears] = useState(false);
  const [monthFilter, setMonthFilter] = useState<'all' | number>('all');
  const [payslipSearchQuery, setPayslipSearchQuery] = useState<string>('');
  const [selectedPayslipKey, setSelectedPayslipKey] = useState<string | null>(null);
  const [pageOrientation, setPageOrientation] = useState<PayslipPageOrientation>('portrait');
  const [issueDateDraft, setIssueDateDraft] = useState<string>('');
  const [actionNotice, setActionNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );
  const [busyExport, setBusyExport] = useState<'print' | 'pdf' | 'html' | 'image' | null>(null);

  // وضعیت مودال‌های مستقل ثبت پرداخت، جزئیات/اصلاح پرداخت و تأیید ارسال مجدد پیامک
  const [paymentModalTarget, setPaymentModalTarget] = useState<CalculatedPayrollResult | null>(null);
  const [paymentDateInput, setPaymentDateInput] = useState<string>('');
  const [paymentNoteInput, setPaymentNoteInput] = useState<string>('');
  const [paymentRecipientMobileInput, setPaymentRecipientMobileInput] = useState<string>('');
  const [paymentSendSmsChecked, setPaymentSendSmsChecked] = useState<boolean>(false);
  const [paymentModalError, setPaymentModalError] = useState<string | null>(null);
  const [submittingPayment, setSubmittingPayment] = useState<boolean>(false);

  const [paymentDetailsTarget, setPaymentDetailsTarget] = useState<CalculatedPayrollResult | null>(
    null
  );
  const [editingPaymentMode, setEditingPaymentMode] = useState<boolean>(false);
  const [editPaymentDateInput, setEditPaymentDateInput] = useState<string>('');
  const [editPaymentNoteInput, setEditPaymentNoteInput] = useState<string>('');
  const [editPaymentReasonInput, setEditPaymentReasonInput] = useState<string>('');
  const [editPaymentError, setEditPaymentError] = useState<string | null>(null);

  const [resendSmsModalTarget, setResendSmsModalTarget] = useState<{
    payroll: CalculatedPayrollResult;
    paidAtJalali: string;
    previousLog?: SmsDispatchLog;
  } | null>(null);
  const [resendRecipientMobileInput, setResendRecipientMobileInput] = useState<string>('');
  const [resendModalError, setResendModalError] = useState<string | null>(null);
  const [busySmsPayslipId, setBusySmsPayslipId] = useState<string | null>(null);

  // نقشه زنده پرسنل بر اساس شناسه یکتا (employee.id) جهت استعلام لحظه‌ای آخرین شماره موبایل بدون تغییر در ارقام مالی فیش‌های تاریخی
  const liveEmployeeById = useMemo(() => {
    const map = new Map<string, Employee>();
    for (const emp of employees) {
      map.set(emp.id, emp);
    }
    return map;
  }, [employees]);

  const resolveLiveEmployeeMobile = (p: CalculatedPayrollResult): string => {
    const liveEmp = liveEmployeeById.get(p.employee.id);
    return (liveEmp?.mobile ?? p.employee.mobile ?? '').trim();
  };

  // نقشه سریع فیش‌های نهایی‌شده (برای خواندن وضعیت مستقل پرداخت با پیچیدگی O(1))
  const workByPeriod = useMemo(() => new Map(attendanceRecords.map(a => [periodId(a), a])), [attendanceRecords]);
  function workWarning(p: CalculatedPayrollResult) {
    if (!p.isFinalized) return '';
    const work = workByPeriod.get(getPayslipKey(p));
    if (!work) return 'رکورد کارکرد یافت نشد · نسخه زمان صدور محفوظ است';
    if (work.archivedAt) return 'کارکرد آرشیوشده';
    if (!liveEmployeeById.has(p.employee.id)) return 'پرونده پرسنل در فهرست جاری نیست';
    return '';
  }
  const finalizedById = useMemo(() => {
    const map = new Map<string, FinalizedPayslipRecord>();
    for (const fp of finalizedPayslips) {
      map.set(fp.id, fp);
    }
    return map;
  }, [finalizedPayslips]);

  // نقشه تاریخچه پیامک‌های ارسال‌شده به تفکیک شناسه فیش حقوقی (جدیدترین ابتدا)
  const smsLogsByPayslipId = useMemo(() => {
    const map = new Map<string, SmsDispatchLog[]>();
    for (const log of smsHistory) {
      if (!log.payslipId) continue;
      const list = map.get(log.payslipId) || [];
      list.push(log);
      map.set(log.payslipId, list);
    }
    return map;
  }, [smsHistory]);

  // بازنشانی فیلترها و عدم انتخاب پیش‌فرض فیش هنگام ورود به منوی «فیش حقوقی»
  useEffect(() => {
    if (compactPreview) return;
    if (resetSignal > 0) {
      setAllYears(false);
      setWorkshopFilter('all');
      setMonthFilter('all');
      setPayslipSearchQuery('');
      setSelectedPayslipKey(null);
    }
  }, [resetSignal, compactPreview]);

  const getPayslipKey = (p: CalculatedPayrollResult) =>
    `${p.employee.id}-${p.attendance.year}-${p.attendance.month}`;

  const showQuickNotice = (text: string, type: 'success' | 'error' = 'success') => {
    setActionNotice({ type, text });
    setTimeout(() => setActionNotice(null), 5500);
  };

  const openPaymentModal = (p: CalculatedPayrollResult) => {
    const key = getPayslipKey(p);
    const finRec = finalizedById.get(key);
    if (!p.isFinalized || finRec?.payment?.status === 'paid') {
      return;
    }
    const latestMobile = resolveLiveEmployeeMobile(p);
    const mobileValid = normalizeIranianMobile(latestMobile).valid;
    setPaymentModalTarget(p);
    setPaymentDateInput(getTodayJalaliDateString());
    setPaymentNoteInput('');
    setPaymentRecipientMobileInput(latestMobile);
    setPaymentSendSmsChecked(
      Boolean(smsSettings?.enabled && smsSettings.autoPromptAfterPayment && mobileValid)
    );
    setPaymentModalError(null);
  };

  // همگام‌سازی خودکار شماره موبایل در مودال ثبت پرداخت با آخرین شماره ثبت‌شده در پرونده اصلی پرسنل
  useEffect(() => {
    if (!paymentModalTarget) return;
    const latestMobile = resolveLiveEmployeeMobile(paymentModalTarget);
    setPaymentRecipientMobileInput(latestMobile);
  }, [paymentModalTarget?.employee.id, liveEmployeeById]);

  // همگام‌سازی خودکار شماره موبایل در مودال جزئیات پرداخت و ارسال مجدد پیامک با آخرین شماره پرونده پرسنل
  useEffect(() => {
    const activeTarget = resendSmsModalTarget?.payroll || paymentDetailsTarget;
    if (!activeTarget) return;
    const latestMobile = resolveLiveEmployeeMobile(activeTarget);
    setResendRecipientMobileInput(latestMobile);
  }, [
    paymentDetailsTarget?.employee.id,
    resendSmsModalTarget?.payroll.employee.id,
    liveEmployeeById,
  ]);

  const openPaymentDetailsModal = (p: CalculatedPayrollResult) => {
    const key = getPayslipKey(p);
    const finRec = finalizedById.get(key);
    const latestMobile = resolveLiveEmployeeMobile(p);
    setPaymentDetailsTarget(p);
    setEditingPaymentMode(false);
    setEditPaymentDateInput(finRec?.payment?.paidAtJalali || getTodayJalaliDateString());
    setEditPaymentNoteInput(finRec?.payment?.note || '');
    setEditPaymentReasonInput('');
    setEditPaymentError(null);
    setResendRecipientMobileInput(latestMobile);
    setResendModalError(null);
  };

  const openResendSmsModal = (p: CalculatedPayrollResult, paidAtJalali: string) => {
    const key = getPayslipKey(p);
    const existingLogs = smsLogsByPayslipId.get(key) || [];
    const latestMobile = resolveLiveEmployeeMobile(p);
    setResendRecipientMobileInput(latestMobile);
    setResendModalError(null);
    setResendSmsModalTarget({
      payroll: p,
      paidAtJalali,
      previousLog: existingLogs[0],
    });
  };

  const triggerSmsForPaidPayslip = async (
    p: CalculatedPayrollResult,
    paidAtJalali: string,
    forceResend = false,
    mobileOverride?: string
  ) => {
    if (!onSendPaymentSms) return;
    const key = getPayslipKey(p);
    const existingLogs = smsLogsByPayslipId.get(key) || [];
    if (!forceResend) {
      openResendSmsModal(p, paidAtJalali);
      return;
    }
    const latestMobile = resolveLiveEmployeeMobile(p);
    const destinationMobile = (mobileOverride !== undefined ? mobileOverride : resendRecipientMobileInput).trim() || latestMobile;
    if (smsSettings?.enabled) {
      const mobileCheck = normalizeIranianMobile(destinationMobile);
      if (!mobileCheck.valid) {
        setResendModalError(
          mobileCheck.error || 'شماره موبایل مقصد پیامک معتبر نیست. لطفاً یک شماره ۱۱ رقمی معتبر وارد کنید.'
        );
        return;
      }
    }
    setResendSmsModalTarget(null);
    setResendModalError(null);
    setBusySmsPayslipId(key);
    try {
      const res = await onSendPaymentSms(p, paidAtJalali, {
        isResend: existingLogs.length > 0,
        recipientMobileOverride: destinationMobile,
      });
      showQuickNotice(res.message, res.ok ? 'success' : 'error');
    } finally {
      setBusySmsPayslipId(null);
    }
  };

  const handleConfirmRegisterPayment = async () => {
    if (submittingPayment || !paymentModalTarget || !onRegisterPayment) return;
    const trimmedDate = paymentDateInput.trim();
    if (!/^\d{4}\/\d{2}\/\d{2}$/.test(trimmedDate)) {
      setPaymentModalError('لطفاً تاریخ پرداخت شمسی معتبر (مانند 1405/08/30) انتخاب یا وارد کنید.');
      return;
    }

    const latestMasterMobile = resolveLiveEmployeeMobile(paymentModalTarget);
    const destinationMobile = paymentRecipientMobileInput.trim() || latestMasterMobile;
    if (paymentSendSmsChecked && smsSettings?.enabled) {
      const mobileCheck = normalizeIranianMobile(destinationMobile);
      if (!mobileCheck.valid) {
        setPaymentModalError(
          mobileCheck.error ||
            'شماره موبایل مقصد پیامک معتبر نیست. لطفاً شماره ۱۱ رقمی معتبر وارد کنید یا تیک ارسال پیامک را بردارید.'
        );
        return;
      }
    }

    const payslipId = getPayslipKey(paymentModalTarget);
    setSubmittingPayment(true);
    setPaymentModalError(null);
    try {
      const res = onRegisterPayment(payslipId, {
        paidAtJalali: trimmedDate,
        note: paymentNoteInput.trim() || undefined,
      });
      if (!res.ok) {
        setPaymentModalError(res.error || 'ثبت پرداخت انجام نشد.');
        return;
      }

      const targetPayroll = paymentModalTarget;
      const shouldSendSms = paymentSendSmsChecked && Boolean(onSendPaymentSms);
      setPaymentModalTarget(null);

      if (shouldSendSms && onSendPaymentSms) {
        setBusySmsPayslipId(payslipId);
        try {
          const smsRes = await onSendPaymentSms(targetPayroll, trimmedDate, {
            isResend: false,
            recipientMobileOverride: destinationMobile,
          });
          if (smsRes.ok) {
            showQuickNotice(
              `پرداخت حقوق «${targetPayroll.employee.fullName}» در تاریخ ${toPersianDigits(trimmedDate)} ثبت شد و پیامک اطلاع‌رسانی ارسال گردید.`
            );
          } else {
            showQuickNotice(
              `پرداخت حقوق «${targetPayroll.employee.fullName}» در تاریخ ${toPersianDigits(trimmedDate)} با موفقیت ثبت شد، اما ارسال پیامک انجام نشد: ${smsRes.message}`,
              'error'
            );
          }
        } finally {
          setBusySmsPayslipId(null);
        }
      } else {
        showQuickNotice(
          `پرداخت حقوق «${targetPayroll.employee.fullName}» در تاریخ ${toPersianDigits(trimmedDate)} با موفقیت ثبت شد.`
        );
      }
    } finally {
      setSubmittingPayment(false);
    }
  };

  const handleConfirmEditPayment = () => {
    if (!paymentDetailsTarget || !onUpdatePayment) return;
    const trimmedDate = editPaymentDateInput.trim();
    const trimmedReason = editPaymentReasonInput.trim();
    if (!/^\d{4}\/\d{2}\/\d{2}$/.test(trimmedDate)) {
      setEditPaymentError('فرمت تاریخ پرداخت معتبر نیست (مثال: 1405/09/02).');
      return;
    }
    if (trimmedReason.length < 3) {
      setEditPaymentError('برای اصلاح اطلاعات پرداخت، وارد کردن علت اصلاح الزامی است.');
      return;
    }
    const payslipId = getPayslipKey(paymentDetailsTarget);
    const res = onUpdatePayment(payslipId, {
      paidAtJalali: trimmedDate,
      note: editPaymentNoteInput.trim() || undefined,
      reason: trimmedReason,
    });
    if (!res.ok) {
      setEditPaymentError(res.error || 'اصلاح اطلاعات پرداخت انجام نشد.');
      return;
    }
    setEditingPaymentMode(false);
    setEditPaymentReasonInput('');
    setEditPaymentError(null);
    showQuickNotice(
      `اطلاعات پرداخت فیش «${paymentDetailsTarget.employee.fullName}» به تاریخ ${toPersianDigits(trimmedDate)} اصلاح و در تاریخچه ثبت شد.`
    );
  };

  const [showDeleted, setShowDeleted] = useState(false);
  const deleted = useMemo(() => [
    ...finalizedPayslips.filter(row => row.payslipDeletedAt).map(row => ({
      key: periodId(row), name: row.snapshot.employee.fullName, year: row.year, month: row.month,
      type: row.payment?.status === 'paid' ? 'پرداخت‌شده' : 'قطعی',
    })),
    ...attendanceRecords.filter(row => row.payslipDeletedAt).map(row => ({
      key: periodId(row), name: liveEmployeeById.get(row.employeeId)?.fullName || row.employeeId,
      year: row.year, month: row.month, type: 'پیش‌نویس',
    })),
  ], [finalizedPayslips, attendanceRecords, liveEmployeeById]);

  function rowActions(p: CalculatedPayrollResult) {
    const key = getPayslipKey(p);
    const warning = workWarning(p) || (!liveEmployeeById.has(p.employee.id) ? 'پرونده در فهرست جاری نیست' : '');
    const period = p.employee.fullName + '، ' + getMonthName(p.attendance.month) + ' ' + toPersianDigits(p.attendance.year);
    return <>
      {onEditAttendance && <button type="button" disabled={!!warning} title={warning || 'ویرایش کارکرد ' + period}
        className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-blue-50 text-blue-900 hover:bg-blue-100 disabled:opacity-50"
        onClick={() => onEditAttendance(p.employee.id, p.attendance.year, p.attendance.month)}>ویرایش کارکرد</button>}
      {onChangeDeleted && <button type="button"
        className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-rose-50 text-rose-800 hover:bg-rose-100"
        onClick={() => {
          if (!window.confirm('حذف فیش «' + period + '»؟\nفیش از فهرست جاری خارج می‌شود و از «فیش‌های حذف‌شده» قابل بازگردانی است. کارکرد، سوابق مالی و پرداخت‌ها حفظ می‌شوند. برای ویرایش این دوره ابتدا فیش را بازگردانید.')) return;
          onChangeDeleted(key, true);
          if (selectedPayslipKey === key) setSelectedPayslipKey(null);
        }}>حذف فیش</button>}
    </>;
  }

  const handleTogglePayslipRow = (p: CalculatedPayrollResult) => {
    const key = getPayslipKey(p);
    if (selectedPayslipKey === key) {
      setSelectedPayslipKey(null);
      return;
    }
    setSelectedPayslipKey(key);
    onSelectEmployee?.(p.employee.id);
    onSelectMonth?.(p.attendance.month);
  };

  // فهرست فیش‌های قابل نمایش: فقط ماه‌هایی که کارکرد ثبت موقت یا ثبت نهایی دارند
  const registeredYearPayrolls = useMemo(() => {
    if (!payrollsForYear || !selectedYear) return providedPayrolls;
    if (!allYears) return payrollsForYear(selectedYear);
    const years = new Set([selectedYear, ...(fiscalYears || []).filter(y => y.isActive).map(y => y.year)]);
    return [...years].sort((a,b) => b-a).flatMap(payrollsForYear);
  }, [payrollsForYear, selectedYear, providedPayrolls, allYears, fiscalYears]);
  const filteredPayrolls = useMemo(() => {
    const baseSource =
      registeredYearPayrolls !== undefined
        ? registeredYearPayrolls
        : allPayrolls.filter((p) => {
            if (p.isFinalized) return true;

            return attendanceRecords.some(
              (a) =>
                a.employeeId === p.employee.id &&
                a.year === p.attendance.year &&
                a.month === p.attendance.month
            );
          });

    const validPayrolls = baseSource.filter((p) => {
      if (!p.employee.isActive && !p.isFinalized) return false;
      if (monthFilter !== 'all' && p.attendance.month !== monthFilter) return false;
      return true;
    });

    const byWorkshop =
      workshopFilter === 'all'
        ? validPayrolls
        : validPayrolls.filter((p) => (p.workshop?.id || p.employee.workshopId) === workshopFilter);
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
  }, [
    registeredYearPayrolls,
    allPayrolls,
    attendanceRecords,
    monthFilter,
    workshopFilter,
    payslipSearchQuery,
  ]);

  // بررسی اعتبار فیش انتخاب‌شده هنگام تغییر فیلتر کارگاه، سال، ماه یا حذف/غیرفعال شدن پرسنل
  useEffect(() => {
    if (compactPreview || !selectedPayslipKey) return;
    const isStillValidInFilter = filteredPayrolls.some(
      (p) => getPayslipKey(p) === selectedPayslipKey
    );
    if (!isStillValidInFilter) {
      setSelectedPayslipKey(null);
    }
  }, [compactPreview, filteredPayrolls, selectedPayslipKey]);

  // فیش معتبر برای نمایش: در صفحه فیش حقوقی صرفاً زمانی نمایش داده می‌شود که کاربر روی ردیف کلیک کرده باشد
  const activePayroll: CalculatedPayrollResult | undefined = useMemo(() => {
    if (compactPreview) return payrollProp;
    if (!selectedPayslipKey) return undefined;
    return filteredPayrolls.find((p) => getPayslipKey(p) === selectedPayslipKey);
  }, [compactPreview, payrollProp, selectedPayslipKey, filteredPayrolls]);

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

  const periodSort = usePeriodSort(filteredPayrolls);
  const total = filteredPayrolls.reduce((sum, p) => sum + p.netPayable, 0);
  const singlePerson = filteredPayrolls.length && filteredPayrolls.every(p => p.employee.id === filteredPayrolls[0].employee.id)
    ? filteredPayrolls[0].employee.fullName : '';
  const periodBadgeLabel = allYears ? (monthFilter === 'all' ? 'همه ماه‌ها و سال‌ها' : getMonthName(monthFilter) + ' همه سال‌ها') :
    monthFilter === 'all'
      ? `همه ماه‌های سال ${toPersianDigits(fallbackYear)}`
      : `${getMonthName(monthFilter)} ${toPersianDigits(fallbackYear)}`;

  const renderFilterAndListCard = () => (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-3.5">
      {/* ۴ فیلتر به ترتیب استاندارد: ۱. سال مالی ۲. کارگاه ۳. ماه ۴. جستجوی پرسنل */}
      <div className="grid grid-cols-2 lg:grid-cols-[1fr_1.2fr_1fr_2fr] gap-2.5">
        <div className="min-w-0">
          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
            سال مالی
          </label>
          <select
            value={allYears ? 'all' : fallbackYear}
            onChange={(e) => {
              setSelectedPayslipKey(null);
              setAllYears(e.target.value === 'all');
              if (e.target.value !== 'all') onSelectYear?.(Number(e.target.value));
            }}
            disabled={!onSelectYear}
            className="w-full px-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
          >
            {payrollsForYear && <option value="all">همه سال‌ها</option>}
            {activeFiscalYears.map((fy) => (
              <option key={fy.year} value={fy.year}>
                سال {toPersianDigits(fy.year)}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0">
          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
            کارگاه
          </label>
          <select
            value={workshopFilter}
            onChange={(e) => {
              setWorkshopFilter(e.target.value);
            }}
            className="w-full px-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold truncate"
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
            ماه
          </label>
          <select
            value={monthFilter}
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'all') {
                setMonthFilter('all');
              } else {
                const num = Number(val);
                setMonthFilter(num);
                onSelectMonth?.(num);
              }
            }}
            className="w-full px-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
          >
            <option value="all">همه ماه‌ها</option>
            {PERSIAN_MONTHS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({toPersianDigits(m.days)} روز)
              </option>
            ))}
          </select>
        </div>

        <div className="col-span-2 lg:col-span-1 min-w-0">
          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
            جستجوی پرسنل
          </label>
          <div className="flex items-center gap-2 min-w-0 ">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={payslipSearchQuery}
                onChange={(e) => setPayslipSearchQuery(e.target.value)}
                placeholder="نام، کد پرسنلی، کد ملی یا سمت..."
                className="w-full pr-8 pl-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-[#163B6D]/40"
              />
            </div>
            <ArchiveTrigger/>
            {onChangeDeleted && <button type="button" aria-expanded={showDeleted}
              className="rounded-lg bg-rose-50 text-rose-800 text-xs font-bold px-3 py-2"
              onClick={() => setShowDeleted(v => !v)}>
              فیش‌های حذف‌شده ({toPersianDigits(deleted.length)})
            </button>}
          </div>
        </div>
      </div>

      {showDeleted && onChangeDeleted && <section className="p-3 space-y-2 rounded-xl border border-rose-200 text-xs">
        <h3 className="font-bold">فیش‌های حذف‌شده همه دوره‌ها</h3>
        {!deleted.length && <p>فیش حذف‌شده‌ای وجود ندارد.</p>}
        {deleted.map(row => <div key={row.key} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
          <span>{row.name} · {getMonthName(row.month)} {toPersianDigits(row.year)} · {row.type}</span>
          <button type="button" className="rounded-lg bg-emerald-100 text-emerald-900 font-bold px-3 py-2"
            onClick={() => {
              if (window.confirm('بازگردانی فیش «' + row.name + '» در ' + getMonthName(row.month) + ' ' + toPersianDigits(row.year) + '؟'))
                onChangeDeleted(row.key, false);
            }}>بازگردانی فیش</button>
        </div>)}
      </section>}

      <div className="flex flex-wrap gap-x-3 gap-y-1 items-center rounded-xl bg-emerald-50 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-100 px-3 py-2 text-xs">
        <span className="font-bold">مجموع خالص قابل پرداخت{singlePerson && ' برای ' + singlePerson}</span>
        <strong className="text-sm">{formatToman(total)} تومان</strong>
        <span>{periodBadgeLabel} · {toPersianDigits(filteredPayrolls.length)} فیش</span>
      </div>
      {filteredPayrolls.length > 0 ? (
        <div className="@container/list pt-1.5">
          <div className="hidden @min-[54rem]/list:block overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                  {periodSort.header('surname', 'نام و نام خانوادگی')}
                  <th className="py-2.5 px-3 text-right">کارگاه</th>
                  <th className="py-2.5 px-3 text-right">سمت شغلی</th>
                  {periodSort.header('year', 'سال')}
                  {periodSort.header('month', 'ماه')}
                  <th className="py-2.5 px-3 text-center">وضعیت فیش دریافتی</th>
                  <th className="py-2.5 px-3 text-center">وضعیت پرداخت</th>
                  <th className="py-2.5 px-3 text-center">مبلغ قابل پرداخت نهایی</th>
                  <th className="py-2.5 px-3 text-center">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {periodSort.sorted.map((p) => {
                  const rowKey = getPayslipKey(p);
                  const isSelected = selectedPayslipKey === rowKey;
                  const finRec = finalizedById.get(rowKey);
                  const payment = finRec?.payment;
                  const isPaid = payment?.status === 'paid';
                  const rowSmsLogs = smsLogsByPayslipId.get(rowKey) || [];
                  const latestSms = rowSmsLogs[0];
                  const hasSavedAtt =
                    attendanceRecords.some(
                          (a) =>
                            a.employeeId === p.employee.id &&
                            a.year === p.attendance.year &&
                            a.month === p.attendance.month
                        );
                  return (
                    <tr
                      key={rowKey}
                      onClick={() => handleTogglePayslipRow(p)}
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
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        {workWarning(p) && <div className="text-amber-600 text-[11px] whitespace-normal">{workWarning(p)}</div>}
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
                      <td
                        className="py-2.5 px-3 text-center whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {!p.isFinalized ? (
                          <span className="text-[10.5px] font-semibold text-slate-400">
                            نیازمند ثبت نهایی
                          </span>
                        ) : isPaid && payment ? (
                          <div className="inline-flex flex-col items-center gap-1">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 text-[11px] font-extrabold">
                              <Check className="w-3 h-3" />
                              <span>پرداخت شده</span>
                            </span>
                            <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                              {toPersianDigits(payment.paidAtJalali)}
                            </span>
                            {latestSms && (() => {
                              const smsDisplay = getPaymentSmsDisplayStatus(
                                latestSms.status,
                                latestSms.sendStatus
                              );
                              return (
                                <span
                                  className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold ${smsDisplay.badgeClass}`}
                                >
                                  {smsDisplay.label}
                                </span>
                              );
                            })()}
                          </div>
                        ) : (
                          <div className="inline-flex flex-col items-center gap-1">
                            <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300 text-[11px] font-bold">
                              پرداخت نشده
                            </span>
                            {onRegisterPayment && (
                              <button
                                type="button"
                                onClick={() => openPaymentModal(p)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#163B6D] hover:bg-[#102C54] text-white text-[10.5px] font-bold shadow-xs cursor-pointer"
                              >
                                <CreditCard className="w-3 h-3" />
                                <span>ثبت پرداخت</span>
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-800/70 font-black tabular-nums text-emerald-800 dark:text-emerald-300">
                          <span>{formatToman(p.netPayable)}</span>
                          <span className="text-[10px] font-bold opacity-80">تومان</span>
                        </span>
                      </td>
                      <td
                        className="py-2.5 px-3 text-center whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex flex-col items-stretch justify-center gap-1.5 min-w-[96px]">
                          {rowActions(p)}
                          {p.isFinalized && isPaid && (
                            <button
                              type="button"
                              onClick={() => openPaymentDetailsModal(p)}
                              title="جزئیات و اصلاح پرداخت / پیامک"
                              className="px-2 py-1 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 text-emerald-800 dark:text-emerald-300 text-[10.5px] font-bold cursor-pointer"
                            >
                              جزئیات پرداخت
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="@min-[54rem]/list:hidden grid grid-cols-1 gap-2">
            {periodSort.mobile}
            {periodSort.sorted.map((p) => {
              const rowKey = getPayslipKey(p);
              const isSelected = selectedPayslipKey === rowKey;
              const finRec = finalizedById.get(rowKey);
              const payment = finRec?.payment;
              const isPaid = payment?.status === 'paid';
              const rowSmsLogs = smsLogsByPayslipId.get(rowKey) || [];
              const latestSms = rowSmsLogs[0];
              const hasSavedAtt =
                attendanceRecords.some(
                      (a) =>
                        a.employeeId === p.employee.id &&
                        a.year === p.attendance.year &&
                        a.month === p.attendance.month
                    );
              return (
                <div
                  key={rowKey}
                  onClick={() => handleTogglePayslipRow(p)}
                  className={`p-3 rounded-xl border text-right space-y-2 cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-[#163B6D] bg-blue-50/80 dark:bg-blue-950/40 ring-1 ring-[#163B6D]/30'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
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
                      <div className="text-[11px] font-black text-emerald-700 dark:text-emerald-300 tabular-nums mt-1">
                        مبلغ قابل پرداخت نهایی: {formatToman(p.netPayable)} تومان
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
                      {workWarning(p) && <span className="max-w-28 text-amber-600 text-[10px]">{workWarning(p)}</span>}
                      {p.isFinalized && (
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            isPaid
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {isPaid && payment
                            ? `پرداخت شده (${toPersianDigits(payment.paidAtJalali)})`
                            : 'پرداخت نشده'}
                        </span>
                      )}
                      {p.isFinalized && isPaid && latestSms && (() => {
                        const smsDisplay = getPaymentSmsDisplayStatus(
                          latestSms.status,
                          latestSms.sendStatus
                        );
                        return (
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[9.5px] font-bold ${smsDisplay.badgeClass}`}
                          >
                            {smsDisplay.label}
                          </span>
                        );
                      })()}
                    </div>
                  </div>

                  <div
                    className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-700/80"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {rowActions(p)}
                    {p.isFinalized && !isPaid && onRegisterPayment && (
                      <button
                        type="button"
                        onClick={() => openPaymentModal(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#163B6D] text-white text-[11px] font-bold cursor-pointer"
                      >
                        <CreditCard className="w-3 h-3" />
                        <span>ثبت پرداخت</span>
                      </button>
                    )}
                    {p.isFinalized && isPaid && (
                      <button
                        type="button"
                        onClick={() => openPaymentDetailsModal(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 text-[11px] font-bold cursor-pointer"
                      >
                        <span>جزئیات / اصلاح پرداخت</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500 font-bold">
          هیچ فیش حقوقی دارای کارکرد ثبت‌شده (ثبت موقت یا ثبت نهایی) در فیلتر انتخاب‌شده یافت نشد.
        </div>
      )}
    </div>
  );

  const formatIsoFa = (iso: string) => {
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return toPersianDigits(iso);
      return new Intl.DateTimeFormat('fa-IR', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }).format(d);
    } catch {
      return toPersianDigits(iso);
    }
  };

  const renderPaymentAndSmsModals = () => {
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;

    const paymentModalMasterMobile = paymentModalTarget
      ? resolveLiveEmployeeMobile(paymentModalTarget)
      : '';
    const paymentModalEffectiveMobile =
      paymentRecipientMobileInput.trim() || paymentModalMasterMobile;
    const paymentModalMobileCheck = paymentModalTarget
      ? normalizeIranianMobile(paymentModalEffectiveMobile)
      : null;
    const isTemporaryMobileOverride =
      Boolean(paymentRecipientMobileInput.trim()) &&
      paymentRecipientMobileInput.trim() !== paymentModalMasterMobile;

    const paymentModalSmsPreview =
      paymentModalTarget && paymentSendSmsChecked
        ? renderPayrollSmsTemplate(
            smsSettings?.templateText || '',
            paymentModalTarget,
            paymentDateInput || getTodayJalaliDateString()
          )
        : '';
    const paymentModalSmsSegs = paymentModalSmsPreview
      ? calculateSmsSegments(paymentModalSmsPreview)
      : null;

    const detailKey = paymentDetailsTarget ? getPayslipKey(paymentDetailsTarget) : '';
    const detailFin = detailKey ? finalizedById.get(detailKey) : undefined;
    const detailPayment = detailFin?.payment;
    const detailSmsLogs = detailKey ? smsLogsByPayslipId.get(detailKey) || [] : [];
    const detailLiveMobile = paymentDetailsTarget
      ? resolveLiveEmployeeMobile(paymentDetailsTarget)
      : '';

    return (
      <>
        {/* مودال الف: ثبت پرداخت حقوق */}
        {paymentModalTarget && (
          <div
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 no-print"
            onClick={() => !submittingPayment && setPaymentModalTarget(null)}
          >
            <div
              className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4 max-h-[92vh] overflow-y-auto"
              dir="rtl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-[#163B6D]/10 dark:bg-sky-500/20 text-[#163B6D] dark:text-sky-300 flex items-center justify-center shrink-0">
                    <CreditCard className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      ثبت پرداخت حقوق (واریز فیش نهایی)
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      ثبت تاریخ واقعی واریز مستقل از تاریخ صدور فیش حقوقی است.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={submittingPayment}
                  onClick={() => setPaymentModalTarget(null)}
                  className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* مشخصات پرسنل و مبلغ خالص قابل پرداخت */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs">
                <div>
                  <div className="text-[10.5px] text-slate-500 font-bold">نام و نام خانوادگی پرسنل</div>
                  <div className="font-extrabold text-slate-900 dark:text-white mt-0.5">
                    {paymentModalTarget.employee.fullName}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-slate-500 font-bold">دوره حقوق و تاریخ صدور فیش</div>
                  <div className="font-bold text-slate-800 dark:text-slate-200 mt-0.5 tabular-nums">
                    {getMonthName(paymentModalTarget.attendance.month)}{' '}
                    {toPersianDigits(paymentModalTarget.attendance.year)} · صدور:{' '}
                    {toPersianDigits(paymentModalTarget.issueDate)}
                  </div>
                </div>
                <div className="sm:col-span-2 pt-2 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    مبلغ خالص قابل پرداخت:
                  </span>
                  <span className="text-sm font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                    {formatToman(paymentModalTarget.netPayable)} تومان
                  </span>
                </div>
              </div>

              {/* انتخاب تاریخ پرداخت شمسی (پیش‌فرض تاریخ روز جاری با امکان تغییر دستی) */}
              <div className="space-y-1.5">
                <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200">
                  تاریخ پرداخت (شمسی)
                </label>
                <div className="flex items-center gap-2">
                  <PersianDatePicker
                    value={paymentDateInput}
                    onChange={setPaymentDateInput}
                    placeholder={getTodayJalaliDateString()}
                    align="right"
                    ariaLabel="تاریخ پرداخت حقوق"
                    className="flex-1"
                  />
                  <button
                    type="button"
                    onClick={() => setPaymentDateInput(getTodayJalaliDateString())}
                    className="h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap"
                  >
                    تاریخ امروز
                  </button>
                </div>
              </div>

              {/* توضیحات اختیاری پرداخت */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  توضیحات پرداخت / شماره پیگیری بانکی (اختیاری)
                </label>
                <input
                  type="text"
                  value={paymentNoteInput}
                  onChange={(e) => setPaymentNoteInput(e.target.value)}
                  placeholder="مثلاً واریز پایا / شماره پیگیری ۱۲۳۴۵۶"
                  className="w-full h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                />
              </div>

              {/* گزینه اختیاری ارسال پیامک اطلاع‌رسانی پرداخت + فیلد شماره موبایل مقصد (به‌روز از پرونده اصلی با امکان ویرایش موقت) */}
              {onSendPaymentSms && (
                <div className="p-3.5 rounded-xl border border-sky-200 dark:border-sky-800/80 bg-sky-50/60 dark:bg-sky-950/25 space-y-2.5">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={paymentSendSmsChecked}
                      disabled={!smsSettings?.enabled}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setPaymentSendSmsChecked(checked);
                        if (checked && paymentModalTarget && !paymentRecipientMobileInput.trim()) {
                          setPaymentRecipientMobileInput(resolveLiveEmployeeMobile(paymentModalTarget));
                        }
                      }}
                      className="w-4 h-4 mt-0.5 rounded border-slate-300 accent-[#163B6D]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <MessageSquare className="w-3.5 h-3.5 text-[#163B6D] dark:text-sky-400" />
                        <span>ارسال پیامک اطلاع‌رسانی پرداخت حقوق به پرسنل</span>
                      </div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span>شماره موبایل پرونده پرسنل (به‌روز):</span>
                        <strong dir="ltr" className="font-mono text-slate-900 dark:text-white">
                          {paymentModalMasterMobile || 'ثبت نشده در پرونده پرسنل'}
                        </strong>
                      </div>
                    </div>
                  </label>

                  {/* فیلد شماره موبایل مقصد پیامک (به‌صورت پیش‌فرض پرشده با آخرین شماره پرونده پرسنل، با امکان ویرایش موقت برای همین ارسال) */}
                  <div className="space-y-1 pt-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200">
                        شماره موبایل مقصد پیامک (برای این ارسال)
                      </label>
                      {isTemporaryMobileOverride && (
                        <button
                          type="button"
                          onClick={() => setPaymentRecipientMobileInput(paymentModalMasterMobile)}
                          className="text-[10.5px] font-bold text-[#163B6D] dark:text-sky-400 hover:underline cursor-pointer"
                        >
                          بازگردانی به شماره پرونده ({paymentModalMasterMobile})
                        </button>
                      )}
                    </div>
                    <input
                      type="tel"
                      dir="ltr"
                      value={paymentRecipientMobileInput}
                      onChange={(e) => {
                        setPaymentRecipientMobileInput(e.target.value);
                        if (smsSettings?.enabled && normalizeIranianMobile(e.target.value).valid) {
                          setPaymentModalError(null);
                        }
                      }}
                      placeholder="09123456789"
                      className="w-full h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-left"
                    />
                    <p className="text-[10px] text-slate-500 leading-relaxed">
                      این فیلد به‌صورت خودکار از آخرین شماره ثبت‌شده در منوی «پرسنل» خوانده می‌شود. تغییر شماره در این کادر صرفاً برای همین ارسال پیامک اعمال شده و پرونده اصلی پرسنل را تغییر نمی‌دهد.
                    </p>
                  </div>

                  {!smsSettings?.enabled && (
                    <div className="text-[11px] text-amber-800 dark:text-amber-300 font-semibold flex items-center justify-between gap-2">
                      <span>سرویس پیامک در تنظیمات غیرفعال است.</span>
                      {onOpenSmsSettings && (
                        <button
                          type="button"
                          onClick={() => {
                            setPaymentModalTarget(null);
                            onOpenSmsSettings();
                          }}
                          className="underline font-extrabold cursor-pointer"
                        >
                          تنظیمات پیامک
                        </button>
                      )}
                    </div>
                  )}

                  {smsSettings?.enabled && !paymentModalMobileCheck?.valid && (
                    <div className="text-[11px] text-rose-700 dark:text-rose-300 font-semibold">
                      شماره موبایل مقصد معتبر نیست؛ لطفاً یک شماره موبایل ۱۱ رقمی وارد کنید یا در منوی «پرسنل» شماره موبایل شخص را ثبت نمایید.
                    </div>
                  )}

                  {isOffline && paymentSendSmsChecked && (
                    <div className="text-[11px] text-amber-800 dark:text-amber-300 font-semibold flex items-center gap-1.5">
                      <WifiOff className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        دستگاه آفلاین است؛ پرداخت با موفقیت ثبت می‌شود و پیامک برای ارسال مجدد در تاریخچه ثبت خواهد شد.
                      </span>
                    </div>
                  )}

                  {paymentSendSmsChecked && paymentModalSmsPreview && paymentModalSmsSegs && (
                    <div className="p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-sky-200/80 dark:border-sky-800 text-[11px] text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-5">
                      {paymentModalSmsPreview}
                      <div className="text-[10px] text-slate-400 mt-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                        {toPersianDigits(paymentModalSmsSegs.charCount)} کاراکتر ·{' '}
                        {toPersianDigits(paymentModalSmsSegs.segmentCount)} پیامک · مقصد:{' '}
                        <span dir="ltr" className="font-mono font-bold">
                          {paymentModalMobileCheck?.valid
                            ? paymentModalMobileCheck.localDisplay
                            : paymentModalEffectiveMobile}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {paymentModalError && (
                <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-xs font-bold">
                  {paymentModalError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={submittingPayment}
                  onClick={() => setPaymentModalTarget(null)}
                  className="h-9 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="button"
                  disabled={submittingPayment}
                  onClick={handleConfirmRegisterPayment}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  {submittingPayment ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>تأیید و ثبت پرداخت</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* مودال ب: جزئیات پرداخت، تاریخچه اصلاحات و وضعیت پیامک‌های فیش */}
        {paymentDetailsTarget && detailPayment && (
          <div
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 no-print"
            onClick={() => setPaymentDetailsTarget(null)}
          >
            <div
              className="w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4 max-h-[92vh] overflow-y-auto"
              dir="rtl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                    <CheckCircle2 className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      جزئیات پرداخت حقوق — {paymentDetailsTarget.employee.fullName}
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {getMonthName(paymentDetailsTarget.attendance.month)}{' '}
                      {toPersianDigits(paymentDetailsTarget.attendance.year)}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPaymentDetailsTarget(null)}
                  className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* اطلاعات تفکیک‌شده پرداخت و تاریخ صدور */}
              <div className="grid grid-cols-2 gap-2.5 p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-xs">
                <div>
                  <div className="text-[10.5px] text-slate-500 font-bold">تاریخ پرداخت حقوق</div>
                  <div className="text-sm font-black text-emerald-800 dark:text-emerald-300 tabular-nums mt-0.5">
                    {toPersianDigits(detailPayment.paidAtJalali)}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-slate-500 font-bold">تاریخ صدور فیش (مستقل)</div>
                  <div className="text-sm font-extrabold text-slate-800 dark:text-slate-200 tabular-nums mt-0.5">
                    {toPersianDigits(paymentDetailsTarget.issueDate)}
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-slate-500 font-bold">مبلغ پرداختی</div>
                  <div className="font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
                    {formatToman(detailPayment.paidAmount)} تومان
                  </div>
                </div>
                <div>
                  <div className="text-[10.5px] text-slate-500 font-bold">زمان ثبت در سیستم</div>
                  <div className="font-bold text-slate-700 dark:text-slate-300 tabular-nums mt-0.5">
                    {formatIsoFa(detailPayment.recordedAt)}
                  </div>
                </div>
                {detailPayment.note && (
                  <div className="col-span-2 pt-2 border-t border-emerald-200/80 dark:border-emerald-800/80">
                    <span className="text-[10.5px] text-slate-500 font-bold">توضیحات پرداخت: </span>
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      {detailPayment.note}
                    </span>
                  </div>
                )}
              </div>

              {/* اصلاح کنترل‌شده اطلاعات پرداخت */}
              {onUpdatePayment && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                      اصلاح کنترل‌شده تاریخ یا توضیحات پرداخت
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPaymentMode((v) => !v);
                        setEditPaymentDateInput(detailPayment.paidAtJalali);
                        setEditPaymentNoteInput(detailPayment.note || '');
                        setEditPaymentError(null);
                      }}
                      className="text-[11px] font-bold text-[#163B6D] dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      {editingPaymentMode ? 'بستن فرم اصلاح' : 'اصلاح پرداخت'}
                    </button>
                  </div>

                  {editingPaymentMode && (
                    <div className="space-y-2.5 pt-1">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            تاریخ جدید پرداخت (شمسی)
                          </label>
                          <PersianDatePicker
                            value={editPaymentDateInput}
                            onChange={setEditPaymentDateInput}
                            align="right"
                            ariaLabel="تاریخ جدید پرداخت"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                            توضیحات جدید (اختیاری)
                          </label>
                          <input
                            type="text"
                            value={editPaymentNoteInput}
                            onChange={(e) => setEditPaymentNoteInput(e.target.value)}
                            className="w-full h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                          علت اصلاح پرداخت (الزامی برای ثبت در تاریخچه ممیزی)
                        </label>
                        <input
                          type="text"
                          value={editPaymentReasonInput}
                          onChange={(e) => setEditPaymentReasonInput(e.target.value)}
                          placeholder="مثلاً اصلاح تاریخ واریز بانکی مطابق رسید"
                          className="w-full h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold"
                        />
                      </div>
                      {editPaymentError && (
                        <div className="text-[11px] font-bold text-rose-600">{editPaymentError}</div>
                      )}
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={handleConfirmEditPayment}
                          className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>ثبت اصلاح پرداخت</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {detailPayment.revisionHistory.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800">
                      <div className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300">
                        تاریخچه اصلاحات پرداخت ({toPersianDigits(detailPayment.revisionHistory.length)})
                      </div>
                      {detailPayment.revisionHistory.map((rev) => (
                        <div
                          key={rev.id}
                          className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 text-[11px] text-slate-700 dark:text-slate-300 space-y-0.5"
                        >
                          <div className="font-bold">
                            تاریخ از {toPersianDigits(rev.previousPaidAtJalali)} به{' '}
                            {toPersianDigits(rev.newPaidAtJalali)} اصلاح شد
                          </div>
                          <div className="text-slate-500">
                            علت: {rev.reason} · زمان: {formatIsoFa(rev.editedAt)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* وضعیت پیامک‌های اطلاع‌رسانی این فیش + فیلد شماره موبایل قابل ویرایش هنگام ارسال / ارسال مجدد */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <MessageSquare className="w-4 h-4 text-[#163B6D] dark:text-sky-400" />
                      <span>پیامک‌های اطلاع‌رسانی این فیش ({toPersianDigits(detailSmsLogs.length)})</span>
                    </span>
                    <div className="text-[10.5px] text-slate-500 mt-0.5">
                      شماره موبایل فعلی ثبت‌شده در پروفایل پرسنل:{' '}
                      <strong dir="ltr" className="font-mono text-slate-800 dark:text-slate-200">
                        {detailLiveMobile || 'ثبت نشده'}
                      </strong>
                    </div>
                  </div>
                  {onSendPaymentSms && (
                    <button
                      type="button"
                      disabled={busySmsPayslipId === detailKey}
                      onClick={() =>
                        openResendSmsModal(paymentDetailsTarget, detailPayment.paidAtJalali)
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-3 h-3" />
                      <span>
                        {detailSmsLogs.length === 0 ? 'ارسال پیامک' : 'ارسال مجدد'}
                      </span>
                    </button>
                  )}
                </div>

                {/* فیلد شماره موبایل مقصد در بخش جزئیات پرداخت (به‌صورت پیش‌فرض پرشده با آخرین شماره پروفایل پرسنل و قابل ویرایش) */}
                {onSendPaymentSms && (
                  <div className="p-2.5 rounded-xl bg-sky-50/60 dark:bg-sky-950/25 border border-sky-200/80 dark:border-sky-800/70 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200">
                        شماره موبایل مقصد برای ارسال / ارسال مجدد پیامک
                      </label>
                      {resendRecipientMobileInput.trim() !== detailLiveMobile && (
                        <button
                          type="button"
                          onClick={() => setResendRecipientMobileInput(detailLiveMobile)}
                          className="text-[10.5px] font-bold text-[#163B6D] dark:text-sky-400 hover:underline cursor-pointer"
                        >
                          بازگردانی به شماره فعلی پرسنل ({detailLiveMobile || 'خالی'})
                        </button>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="tel"
                        dir="ltr"
                        value={resendRecipientMobileInput}
                        onChange={(e) => {
                          setResendRecipientMobileInput(e.target.value);
                          setResendModalError(null);
                        }}
                        placeholder="09123456789"
                        className="flex-1 h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-left"
                      />
                      <button
                        type="button"
                        disabled={busySmsPayslipId === detailKey}
                        onClick={() =>
                          openResendSmsModal(paymentDetailsTarget, detailPayment.paidAtJalali)
                        }
                        className="inline-flex items-center gap-1 h-9 px-3 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-[11px] font-bold cursor-pointer whitespace-nowrap disabled:opacity-50"
                      >
                        <Send className="w-3 h-3" />
                        <span>{detailSmsLogs.length === 0 ? 'ارسال به این شماره' : 'ارسال مجدد'}</span>
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-500">
                      این فیلد به‌صورت پیش‌فرض با آخرین شماره موبایل ثبت‌شده در پروفایل فعلی پرسنل پر شده است و قبل از ارسال قابل ویرایش است.
                    </p>
                  </div>
                )}

                {detailSmsLogs.length > 0 ? (
                  <div className="space-y-1.5">
                    {detailSmsLogs.map((log) => {
                      const smsDisplay = getPaymentSmsDisplayStatus(log.status, log.sendStatus);
                      return (
                        <div
                          key={log.id}
                          className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[11px] space-y-1.5"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono font-bold" dir="ltr">
                              {log.mobile}
                            </span>
                            <div className="flex flex-wrap items-center gap-1">
                              <span
                                className={`px-2 py-0.5 rounded border text-[10px] font-bold ${smsDisplay.badgeClass}`}
                              >
                                {smsDisplay.label}
                              </span>
                            </div>
                          </div>
                          <div className="text-slate-500 text-[10.5px]">
                            زمان ارسال: {formatIsoFa(log.sentAt)}
                            {log.providerMessageId ? ` · شناسه پیامک: ${log.providerMessageId}` : ''}
                            {log.deliveryCheckedAt
                              ? ` · آخرین استعلام: ${formatIsoFa(log.deliveryCheckedAt)}`
                              : ''}
                          </div>
                          {(log.errorMessage || log.deliveryStatusText || log.providerResultMessage) && (
                            <div
                              className={`text-[10.5px] font-semibold ${
                                log.status === 'failed' || log.status === 'delivery_failed'
                                  ? 'text-rose-600'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {log.errorMessage || log.deliveryStatusText || log.providerResultMessage}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    هنوز پیامک اطلاع‌رسانی پرداخت برای این فیش ارسال نشده است.
                  </p>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setPaymentDetailsTarget(null)}
                  className="h-9 px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 text-xs font-bold text-slate-800 dark:text-slate-200 cursor-pointer"
                >
                  بستن
                </button>
              </div>
            </div>
          </div>
        )}

        {/* مودال ج: ارسال مجدد پیامک پرداخت با فیلد شماره موبایل قابل ویرایش (پیش‌فرض: آخرین شماره پروفایل پرسنل) */}
        {resendSmsModalTarget && (() => {
          const targetLiveMobile = resolveLiveEmployeeMobile(resendSmsModalTarget.payroll);
          return (
            <div
              className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 no-print"
              onClick={() => setResendSmsModalTarget(null)}
            >
              <div
                className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4"
                dir="rtl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                      <Send className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                        ارسال مجدد پیامک پرداخت حقوق
                      </h4>
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        شماره موبایل مقصد به‌صورت پیش‌فرض از آخرین شماره ثبت‌شده در پروفایل فعلی پرسنل خوانده شده است.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setResendSmsModalTarget(null)}
                    className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs space-y-1.5">
                  <div>
                    <span className="text-slate-500">پرسنل: </span>
                    <strong className="text-slate-900 dark:text-white">
                      {resendSmsModalTarget.payroll.employee.fullName}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">شماره فعلی در پروفایل پرسنل: </span>
                    <strong dir="ltr" className="font-mono text-emerald-700 dark:text-emerald-300">
                      {targetLiveMobile || 'ثبت نشده در پروفایل پرسنل'}
                    </strong>
                  </div>
                  {resendSmsModalTarget.previousLog && (
                    <>
                      <div>
                        <span className="text-slate-500">شماره ثبت‌شده در ارسال قبلی (تاریخچه): </span>
                        <strong dir="ltr" className="font-mono text-slate-700 dark:text-slate-300">
                          {resendSmsModalTarget.previousLog.mobile}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500">زمان ارسال قبلی: </span>
                        <strong className="tabular-nums">
                          {formatIsoFa(resendSmsModalTarget.previousLog.sentAt)}
                        </strong>
                      </div>
                    </>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-extrabold text-slate-700 dark:text-slate-200">
                      شماره موبایل مقصد پیامک
                    </label>
                    {resendRecipientMobileInput.trim() !== targetLiveMobile && (
                      <button
                        type="button"
                        onClick={() => setResendRecipientMobileInput(targetLiveMobile)}
                        className="text-[10.5px] font-bold text-[#163B6D] dark:text-sky-400 hover:underline cursor-pointer"
                      >
                        بازگردانی به شماره پروفایل ({targetLiveMobile || 'خالی'})
                      </button>
                    )}
                  </div>
                  <input
                    type="tel"
                    dir="ltr"
                    value={resendRecipientMobileInput}
                    onChange={(e) => {
                      setResendRecipientMobileInput(e.target.value);
                      setResendModalError(null);
                    }}
                    placeholder="09123456789"
                    className="w-full h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-left"
                  />
                  <p className="text-[10.5px] text-slate-500 leading-relaxed">
                    می‌توانید قبل از ارسال، شماره موبایل را ویرایش کنید. تغییر این فیلد سوابق قبلی پیامک را تغییر نمی‌دهد.
                  </p>
                </div>

                {resendModalError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-xs font-bold">
                    {resendModalError}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setResendSmsModalTarget(null)}
                    className="h-9 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    انصراف
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = resendSmsModalTarget;
                      void triggerSmsForPaidPayslip(
                        target.payroll,
                        target.paidAtJalali,
                        true,
                        resendRecipientMobileInput
                      );
                    }}
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>تأیید و ارسال مجدد</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </>
    );
  };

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
              {periodBadgeLabel}
            </span>
          </div>

          {renderFilterAndListCard()}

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

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
              <FileText className="w-7 h-7" />
            </div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              برای مشاهده فیش حقوقی، روی یکی از ردیف‌های فهرست بالا کلیک کنید
            </h3>
            <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
              {filteredPayrolls.length > 0
                ? 'لطفاً از فهرست بالا، روی نام کارمند بزنید تا فیش پایین صفحه باز شود. با انتخاب دوباره، پیش‌نمایش بسته می‌شود.'
                : 'در بازه انتخاب‌شده هیچ کارکرد ثبت‌شده‌ای وجود ندارد. ابتدا در منوی «کارکرد»، کارکرد ماهانه کارمند را به‌صورت ثبت موقت یا ثبت نهایی ذخیره نمایید.'}
            </p>
          </div>
        </div>
        {renderPaymentAndSmsModals()}
      </div>
    );
  }

  const payroll = activePayroll;
  const { employee, workshop, attendance, contract } = payroll;
  const splitName = splitPersianFullName(employee);

  const hasExplicitAttendance =
    attendanceRecords.some(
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

  const insuranceTotal = payroll.workerInsurance + (payroll.insuranceCompletion?.deduction || 0);
  const insuranceAndTax = insuranceTotal + payroll.incomeTax;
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
      const msg = typeof err === 'string' ? err : (err as Error)?.message;
      showToast(msg || 'خطا در تولید یا ذخیره فایل PDF فیش حقوقی.', 'error');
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
      const msg = typeof err === 'string' ? err : (err as Error)?.message;
      showToast(msg || 'خطا در تولید یا ذخیره فایل HTML فیش حقوقی.', 'error');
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
      const msg = typeof err === 'string' ? err : (err as Error)?.message;
      showToast(msg || 'خطا در تولید یا ذخیره تصویر فیش حقوقی.', 'error');
    } finally {
      setBusyExport(null);
    }
  };

  const period = contractPeriod(payroll);
  const unifiedNotes = payrollFooterNotes(payroll);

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
              {periodBadgeLabel}
            </span>
          </div>

          {renderFilterAndListCard()}

          {/* نوار ابزار کامل فیش انتخاب‌شده: اطلاعات وضعیت، تاریخ صدور، خروجی‌های واقعی (چاپ، PDF، HTML، تصویر)، ذخیره پیش‌نویس، ویرایش کارکرد و ثبت نهایی */}
          <div className="bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
            {/* ردیف ۱: مشخصات فیش انتخاب‌شده و دکمه‌های خروجی واقعی */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pb-2.5 border-b border-slate-200 dark:border-slate-800">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="text-xs font-extrabold text-slate-800 dark:text-slate-200 truncate">
                  فیش انتخاب‌شده: {employee.fullName} ({getMonthName(attendance.month)}{' '}
                  {toPersianDigits(attendance.year)})
                </span>
                {workWarning(payroll) && <strong className="text-amber-600 text-xs">{workWarning(payroll)}</strong>}
                {payroll.isFinalized && finalizedById.has(getPayslipKey(payroll)) &&
                  <ArchiveButton collection="finalizedPayslips" id={getPayslipKey(payroll)} label={employee.fullName}/>}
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
              {onUpdateIssueDate && !workWarning(payroll) && (
                <div className="flex flex-wrap items-center justify-between sm:justify-start gap-1.5 bg-slate-50 dark:bg-slate-800 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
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

                {onEditAttendance && !workWarning(payroll) && (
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

            {/* ردیف ۳: نوار مدیریت مستقل وضعیت پرداخت حقوق و ارسال پیامک اطلاع‌رسانی */}
            {payroll.isFinalized && (() => {
              const activeKey = getPayslipKey(payroll);
              const activeFin = finalizedById.get(activeKey);
              const activePayment = activeFin?.payment;
              const isActivePaid = activePayment?.status === 'paid';
              const activeSmsLogs = smsLogsByPayslipId.get(activeKey) || [];
              const latestActiveSms = activeSmsLogs[0];
              const isSendingSmsNow = busySmsPayslipId === activeKey;

              return (
                <div
                  className={`p-3 rounded-xl border flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 ${
                    isActivePaid
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800'
                      : 'bg-rose-50/60 dark:bg-rose-950/25 border-rose-200 dark:border-rose-800'
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-extrabold text-slate-800 dark:text-slate-100">
                      <CreditCard className="w-4 h-4 text-[#163B6D] dark:text-sky-400" />
                      <span>وضعیت پرداخت:</span>
                    </span>
                    {isActivePaid && activePayment ? (
                      <>
                        <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[11px] font-extrabold">
                          پرداخت شده
                        </span>
                        <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 tabular-nums">
                          تاریخ پرداخت: <strong>{toPersianDigits(activePayment.paidAtJalali)}</strong>
                        </span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                          (تاریخ صدور فیش: {toPersianDigits(payroll.issueDate)})
                        </span>
                        {latestActiveSms && (() => {
                          const smsDisplay = getPaymentSmsDisplayStatus(
                            latestActiveSms.status,
                            latestActiveSms.sendStatus
                          );
                          return (
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${smsDisplay.badgeClass}`}
                            >
                              {smsDisplay.label}
                            </span>
                          );
                        })()}
                      </>
                    ) : (
                      <>
                        <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[11px] font-extrabold">
                          پرداخت نشده
                        </span>
                        <span className="text-[11px] text-slate-600 dark:text-slate-300">
                          ثبت نهایی فیش مستقل از واریز است؛ پس از واریز واقعی، پرداخت را ثبت کنید.
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!isActivePaid && onRegisterPayment && (
                      <button
                        type="button"
                        onClick={() => openPaymentModal(payroll)}
                        className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold shadow-xs cursor-pointer"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>ثبت پرداخت حقوق</span>
                      </button>
                    )}

                    {isActivePaid && activePayment && (
                      <>
                        <button
                          type="button"
                          onClick={() => openPaymentDetailsModal(payroll)}
                          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl border border-emerald-400 dark:border-emerald-700 bg-white dark:bg-slate-900 hover:bg-emerald-50 text-emerald-800 dark:text-emerald-200 text-xs font-bold cursor-pointer"
                        >
                          <History className="w-3.5 h-3.5" />
                          <span>جزئیات و اصلاح پرداخت</span>
                        </button>

                        {onSendPaymentSms && (
                          <button
                            type="button"
                            disabled={isSendingSmsNow}
                            onClick={() =>
                              triggerSmsForPaidPayslip(payroll, activePayment.paidAtJalali)
                            }
                            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs cursor-pointer"
                          >
                            {isSendingSmsNow ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Send className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {activeSmsLogs.length === 0
                                ? 'ارسال پیامک پرداخت'
                                : latestActiveSms?.status === 'failed'
                                ? 'تلاش مجدد ارسال پیامک'
                                : 'ارسال مجدد پیامک'}
                            </span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })()}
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
                <div className="col-span-12 sm:col-span-4 md:col-span-12 lg:col-span-4 flex items-center justify-start">
                  {logoAlignment === 'right' ? (logoBoxNode || metaBlockNode) : metaBlockNode}
                </div>

                {/* ستون وسط: عنوان کارگاه (و لوگو در حالت بالا، وسط) */}
                <div className="col-span-12 sm:col-span-4 md:col-span-12 lg:col-span-4 text-center space-y-1">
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
                <div className="col-span-12 sm:col-span-4 md:col-span-12 lg:col-span-4 flex items-center justify-center sm:justify-end">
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
            <div className="payslip-print-contract grid grid-cols-2 md:grid-cols-6 gap-x-2 gap-y-3 text-xs">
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
                  {toPersianDigits((payroll.monthlyWorkCoefficient * 100).toFixed(0))}٪
                </strong>
              </div>
              <div className="col-span-2 md:col-span-1">
                <span className="text-slate-600 block text-[11px]">وضعیت نوبت‌کاری:</span>
                <strong className="font-bold text-slate-900">
                  {getShiftRotationLabel(contract?.shiftRotationType || 'fixed')}
                </strong>
              </div>
              <div>
                <span className="text-slate-600 block text-[11px]">شروع قرارداد:</span>
                <strong dir="ltr">{period.start}</strong>
              </div>
              <div>
                <span className="text-slate-600 block text-[11px]">پایان قرارداد:</span>
                <strong dir="ltr">{period.end}</strong>
              </div>
              <div className="payslip-print-days col-span-2 md:col-span-3">
                <span className="text-slate-600 block text-[11px]">{insuranceDaysTitle}:</span>
                <strong className="text-[#163B6D]">{insuranceDaysText(payroll)}</strong>
              </div>
            </div>
          </div>

          {/* بخش ۳ و بخش ۴: جدول حقوق و مزایا (تک‌خطی و فشرده) و جدول کسورات */}
          <div className="payslip-print-tables-row grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
            {/* جدول حقوق و مزایا (۴ ستون استاندارد در دسکتاپ بدون اسکرول افقی، ستون سوم دوخطی خوانا) */}
            <div className="payslip-print-col7 xl:col-span-7 border border-slate-300 rounded-xl overflow-hidden">
              <div className="bg-[#133863] text-white text-center py-2 font-bold text-xs sm:text-sm">
                جدول حقوق و مزایا (مبنا، ضرایب اعمال‌شده و مبلغ نهایی)
              </div>
              <div className="overflow-x-auto payslip-print-scroll">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-[#E6EEF8] text-slate-800 border-b border-slate-300">
                      <th className="py-2 px-1 text-center border-l border-slate-300 w-8">ردیف</th>
                      <th className="py-2 px-2 text-right border-l border-slate-300 w-[22%]">
                        شرح آیتم حقوقی
                      </th>
                      <th className="py-2 px-2 text-right border-l border-slate-300 w-[52%]">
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
                          {item.code === 'seniority_base' && payroll.seniorityBaseSnapshot?.tableYear && (
                            <div className="text-[10px] font-medium">
                              {toPersianDigits(payroll.seniorityBaseSnapshot.years)} سال سابقه · روزانه {formatToman((payroll.seniorityBaseSnapshot.dailyRial ?? 0) / 10)} تومان
                            </div>
                          )}
                        </td>
                        <td className="py-1.5 px-2 text-right border-l border-slate-300 tabular-nums leading-snug">
                          <div className="text-[11px] font-bold text-slate-900">
                            مبلغ مبنا: <span className="font-extrabold">{formatToman(item.baseAmount)}</span>
                          </div>
                          <div className="text-[10px] font-semibold text-indigo-700 mt-0.5">
                            ({earningCoefficient(item.coefficientLabel)})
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
            <div className="payslip-print-col5 xl:col-span-5 border border-slate-300 rounded-xl overflow-hidden">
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
                      {payroll.insuranceCompletion?.deduction ? 'جمع بیمه و مالیات' : 'جمع کسورات قانونی (بیمه و مالیات)'}
                      {!!payroll.insuranceCompletion?.deduction && (
                        <div className="text-[10px] font-normal">
                          مجموع کسورات بیمه با تکمیل سابقه {formatToman(insuranceTotal)} تومان
                        </div>
                      )}
                    </td>
                    <td className="py-2 px-3 text-center tabular-nums font-semibold text-rose-700">
                      {formatToman(insuranceAndTax)}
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
                  <li key={`manual-${i}`}>{line}</li>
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

      {!compactPreview && renderPaymentAndSmsModals()}
    </div>
  );
};
