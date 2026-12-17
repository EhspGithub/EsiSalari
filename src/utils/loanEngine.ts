import {
  AttendanceInstallmentDeduction,
  AttendanceRecord,
  Employee,
  EmployeeLoan,
  InstallmentDeductionLedgerEntry,
  InstallmentStatus,
  LoanEarlySettlementRecord,
  LoanFacilityStatus,
  LoanFacilityType,
  LoanForgivenessRecord,
  LoanHistoryEntry,
  LoanInstallment,
} from '../types/payroll';
import { formatToman, getMonthName, toPersianDigits } from './numberToPersianWords';
import { getJalaliMonthLength } from './jalaliCalendar';

/**
 * تبدیل سال و ماه شمسی به کلید استاندارد مرتب‌سازی‌شدنی YYYY-MM
 */
export function makePeriodKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

/**
 * تبدیل سال و ماه به عدد پیوسته ماهانه جهت مقایسه و جمع ماه‌ها
 */
export function toAbsoluteMonthIndex(year: number, month: number): number {
  return year * 12 + (month - 1);
}

/**
 * افزودن تعداد ماه دلخواه به یک سال/ماه شمسی (با عبور دقیق از اسفند به فروردین سال بعد)
 */
export function addMonthsToJalaliPeriod(
  startYear: number,
  startMonth: number,
  offsetMonths: number
): { year: number; month: number } {
  const total = toAbsoluteMonthIndex(startYear, startMonth) + offsetMonths;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  return { year, month };
}

/**
 * تولید رشته تاریخ شمسی استاندارد YYYY/MM/DD
 */
export function formatJalaliDateString(year: number, month: number, day: number = 1): string {
  const maxDay = getJalaliMonthLength(year, month);
  const clampedDay = Math.max(1, Math.min(maxDay, day));
  return `${year}/${String(month).padStart(2, '0')}/${String(clampedDay).padStart(2, '0')}`;
}

export function getFacilityTypeLabel(type?: LoanFacilityType): string {
  return type === 'advance' ? 'مساعده' : 'وام';
}

export function getInstallmentStatusLabel(status: InstallmentStatus): string {
  switch (status) {
    case 'settled':
      return 'تسویه‌شده';
    case 'partial':
      return 'پرداخت جزئی';
    case 'pending_deduction':
      return 'در انتظار کسر از حقوق';
    case 'overdue':
      return 'معوق';
    case 'unpaid':
    default:
      return 'پرداخت‌نشده';
  }
}

export function getLoanFacilityStatusLabel(status?: LoanFacilityStatus): string {
  switch (status) {
    case 'settled':
      return 'تسویه‌شده';
    case 'early_settled':
      return 'تسویه زودتر از موعد';
    case 'forgiven':
      return 'بخشوده‌شده / مختومه';
    case 'active':
    default:
      return 'فعال';
  }
}

/**
 * استخراج مبلغ مؤثر کسرشده یک قسط در یک دوره مشخص از روی دفتر کل (Ledger)
 * هر دوره تنها آخرین رکورد معتبر (final / revision / reversal) را به‌عنوان مبلغ مؤثر دارد
 * تا از کسر مضاعف هنگام ویرایش فیش به صورت قطعی جلوگیری شود.
 */
export function getEffectivePeriodDeductionForInstallment(
  installment: LoanInstallment,
  periodKey: string
): number {
  const entries = (installment.deductionHistory || []).filter((e) => e.periodKey === periodKey);
  if (entries.length === 0) return 0;
  return Math.max(0, entries[entries.length - 1].amount);
}

/**
 * محاسبه جمع کل مبلغ کسرشده یک قسط در تمام دوره‌های حقوقی (جمع آخرین مبلغ مؤثر هر دوره یکتا)
 */
export function getTotalEffectiveDeductedForInstallment(installment: LoanInstallment): number {
  const perPeriod = new Map<string, number>();
  for (const entry of installment.deductionHistory || []) {
    perPeriod.set(entry.periodKey, Math.max(0, entry.amount));
  }
  let sum = 0;
  for (const val of perPeriod.values()) {
    sum += val;
  }
  return Math.round(sum);
}

/**
 * محاسبه مانده قابل کسر یک قسط برای یک دوره مشخص (بدون احتساب مبلغ قبلاً ثبت‌شده همین دوره،
 * تا در حالت ویرایش کنترل‌شده همان دوره امکان تغییر مبلغ از ۳ میلیون به ۴ میلیون یا صفر وجود داشته باشد)
 */
export function getAvailableBalanceForPeriod(
  installment: LoanInstallment,
  year: number,
  month: number
): number {
  const targetPeriodKey = makePeriodKey(year, month);
  const perPeriod = new Map<string, number>();
  for (const entry of installment.deductionHistory || []) {
    perPeriod.set(entry.periodKey, Math.max(0, entry.amount));
  }
  let deductedInOtherPeriods = 0;
  for (const [pk, val] of perPeriod.entries()) {
    if (pk !== targetPeriodKey) {
      deductedInOtherPeriods += val;
    }
  }
  const settledOther =
    deductedInOtherPeriods +
    Math.max(0, installment.forgivenAmount || 0) +
    Math.max(0, installment.earlySettledAmount || 0);

  return Math.max(0, Math.round(installment.scheduledAmount - settledOther));
}

/**
 * تولید خودکار برنامه اقساط با تقسیم دقیق مبلغ کل بر تعداد اقساط (جمع اقساط همیشه دقیقاً برابر مبلغ کل)
 */
export function generateInstallmentSchedule(params: {
  loanId: string;
  totalAmount: number;
  installmentsCount: number;
  startYear: number;
  startMonth: number;
  startDay?: number;
  intervalMonths?: number;
  customAmounts?: number[];
}): LoanInstallment[] {
  const count = Math.max(1, Math.floor(params.installmentsCount || 1));
  const total = Math.max(0, Math.round(params.totalAmount || 0));
  const interval = Math.max(1, Math.floor(params.intervalMonths || 1));
  const day = params.startDay ?? 1;

  const baseInstallment = Math.floor(total / count);
  const remainder = total - baseInstallment * count;

  const items: LoanInstallment[] = [];
  for (let i = 0; i < count; i++) {
    const { year, month } = addMonthsToJalaliPeriod(
      params.startYear,
      params.startMonth,
      i * interval
    );
    const defaultAmt = i === count - 1 ? baseInstallment + remainder : baseInstallment;
    const customAmt =
      params.customAmounts && params.customAmounts[i] !== undefined
        ? Math.max(0, Math.round(params.customAmounts[i]))
        : defaultAmt;

    items.push({
      id: `${params.loanId}-inst-${i + 1}`,
      installmentNumber: i + 1,
      dueYear: year,
      dueMonth: month,
      dueDate: formatJalaliDateString(year, month, day),
      scheduledAmount: customAmt,
      deductedAmount: 0,
      forgivenAmount: 0,
      earlySettledAmount: 0,
      remainingAmount: customAmt,
      status: customAmt === 0 ? 'settled' : 'unpaid',
      isManuallyAdjusted:
        params.customAmounts !== undefined && customAmt !== defaultAmt,
      deductionHistory: [],
    });
  }
  return items;
}

/**
 * محاسبه مجدد وضعیت و مانده تمام اقساط و جمع‌های کل یک تسهیلات
 */
export function recomputeLoanMetrics(
  loan: EmployeeLoan,
  referencePeriod?: { year: number; month: number },
  pendingInstallmentIds?: Set<string>
): EmployeeLoan {
  const refIdx = referencePeriod
    ? toAbsoluteMonthIndex(referencePeriod.year, referencePeriod.month)
    : null;

  const installments: LoanInstallment[] = (loan.installments || []).map((inst) => {
    const hasLedger = Array.isArray(inst.deductionHistory) && inst.deductionHistory.length > 0;
    const deductedAmount = hasLedger
      ? getTotalEffectiveDeductedForInstallment(inst)
      : Math.max(0, Math.round(inst.deductedAmount || 0));
    const forgivenAmount = Math.max(0, Math.round(inst.forgivenAmount || 0));
    const earlySettledAmount = Math.max(0, Math.round(inst.earlySettledAmount || 0));
    const covered = deductedAmount + forgivenAmount + earlySettledAmount;
    const remainingAmount = Math.max(0, Math.round(inst.scheduledAmount - covered));

    const dueIdx = toAbsoluteMonthIndex(inst.dueYear, inst.dueMonth);
    let status: InstallmentStatus;
    if (remainingAmount === 0) {
      status = 'settled';
    } else if (pendingInstallmentIds?.has(inst.id)) {
      status = 'pending_deduction';
    } else if (deductedAmount > 0 || forgivenAmount > 0 || earlySettledAmount > 0) {
      status = 'partial';
    } else if (refIdx !== null && dueIdx < refIdx) {
      status = 'overdue';
    } else if (refIdx !== null && dueIdx === refIdx) {
      status = 'pending_deduction';
    } else {
      status = 'unpaid';
    }

    return {
      ...inst,
      deductedAmount,
      forgivenAmount,
      earlySettledAmount,
      remainingAmount,
      status,
      deductionHistory: inst.deductionHistory || [],
    };
  });

  const totalScheduled = installments.reduce((s, i) => s + i.scheduledAmount, 0);
  const totalDeductedAmount = installments.reduce((s, i) => s + i.deductedAmount, 0);
  const totalForgivenAmount = installments.reduce((s, i) => s + i.forgivenAmount, 0);
  const totalEarlySettledAmount = installments.reduce((s, i) => s + i.earlySettledAmount, 0);
  const remainingAmount = installments.reduce((s, i) => s + i.remainingAmount, 0);
  const paidInstallments = installments.filter((i) => i.remainingAmount === 0).length;

  let status: LoanFacilityStatus = 'active';
  if (remainingAmount === 0) {
    if (loan.earlySettlement) {
      status = 'early_settled';
    } else if (totalForgivenAmount > 0 && totalDeductedAmount === 0 && totalEarlySettledAmount === 0) {
      status = 'forgiven';
    } else {
      status = 'settled';
    }
  }

  return {
    ...loan,
    type: loan.type || 'loan',
    intervalMonths: loan.intervalMonths || 1,
    totalAmount: installments.length > 0 ? totalScheduled : loan.totalAmount,
    installmentsCount: installments.length > 0 ? installments.length : loan.installmentsCount,
    monthlyInstallment:
      installments.length > 0
        ? installments[0].scheduledAmount
        : loan.monthlyInstallment,
    paidInstallments,
    totalDeductedAmount,
    totalForgivenAmount,
    totalEarlySettledAmount,
    remainingAmount,
    status,
    isActive: remainingAmount > 0,
    installments,
    forgivenessRecords: loan.forgivenessRecords || [],
    history: loan.history || [],
  };
}

/**
 * تبدیل ایمن رکوردهای قدیمی EmployeeLoan (نسخه v1.4.0 و قبل) به ساختار کامل اقساطی v1.5.0
 */
export function normalizeLegacyLoanRecord(
  loan: EmployeeLoan,
  employees: Employee[] = []
): EmployeeLoan {
  const emp = employees.find((e) => e.id === loan.employeeId);
  const employeeNameSnapshot = loan.employeeNameSnapshot || emp?.fullName || 'کارمند ثبت‌شده';
  const employeePersonnelCodeSnapshot =
    loan.employeePersonnelCodeSnapshot || emp?.personnelCode || '—';

  if (Array.isArray(loan.installments) && loan.installments.length > 0) {
    return recomputeLoanMetrics({
      ...loan,
      employeeNameSnapshot,
      employeePersonnelCodeSnapshot,
      type: loan.type || 'loan',
      intervalMonths: loan.intervalMonths || 1,
      paymentDate:
        loan.paymentDate || formatJalaliDateString(loan.startYear, loan.startMonth, 1),
      firstInstallmentDate:
        loan.firstInstallmentDate || formatJalaliDateString(loan.startYear, loan.startMonth, 1),
      description: loan.description || '',
      forgivenessRecords: loan.forgivenessRecords || [],
      history: loan.history || [],
    });
  }

  // ساخت برنامه اقساط برای رکوردهای قدیمی با حفظ اقساط پرداخت‌شده قبلی
  const generated = generateInstallmentSchedule({
    loanId: loan.id,
    totalAmount: loan.totalAmount,
    installmentsCount: Math.max(1, loan.installmentsCount || 1),
    startYear: loan.startYear || 1404,
    startMonth: loan.startMonth || 1,
    intervalMonths: loan.intervalMonths || 1,
  });

  let alreadyPaidBudget = Math.max(0, loan.totalAmount - loan.remainingAmount);
  const hydratedInstallments = generated.map((inst) => {
    if (alreadyPaidBudget <= 0) return inst;
    const paidForThis = Math.min(inst.scheduledAmount, alreadyPaidBudget);
    alreadyPaidBudget -= paidForThis;
    const pk = makePeriodKey(inst.dueYear, inst.dueMonth);
    const ledgerEntry: InstallmentDeductionLedgerEntry = {
      id: `led-mig-${inst.id}`,
      periodKey: pk,
      year: inst.dueYear,
      month: inst.dueMonth,
      payslipId: `${loan.employeeId}-${inst.dueYear}-${inst.dueMonth}`,
      previousAmount: 0,
      amount: paidForThis,
      delta: paidForThis,
      mode: 'final',
      recordedAt: loan.createdAt || new Date().toISOString(),
      recordedBy: 'مهاجرت خودکار پایگاه داده',
      note: 'انتقال سوابق پرداخت اقساط قبلی از نسخه پیشین',
    };
    return {
      ...inst,
      deductedAmount: paidForThis,
      remainingAmount: Math.max(0, inst.scheduledAmount - paidForThis),
      status: (paidForThis >= inst.scheduledAmount ? 'settled' : 'partial') as InstallmentStatus,
      deductionHistory: [ledgerEntry],
    };
  });

  const nowIso = new Date().toISOString();
  return recomputeLoanMetrics({
    ...loan,
    employeeNameSnapshot,
    employeePersonnelCodeSnapshot,
    type: loan.type || 'loan',
    intervalMonths: loan.intervalMonths || 1,
    paymentDate: loan.paymentDate || formatJalaliDateString(loan.startYear, loan.startMonth, 1),
    firstInstallmentDate:
      loan.firstInstallmentDate || formatJalaliDateString(loan.startYear, loan.startMonth, 1),
    description: loan.description || '',
    installments: hydratedInstallments,
    forgivenessRecords: loan.forgivenessRecords || [],
    earlySettlement: loan.earlySettlement ?? null,
    history:
      loan.history && loan.history.length > 0
        ? loan.history
        : [
            {
              id: `lhist-mig-${loan.id}`,
              timestamp: nowIso,
              actor: 'سیستم',
              action: 'created',
              summary: `تسهیلات «${loan.title}» با مبلغ ${formatToman(loan.totalAmount)} تومان و ${toPersianDigits(loan.installmentsCount)} قسط ثبت و همگام‌سازی شد.`,
            },
          ],
    createdAt: loan.createdAt || nowIso,
    updatedAt: loan.updatedAt || nowIso,
  });
}

/**
 * ایجاد یک تسهیلات جدید (وام یا مساعده) با برنامه اقساط خودکار یا اقساط دستی
 */
export function createLoanFacility(params: {
  id?: string;
  employee: Pick<Employee, 'id' | 'fullName' | 'personnelCode'>;
  type: LoanFacilityType;
  title: string;
  totalAmount: number;
  paymentDate: string;
  installmentsCount: number;
  startYear: number;
  startMonth: number;
  startDay?: number;
  intervalMonths?: number;
  customInstallmentAmounts?: number[];
  description?: string;
  actor?: string;
  isSeedData?: boolean;
}): EmployeeLoan {
  const nowIso = new Date().toISOString();
  const id = params.id || `loan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const installments = generateInstallmentSchedule({
    loanId: id,
    totalAmount: params.totalAmount,
    installmentsCount: params.installmentsCount,
    startYear: params.startYear,
    startMonth: params.startMonth,
    startDay: params.startDay ?? 1,
    intervalMonths: params.intervalMonths ?? 1,
    customAmounts: params.customInstallmentAmounts,
  });

  const totalScheduled = installments.reduce((s, i) => s + i.scheduledAmount, 0);
  const firstDate = formatJalaliDateString(
    params.startYear,
    params.startMonth,
    params.startDay ?? 1
  );

  const initialLoan: EmployeeLoan = {
    id,
    employeeId: params.employee.id,
    employeeNameSnapshot: params.employee.fullName,
    employeePersonnelCodeSnapshot: params.employee.personnelCode,
    type: params.type,
    title: params.title.trim(),
    totalAmount: totalScheduled,
    paymentDate: params.paymentDate || firstDate,
    installmentsCount: installments.length,
    monthlyInstallment: installments[0]?.scheduledAmount || 0,
    intervalMonths: params.intervalMonths ?? 1,
    paidInstallments: 0,
    remainingAmount: totalScheduled,
    totalDeductedAmount: 0,
    totalForgivenAmount: 0,
    totalEarlySettledAmount: 0,
    startYear: params.startYear,
    startMonth: params.startMonth,
    firstInstallmentDate: firstDate,
    description: params.description?.trim() || '',
    status: 'active',
    installments,
    forgivenessRecords: [],
    earlySettlement: null,
    history: [
      {
        id: `lhist-${Date.now()}`,
        timestamp: nowIso,
        actor: params.actor || 'مدیر سیستم',
        action: 'created',
        summary: `ثبت ${getFacilityTypeLabel(params.type)} «${params.title.trim()}» به مبلغ ${formatToman(totalScheduled)} تومان در ${toPersianDigits(installments.length)} قسط (شروع ${getMonthName(params.startMonth)} ${toPersianDigits(params.startYear)})`,
      },
    ],
    createdAt: nowIso,
    updatedAt: nowIso,
    isActive: true,
    isSeedData: params.isSeedData ?? false,
  };

  return recomputeLoanMetrics(initialLoan);
}

/**
 * ویرایش دستی مبلغ یک قسط با ثبت تاریخچه و حفظ مبالغ قبلاً کسرشده
 */
export function updateInstallmentAmount(
  loan: EmployeeLoan,
  installmentId: string,
  newScheduledAmount: number,
  reason: string,
  actor: string = 'مدیر سیستم'
): EmployeeLoan {
  const nowIso = new Date().toISOString();
  const target = (loan.installments || []).find((i) => i.id === installmentId);
  if (!target) return loan;

  const alreadyCovered =
    (target.deductedAmount || 0) +
    (target.forgivenAmount || 0) +
    (target.earlySettledAmount || 0);
  const safeNewAmount = Math.max(alreadyCovered, Math.round(newScheduledAmount));
  if (safeNewAmount === target.scheduledAmount) return loan;

  const updatedInstallments = (loan.installments || []).map((inst) =>
    inst.id === installmentId
      ? { ...inst, scheduledAmount: safeNewAmount, isManuallyAdjusted: true }
      : inst
  );

  const histEntry: LoanHistoryEntry = {
    id: `lhist-adj-${Date.now()}`,
    timestamp: nowIso,
    actor,
    action: 'installment_adjusted',
    summary: `تغییر دستی مبلغ قسط شماره ${toPersianDigits(target.installmentNumber)} از ${formatToman(target.scheduledAmount)} به ${formatToman(safeNewAmount)} تومان`,
    amountDelta: safeNewAmount - target.scheduledAmount,
    reason: reason.trim() || 'اصلاح دستی مبلغ قسط',
  };

  return recomputeLoanMetrics({
    ...loan,
    installments: updatedInstallments,
    history: [histEntry, ...(loan.history || [])],
    updatedAt: nowIso,
  });
}

/**
 * ثبت تسویه زودتر از موعد و بستن تمام اقساط باقی‌مانده
 */
export function applyEarlySettlementToLoan(
  loan: EmployeeLoan,
  params: { date: string; reason: string; actor?: string }
): EmployeeLoan {
  const normalized = recomputeLoanMetrics(loan);
  if (normalized.remainingAmount <= 0) return normalized;

  const nowIso = new Date().toISOString();
  const actor = params.actor || 'مدیر سیستم';
  const settledTotal = normalized.remainingAmount;

  const updatedInstallments = (normalized.installments || []).map((inst) => {
    if (inst.remainingAmount <= 0) return inst;
    return {
      ...inst,
      earlySettledAmount: (inst.earlySettledAmount || 0) + inst.remainingAmount,
      remainingAmount: 0,
      status: 'settled' as InstallmentStatus,
    };
  });

  const earlyRecord: LoanEarlySettlementRecord = {
    date: params.date,
    amount: settledTotal,
    reason: params.reason.trim() || 'تسویه نقدی زودتر از موعد',
    recordedBy: actor,
    recordedAt: nowIso,
  };

  const histEntry: LoanHistoryEntry = {
    id: `lhist-early-${Date.now()}`,
    timestamp: nowIso,
    actor,
    action: 'early_settlement',
    summary: `تسویه زودتر از موعد و بستن اقساط باقی‌مانده به مبلغ ${formatToman(settledTotal)} تومان در تاریخ ${toPersianDigits(params.date)}`,
    amountDelta: -settledTotal,
    reason: earlyRecord.reason,
  };

  return recomputeLoanMetrics({
    ...normalized,
    installments: updatedInstallments,
    earlySettlement: earlyRecord,
    history: [histEntry, ...(normalized.history || [])],
    updatedAt: nowIso,
  });
}

/**
 * ثبت بخشودگی بخشی از بدهی و اعمال ترتیبی آن روی اقساط باز همراه با ثبت علت و تاریخچه
 */
export function applyForgivenessToLoan(
  loan: EmployeeLoan,
  params: { date: string; amount: number; reason: string; actor?: string }
): EmployeeLoan {
  const normalized = recomputeLoanMetrics(loan);
  const safeAmount = Math.min(normalized.remainingAmount, Math.max(0, Math.round(params.amount)));
  if (safeAmount <= 0) return normalized;

  const nowIso = new Date().toISOString();
  const actor = params.actor || 'مدیر سیستم';
  let budget = safeAmount;

  // اعمال بخشودگی از آخرین یا اولین اقساط باز — اعمال ترتیبی روی اقساط باز
  const updatedInstallments = (normalized.installments || []).map((inst) => {
    if (budget <= 0 || inst.remainingAmount <= 0) return inst;
    const forgiveHere = Math.min(inst.remainingAmount, budget);
    budget -= forgiveHere;
    return {
      ...inst,
      forgivenAmount: (inst.forgivenAmount || 0) + forgiveHere,
    };
  });

  const forgRecord: LoanForgivenessRecord = {
    id: `forg-${Date.now()}`,
    date: params.date,
    amount: safeAmount,
    reason: params.reason.trim() || 'بخشودگی کارفرما',
    recordedBy: actor,
    recordedAt: nowIso,
  };

  const histEntry: LoanHistoryEntry = {
    id: `lhist-forg-${Date.now()}`,
    timestamp: nowIso,
    actor,
    action: 'forgiveness',
    summary: `ثبت بخشودگی بخشی از بدهی به مبلغ ${formatToman(safeAmount)} تومان — علت: ${forgRecord.reason}`,
    amountDelta: -safeAmount,
    reason: forgRecord.reason,
  };

  return recomputeLoanMetrics({
    ...normalized,
    installments: updatedInstallments,
    forgivenessRecords: [forgRecord, ...(normalized.forgivenessRecords || [])],
    history: [histEntry, ...(normalized.history || [])],
    updatedAt: nowIso,
  });
}

export interface EligibleInstallmentCandidate {
  loan: EmployeeLoan;
  installment: LoanInstallment;
  availableBalanceForPeriod: number;
  alreadyDeductedInThisPeriod: number;
  isOverdueFromPreviousMonth: boolean;
}

/**
 * استخراج کلیه اقساط سررسیدشده یا معوق قابل کسر برای یک کارمند در سال و ماه انتخابی
 * شامل اقساطی که سررسید آن‌ها تا پایان ماه انتخابی بوده و هنوز مانده قابل کسر دارند
 * (شامل مانده پرداخت‌نشده قسط‌های ماه‌های قبل مثل ۱ میلیون باقی‌مانده از قسط ۴ میلیونی).
 */
export function getEligibleInstallmentsForPeriod(
  loans: EmployeeLoan[],
  employeeId: string,
  year: number,
  month: number
): EligibleInstallmentCandidate[] {
  const targetIdx = toAbsoluteMonthIndex(year, month);
  const targetPeriodKey = makePeriodKey(year, month);
  const candidates: EligibleInstallmentCandidate[] = [];

  for (const rawLoan of loans) {
    if (rawLoan.employeeId !== employeeId) continue;
    const loan = recomputeLoanMetrics(rawLoan, { year, month });
    for (const inst of loan.installments || []) {
      const dueIdx = toAbsoluteMonthIndex(inst.dueYear, inst.dueMonth);
      if (dueIdx > targetIdx) continue;

      const availableBalanceForPeriod = getAvailableBalanceForPeriod(inst, year, month);
      const alreadyDeductedInThisPeriod = getEffectivePeriodDeductionForInstallment(
        inst,
        targetPeriodKey
      );

      // اگر قسط در دوره‌های دیگر یا از طریق تسویه/بخشودگی تماماً بسته شده باشد، قابل کسر نیست
      if (availableBalanceForPeriod <= 0 && alreadyDeductedInThisPeriod <= 0) continue;

      candidates.push({
        loan,
        installment: inst,
        availableBalanceForPeriod,
        alreadyDeductedInThisPeriod,
        isOverdueFromPreviousMonth: dueIdx < targetIdx,
      });
    }
  }

  return candidates.sort((a, b) => {
    const idxDiff =
      toAbsoluteMonthIndex(a.installment.dueYear, a.installment.dueMonth) -
      toAbsoluteMonthIndex(b.installment.dueYear, b.installment.dueMonth);
    if (idxDiff !== 0) return idxDiff;
    return a.installment.installmentNumber - b.installment.installmentNumber;
  });
}

/**
 * همگام‌سازی لیست انتخاب‌های کسر قسط در فرم کارکرد با اقساط واجد شرایط دوره فعلی
 */
export function buildAttendanceInstallmentSelections(params: {
  loans: EmployeeLoan[];
  employeeId: string;
  year: number;
  month: number;
  existingSelections?: AttendanceInstallmentDeduction[];
}): AttendanceInstallmentDeduction[] {
  const candidates = getEligibleInstallmentsForPeriod(
    params.loans,
    params.employeeId,
    params.year,
    params.month
  );

  return candidates.map((c) => {
    const existing = (params.existingSelections || []).find(
      (s) => s.loanId === c.loan.id && s.installmentId === c.installment.id
    );

    const maxAllowed = c.availableBalanceForPeriod;

    if (existing) {
      const clampedAmt = Math.min(maxAllowed, Math.max(0, Math.round(existing.deductionAmount)));
      return {
        loanId: c.loan.id,
        installmentId: c.installment.id,
        installmentNumber: c.installment.installmentNumber,
        facilityType: c.loan.type || 'loan',
        loanTitle: c.loan.title,
        dueDate: c.installment.dueDate,
        scheduledAmount: c.installment.scheduledAmount,
        availableBalanceBeforeDeduction: maxAllowed,
        enabled: existing.enabled && maxAllowed > 0,
        deductionAmount: existing.enabled
          ? clampedAmt
          : Math.min(maxAllowed, existing.deductionAmount > 0 ? clampedAmt : maxAllowed),
      };
    }

    // اگر قبلاً در همین دوره کسر قطعی ثبت شده باشد، مقدار قطعی همان دوره بارگذاری می‌شود
    if (c.alreadyDeductedInThisPeriod > 0) {
      return {
        loanId: c.loan.id,
        installmentId: c.installment.id,
        installmentNumber: c.installment.installmentNumber,
        facilityType: c.loan.type || 'loan',
        loanTitle: c.loan.title,
        dueDate: c.installment.dueDate,
        scheduledAmount: c.installment.scheduledAmount,
        availableBalanceBeforeDeduction: maxAllowed,
        enabled: true,
        deductionAmount: Math.min(maxAllowed, c.alreadyDeductedInThisPeriod),
      };
    }

    // حالت اولیه دوره جدید: پیش‌فرض غیرفعال تا کارفرما با تیک تأیید کند، و مبلغ آماده برابر کل مانده قسط
    return {
      loanId: c.loan.id,
      installmentId: c.installment.id,
      installmentNumber: c.installment.installmentNumber,
      facilityType: c.loan.type || 'loan',
      loanTitle: c.loan.title,
      dueDate: c.installment.dueDate,
      scheduledAmount: c.installment.scheduledAmount,
      availableBalanceBeforeDeduction: maxAllowed,
      enabled: false,
      deductionAmount: maxAllowed,
    };
  });
}

/**
 * اعمال قطعی و ضد-کسر-تکراری (Idempotent) کسورات اقساط هنگام ثبت نهایی یا اصلاح فیش حقوقی.
 * - هنگام ثبت نهایی اول: مبلغ تأییدشده برای دوره YYYY-MM در دفتر کل قسط ثبت و مانده به‌روز می‌شود.
 * - در صورت فراخوانی مجدد با همان مبلغ: هیچ کسر تکراری انجام نمی‌شود (delta === 0).
 * - در صورت ویرایش کنترل‌شده فیش نهایی و تغییر مبلغ (یا برداشتن تیک): سابقه قبلی حفظ شده و رکورد اصلاحی
 *   با مقدار جدید ثبت می‌شود تا مانده بدهی همیشه ۱۰۰٪ دقیق باشد.
 */
export function applyPayrollFinalizationToLoans(
  loans: EmployeeLoan[],
  params: {
    employeeId: string;
    year: number;
    month: number;
    payslipId: string;
    approvedDeductions: Array<{
      loanId: string;
      installmentId: string;
      amount: number;
    }>;
    isRevision?: boolean;
    revisionReason?: string;
    actor?: string;
  }
): EmployeeLoan[] {
  const periodKey = makePeriodKey(params.year, params.month);
  const nowIso = new Date().toISOString();
  const actor = params.actor || 'مدیر سیستم';

  const approvedMap = new Map<string, number>();
  for (const item of params.approvedDeductions || []) {
    const key = `${item.loanId}::${item.installmentId}`;
    const prev = approvedMap.get(key) || 0;
    approvedMap.set(key, prev + Math.max(0, Math.round(item.amount)));
  }

  return loans.map((rawLoan) => {
    if (rawLoan.employeeId !== params.employeeId) return rawLoan;

    const normalized = recomputeLoanMetrics(rawLoan, { year: params.year, month: params.month });
    let loanChanged = false;
    const newHistoryEntries: LoanHistoryEntry[] = [];

    const nextInstallments = (normalized.installments || []).map((inst) => {
      const key = `${normalized.id}::${inst.id}`;
      const previousForPeriod = getEffectivePeriodDeductionForInstallment(inst, periodKey);
      const maxAllowed = getAvailableBalanceForPeriod(inst, params.year, params.month);
      const requestedAmount = approvedMap.has(key)
        ? Math.min(maxAllowed, Math.max(0, approvedMap.get(key) || 0))
        : 0;

      // اگر هیچ تغییری نسبت به مقدار قبلی همین دوره رخ نداده، کسر تکراری انجام نده!
      if (requestedAmount === previousForPeriod) {
        return inst;
      }

      loanChanged = true;
      const delta = requestedAmount - previousForPeriod;
      const mode: InstallmentDeductionLedgerEntry['mode'] =
        previousForPeriod === 0
          ? 'final'
          : requestedAmount === 0
          ? 'reversal'
          : 'revision';

      const ledgerEntry: InstallmentDeductionLedgerEntry = {
        id: `led-${periodKey}-${inst.installmentNumber}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        periodKey,
        year: params.year,
        month: params.month,
        payslipId: params.payslipId,
        previousAmount: previousForPeriod,
        amount: requestedAmount,
        delta,
        mode,
        recordedAt: nowIso,
        recordedBy: actor,
        note:
          params.revisionReason?.trim() ||
          (mode === 'final'
            ? `کسر از فیش نهایی ${getMonthName(params.month)} ${toPersianDigits(params.year)}`
            : mode === 'reversal'
            ? `برگشت کسر قسط در اصلاح فیش ${getMonthName(params.month)} ${toPersianDigits(params.year)}`
            : `اصلاح مبلغ کسر قسط در فیش ${getMonthName(params.month)} ${toPersianDigits(params.year)}`),
      };

      newHistoryEntries.push({
        id: `lhist-pay-${periodKey}-${inst.installmentNumber}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        timestamp: nowIso,
        actor,
        action: mode === 'final' ? 'payroll_deducted' : 'payroll_revised',
        summary:
          mode === 'final'
            ? `کسر قسط شماره ${toPersianDigits(inst.installmentNumber)} به مبلغ ${formatToman(requestedAmount)} تومان از حقوق ${getMonthName(params.month)} ${toPersianDigits(params.year)}`
            : `اصلاح کسر قسط شماره ${toPersianDigits(inst.installmentNumber)} در حقوق ${getMonthName(params.month)} ${toPersianDigits(params.year)} از ${formatToman(previousForPeriod)} به ${formatToman(requestedAmount)} تومان`,
        amountDelta: -delta,
        reason: ledgerEntry.note,
      });

      return {
        ...inst,
        deductionHistory: [...(inst.deductionHistory || []), ledgerEntry],
      };
    });

    if (!loanChanged) return rawLoan;

    return recomputeLoanMetrics(
      {
        ...normalized,
        installments: nextInstallments,
        history: [...newHistoryEntries, ...(normalized.history || [])],
        updatedAt: nowIso,
      },
      { year: params.year, month: params.month }
    );
  });
}

/**
 * استخراج شناسه اقساطی که در کارکردهای ثبت موقت (draft) برای کسر انتخاب شده‌اند
 * تا وضعیت «در انتظار کسر از حقوق» به درستی در جدول اقساط نمایش داده شود.
 */
export function collectPendingDraftInstallmentIds(
  attendanceRecords: AttendanceRecord[]
): Set<string> {
  const ids = new Set<string>();
  for (const att of attendanceRecords) {
    if (att.status === 'final' || att.isSubmitted) continue;
    for (const sel of att.loanInstallmentDeductions || []) {
      if (sel.enabled && sel.deductionAmount > 0) {
        ids.add(sel.installmentId);
      }
    }
  }
  return ids;
}

/**
 * برگشت امن و کامل کسورات اقساط وام/مساعده مرتبط با یک کارکرد و فیش نهایی‌شده هنگام حذف کارکرد.
 * صرفاً کسر ثبت‌شده مربوط به دوره (employeeId, year, month) را به صفر برمی‌گرداند و سایر دوره‌ها،
 * تسویه‌های دستی یا بخشودگی‌ها را بدون هیچ تغییری حفظ می‌کند.
 */
export function reversePayrollFinalizationFromLoans(
  loans: EmployeeLoan[],
  params: {
    employeeId: string;
    year: number;
    month: number;
    payslipId?: string;
    reason?: string;
    actor?: string;
  }
): { updatedLoans: EmployeeLoan[]; totalReversedAmount: number } {
  const periodKey = makePeriodKey(params.year, params.month);
  const payslipId = params.payslipId || `${params.employeeId}-${params.year}-${params.month}`;
  let totalReversedAmount = 0;

  for (const rawLoan of loans) {
    if (rawLoan.employeeId !== params.employeeId) continue;
    for (const inst of rawLoan.installments || []) {
      const eff = getEffectivePeriodDeductionForInstallment(inst, periodKey);
      if (eff > 0) {
        totalReversedAmount += eff;
      }
    }
  }

  if (totalReversedAmount <= 0) {
    return { updatedLoans: loans, totalReversedAmount: 0 };
  }

  const updatedLoans = applyPayrollFinalizationToLoans(loans, {
    employeeId: params.employeeId,
    year: params.year,
    month: params.month,
    payslipId,
    approvedDeductions: [],
    isRevision: true,
    revisionReason:
      params.reason?.trim() ||
      `برگشت خودکار کسر قسط به دلیل حذف کارکرد ${getMonthName(params.month)} ${toPersianDigits(params.year)}`,
    actor: params.actor || 'مدیر سیستم',
  });

  return { updatedLoans, totalReversedAmount };
}

