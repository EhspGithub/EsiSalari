import type { PayrollDatabaseSnapshot as DB } from './db';
import type { AttendanceRecord, Employee } from '../types/payroll';

export type Collection = 'workshops' | 'employees' | 'contracts' | 'attendanceRecords' | 'finalizedPayslips';
type Period = Pick<AttendanceRecord, 'employeeId' | 'year' | 'month'>;
export const periodId = (p: Period) => [p.employeeId, p.year, p.month].join('-');

export function setArchived(db: DB, collection: Collection, key: string, archivedAt?: string): DB {
  return {
    ...db,
    [collection]: db[collection].map(row => {
      const id = 'actualWorkDays' in row ? periodId(row) : row.id;
      return id === key ? { ...row, archivedAt } : row;
    }),
  };
}

export function employeeDependencies(db: DB, employee: Employee) {
  const linked = (r: { employeeId?: string }) => r.employeeId === employee.id;
  return [
    (employee.currentContractId || employee.contractHistory?.length) && 'قرارداد',
    (employee.hasPayrollHistory || db.finalizedPayslips.some(linked)) && 'فیش',
    db.attendanceRecords.some(linked) && 'کارکرد',
    (db.loans.some(linked) || db.deletedLoans?.some(linked)) && 'وام یا مساعده',
    db.settlements.some(linked) && 'تسویه',
    db.salaryItemOverrides.some(linked) && 'تنظیمات حقوق',
    db.attendanceDeletionAuditLogs?.some(linked) && 'تاریخچه حذف',
    db.smsHistory?.some(linked) && 'سوابق پیامک',
    employee.archivedAt && 'آرشیو',
  ].filter(Boolean).join('، ');
}

export function protectedPeriod(db: DB, p: Period) {
  const key = periodId(p);
  const records = db.attendanceRecords.filter(a => periodId(a) === key);
  return records.length !== 1 || records.some(a => a.archivedAt || a.payslipDeletedAt || a.isSubmitted ||
    a.status === 'final' || a.payslipDraftStatus || a.revisionHistory?.length || a.loanInstallmentDeductions?.length) ||
    db.finalizedPayslips.some(fp => periodId(fp) === key || fp.id === key) ||
    db.loans.some(l => l.employeeId === p.employeeId && l.installments?.some(i =>
      i.deductionHistory?.some(d => d.payslipId === key ||
        d.periodKey === [p.year, String(p.month).padStart(2, '0')].join('-'))));
}

export function lockedPeriod(db: DB, p: Period) {
  const key = periodId(p);
  const records = db.attendanceRecords.filter(a => periodId(a) === key);
  return records.length > 1 || !!records[0]?.archivedAt || !!records[0]?.payslipDeletedAt ||
    !db.employees.some(e => e.id === p.employeeId && !e.archivedAt) ||
    db.finalizedPayslips.some(fp => (periodId(fp) === key || fp.id === key) &&
      (!records.length || fp.payslipDeletedAt || fp.archivedAt || fp.id !== key || periodId(fp) !== key));
}

export function archivedPeriods(db: DB) {
  return new Set(db.attendanceRecords.filter(a => a.archivedAt).map(periodId));
}

// A draft is derived from attendance. A finalized slip owns a frozen snapshot and payment.
// Mark only its source; never delete work, undo a payment or recalculate a historical slip.
export function setPayslipDeleted(db: DB, key: string, deletedAt?: string): DB {
  const matches = db.finalizedPayslips.filter(fp => periodId(fp) === key);
  if (matches.length > 1) return db;
  if (matches.length) {
    return { ...db, finalizedPayslips: db.finalizedPayslips.map(fp =>
      fp === matches[0] ? { ...fp, payslipDeletedAt: deletedAt } : fp) };
  }
  const records = db.attendanceRecords.filter(a => periodId(a) === key);
  if (records.length !== 1) return db;
  return { ...db, attendanceRecords: db.attendanceRecords.map(a =>
    a === records[0] ? { ...a, payslipDeletedAt: deletedAt } : a) };
}

export function loanRemovalBlock(db: DB, id: string): string {
  const matches = db.loans.filter(l => l.id === id);
  const loan = matches[0];
  if (!id || matches.length !== 1 || db.deletedLoans?.some(l => l.id === id))
    return 'شناسهٔ تسهیلات یکتا نیست یا ردیف قبلاً حذف شده است.';
  if (loan.paidInstallments || loan.totalDeductedAmount || loan.totalForgivenAmount ||
      loan.totalEarlySettledAmount || loan.earlySettlement || loan.forgivenessRecords?.length ||
      loan.remainingAmount !== loan.totalAmount || (loan.status && loan.status !== 'active') ||
      loan.history?.some(h => ['payroll_deducted','payroll_revised','early_settlement','forgiveness'].includes(h.action)) ||
      loan.installments?.some(i => i.deductionHistory?.length || i.deductedAmount || i.forgivenAmount || i.earlySettledAmount))
    return 'این تسهیلات سابقهٔ کسر، تسویه یا بخشودگی دارد و قابل حذف نیست.';
  const linked = (r: {loanId: string}) => r.loanId === id;
  if (db.finalizedPayslips.some(p => p.snapshot?.facilityDeductions?.some(linked) ||
      p.snapshot?.attendance?.loanInstallmentDeductions?.some(r => linked(r) && r.enabled)))
    return 'این تسهیلات در فیش قطعی ثبت شده است و قابل حذف نیست.';
  if (db.attendanceRecords.some(a => a.loanInstallmentDeductions?.some(r => linked(r) && r.enabled)))
    return 'قسط این تسهیلات برای کسر از حقوق انتخاب شده است. ابتدا انتخاب آن را در کارکرد بررسی کنید.';
  return '';
}

export function setLoanDeleted(db: DB, id: string, deleted: boolean): DB {
  const removed = db.deletedLoans ?? [];
  if (deleted) {
    if (loanRemovalBlock(db, id)) return db;
    return { ...db, loans: db.loans.filter(l => l.id !== id),
      deletedLoans: [...db.loans.filter(l => l.id === id), ...removed] };
  }
  const matches = removed.filter(l => l.id === id);
  if (matches.length !== 1 || db.loans.some(l => l.id === id)) return db;
  return { ...db, loans: [...matches, ...db.loans], deletedLoans: removed.filter(l => l.id !== id) };
}
