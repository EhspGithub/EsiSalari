import type { AnnualLaw, AttendanceRecord, InsuranceCompletion } from '../types/payroll';
import { getJalaliMonthLength } from './jalaliCalendar';

export function calculateInsuranceCompletion(
  attendance: AttendanceRecord, assignmentId: string, equivalentDays: number,
  insurableSalary: number, law: AnnualLaw
): InsuranceCompletion {
  const { year, month, employeeId, insuranceCompletion: input } = attendance;
  const days = getJalaliMonthLength(year, month);
  const bounded = (n: number, max: number) =>
    Number.isFinite(n) ? Math.min(max, Math.max(0, Math.trunc(n))) : 0;
  // Avoid dropping a whole day for floating point values like 22.999999999999996.
  const ordinaryDays = bounded(input?.ordinaryDays ?? (equivalentDays + Number.EPSILON * days), days);
  const remainingDays = days - ordinaryDays;
  const extraDays = bounded(input?.extraDays ?? remainingDays, remainingDays);
  const rates = [law.workerInsuranceRate, law.employerInsuranceRate, law.unemploymentInsuranceRate];
  const totalRate = rates.every(r => Number.isFinite(r) && r >= 0)
    ? rates.reduce((sum, rate) => sum + rate, 0) : 0;
  const dailyBase = ordinaryDays > 0 && insurableSalary > 0 ? insurableSalary / ordinaryDays : 0;
  const extraBase = dailyBase * extraDays;
  const cost = Math.round(extraBase * totalRate / 100);
  const authority = input?.authority?.trim();
  // An approval only applies to this person's contract, month, evidence and calculation.
  const approvalBasis = JSON.stringify([employeeId, assignmentId, year, month, ordinaryDays,
    extraDays, insurableSalary, rates, cost, authority]);
  const validDays = (input?.ordinaryDays === undefined || input.ordinaryDays === ordinaryDays)
    && (input?.extraDays === undefined || input.extraDays === extraDays);
  // Older approvals included the document reference in their calculation basis.
  const authorized = input?.approval?.permissionVerified === true || !!authority;
  const approved = authorized && validDays && input?.approval?.confirmedAt &&
    input.approval.basis === approvalBasis && Number.isSafeInteger(cost) && cost > 0;
  return { ordinaryDays, remainingDays, extraDays, dailyBase, extraBase, totalRate, cost,
    approvalBasis, deduction: approved ? cost : 0 };
}
