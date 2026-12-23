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
    db.loans.some(linked) && 'وام یا مساعده',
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
