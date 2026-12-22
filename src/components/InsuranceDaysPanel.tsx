import React from 'react';
import type { CalculatedPayrollResult, InsuranceCompletionInput } from '../types/payroll';
import { computePayrollCoefficients } from '../utils/payrollEngine';
import { getJalaliMonthLength } from '../utils/jalaliCalendar';
import { formatToman, toPersianDigits } from '../utils/numberToPersianWords';

const field = 'w-full min-w-0 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 p-2 text-xs disabled:opacity-70';

export function InsuranceDaysPanel({ payroll, locked, onChange }: {
  payroll: CalculatedPayrollResult;
  locked: boolean;
  onChange: (input?: InsuranceCompletionInput) => void;
}) {
  const { attendance, insuranceCompletion: result, equivalentInsuranceDays } = payroll;
  const monthDays = getJalaliMonthLength(attendance.year, attendance.month);
  const input = attendance.insuranceCompletion ?? {};
  // Derive the indicator for legacy slips only from their frozen inputs.
  const unroundedDays = equivalentInsuranceDays ?? monthDays * computePayrollCoefficients({
    weeklyWorkHours: payroll.weeklyWorkHours,
    calendarEmploymentDays: payroll.effectivePaidDays,
    standardMonthDays: attendance.calculationBaseDays || attendance.standardMonthDays,
  }).finalCoefficient;
  const equivalent = unroundedDays.toLocaleString('fa-IR', { maximumFractionDigits: 2 });
  const metric = (
    <div className="flex flex-wrap justify-between items-center gap-1">
      <span>روزهای معادل کارکرد بیمه‌ای</span>
      <strong>{equivalent} روز</strong>
    </div>
  );
  if (!result) return <div className="rounded-lg bg-slate-50 dark:bg-slate-800 p-2.5 text-[11px]">{metric}</div>;

  const { ordinaryDays, extraDays, remainingDays, cost, totalRate } = result;
  const changeDays = (ordinary: boolean, value: string) => {
    const n = value === '' ? undefined : Number(value);
    if (n !== undefined && (!Number.isInteger(n) || n < 0 || n > (ordinary ? monthDays : remainingDays))) return;
    onChange({
      ...input, approval: undefined,
      ...(ordinary ? { ordinaryDays: n, extraDays: undefined } : { extraDays: n }),
    });
  };
  return (
    <section className="min-w-0 rounded-xl bg-sky-50/60 dark:bg-slate-800 border border-sky-200 dark:border-sky-900 p-2.5 space-y-1.5 text-[11px] leading-5 tabular-nums">
      <div className="flex justify-between gap-2 flex-wrap">
        <h4 className="font-bold text-sky-800 dark:text-sky-300">تکمیل سابقه بیمه</h4>
        <span>ماه {toPersianDigits(monthDays)} روزه</span>
      </div>
      {metric}
      <div className="grid grid-cols-2 gap-x-2 gap-y-1">
        <label className="min-w-0">روزهای بیمه عادی
          <input type="number" inputMode="numeric" min={0} max={monthDays} step={1} className={field}
            disabled={locked} value={ordinaryDays} onFocus={e => e.target.select()}
            onChange={e => changeDays(true, e.target.value)} />
        </label>
        <label className="min-w-0">روزهای تکمیلی
          <input type="number" inputMode="numeric" min={0} max={remainingDays} step={1} className={field}
            disabled={locked} value={extraDays} onFocus={e => e.target.select()}
            onChange={e => changeDays(false, e.target.value)} />
        </label>
        <span>مانده تا پایان ماه {toPersianDigits(remainingDays)} روز</span>
        <span>مجموع {toPersianDigits(ordinaryDays + extraDays)} روز</span>
      </div>
      {cost > 0 && (
        <label className="flex items-center gap-2 font-semibold text-sky-900 dark:text-sky-200">
          <input type="checkbox" className="shrink-0 accent-sky-700" disabled={locked}
            checked={result.deduction > 0}
            onChange={e => onChange({
              ...input,
              approval: e.target.checked ? {
                basis: result.approvalBasis, confirmedAt: new Date().toISOString(), permissionVerified: true,
              } : undefined,
            })} />
          احراز شرایط کسر هزینه تکمیل سابقه از حقوق را تأیید می‌کنم
        </label>
      )}
      {!locked && (input.ordinaryDays !== undefined || input.extraDays !== undefined) && (
        <button type="button" className="text-sky-700 dark:text-sky-300 underline" onClick={() => onChange()}>بازگشت به روزهای پیشنهادی</button>
      )}
      <div className="flex flex-wrap justify-between gap-1 font-bold">
        <span>هزینه کامل تکمیل سابقه ({toPersianDigits(totalRate)}٪) برای {toPersianDigits(extraDays)} روز</span>
        <span>{formatToman(cost)} تومان</span>
      </div>
      {!ordinaryDays && extraDays > 0 && <p>با صفر روز عادی، مبنای روزانه قابل محاسبه نیست و مبلغی کسر نمی‌شود.</p>}
    </section>
  );
}
