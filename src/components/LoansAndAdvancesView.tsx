import React, { useMemo, useState } from 'react';
import {
  Trash2,
  Wallet,
  Plus,
  Edit3,
  Eye,
  CheckCircle2,
  AlertTriangle,
  X,
  FileSpreadsheet,
  Printer,
  History,
  Gift,
  Zap,
  ArrowRight,
  Calendar,
} from 'lucide-react';
import {
  AttendanceRecord,
  Employee,
  EmployeeLoan,
  FiscalYearRecord,
  InstallmentStatus,
  LoanFacilityType,
  LoanInstallment,
} from '../types/payroll';
import {
  applyEarlySettlementToLoan,
  applyForgivenessToLoan,
  collectPendingDraftInstallmentIds,
  createLoanFacility,
  formatJalaliDateString,
  generateInstallmentSchedule,
  getFacilityTypeLabel,
  getInstallmentStatusLabel,
  getLoanFacilityStatusLabel,
  recomputeLoanMetrics,
  toAbsoluteMonthIndex,
  updateInstallmentAmount,
} from '../utils/loanEngine';
import {
  formatToman,
  getMonthName,
  PERSIAN_MONTHS,
  toPersianDigits,
} from '../utils/numberToPersianWords';
import { SmartNumberInput } from './SmartNumberInput';
import { PersianDatePicker } from './PersianDatePicker';
import { downloadDataFileCrossPlatform } from '../utils/payslipExport';

interface LoansAndAdvancesViewProps {
  employees: Employee[];
  loans: EmployeeLoan[];
  attendanceRecords: AttendanceRecord[];
  fiscalYears: FiscalYearRecord[];
  selectedYear: number;
  selectedMonth: number;
  onAddLoan: (loan: EmployeeLoan) => void;
  deletedLoans: EmployeeLoan[];
  onChangeDeleted: (id: string, deleted: boolean) => void;
  onUpdateLoan: (loan: EmployeeLoan) => void;
  onJumpToAttendance?: (employeeId: string, year: number, month: number) => void;
}

type MainViewMode = 'manage' | 'reports';

type ReportKind =
  | 'all_facilities'
  | 'by_employee'
  | 'due_installments'
  | 'unpaid_installments'
  | 'payroll_deductions'
  | 'employee_balances'
  | 'settled_facilities';

const REPORT_TABS: Array<{ id: ReportKind; label: string }> = [
  { id: 'all_facilities', label: 'فهرست کل تسهیلات' },
  { id: 'by_employee', label: 'تسهیلات هر کارمند' },
  { id: 'due_installments', label: 'اقساط سررسیدشده' },
  { id: 'unpaid_installments', label: 'اقساط پرداخت‌نشده' },
  { id: 'payroll_deductions', label: 'مبالغ کسرشده از حقوق' },
  { id: 'employee_balances', label: 'مانده بدهی هر کارمند' },
  { id: 'settled_facilities', label: 'تسهیلات تسویه‌شده' },
];

function getStatusTextClass(status: InstallmentStatus): string {
  switch (status) {
    case 'settled':
      return 'text-emerald-700 dark:text-emerald-400 font-bold';
    case 'partial':
      return 'text-amber-700 dark:text-amber-400 font-bold';
    case 'pending_deduction':
      return 'text-blue-700 dark:text-blue-400 font-bold';
    case 'overdue':
      return 'text-rose-700 dark:text-rose-400 font-extrabold';
    case 'unpaid':
    default:
      return 'text-slate-600 dark:text-slate-400 font-semibold';
  }
}

/**
 * تبدیل ایمن رشته مبلغ (شامل ارقام فارسی، عربی، ویرگول و فاصله) به عدد صحیح غیرمنفی
 */
export function parseNumericAmountInput(raw: string | number): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? Math.max(0, Math.round(raw)) : 0;
  }
  const normalized = String(raw)
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[^0-9]/g, '');
  if (!normalized) return 0;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? Math.max(0, Math.round(parsed)) : 0;
}

export const LoansAndAdvancesView: React.FC<LoansAndAdvancesViewProps> = ({
  employees,
  loans,
  attendanceRecords,
  fiscalYears,
  selectedYear,
  selectedMonth,
  onAddLoan,
  onUpdateLoan,
  deletedLoans,
  onChangeDeleted,
  onJumpToAttendance,
}) => {
  const [viewMode, setViewMode] = useState<MainViewMode>('manage');
  const [reportKind, setReportKind] = useState<ReportKind>('all_facilities');
  const [selectedLoanId, setSelectedLoanId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // فیلترهای مشترک
  const [searchQuery, setSearchQuery] = useState('');
  const [filterEmployeeId, setFilterEmployeeId] = useState<string>('all');
  const [filterType, setFilterType] = useState<'all' | LoanFacilityType>('all');
  const [filterStatus, setFilterStatus] = useState<
    'all' | 'active' | 'settled' | 'early_settled' | 'forgiven' | 'has_overdue'
  >('all');
  const [fromYear, setFromYear] = useState<number>(0);
  const [fromMonth, setFromMonth] = useState<number>(1);
  const [toYear, setToYear] = useState<number>(0);
  const [toMonth, setToMonth] = useState<number>(12);

  // مودال ثبت تسهیلات جدید
  const [showCreateModal, setShowCreateModal] = useState(false);
  const availableEmployees = employees.filter(e => !e.archivedAt);
  const [formEmpId, setFormEmpId] = useState<string>(availableEmployees[0]?.id || '');
  const [formType, setFormType] = useState<LoanFacilityType>('loan');
  const [formTitle, setFormTitle] = useState('وام ضروری پرسنلی');
  const [formTotalAmount, setFormTotalAmount] = useState<number>(20000000);
  const [formPaymentDate, setFormPaymentDate] = useState<string>(
    formatJalaliDateString(selectedYear, selectedMonth, 15)
  );
  const [formInstallmentsCount, setFormInstallmentsCount] = useState<number>(5);
  const [formStartYear, setFormStartYear] = useState<number>(
    selectedMonth === 12 ? selectedYear + 1 : selectedYear
  );
  const [formStartMonth, setFormStartMonth] = useState<number>(
    selectedMonth === 12 ? 1 : selectedMonth + 1
  );
  const [formStartDay, setFormStartDay] = useState<number>(1);
  const [formIntervalMonths, setFormIntervalMonths] = useState<number>(1);
  const [formDescription, setFormDescription] = useState<string>('');
  const [customAmountsMap, setCustomAmountsMap] = useState<Record<number, number>>({});
  const [formError, setFormError] = useState<string | null>(null);

  // مودال ویرایش مشخصات تسهیلات
  const [showEditModal, setShowEditModal] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editPaymentDate, setEditPaymentDate] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editReason, setEditReason] = useState('');

  // ویرایش دستی مبلغ یک قسط در صفحه جزئیات
  const [adjustingInstId, setAdjustingInstId] = useState<string | null>(null);
  const [adjustAmount, setAdjustAmount] = useState<number>(0);
  const [adjustReason, setAdjustReason] = useState<string>('');

  // مودال تسویه زودتر از موعد
  const [showEarlySettleModal, setShowEarlySettleModal] = useState(false);
  const [earlySettleDate, setEarlySettleDate] = useState(
    formatJalaliDateString(selectedYear, selectedMonth, 25)
  );
  const [earlySettleReason, setEarlySettleReason] = useState('');

  // مودال بخشودگی بخشی از بدهی
  const [showForgivenessModal, setShowForgivenessModal] = useState(false);
  const [forgiveAmount, setForgiveAmount] = useState<number>(0);
  const [forgiveDate, setForgiveDate] = useState(
    formatJalaliDateString(selectedYear, selectedMonth, 25)
  );
  const [forgiveReason, setForgiveReason] = useState('');

  const notify = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 6000);
  };

  const pendingDraftInstallmentIds = useMemo(
    () => collectPendingDraftInstallmentIds(attendanceRecords),
    [attendanceRecords]
  );

  // محاسبه زنده وضعیت اقساط بر اساس دوره فعال و کارکردهای موقت
  const enrichedLoans = useMemo(() => {
    return loans.map((l) =>
      recomputeLoanMetrics(
        l,
        { year: selectedYear, month: selectedMonth },
        pendingDraftInstallmentIds
      )
    );
  }, [loans, selectedYear, selectedMonth, pendingDraftInstallmentIds]);

  const employeeLookup = useMemo(() => {
    const map = new Map<string, Employee>();
    for (const emp of employees) {
      map.set(emp.id, emp);
    }
    return map;
  }, [employees]);

  const resolveEmployeeDisplay = (loan: EmployeeLoan) => {
    const emp = employeeLookup.get(loan.employeeId);
    if (emp) {
      return {
        fullName: emp.fullName + (emp.archivedAt ? ' (آرشیو)' : ''),
        personnelCode: emp.personnelCode,
        isDeleted: false,
        isInactive: !emp.isActive,
      };
    }
    return {
      fullName: loan.employeeNameSnapshot || 'کارمند حذف‌شده',
      personnelCode: loan.employeePersonnelCodeSnapshot || '—',
      isDeleted: true,
      isInactive: true,
    };
  };

  // فهرست تمام کارکنان (شامل پرسنل حذف‌شده یا غیرفعال که سابقه تسهیلات دارند)
  const filterableEmployeeOptions = useMemo(() => {
    const map = new Map<string, { id: string; label: string }>();
    for (const emp of employees) {
      map.set(emp.id, {
        id: emp.id,
        label: `${emp.fullName} (${toPersianDigits(emp.personnelCode)})${emp.archivedAt ? ' — آرشیو' : emp.isActive ? '' : ' — غیرفعال'}`,
      });
    }
    for (const loan of enrichedLoans) {
      if (!map.has(loan.employeeId)) {
        map.set(loan.employeeId, {
          id: loan.employeeId,
          label: `${loan.employeeNameSnapshot || 'کارمند سابق'} (${toPersianDigits(loan.employeePersonnelCodeSnapshot || '—')}) — حذف‌شده`,
        });
      }
    }
    return Array.from(map.values());
  }, [employees, enrichedLoans]);

  const selectableYears = useMemo(() => {
    const years = new Set<number>([1403, 1404, 1405, 1406, selectedYear, selectedYear + 1]);
    for (const fy of fiscalYears) years.add(fy.year);
    for (const l of enrichedLoans) {
      years.add(l.startYear);
      for (const inst of l.installments || []) years.add(inst.dueYear);
    }
    return Array.from(years).sort((a, b) => a - b);
  }, [fiscalYears, enrichedLoans, selectedYear]);

  // اعمال فیلترها روی فهرست تسهیلات
  const filteredLoans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const fromIdx = fromYear > 0 ? toAbsoluteMonthIndex(fromYear, fromMonth) : null;
    const toIdx = toYear > 0 ? toAbsoluteMonthIndex(toYear, toMonth) : null;

    return enrichedLoans.filter((loan) => {
      if (filterEmployeeId !== 'all' && loan.employeeId !== filterEmployeeId) return false;
      if (filterType !== 'all' && (loan.type || 'loan') !== filterType) return false;

      if (filterStatus === 'has_overdue') {
        const hasOverdue = (loan.installments || []).some((i) => i.status === 'overdue');
        if (!hasOverdue) return false;
      } else if (filterStatus !== 'all' && loan.status !== filterStatus) {
        return false;
      }

      if (fromIdx !== null || toIdx !== null) {
        const loanStartIdx = toAbsoluteMonthIndex(loan.startYear, loan.startMonth);
        const matchesPeriod = (loan.installments || []).some((inst) => {
          const idx = toAbsoluteMonthIndex(inst.dueYear, inst.dueMonth);
          if (fromIdx !== null && idx < fromIdx) return false;
          if (toIdx !== null && idx > toIdx) return false;
          return true;
        });
        const startInRange =
          (fromIdx === null || loanStartIdx >= fromIdx) &&
          (toIdx === null || loanStartIdx <= toIdx);
        if (!matchesPeriod && !startInRange) return false;
      }

      if (q) {
        const empDisp = resolveEmployeeDisplay(loan);
        const haystack = `${loan.title} ${empDisp.fullName} ${empDisp.personnelCode} ${loan.description || ''}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [
    enrichedLoans,
    filterEmployeeId,
    filterType,
    filterStatus,
    fromYear,
    fromMonth,
    toYear,
    toMonth,
    searchQuery,
    employeeLookup,
  ]);

  const selectedLoan = useMemo(
    () => (selectedLoanId ? enrichedLoans.find((l) => l.id === selectedLoanId) || null : null),
    [enrichedLoans, selectedLoanId]
  );

  // آمار کلان
  const globalStats = useMemo(() => {
    const totalGranted = enrichedLoans.reduce((s, l) => s + l.totalAmount, 0);
    const totalDeducted = enrichedLoans.reduce((s, l) => s + (l.totalDeductedAmount || 0), 0);
    const totalRemaining = enrichedLoans.reduce((s, l) => s + l.remainingAmount, 0);
    const activePeriodIdx = toAbsoluteMonthIndex(selectedYear, selectedMonth);
    let dueOrOverdueCount = 0;
    for (const l of enrichedLoans) {
      for (const inst of l.installments || []) {
        if (
          inst.remainingAmount > 0 &&
          toAbsoluteMonthIndex(inst.dueYear, inst.dueMonth) <= activePeriodIdx
        ) {
          dueOrOverdueCount += 1;
        }
      }
    }
    return { totalGranted, totalDeducted, totalRemaining, dueOrOverdueCount };
  }, [enrichedLoans, selectedYear, selectedMonth]);

  // پیش‌نمایش اقساط در فرم ثبت تسهیلات جدید
  const createPreviewInstallments = useMemo(() => {
    const count = Math.max(1, Math.min(120, Math.floor(formInstallmentsCount || 1)));
    const base = generateInstallmentSchedule({
      loanId: 'preview',
      totalAmount: Math.max(0, Math.round(formTotalAmount || 0)),
      installmentsCount: count,
      startYear: formStartYear,
      startMonth: formStartMonth,
      startDay: formStartDay,
      intervalMonths: Math.max(1, Math.floor(formIntervalMonths || 1)),
    });
    return base.map((inst, idx) =>
      customAmountsMap[idx] !== undefined
        ? {
            ...inst,
            scheduledAmount: Math.max(0, Math.round(customAmountsMap[idx])),
            remainingAmount: Math.max(0, Math.round(customAmountsMap[idx])),
            isManuallyAdjusted: true,
          }
        : inst
    );
  }, [
    formTotalAmount,
    formInstallmentsCount,
    formStartYear,
    formStartMonth,
    formStartDay,
    formIntervalMonths,
    customAmountsMap,
  ]);

  const previewInstallmentsSum = useMemo(
    () => createPreviewInstallments.reduce((s, i) => s + i.scheduledAmount, 0),
    [createPreviewInstallments]
  );

  const autoPerInstallment =
    formInstallmentsCount > 0 ? Math.round(formTotalAmount / formInstallmentsCount) : 0;

  const openCreateModal = () => {
    const nextMonth = selectedMonth === 12 ? 1 : selectedMonth + 1;
    const nextYear = selectedMonth === 12 ? selectedYear + 1 : selectedYear;
    setFormEmpId(availableEmployees.find((e) => e.isActive)?.id || availableEmployees[0]?.id || '');
    setFormType('loan');
    setFormTitle('وام ضروری پرسنلی');
    setFormTotalAmount(20000000);
    setFormPaymentDate(formatJalaliDateString(selectedYear, selectedMonth, 15));
    setFormInstallmentsCount(5);
    setFormStartYear(nextYear);
    setFormStartMonth(nextMonth);
    setFormStartDay(1);
    setFormIntervalMonths(1);
    setFormDescription('');
    setCustomAmountsMap({});
    setFormError(null);
    setShowCreateModal(true);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const emp = availableEmployees.find((item) => item.id === formEmpId);
    if (!emp) {
      setFormError('لطفاً یک کارمند معتبر از فهرست کارکنان انتخاب کنید.');
      return;
    }
    if (!formTitle.trim()) {
      setFormError('وارد کردن عنوان یا شرح پرداخت الزامی است.');
      return;
    }
    const cleanTotalAmount = parseNumericAmountInput(formTotalAmount);
    if (cleanTotalAmount <= 0 || previewInstallmentsSum <= 0) {
      setFormError('مبلغ کل پرداختی باید یک عدد صحیح بیشتر از صفر باشد.');
      return;
    }

    const customAmounts =
      Object.keys(customAmountsMap).length > 0
        ? createPreviewInstallments.map((i) => i.scheduledAmount)
        : undefined;

    const created = createLoanFacility({
      employee: emp,
      type: formType,
      title: formTitle.trim(),
      totalAmount: cleanTotalAmount,
      paymentDate: formPaymentDate.trim() || formatJalaliDateString(selectedYear, selectedMonth, 1),
      installmentsCount: Math.max(1, Math.min(120, Math.floor(formInstallmentsCount || 1))),
      startYear: formStartYear,
      startMonth: formStartMonth,
      startDay: formStartDay,
      intervalMonths: Math.max(1, Math.floor(formIntervalMonths || 1)),
      customInstallmentAmounts: customAmounts,
      description: formDescription.trim(),
      actor: 'مدیر سیستم',
      isSeedData: false,
    });

    onAddLoan(created);
    setShowCreateModal(false);
    setSelectedLoanId(created.id);
    notify(
      `${getFacilityTypeLabel(created.type)} «${created.title}» برای «${emp.fullName}» به مبلغ ${formatToman(created.totalAmount)} تومان با ${toPersianDigits(created.installmentsCount)} قسط ثبت شد.`
    );
  };

  const openEditFacilityModal = (loan: EmployeeLoan) => {
    setEditTitle(loan.title);
    setEditPaymentDate(loan.paymentDate || formatJalaliDateString(loan.startYear, loan.startMonth, 1));
    setEditDescription(loan.description || '');
    setEditReason('');
    setShowEditModal(true);
  };

  const handleEditFacilitySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLoan) return;
    if (!editTitle.trim()) return;

    const nowIso = new Date().toISOString();
    const updated: EmployeeLoan = {
      ...selectedLoan,
      title: editTitle.trim(),
      paymentDate: editPaymentDate.trim() || selectedLoan.paymentDate,
      description: editDescription.trim(),
      updatedAt: nowIso,
      history: [
        {
          id: `lhist-edit-${Date.now()}`,
          timestamp: nowIso,
          actor: 'مدیر سیستم',
          action: 'edited',
          summary: `ویرایش مشخصات تسهیلات («${selectedLoan.title}» ← «${editTitle.trim()}»)`,
          reason: editReason.trim() || 'ویرایش مشخصات تسهیلات',
        },
        ...(selectedLoan.history || []),
      ],
    };
    onUpdateLoan(updated);
    setShowEditModal(false);
    notify('مشخصات تسهیلات با حفظ تاریخچه تغییرات به‌روزرسانی شد.');
  };

  const handleSaveManualInstallmentAmount = (loan: EmployeeLoan, inst: LoanInstallment) => {
    const updated = updateInstallmentAmount(
      loan,
      inst.id,
      adjustAmount,
      adjustReason || 'تغییر دستی مبلغ قسط',
      'مدیر سیستم'
    );
    onUpdateLoan(updated);
    setAdjustingInstId(null);
    setAdjustReason('');
    notify(`مبلغ قسط شماره ${toPersianDigits(inst.installmentNumber)} به‌روزرسانی و در تاریخچه ثبت شد.`);
  };

  const handleConfirmEarlySettlement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLoan) return;
    const updated = applyEarlySettlementToLoan(selectedLoan, {
      date: earlySettleDate.trim() || formatJalaliDateString(selectedYear, selectedMonth, 25),
      reason: earlySettleReason.trim() || 'تسویه نقدی زودتر از موعد',
      actor: 'مدیر سیستم',
    });
    onUpdateLoan(updated);
    setShowEarlySettleModal(false);
    setEarlySettleReason('');
    notify('تسویه زودتر از موعد ثبت شد و تمامی اقساط باقی‌مانده بسته شدند.');
  };

  const handleConfirmForgiveness = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLoan || forgiveAmount <= 0) return;
    const updated = applyForgivenessToLoan(selectedLoan, {
      date: forgiveDate.trim() || formatJalaliDateString(selectedYear, selectedMonth, 25),
      amount: forgiveAmount,
      reason: forgiveReason.trim() || 'بخشودگی کارفرما',
      actor: 'مدیر سیستم',
    });
    onUpdateLoan(updated);
    setShowForgivenessModal(false);
    setForgiveReason('');
    notify(
      `بخشودگی به مبلغ ${formatToman(Math.min(selectedLoan.remainingAmount, forgiveAmount))} تومان با موفقیت ثبت و از مانده بدهی کسر شد.`
    );
  };

  // داده‌های گزارش‌های هفت‌گانه (با رعایت فیلترهای فعال)
  const activePeriodIdx = toAbsoluteMonthIndex(selectedYear, selectedMonth);

  const flatInstallmentRows = useMemo(() => {
    const fromIdx = fromYear > 0 ? toAbsoluteMonthIndex(fromYear, fromMonth) : null;
    const toIdx = toYear > 0 ? toAbsoluteMonthIndex(toYear, toMonth) : null;

    const rows: Array<{
      loan: EmployeeLoan;
      empDisplay: ReturnType<typeof resolveEmployeeDisplay>;
      inst: LoanInstallment;
    }> = [];

    for (const loan of filteredLoans) {
      const empDisplay = resolveEmployeeDisplay(loan);
      for (const inst of loan.installments || []) {
        const idx = toAbsoluteMonthIndex(inst.dueYear, inst.dueMonth);
        if (fromIdx !== null && idx < fromIdx) continue;
        if (toIdx !== null && idx > toIdx) continue;
        rows.push({ loan, empDisplay, inst });
      }
    }
    return rows.sort((a, b) => {
      const d =
        toAbsoluteMonthIndex(a.inst.dueYear, a.inst.dueMonth) -
        toAbsoluteMonthIndex(b.inst.dueYear, b.inst.dueMonth);
      return d !== 0 ? d : a.inst.installmentNumber - b.inst.installmentNumber;
    });
  }, [filteredLoans, fromYear, fromMonth, toYear, toMonth, employeeLookup]);

  const dueInstallmentRows = useMemo(
    () =>
      flatInstallmentRows.filter(
        (r) =>
          toAbsoluteMonthIndex(r.inst.dueYear, r.inst.dueMonth) <= activePeriodIdx &&
          r.inst.remainingAmount > 0
      ),
    [flatInstallmentRows, activePeriodIdx]
  );

  const unpaidInstallmentRows = useMemo(
    () => flatInstallmentRows.filter((r) => r.inst.remainingAmount > 0),
    [flatInstallmentRows]
  );

  const payrollDeductionLedgerRows = useMemo(() => {
    const fromIdx = fromYear > 0 ? toAbsoluteMonthIndex(fromYear, fromMonth) : null;
    const toIdx = toYear > 0 ? toAbsoluteMonthIndex(toYear, toMonth) : null;
    const rows: Array<{
      id: string;
      employeeName: string;
      personnelCode: string;
      facilityType: LoanFacilityType;
      loanTitle: string;
      installmentNumber: number;
      year: number;
      month: number;
      amount: number;
      previousAmount: number;
      mode: string;
      note: string;
    }> = [];

    for (const loan of filteredLoans) {
      const empDisp = resolveEmployeeDisplay(loan);
      for (const inst of loan.installments || []) {
        for (const entry of inst.deductionHistory || []) {
          const idx = toAbsoluteMonthIndex(entry.year, entry.month);
          if (fromIdx !== null && idx < fromIdx) continue;
          if (toIdx !== null && idx > toIdx) continue;
          rows.push({
            id: entry.id,
            employeeName: empDisp.fullName,
            personnelCode: empDisp.personnelCode,
            facilityType: loan.type || 'loan',
            loanTitle: loan.title,
            installmentNumber: inst.installmentNumber,
            year: entry.year,
            month: entry.month,
            amount: entry.amount,
            previousAmount: entry.previousAmount,
            mode:
              entry.mode === 'final'
                ? 'کسر قطعی'
                : entry.mode === 'revision'
                ? 'اصلاح فیش'
                : 'برگشت کسر',
            note: entry.note || '—',
          });
        }
      }
    }
    return rows.sort((a, b) => toAbsoluteMonthIndex(b.year, b.month) - toAbsoluteMonthIndex(a.year, a.month));
  }, [filteredLoans, fromYear, fromMonth, toYear, toMonth, employeeLookup]);

  const employeeBalanceSummaries = useMemo(() => {
    const map = new Map<
      string,
      {
        employeeId: string;
        fullName: string;
        personnelCode: string;
        isDeleted: boolean;
        isInactive: boolean;
        facilityCount: number;
        activeCount: number;
        settledCount: number;
        totalGranted: number;
        totalDeducted: number;
        totalForgiven: number;
        totalEarlySettled: number;
        totalRemaining: number;
      }
    >();

    for (const loan of filteredLoans) {
      const empDisp = resolveEmployeeDisplay(loan);
      const cur = map.get(loan.employeeId) || {
        employeeId: loan.employeeId,
        fullName: empDisp.fullName,
        personnelCode: empDisp.personnelCode,
        isDeleted: empDisp.isDeleted,
        isInactive: empDisp.isInactive,
        facilityCount: 0,
        activeCount: 0,
        settledCount: 0,
        totalGranted: 0,
        totalDeducted: 0,
        totalForgiven: 0,
        totalEarlySettled: 0,
        totalRemaining: 0,
      };
      cur.facilityCount += 1;
      if (loan.remainingAmount > 0) cur.activeCount += 1;
      else cur.settledCount += 1;
      cur.totalGranted += loan.totalAmount;
      cur.totalDeducted += loan.totalDeductedAmount || 0;
      cur.totalForgiven += loan.totalForgivenAmount || 0;
      cur.totalEarlySettled += loan.totalEarlySettledAmount || 0;
      cur.totalRemaining += loan.remainingAmount;
      map.set(loan.employeeId, cur);
    }

    return Array.from(map.values()).sort((a, b) => b.totalRemaining - a.totalRemaining);
  }, [filteredLoans, employeeLookup]);

  const settledLoans = useMemo(
    () => filteredLoans.filter((l) => l.remainingAmount === 0),
    [filteredLoans]
  );

  const handleExportReportCsv = () => {
    let headers: string[] = [];
    let rows: Array<Array<string | number>> = [];

    if (reportKind === 'all_facilities' || reportKind === 'settled_facilities') {
      const list = reportKind === 'settled_facilities' ? settledLoans : filteredLoans;
      headers = [
        'کارمند',
        'کد پرسنلی',
        'نوع',
        'عنوان تسهیلات',
        'تاریخ پرداخت',
        'مبلغ کل (تومان)',
        'تعداد اقساط',
        'جمع کسرشده از حقوق',
        'بخشودگی/تسویه زودهنگام',
        'مانده بدهی',
        'وضعیت',
      ];
      rows = list.map((l) => {
        const d = resolveEmployeeDisplay(l);
        return [
          d.fullName,
          d.personnelCode,
          getFacilityTypeLabel(l.type),
          l.title,
          l.paymentDate || '—',
          l.totalAmount,
          l.installmentsCount,
          l.totalDeductedAmount || 0,
          (l.totalForgivenAmount || 0) + (l.totalEarlySettledAmount || 0),
          l.remainingAmount,
          getLoanFacilityStatusLabel(l.status),
        ];
      });
    } else if (reportKind === 'by_employee' || reportKind === 'employee_balances') {
      headers = [
        'نام کارمند',
        'کد پرسنلی',
        'تعداد تسهیلات',
        'تسهیلات فعال',
        'تسهیلات تسویه‌شده',
        'جمع مبلغ کل',
        'جمع کسرشده از حقوق',
        'بخشودگی و تسویه زودهنگام',
        'مانده بدهی فعلی',
      ];
      rows = employeeBalanceSummaries.map((s) => [
        s.fullName,
        s.personnelCode,
        s.facilityCount,
        s.activeCount,
        s.settledCount,
        s.totalGranted,
        s.totalDeducted,
        s.totalForgiven + s.totalEarlySettled,
        s.totalRemaining,
      ]);
    } else if (reportKind === 'due_installments' || reportKind === 'unpaid_installments') {
      const list = reportKind === 'due_installments' ? dueInstallmentRows : unpaidInstallmentRows;
      headers = [
        'کارمند',
        'نوع',
        'شرح تسهیلات',
        'شماره قسط',
        'تاریخ سررسید',
        'مبلغ قسط',
        'کسرشده از حقوق',
        'مانده قسط',
        'وضعیت قسط',
      ];
      rows = list.map(({ loan, empDisplay, inst }) => [
        empDisplay.fullName,
        getFacilityTypeLabel(loan.type),
        loan.title,
        inst.installmentNumber,
        inst.dueDate,
        inst.scheduledAmount,
        inst.deductedAmount,
        inst.remainingAmount,
        getInstallmentStatusLabel(inst.status),
      ]);
    } else if (reportKind === 'payroll_deductions') {
      headers = [
        'کارمند',
        'نوع',
        'عنوان تسهیلات',
        'شماره قسط',
        'دوره حقوقی',
        'مبلغ قبلی',
        'مبلغ مؤثر کسرشده',
        'نوع ثبت',
        'توضیحات',
      ];
      rows = payrollDeductionLedgerRows.map((r) => [
        r.employeeName,
        getFacilityTypeLabel(r.facilityType),
        r.loanTitle,
        r.installmentNumber,
        `${getMonthName(r.month)} ${r.year}`,
        r.previousAmount,
        r.amount,
        r.mode,
        r.note,
      ]);
    }

    const csv =
      '\uFEFF' +
      [headers.join(','), ...rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))].join(
        '\n'
      );
    const defaultFileName = `Loans-Report-${reportKind}-${selectedYear}-${selectedMonth}.csv`;
    downloadDataFileCrossPlatform({
      content: csv,
      defaultFileName,
      format: 'csv',
      mimeType: 'text/csv;charset=utf-8;',
    })
      .then((res) => {
        if (res.status === 'saved') {
          notify(
            res.savedPath
              ? `فایل اکسل گزارش وام و مساعده با موفقیت در «${res.savedPath}» ذخیره شد.`
              : `فایل اکسل گزارش وام و مساعده (${res.fileName}) با موفقیت دانلود شد.`
          );
        }
      })
      .catch(() => {
        notify('خطا در ذخیره فایل اکسل گزارش وام و مساعده.');
      });
  };

  // =========================================================================
  // نمای جزئیات یک وام یا مساعده (جدول کامل اقساط، تسویه زودهنگام، بخشودگی، تاریخچه)
  // =========================================================================
  if (selectedLoan) {
    const empDisp = resolveEmployeeDisplay(selectedLoan);
    const installments = selectedLoan.installments || [];
    const totalSettledExtras =
      (selectedLoan.totalForgivenAmount || 0) + (selectedLoan.totalEarlySettledAmount || 0);

    return (
      <div className="space-y-5">
        {notice && (
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{notice}</span>
          </div>
        )}

        {/* نوار بالای صفحه جزئیات با پس‌زمینه آبی تیره سازمانی یکپارچه */}
        <div className="bg-gradient-to-l from-[#12335D] to-[#1D4E89] dark:from-[#0F294A] dark:to-[#183C6E] text-white rounded-2xl border border-[#1E4F8A]/40 shadow-sm p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSelectedLoanId(null)}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white border border-rose-400/40 text-xs font-extrabold cursor-pointer shrink-0 shadow-xs"
            >
              <ArrowRight className="w-4 h-4" />
              <span>بازگشت به فهرست</span>
            </button>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
                {selectedLoan.title}
              </h2>
              <div className="text-xs text-sky-100/90 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                <span className="font-bold text-white">
                  {empDisp.fullName}
                </span>
                <span>·</span>
                <span className="tabular-nums">کد پرسنلی {toPersianDigits(empDisp.personnelCode)}</span>
                {empDisp.isDeleted && (
                  <>
                    <span>·</span>
                    <span className="text-rose-200 font-bold">کارمند حذف‌شده (سابقه محفوظ)</span>
                  </>
                )}
                {!empDisp.isDeleted && empDisp.isInactive && (
                  <>
                    <span>·</span>
                    <span className="text-amber-200 font-bold">کارمند غیرفعال</span>
                  </>
                )}
                <span>·</span>
                <span>{getFacilityTypeLabel(selectedLoan.type)}</span>
                <span>·</span>
                <span className="font-bold text-amber-300">
                  {getLoanFacilityStatusLabel(selectedLoan.status)}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openEditFacilityModal(selectedLoan)}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-xs font-bold text-white cursor-pointer whitespace-nowrap"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>ویرایش مشخصات</span>
            </button>

            {selectedLoan.remainingAmount > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setForgiveAmount(Math.min(selectedLoan.remainingAmount, selectedLoan.monthlyInstallment || selectedLoan.remainingAmount));
                    setForgiveDate(formatJalaliDateString(selectedYear, selectedMonth, 25));
                    setForgiveReason('');
                    setShowForgivenessModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Gift className="w-3.5 h-3.5" />
                  <span>ثبت بخشودگی</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setEarlySettleDate(formatJalaliDateString(selectedYear, selectedMonth, 25));
                    setEarlySettleReason('');
                    setShowEarlySettleModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white border border-emerald-400/30 text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>تسویه زودتر از موعد</span>
                </button>
              </>
            )}

            {onJumpToAttendance && !empDisp.isDeleted && selectedLoan.remainingAmount > 0 && (
              <button
                type="button"
                onClick={() => onJumpToAttendance(selectedLoan.employeeId, selectedYear, selectedMonth)}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-white text-[#12335D] hover:bg-sky-50 text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>ثبت کسر در کارکرد ماهانه</span>
              </button>
            )}
          </div>
        </div>

        {/* کارت‌های خلاصه مالی تسهیلات */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500">جمع مبلغ پرداخت‌شده (اصل تسهیلات)</div>
            <div className="text-base font-extrabold tabular-nums text-slate-900 dark:text-white mt-1">
              {formatToman(selectedLoan.totalAmount)} تومان
            </div>
            <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
              تاریخ پرداخت: {toPersianDigits(selectedLoan.paymentDate || '—')} ·{' '}
              {toPersianDigits(selectedLoan.installmentsCount)} قسط
            </div>
          </div>

          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500">جمع مبالغ کسرشده از حقوق</div>
            <div className="text-base font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400 mt-1">
              {formatToman(selectedLoan.totalDeductedAmount || 0)} تومان
            </div>
            <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
              اقساط تسویه‌شده: {toPersianDigits(selectedLoan.paidInstallments)} از{' '}
              {toPersianDigits(selectedLoan.installmentsCount)}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
            <div className="text-[11px] text-slate-500">بخشودگی / تسویه زودتر از موعد</div>
            <div className="text-base font-extrabold tabular-nums text-blue-700 dark:text-sky-300 mt-1">
              {formatToman(totalSettledExtras)} تومان
            </div>
            <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
              بخشودگی: {formatToman(selectedLoan.totalForgivenAmount || 0)} · زودهنگام:{' '}
              {formatToman(selectedLoan.totalEarlySettledAmount || 0)}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/70">
            <div className="text-[11px] text-rose-800 dark:text-rose-300 font-bold">
              مانده بدهی فعلی کارمند
            </div>
            <div className="text-base font-extrabold tabular-nums text-rose-700 dark:text-rose-300 mt-1">
              {formatToman(selectedLoan.remainingAmount)} تومان
            </div>
            <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
              شروع اقساط: {getMonthName(selectedLoan.startMonth)}{' '}
              {toPersianDigits(selectedLoan.startYear)} (فاصله هر{' '}
              {toPersianDigits(selectedLoan.intervalMonths || 1)} ماه)
            </div>
          </div>
        </div>

        {selectedLoan.description && (
          <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
            <span className="font-bold text-slate-900 dark:text-white ml-1.5">توضیحات:</span>
            {selectedLoan.description}
          </div>
        )}

        {/* جدول کامل برنامه اقساط */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
              جدول برنامه اقساط و وضعیت بازپرداخت
            </h3>
            <span className="text-[11px] text-slate-500">
              امکان اصلاح دستی مبلغ اقساط باز با ثبت خودکار در تاریخچه
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse min-w-[680px]">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2.5 px-3 text-center">شماره قسط</th>
                  <th className="py-2.5 px-3 text-center">تاریخ سررسید</th>
                  <th className="py-2.5 px-3 text-center">مبلغ قسط (تومان)</th>
                  <th className="py-2.5 px-3 text-center">مبلغ کسرشده از حقوق</th>
                  <th className="py-2.5 px-3 text-center">مانده قسط</th>
                  <th className="py-2.5 px-3 text-center">وضعیت قسط</th>
                  <th className="py-2.5 px-3 text-center">اقدام</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {installments.map((inst) => {
                  const isEditingThis = adjustingInstId === inst.id;
                  const coveredNonPayroll = (inst.forgivenAmount || 0) + (inst.earlySettledAmount || 0);
                  return (
                    <tr
                      key={inst.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="py-2.5 px-3 text-center font-bold tabular-nums">
                        قسط {toPersianDigits(inst.installmentNumber)}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {toPersianDigits(inst.dueDate)}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {getMonthName(inst.dueMonth)} {toPersianDigits(inst.dueYear)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums">
                        {isEditingThis ? (
                          <div className="flex flex-col items-center gap-1.5 py-1">
                            <input
                              type="text"
                              inputMode="numeric"
                              value={adjustAmount}
                              onChange={(e) => setAdjustAmount(parseNumericAmountInput(e.target.value))}
                              className="w-32 px-2 py-1 rounded-lg border border-blue-400 bg-white dark:bg-slate-800 text-xs font-bold tabular-nums text-center"
                            />
                            <input
                              type="text"
                              value={adjustReason}
                              onChange={(e) => setAdjustReason(e.target.value)}
                              placeholder="علت تغییر مبلغ..."
                              className="w-40 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-[11px]"
                            />
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleSaveManualInstallmentAmount(selectedLoan, inst)}
                                className="px-2.5 py-1 rounded-lg bg-[#163B6D] text-white text-[11px] font-bold cursor-pointer"
                              >
                                ذخیره
                              </button>
                              <button
                                type="button"
                                onClick={() => setAdjustingInstId(null)}
                                className="px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] cursor-pointer"
                              >
                                انصراف
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div>
                            <span className="font-bold text-slate-900 dark:text-white">
                              {formatToman(inst.scheduledAmount)}
                            </span>
                            {inst.isManuallyAdjusted && (
                              <div className="text-[10px] text-blue-600 dark:text-sky-400">
                                ویرایش دستی
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums">
                        <div className="font-bold text-emerald-700 dark:text-emerald-400">
                          {formatToman(inst.deductedAmount)}
                        </div>
                        {coveredNonPayroll > 0 && (
                          <div className="text-[10px] text-blue-600 dark:text-sky-400">
                            + {formatToman(coveredNonPayroll)} بخشودگی/تسویه
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums font-extrabold text-rose-700 dark:text-rose-400">
                        {formatToman(inst.remainingAmount)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className={`text-xs ${getStatusTextClass(inst.status)}`}>
                          {getInstallmentStatusLabel(inst.status)}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {inst.remainingAmount > 0 && !isEditingThis ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAdjustingInstId(inst.id);
                              setAdjustAmount(inst.scheduledAmount);
                              setAdjustReason('');
                            }}
                            className="text-[11px] font-bold text-[#163B6D] dark:text-sky-400 hover:underline cursor-pointer"
                          >
                            تغییر مبلغ
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* تاریخچه بخشودگی‌ها و تغییرات تسهیلات */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
              <History className="w-4 h-4 text-[#163B6D] dark:text-sky-400" />
              <span>تاریخچه تغییرات و کسورات ({toPersianDigits((selectedLoan.history || []).length)} مورد)</span>
            </h3>
            <div className="space-y-2 max-h-72 overflow-y-auto pl-1">
              {(selectedLoan.history || []).length === 0 ? (
                <div className="text-xs text-slate-500 py-4 text-center">
                  هنوز رویدادی ثبت نشده است.
                </div>
              ) : (
                (selectedLoan.history || []).map((h) => (
                  <div
                    key={h.id}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-xs space-y-1"
                  >
                    <div className="font-bold text-slate-800 dark:text-slate-200">{h.summary}</div>
                    {h.reason && (
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">
                        علت: {h.reason}
                      </div>
                    )}
                    <div className="flex items-center justify-between text-[10px] text-slate-400 tabular-nums">
                      <span>ثبت‌کننده: {h.actor}</span>
                      <span dir="ltr">{h.timestamp.slice(0, 16).replace('T', ' ')}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <h3 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
              <Gift className="w-4 h-4 text-amber-600" />
              <span>سوابق بخشودگی و تسویه زودتر از موعد</span>
            </h3>

            {selectedLoan.earlySettlement && (
              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs space-y-1">
                <div className="font-extrabold text-emerald-800 dark:text-emerald-300">
                  تسویه زودتر از موعد ثبت شده است
                </div>
                <div className="tabular-nums text-slate-700 dark:text-slate-300">
                  تاریخ: {toPersianDigits(selectedLoan.earlySettlement.date)} · مبلغ بسته‌شده:{' '}
                  <strong>{formatToman(selectedLoan.earlySettlement.amount)} تومان</strong>
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  علت: {selectedLoan.earlySettlement.reason}
                </div>
              </div>
            )}

            {(selectedLoan.forgivenessRecords || []).length === 0 && !selectedLoan.earlySettlement ? (
              <div className="text-xs text-slate-500 py-6 text-center">
                هیچ بخشودگی یا تسویه زودتر از موعدی برای این تسهیلات ثبت نشده است.
              </div>
            ) : (
              <div className="space-y-2">
                {(selectedLoan.forgivenessRecords || []).map((fg) => (
                  <div
                    key={fg.id}
                    className="p-3 rounded-xl bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/70 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-extrabold text-amber-900 dark:text-amber-300">
                        بخشودگی: {formatToman(fg.amount)} تومان
                      </span>
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {toPersianDigits(fg.date)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-700 dark:text-slate-300">
                      علت: {fg.reason}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* مودال ویرایش مشخصات تسهیلات */}
        {showEditModal && (
          <div
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setShowEditModal(false)}
          >
            <form
              onSubmit={handleEditFacilitySubmit}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-xl"
            >
              <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800 gap-2">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                  ویرایش اطلاعات تسهیلات (با ثبت تاریخچه)
                </h3>
                <button
                  type="button"
                  aria-label="بستن"
                  onClick={() => setShowEditModal(false)}
                  className="w-7 h-7 rounded-full bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold mb-1">عنوان یا شرح پرداخت</label>
                  <input
                    type="text"
                    required
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">تاریخ پرداخت (شمسی)</label>
                  <PersianDatePicker
                    value={editPaymentDate}
                    onChange={setEditPaymentDate}
                    placeholder="1405/08/15"
                    ariaLabel="تاریخ پرداخت تسهیلات"
                    inputClassName="py-2 rounded-xl bg-slate-50 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">توضیحات</label>
                  <textarea
                    rows={2}
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">علت ویرایش (جهت ثبت در تاریخچه)</label>
                  <input
                    type="text"
                    required
                    value={editReason}
                    onChange={(e) => setEditReason(e.target.value)}
                    placeholder="مثلاً اصلاح شرح یا تاریخ پرداخت تسهیلات"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="h-9 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 rounded-xl bg-[#163B6D] text-white text-xs font-bold cursor-pointer"
                >
                  ذخیره تغییرات
                </button>
              </div>
            </form>
          </div>
        )}

        {/* مودال تسویه زودتر از موعد */}
        {showEarlySettleModal && (
          <div
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setShowEarlySettleModal(false)}
          >
            <form
              onSubmit={handleConfirmEarlySettlement}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-xl"
            >
              <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800 gap-2">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                  ثبت تسویه زودتر از موعد
                </h3>
                <button
                  type="button"
                  aria-label="بستن"
                  onClick={() => setShowEarlySettleModal(false)}
                  className="w-7 h-7 rounded-full bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-900 dark:text-emerald-200">
                با ثبت تسویه زودتر از موعد، کل مانده بدهی به مبلغ{' '}
                <strong className="tabular-nums">{formatToman(selectedLoan.remainingAmount)} تومان</strong>{' '}
                تسویه و تمام اقساط باقی‌مانده بسته می‌شوند.
              </div>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold mb-1">تاریخ تسویه (شمسی)</label>
                  <PersianDatePicker
                    value={earlySettleDate}
                    onChange={setEarlySettleDate}
                    ariaLabel="تاریخ تسویه زودهنگام"
                    inputClassName="py-2 rounded-xl bg-slate-50 dark:bg-slate-800"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">علت و شرح تسویه زودهنگام</label>
                  <input
                    type="text"
                    required
                    value={earlySettleReason}
                    onChange={(e) => setEarlySettleReason(e.target.value)}
                    placeholder="مثلاً واریز نقدی کل مانده وام به حساب شرکت"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowEarlySettleModal(false)}
                  className="h-9 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                >
                  تأیید و بستن اقساط باقی‌مانده
                </button>
              </div>
            </form>
          </div>
        )}

        {/* مودال بخشودگی بخشی از بدهی */}
        {showForgivenessModal && (
          <div
            className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
            onClick={() => setShowForgivenessModal(false)}
          >
            <form
              onSubmit={handleConfirmForgiveness}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4 shadow-xl"
            >
              <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800 gap-2">
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                  ثبت بخشودگی بخشی از بدهی
                </h3>
                <button
                  type="button"
                  aria-label="بستن"
                  onClick={() => setShowForgivenessModal(false)}
                  className="w-7 h-7 rounded-full bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold mb-1">
                    مبلغ بخشودگی (تومان) — حداکثر {formatToman(selectedLoan.remainingAmount)}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={forgiveAmount}
                    onChange={(e) =>
                      setForgiveAmount(
                        Math.min(selectedLoan.remainingAmount, parseNumericAmountInput(e.target.value))
                      )
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-extrabold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">تاریخ ثبت (شمسی)</label>
                  <PersianDatePicker
                    value={forgiveDate}
                    onChange={setForgiveDate}
                    ariaLabel="تاریخ ثبت بخشودگی"
                    inputClassName="py-2 rounded-xl bg-slate-50 dark:bg-slate-800"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">علت بخشودگی (الزامی)</label>
                  <input
                    type="text"
                    required
                    value={forgiveReason}
                    onChange={(e) => setForgiveReason(e.target.value)}
                    placeholder="مثلاً مصوبه تشویقی مدیریت یا کمک‌هزینه بلاعوض"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowForgivenessModal(false)}
                  className="h-9 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="h-9 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
                >
                  ثبت بخشودگی
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // نمای اصلی ماژول «مساعده‌ها و وام‌ها» (مدیریت فهرست + گزارش‌های هفت‌گانه)
  // =========================================================================
  return (
    <div className="space-y-4">
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* کارت عنوان متمایز و کم‌ارتفاع «مساعده‌ها و وام‌ها» (هماهنگ با کارت عنوان صفحه اصلی) */}
      <div className="bg-gradient-to-l from-[#12335D] to-[#1D4E89] dark:from-[#0F294A] dark:to-[#183C6E] text-white rounded-2xl border border-[#1E4F8A]/40 shadow-sm px-4 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 text-sky-200 flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4" />
          </div>
          <h2 className="text-sm sm:text-base font-extrabold text-white whitespace-nowrap truncate">
            مساعده‌ها و وام‌ها
          </h2>
        </div>

        <div className="grid grid-cols-3 gap-1.5 w-full md:w-auto md:flex md:items-center md:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('manage')}
            className={`inline-flex items-center justify-center h-9 px-2 sm:px-3.5 rounded-xl text-[11px] sm:text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
              viewMode === 'manage'
                ? 'bg-white text-[#12335D] border border-white shadow-xs'
                : 'bg-white/15 text-white hover:bg-white/25 border border-white/20'
            }`}
          >
            <span className="truncate">مدیریت تسهیلات</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('reports')}
            className={`inline-flex items-center justify-center h-9 px-2 sm:px-3.5 rounded-xl text-[11px] sm:text-xs font-extrabold transition-colors cursor-pointer whitespace-nowrap min-w-0 ${
              viewMode === 'reports'
                ? 'bg-white text-[#12335D] border border-white shadow-xs'
                : 'bg-white/15 text-white hover:bg-white/25 border border-white/20'
            }`}
          >
            <span className="truncate">گزارش‌های تحلیلی</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            disabled={availableEmployees.length === 0}
            className="inline-flex items-center justify-center gap-1 h-9 px-2 sm:px-4 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white border border-emerald-400/30 text-[11px] sm:text-xs font-extrabold cursor-pointer whitespace-nowrap min-w-0 shadow-xs"
          >
            <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span className="truncate">ثبت تسهیلات جدید</span>
          </button>
        </div>
      </div>

      {/* چهار کارت آماری کم‌ارتفاع با رنگ ملایم، عناوین تک‌خطی و اعداد تک‌خطی */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
        <div className="px-3.5 py-2.5 rounded-xl bg-[#EFF5FD] dark:bg-slate-900 border border-[#D2E2F7] dark:border-slate-800">
          <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400 whitespace-nowrap truncate">
            جمع تسهیلات پرداخت‌شده
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-1 gap-y-0 [overflow-wrap:anywhere]">
            <span className="text-sm sm:text-base font-extrabold tabular-nums text-[#163B6D] dark:text-sky-300">
              {formatToman(globalStats.totalGranted)}
            </span>
            <span className="text-[10px] font-bold text-slate-500">تومان</span>
          </div>
        </div>
        <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50/75 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-900/60">
          <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 whitespace-nowrap truncate">
            جمع کسرشده از حقوق
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-1 gap-y-0 [overflow-wrap:anywhere]">
            <span className="text-sm sm:text-base font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400">
              {formatToman(globalStats.totalDeducted)}
            </span>
            <span className="text-[10px] font-bold text-emerald-600/80">تومان</span>
          </div>
        </div>
        <div className="px-3.5 py-2.5 rounded-xl bg-rose-50/75 dark:bg-rose-950/25 border border-rose-200/80 dark:border-rose-900/60">
          <div className="text-[11px] font-bold text-rose-800 dark:text-rose-300 whitespace-nowrap truncate">
            مانده بدهی پرسنل
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-1 gap-y-0 [overflow-wrap:anywhere]">
            <span className="text-sm sm:text-base font-extrabold tabular-nums text-rose-700 dark:text-rose-400">
              {formatToman(globalStats.totalRemaining)}
            </span>
            <span className="text-[10px] font-bold text-rose-600/80">تومان</span>
          </div>
        </div>
        <div className="px-3.5 py-2.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-900/60">
          <div className="text-[11px] font-bold text-amber-800 dark:text-amber-300 whitespace-nowrap truncate">
            اقساط سررسیدشده
          </div>
          <div className="mt-1 flex flex-wrap items-baseline gap-x-1 gap-y-0 [overflow-wrap:anywhere]">
            <span className="text-sm sm:text-base font-extrabold tabular-nums text-amber-700 dark:text-amber-400">
              {toPersianDigits(globalStats.dueOrOverdueCount)}
            </span>
            <span className="text-[10px] font-bold text-amber-700/80">قسط باز</span>
          </div>
        </div>
      </div>

      {/* حالت ۱: فهرست و مدیریت مساعده‌ها و وام‌ها */}
      {viewMode === 'manage' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
          {deletedLoans.length > 0 && (
            <details className="text-xs">
              <summary className="cursor-pointer font-bold py-2">تسهیلات حذف‌شده ({toPersianDigits(deletedLoans.length)})</summary>
              {deletedLoans.map(loan => (
                <div key={loan.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-2">
                  <span>{resolveEmployeeDisplay(loan).fullName} · {loan.title} · {formatToman(loan.totalAmount)} تومان</span>
                  <button type="button" className="p-3 rounded-lg bg-emerald-100 text-emerald-900 font-bold cursor-pointer"
                    onClick={() => {
                      if (window.confirm('بازگردانی «' + loan.title + '» و فعال شدن مجدد برنامهٔ اقساط آن؟'))
                        onChangeDeleted(loan.id, false);
                    }}>بازگردانی</button>
                </div>
              ))}
            </details>
          )}
          {filteredLoans.length === 0 ? (
            <div className="py-12 text-center space-y-3 text-xs text-slate-500">
              <div className="font-extrabold text-slate-800 dark:text-slate-200 text-sm">
                هیچ مساعده یا وامی مطابق فیلتر فعلی یافت نشد
              </div>
              <p>
                برای ثبت وام یا مساعده جدید و تولید خودکار جدول اقساط، روی دکمه «ثبت تسهیلات جدید» کلیک کنید.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse min-w-[760px]">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                    <th className="py-3 px-3 text-right">کارمند و شرح تسهیلات</th>
                    <th className="py-3 px-3 text-center">نوع</th>
                    <th className="py-3 px-3 text-center">شروع اقساط</th>
                    <th className="py-3 px-3 text-center">مبلغ کل</th>
                    <th className="py-3 px-3 text-center">اقساط</th>
                    <th className="py-3 px-3 text-center">کسرشده از حقوق</th>
                    <th className="py-3 px-3 text-center">مانده بدهی</th>
                    <th className="py-3 px-3 text-center">وضعیت</th>
                    <th className="py-3 px-3 text-center">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {filteredLoans.map((loan) => {
                    const empDisp = resolveEmployeeDisplay(loan);
                    const overdueCount = (loan.installments || []).filter(
                      (i) => i.status === 'overdue'
                    ).length;
                    return (
                      <tr
                        key={loan.id}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-3">
                          <div className="font-extrabold text-slate-900 dark:text-white">
                            {loan.title}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {empDisp.fullName} · کد {toPersianDigits(empDisp.personnelCode)}
                            {empDisp.isDeleted && (
                              <span className="text-rose-600 font-bold mr-1">(حذف‌شده)</span>
                            )}
                            {!empDisp.isDeleted && empDisp.isInactive && (
                              <span className="text-amber-600 font-bold mr-1">(غیرفعال)</span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center font-bold text-slate-700 dark:text-slate-300">
                          {getFacilityTypeLabel(loan.type)}
                        </td>
                        <td className="py-3 px-3 text-center tabular-nums">
                          <div>
                            {getMonthName(loan.startMonth)} {toPersianDigits(loan.startYear)}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            پرداخت: {toPersianDigits(loan.paymentDate || '—')}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center tabular-nums font-bold text-slate-900 dark:text-white">
                          {formatToman(loan.totalAmount)}
                        </td>
                        <td className="py-3 px-3 text-center tabular-nums">
                          <div className="font-bold">
                            {toPersianDigits(loan.paidInstallments)} از{' '}
                            {toPersianDigits(loan.installmentsCount)}
                          </div>
                          <div className="text-[10px] text-slate-500">
                            هر قسط: {formatToman(loan.monthlyInstallment)}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                          {formatToman(loan.totalDeductedAmount || 0)}
                        </td>
                        <td className="py-3 px-3 text-center tabular-nums font-extrabold text-rose-700 dark:text-rose-400">
                          {formatToman(loan.remainingAmount)}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <div
                            className={`text-xs font-bold ${
                              loan.remainingAmount === 0
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : overdueCount > 0
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-[#163B6D] dark:text-sky-300'
                            }`}
                          >
                            {getLoanFacilityStatusLabel(loan.status)}
                          </div>
                          {overdueCount > 0 && (
                            <div className="text-[10px] text-rose-600 font-bold">
                              {toPersianDigits(overdueCount)} قسط معوق
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedLoanId(loan.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#163B6D]/10 hover:bg-[#163B6D]/20 dark:bg-sky-950/60 text-[#163B6D] dark:text-sky-300 text-[11px] font-extrabold cursor-pointer whitespace-nowrap"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>جزئیات و اقساط</span>
                          </button>
                          <button type="button" title="حذف تسهیلات"
                            aria-label={'حذف ' + loan.title + ' ' + empDisp.fullName}
                            className="inline-flex shrink-0 items-center justify-center size-11 lg:size-10 rounded-lg text-rose-700 bg-rose-50 hover:bg-rose-100 dark:text-rose-300 dark:bg-rose-950 cursor-pointer"
                            onClick={() => {
                              if (window.confirm('حذف «' + loan.title + '» برای ' + empDisp.fullName + ' به مبلغ ' + formatToman(loan.totalAmount) + ' تومان؟\nاقساط از محاسبات خارج می‌شوند. از بخش «تسهیلات حذف‌شده» می‌توانید آن را بازگردانید.'))
                                onChangeDeleted(loan.id, true);
                            }}><Trash2 size={17} /></button>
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
      )}

      {/* حالت ۲: گزارش‌های هفت‌گانه مساعده‌ها و وام‌ها */}
      {viewMode === 'reports' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-1.5">
              {REPORT_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setReportKind(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                    reportKind === tab.id
                      ? 'bg-[#163B6D] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportReportCsv}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>خروجی CSV</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-4 h-4" />
                <span>چاپ</span>
              </button>
            </div>
          </div>

          {/* گزارش ۱ و ۷: فهرست کل تسهیلات / تسهیلات تسویه‌شده */}
          {(reportKind === 'all_facilities' || reportKind === 'settled_facilities') && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse min-w-[700px]">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                    <th className="py-2.5 px-3 text-right">کارمند</th>
                    <th className="py-2.5 px-3 text-center">نوع</th>
                    <th className="py-2.5 px-3 text-right">عنوان</th>
                    <th className="py-2.5 px-3 text-center">مبلغ کل</th>
                    <th className="py-2.5 px-3 text-center">کسرشده از حقوق</th>
                    <th className="py-2.5 px-3 text-center">بخشودگی / زودهنگام</th>
                    <th className="py-2.5 px-3 text-center">مانده بدهی</th>
                    <th className="py-2.5 px-3 text-center">وضعیت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {(reportKind === 'settled_facilities' ? settledLoans : filteredLoans).map((l) => {
                    const d = resolveEmployeeDisplay(l);
                    return (
                      <tr key={l.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="py-2.5 px-3 font-bold">
                          {d.fullName} ({toPersianDigits(d.personnelCode)})
                        </td>
                        <td className="py-2.5 px-3 text-center">{getFacilityTypeLabel(l.type)}</td>
                        <td className="py-2.5 px-3">
                          <button
                            type="button"
                            onClick={() => setSelectedLoanId(l.id)}
                            className="font-bold text-[#163B6D] dark:text-sky-300 hover:underline cursor-pointer text-right"
                          >
                            {l.title}
                          </button>
                        </td>
                        <td className="py-2.5 px-3 text-center tabular-nums font-bold">
                          {formatToman(l.totalAmount)}
                        </td>
                        <td className="py-2.5 px-3 text-center tabular-nums text-emerald-700 dark:text-emerald-400 font-bold">
                          {formatToman(l.totalDeductedAmount || 0)}
                        </td>
                        <td className="py-2.5 px-3 text-center tabular-nums text-blue-700 dark:text-sky-300">
                          {formatToman((l.totalForgivenAmount || 0) + (l.totalEarlySettledAmount || 0))}
                        </td>
                        <td className="py-2.5 px-3 text-center tabular-nums text-rose-700 dark:text-rose-400 font-extrabold">
                          {formatToman(l.remainingAmount)}
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold">
                          {getLoanFacilityStatusLabel(l.status)}
                        </td>
                      </tr>
                    );
                  })}
                  {(reportKind === 'settled_facilities' ? settledLoans : filteredLoans).length ===
                    0 && (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-500">
                        موردی برای نمایش در این گزارش وجود ندارد.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* گزارش ۲ و ۶: تسهیلات هر کارمند / مانده بدهی هر کارمند */}
          {(reportKind === 'by_employee' || reportKind === 'employee_balances') && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse min-w-[680px]">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                    <th className="py-2.5 px-3 text-right">نام کارمند</th>
                    <th className="py-2.5 px-3 text-center">تعداد کل</th>
                    <th className="py-2.5 px-3 text-center">فعال / تسویه‌شده</th>
                    <th className="py-2.5 px-3 text-center">جمع تسهیلات دریافتی</th>
                    <th className="py-2.5 px-3 text-center">جمع کسرشده از حقوق</th>
                    <th className="py-2.5 px-3 text-center">بخشودگی و زودهنگام</th>
                    <th className="py-2.5 px-3 text-center">مانده بدهی فعلی</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {employeeBalanceSummaries.map((row) => (
                    <tr key={row.employeeId} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 font-bold">
                        {row.fullName} · کد {toPersianDigits(row.personnelCode)}
                        {row.isDeleted && (
                          <span className="text-[10px] text-rose-600 mr-1">(حذف‌شده)</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums font-bold">
                        {toPersianDigits(row.facilityCount)} فقره
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums">
                        {toPersianDigits(row.activeCount)} فعال / {toPersianDigits(row.settledCount)}{' '}
                        تسویه‌شده
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums font-bold">
                        {formatToman(row.totalGranted)}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums text-emerald-700 dark:text-emerald-400 font-bold">
                        {formatToman(row.totalDeducted)}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums text-blue-700 dark:text-sky-300">
                        {formatToman(row.totalForgiven + row.totalEarlySettled)}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums text-rose-700 dark:text-rose-400 font-extrabold">
                        {formatToman(row.totalRemaining)}
                      </td>
                    </tr>
                  ))}
                  {employeeBalanceSummaries.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        موردی برای نمایش وجود ندارد.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* گزارش ۳ و ۴: اقساط سررسیدشده / اقساط پرداخت‌نشده */}
          {(reportKind === 'due_installments' || reportKind === 'unpaid_installments') && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse min-w-[700px]">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                    <th className="py-2.5 px-3 text-right">کارمند و تسهیلات</th>
                    <th className="py-2.5 px-3 text-center">قسط</th>
                    <th className="py-2.5 px-3 text-center">سررسید</th>
                    <th className="py-2.5 px-3 text-center">مبلغ قسط</th>
                    <th className="py-2.5 px-3 text-center">کسرشده</th>
                    <th className="py-2.5 px-3 text-center">مانده قسط</th>
                    <th className="py-2.5 px-3 text-center">وضعیت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {(reportKind === 'due_installments'
                    ? dueInstallmentRows
                    : unpaidInstallmentRows
                  ).map(({ loan, empDisplay, inst }) => (
                    <tr key={inst.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900 dark:text-white">
                          {empDisplay.fullName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {getFacilityTypeLabel(loan.type)} · {loan.title}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums font-bold">
                        قسط {toPersianDigits(inst.installmentNumber)}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums">
                        {toPersianDigits(inst.dueDate)}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums font-bold">
                        {formatToman(inst.scheduledAmount)}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums text-emerald-700 dark:text-emerald-400">
                        {formatToman(inst.deductedAmount)}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums text-rose-700 dark:text-rose-400 font-extrabold">
                        {formatToman(inst.remainingAmount)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className={getStatusTextClass(inst.status)}>
                          {getInstallmentStatusLabel(inst.status)}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {(reportKind === 'due_installments'
                    ? dueInstallmentRows
                    : unpaidInstallmentRows
                  ).length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        هیچ قسطی در این گزارش یافت نشد.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* گزارش ۵: مبالغ کسرشده از حقوق */}
          {reportKind === 'payroll_deductions' && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse min-w-[700px]">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                    <th className="py-2.5 px-3 text-right">کارمند</th>
                    <th className="py-2.5 px-3 text-right">شرح تسهیلات</th>
                    <th className="py-2.5 px-3 text-center">قسط</th>
                    <th className="py-2.5 px-3 text-center">دوره حقوقی</th>
                    <th className="py-2.5 px-3 text-center">نوع ثبت</th>
                    <th className="py-2.5 px-3 text-center">مبلغ مؤثر کسرشده</th>
                    <th className="py-2.5 px-3 text-right">شرح / علت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {payrollDeductionLedgerRows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 font-bold">
                        {row.employeeName} ({toPersianDigits(row.personnelCode)})
                      </td>
                      <td className="py-2.5 px-3">
                        {getFacilityTypeLabel(row.facilityType)} · {row.loanTitle}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums">
                        قسط {toPersianDigits(row.installmentNumber)}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums font-bold">
                        {getMonthName(row.month)} {toPersianDigits(row.year)}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold text-[#163B6D] dark:text-sky-300">
                        {row.mode}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums font-extrabold text-emerald-700 dark:text-emerald-400">
                        {formatToman(row.amount)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">{row.note}</td>
                    </tr>
                  ))}
                  {payrollDeductionLedgerRows.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        هنوز کسر حقوقی قطعی در این بازه ثبت نشده است.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* مودال ثبت مساعده یا وام جدید با چیدمان چندستونه فشرده و رفع کامل خطای مبالغ رُند */}
      {showCreateModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => setShowCreateModal(false)}
        >
          <form
            onSubmit={handleCreateSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3.5 shadow-2xl my-auto max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-200 dark:border-slate-800 gap-2">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                ثبت مساعده یا وام جدید
              </h3>
              <button
                type="button"
                aria-label="بستن"
                onClick={() => setShowCreateModal(false)}
                className="w-7 h-7 rounded-full bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="space-y-2.5 text-xs">
              {/* ردیف اول، سه ستون: انتخاب کارمند | نوع پرداخت (فهرست کشویی) | عنوان یا شرح پرداخت */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    انتخاب کارمند *
                  </label>
                  <select
                    required
                    value={formEmpId}
                    onChange={(e) => setFormEmpId(e.target.value)}
                    className="w-full px-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                  >
                    {availableEmployees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.fullName} ({toPersianDigits(emp.personnelCode)})
                        {emp.isActive ? '' : ' [غیرفعال]'}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    نوع پرداخت *
                  </label>
                  <select
                    value={formType}
                    onChange={(e) => {
                      const nextType = e.target.value as LoanFacilityType;
                      setFormType(nextType);
                      if (nextType === 'loan' && formTitle === 'مساعده ماهانه پرسنلی') {
                        setFormTitle('وام ضروری پرسنلی');
                      } else if (nextType === 'advance') {
                        if (formTitle === 'وام ضروری پرسنلی') {
                          setFormTitle('مساعده ماهانه پرسنلی');
                        }
                        setFormInstallmentsCount(1);
                        setCustomAmountsMap({});
                      }
                    }}
                    className="w-full px-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                  >
                    <option value="loan">وام</option>
                    <option value="advance">مساعده</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    عنوان یا شرح پرداخت *
                  </label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="مثلاً وام ضروری یا مساعده"
                    className="w-full px-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                  />
                </div>
              </div>

              {/* ردیف دوم، سه ستون: تاریخ پرداخت | مبلغ کل پرداختی | تعداد اقساط */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    تاریخ پرداخت (شمسی)
                  </label>
                  <PersianDatePicker
                    value={formPaymentDate}
                    onChange={setFormPaymentDate}
                    placeholder="1405/08/15"
                    ariaLabel="تاریخ پرداخت تسهیلات"
                    inputClassName="h-9 rounded-xl bg-slate-50 dark:bg-slate-800"
                    required
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    مبلغ کل پرداختی (تومان) *
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={formTotalAmount === 0 ? '' : String(formTotalAmount)}
                    onChange={(e) => {
                      const val = parseNumericAmountInput(e.target.value);
                      setFormTotalAmount(val);
                      setCustomAmountsMap({});
                      setFormError(null);
                    }}
                    placeholder="مثلاً 20000000"
                    className="w-full px-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-extrabold tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                    تعداد اقساط *
                  </label>
                  <SmartNumberInput
                    min={1}
                    max={120}
                    allowDecimal={false}
                    required
                    value={formInstallmentsCount}
                    onChange={(val) => {
                      setFormInstallmentsCount(Math.max(1, Math.min(120, Math.round(val) || 1)));
                      setCustomAmountsMap({});
                    }}
                    className="w-full px-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-extrabold tabular-nums"
                  />
                </div>
              </div>

              {/* ردیف سوم، پنج ستون فشرده: مبلغ هر قسط | ماه شروع | سال شروع | روز سررسید | فاصله اقساط */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 truncate">
                    مبلغ هر قسط
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={autoPerInstallment === 0 ? '' : String(autoPerInstallment)}
                    onChange={(e) => {
                      const perInst = parseNumericAmountInput(e.target.value);
                      setFormTotalAmount(perInst * Math.max(1, formInstallmentsCount));
                      setCustomAmountsMap({});
                    }}
                    className="w-full px-2.5 h-9 rounded-xl border border-blue-300 dark:border-blue-800 bg-blue-50/50 dark:bg-slate-800 font-extrabold tabular-nums text-[#163B6D] dark:text-sky-300"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 truncate">
                    ماه شروع اولین قسط *
                  </label>
                  <select
                    value={formStartMonth}
                    onChange={(e) => setFormStartMonth(Number(e.target.value))}
                    className="w-full px-2 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                  >
                    {PERSIAN_MONTHS.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 truncate">
                    سال شروع اولین قسط *
                  </label>
                  <select
                    value={formStartYear}
                    onChange={(e) => setFormStartYear(Number(e.target.value))}
                    className="w-full px-2 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold tabular-nums"
                  >
                    {selectableYears.map((y) => (
                      <option key={y} value={y}>
                        {toPersianDigits(y)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 truncate">
                    روز سررسید
                  </label>
                  <SmartNumberInput
                    min={1}
                    max={30}
                    allowDecimal={false}
                    value={formStartDay}
                    onChange={(val) =>
                      setFormStartDay(Math.max(1, Math.min(30, Math.round(val) || 1)))
                    }
                    className="w-full px-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 truncate">
                    فاصله اقساط (ماه)
                  </label>
                  <SmartNumberInput
                    min={1}
                    max={12}
                    allowDecimal={false}
                    value={formIntervalMonths}
                    onChange={(val) =>
                      setFormIntervalMonths(Math.max(1, Math.min(12, Math.round(val) || 1)))
                    }
                    className="w-full px-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  توضیحات (اختیاری)
                </label>
                <input
                  type="text"
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="توضیحات تکمیلی درباره شرایط بازپرداخت یا شماره سند پرداخت..."
                  className="w-full px-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
            </div>

            {/* پیش‌نمایش خودکار برنامه اقساط با قابلیت ویرایش دستی هر قسط */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-extrabold text-slate-800 dark:text-slate-200">
                  پیش‌نمایش برنامه اقساط ({toPersianDigits(createPreviewInstallments.length)} قسط — قابل ویرایش دستی)
                </span>
                <span className="font-extrabold tabular-nums text-[#163B6D] dark:text-sky-300">
                  جمع اقساط: {formatToman(previewInstallmentsSum)} تومان
                </span>
              </div>

              <div className="max-h-40 overflow-y-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="text-[11px] text-slate-500 border-b border-slate-200 dark:border-slate-700">
                      <th className="py-1.5 px-2 text-center">قسط</th>
                      <th className="py-1.5 px-2 text-center">سررسید شمسی</th>
                      <th className="py-1.5 px-2 text-center">دوره</th>
                      <th className="py-1.5 px-2 text-center">مبلغ قسط (تومان)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-700/70">
                    {createPreviewInstallments.map((inst, idx) => (
                      <tr key={inst.id}>
                        <td className="py-1 px-2 text-center font-bold tabular-nums">
                          {toPersianDigits(inst.installmentNumber)}
                        </td>
                        <td className="py-1 px-2 text-center tabular-nums">
                          {toPersianDigits(inst.dueDate)}
                        </td>
                        <td className="py-1 px-2 text-center text-slate-600 dark:text-slate-300">
                          {getMonthName(inst.dueMonth)} {toPersianDigits(inst.dueYear)}
                        </td>
                        <td className="py-1 px-2 text-center">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={inst.scheduledAmount}
                            onChange={(e) => {
                              const val = parseNumericAmountInput(e.target.value);
                              setCustomAmountsMap((prev) => ({ ...prev, [idx]: val }));
                            }}
                            className="w-32 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold tabular-nums text-center"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="h-9 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="submit"
                className="h-9 px-5 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-extrabold cursor-pointer"
              >
                ثبت تسهیلات و ایجاد برنامه اقساط
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
