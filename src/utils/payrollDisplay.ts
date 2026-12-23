import type { CalculatedPayrollResult } from '../types/payroll';
import { computePayrollCoefficients } from './payrollEngine';
import { getJalaliMonthLength } from './jalaliCalendar';
import { toPersianDigits } from './numberToPersianWords';

export const insuranceDaysTitle = 'تعداد روز کارکرد کامل معادل کارکرد بیمه‌ای';

export function insuranceDaysText(payroll: CalculatedPayrollResult) {
  const { attendance, equivalentInsuranceDays } = payroll;
  const value = equivalentInsuranceDays ?? getJalaliMonthLength(attendance.year, attendance.month) *
    computePayrollCoefficients({
      weeklyWorkHours: payroll.weeklyWorkHours,
      calendarEmploymentDays: payroll.effectivePaidDays,
      standardMonthDays: attendance.calculationBaseDays || attendance.standardMonthDays,
    }).finalCoefficient;
  return value.toLocaleString('fa-IR', { maximumFractionDigits: 2 }) + ' روز';
}

export function contractPeriod(payroll: CalculatedPayrollResult) {
  const assignment = payroll.contractAssignmentSnapshot;
  const start = assignment?.startDate || payroll.contract?.validFrom;
  const end = assignment ? assignment.endDate : payroll.contract?.validTo;
  return { start: toPersianDigits(start || '—'), end: toPersianDigits(end || '—') };
}

// Older frozen slips keep formatted text. Change only the monthly percentage on display.
export function displayMonthlyPercent(text: string) {
  return text.replace(/(ضریب (?:کارکرد )?ماهانه(?: معادل)?[:\s]+)([۰-۹0-9]+[.٫][۰-۹0-9]+)(?=[٪%])/g,
    (_, label, value: string) => label + toPersianDigits(Math.round(Number(
      value.replace(/[۰-۹]/g, d => String(d.charCodeAt(0) - 1776)).replace('٫', '.')
    ))));
}

export function earningCoefficient(text?: string) {
  return displayMonthlyPercent(text || 'ضریب کارکرد: ۱۰۰٪')
    .replace('ضریب پاره‌وقت ', 'پاره‌وقت ')
    .replace('ضریب کارکرد ماهانه ', 'ماهانه ')
    .replace('ضریب نهایی ', 'نهایی ');
}

export function displayCalculationNote(line: string) {
  return displayMonthlyPercent(line)
    .replace(/^(مرخصی استحقاقی با حقوق: [۰-۹0-9.٫]+ ساعت) مرخصی استحقاقی در کارکرد قابل قبول/, '$1 در کارکرد قابل قبول')
    .replace(/^(مرخصی (استعلاجی|بدون حقوق): [۰-۹0-9.٫]+ ساعت) مرخصی \2 /, '$1 ');
}
