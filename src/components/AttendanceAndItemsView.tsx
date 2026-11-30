import React, { useState } from 'react';
import {
  Clock,
  Sliders,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  Save,
  Info,
} from 'lucide-react';
import {
  AnnualLaw,
  AttendanceRecord,
  CalculatedPayrollResult,
  Employee,
  SalaryItemConfig,
} from '../types/payroll';
import { convertHoursToEquivalentDays } from '../utils/payrollEngine';
import { formatToman, getMonthName, PERSIAN_MONTHS, toPersianDigits } from '../utils/numberToPersianWords';

interface AttendanceAndItemsViewProps {
  employees: Employee[];
  selectedEmployeeId: string;
  onSelectEmployee: (id: string) => void;
  selectedYear: number;
  selectedMonth: number;
  onSelectMonth: (month: number) => void;
  currentAttendance: AttendanceRecord;
  onSaveAttendance: (att: AttendanceRecord) => void;
  salaryItemConfigs: SalaryItemConfig[];
  onUpdateSalaryItemConfigs: (configs: SalaryItemConfig[]) => void;
  currentPayroll: CalculatedPayrollResult;
  currentLaw: AnnualLaw;
  initialSubTab?: 'attendance' | 'items';
}

export const AttendanceAndItemsView: React.FC<AttendanceAndItemsViewProps> = ({
  employees,
  selectedEmployeeId,
  onSelectEmployee,
  selectedYear,
  selectedMonth,
  onSelectMonth,
  currentAttendance,
  onSaveAttendance,
  salaryItemConfigs,
  onUpdateSalaryItemConfigs,
  currentPayroll,
  currentLaw,
  initialSubTab = 'attendance',
}) => {
  const [subTab, setSubTab] = useState<'attendance' | 'items'>(initialSubTab);
  const [attForm, setAttForm] = useState<AttendanceRecord>(currentAttendance);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  React.useEffect(() => {
    setAttForm(currentAttendance);
  }, [currentAttendance]);

  React.useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const handleApplyQuickScenario = (
    scenario: '30_days' | '20_days_coeff' | '130_hours_article62' | 'friday_work'
  ) => {
    let nextAtt: AttendanceRecord = { ...attForm };
    if (scenario === '30_days') {
      nextAtt = {
        ...attForm,
        actualWorkDays: 30,
        actualWorkHours: 220,
        overtimeHours: 13.1,
        fridayWorkDays: 0,
        fridayWorkHours: 0,
        unpaidLeaveDays: 0,
        absenceDays: 0,
        advancePayment: 1000000,
        description: 'پرداخت حقوق ماه آبان ۱۴۰۴ طبق قوانین جاری کشور (۳۰ روز کارکرد کامل)',
      };
    } else if (scenario === '20_days_coeff') {
      nextAtt = {
        ...attForm,
        actualWorkDays: 20,
        actualWorkHours: 146.67,
        overtimeHours: 10,
        unpaidLeaveDays: 10,
        fridayWorkDays: 0,
        fridayWorkHours: 0,
        agreedBonus: 3000000,
        description: '۲۰ روز کارکرد از ۳۰ روز (ضریب کارکرد ۲۰÷۳۰ = ۰.۶۶۶۷) با پاداش بدون ضریب',
      };
    } else if (scenario === '130_hours_article62') {
      nextAtt = {
        ...attForm,
        actualWorkDays: 18,
        actualWorkHours: 130,
        weeklyPaidFridays: 4,
        fridayWorkDays: 0,
        fridayWorkHours: 0,
        description:
          'ثبت ۱۳۰ ساعت کارکرد واقعی (معادل ۱۷.۷۳ روز حضور)؛ ۴ جمعه تعطیل هفتگی طبق ماده ۶۲ به ساعات حضور واقعی اضافه نمی‌شوند.',
      };
    } else if (scenario === 'friday_work') {
      nextAtt = {
        ...attForm,
        actualWorkDays: 30,
        actualWorkHours: 220,
        fridayWorkDays: 2,
        fridayWorkHours: 14.66,
        overtimeHours: 10,
        description: 'ثبت ۲ روز کار در روز جمعه با محاسبه مستقل فوق‌العاده ۴۰٪ جمعه‌کاری طبق ماده ۶۲ قانون کار',
      };
    }
    setAttForm(nextAtt);
    onSaveAttendance(nextAtt);
    setSavedNotice('سناریوی کارکرد با موفقیت اعمال و حقوق لحظه‌ای بازمحاسبه شد.');
    setTimeout(() => setSavedNotice(null), 4000);
  };

  const handleSubmitAttendance = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveAttendance(attForm);
    setSavedNotice(
      `کارکرد ماه ${getMonthName(selectedMonth)} ${toPersianDigits(selectedYear)} برای «${currentPayroll.employee.fullName}» ثبت و فیش حقوقی به‌روز شد.`
    );
    setTimeout(() => setSavedNotice(null), 4000);
  };

  const handleToggleItemProperty = (
    id: string,
    prop: 'isActive' | 'isInsurable' | 'isTaxable' | 'applyWorkCoefficient'
  ) => {
    const next = salaryItemConfigs.map((item) =>
      item.id === id ? { ...item, [prop]: !item[prop] } : item
    );
    onUpdateSalaryItemConfigs(next);
  };

  const equivalentDaysFromHours = convertHoursToEquivalentDays(
    attForm.actualWorkHours,
    currentLaw.standardDailyHours
  );

  return (
    <div className="space-y-6">
      {/* نوار انتخاب زیربخش: ثبت کارکرد ماهانه یا تنظیمات آیتم‌ها و ضریب کارکرد */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
          <button
            onClick={() => setSubTab('attendance')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              subTab === 'attendance'
                ? 'bg-[#163B6D] text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Clock className="w-4 h-4" />
            <span>ثبت کارکرد ماهانه و مدیریت جمعه و تعطیلات (ماده ۶۲)</span>
          </button>
          <button
            onClick={() => setSubTab('items')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              subTab === 'items'
                ? 'bg-[#163B6D] text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Sliders className="w-4 h-4" />
            <span>تعریف آیتم‌های حقوق و کنترل ضریب کارکرد (۲۰ ÷ ۳۰)</span>
          </button>
        </div>

        {/* انتخابگر سریع کارمند و ماه */}
        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <select
            value={selectedEmployeeId}
            onChange={(e) => onSelectEmployee(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
          >
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.fullName} (کد: {toPersianDigits(emp.personnelCode)})
              </option>
            ))}
          </select>

          <select
            value={selectedMonth}
            onChange={(e) => onSelectMonth(Number(e.target.value))}
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
          >
            {PERSIAN_MONTHS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} {toPersianDigits(selectedYear)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {savedNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {currentPayroll.warnings.length > 0 && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs space-y-1.5">
          {currentPayroll.warnings.map((w, idx) => (
            <div key={idx} className="flex items-start gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {subTab === 'attendance' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* فرم ثبت کارکرد ماهانه */}
          <form
            onSubmit={handleSubmitAttendance}
            className="lg:col-span-8 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                  فرم ثبت کارکرد ماهانه — {currentPayroll.employee.fullName} ({getMonthName(selectedMonth)} {toPersianDigits(selectedYear)})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  ضریب کارکرد فعلی:{' '}
                  <strong className="text-blue-600 font-bold tabular-nums">
                    {toPersianDigits(currentPayroll.effectivePaidDays)} ÷ {toPersianDigits(attForm.standardMonthDays)} ={' '}
                    {toPersianDigits(currentPayroll.workCoefficient.toFixed(4))}
                  </strong>
                </p>
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>ثبت کارکرد و محاسبه حقوق</span>
              </button>
            </div>

            {/* دکمه‌های تست سریع سناریوهای قانونی پرامپت */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                آزمایش سریع سناریوهای قانونی (بخش ششم و چهاردهم پرامپت):
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleApplyQuickScenario('30_days')}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-blue-500 text-xs font-bold cursor-pointer"
                >
                  ۱. کارکرد ۳۰ روز کامل (فیش مرجع)
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyQuickScenario('20_days_coeff')}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-blue-500 text-xs font-bold cursor-pointer"
                >
                  ۲. کارکرد ۲۰ روز از ۳۰ روز (ضریب ۲۰÷۳۰)
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyQuickScenario('130_hours_article62')}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-blue-500 text-xs font-bold cursor-pointer"
                >
                  ۳. سناریوی ۱۳۰ ساعت کار (عدم جمع کاذب ۴ جمعه)
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyQuickScenario('friday_work')}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-blue-500 text-xs font-bold cursor-pointer"
                >
                  ۴. ثبت کار در روز جمعه (فوق‌العاده ۴۰٪ ماده ۶۲)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold mb-1">روزهای کارکرد واقعی (از ۳۰ روز)</label>
                <input
                  type="number"
                  min={0}
                  max={31}
                  value={attForm.actualWorkDays}
                  onChange={(e) => {
                    const days = Number(e.target.value);
                    setAttForm({
                      ...attForm,
                      actualWorkDays: days,
                      actualWorkHours: Number((days * currentLaw.standardDailyHours).toFixed(1)),
                    });
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">
                  ساعات حضور و کارکرد واقعی (معادل: {toPersianDigits(equivalentDaysFromHours)} روز)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={attForm.actualWorkHours}
                  onChange={(e) =>
                    setAttForm({ ...attForm, actualWorkHours: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">ساعات اضافه‌کاری (نرخ ۴۰٪)</label>
                <input
                  type="number"
                  step="0.1"
                  value={attForm.overtimeHours}
                  onChange={(e) =>
                    setAttForm({ ...attForm, overtimeHours: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums"
                />
              </div>

              {/* بخش ویژه مدیریت جمعه و تعطیلات طبق ماده ۶۲ قانون کار */}
              <div className="p-3 rounded-xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900">
                <label className="block text-xs font-bold text-blue-900 dark:text-blue-200 mb-1">
                  جمعه‌های تعطیل هفتگی با مزد (ماده ۶۲)
                </label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={attForm.weeklyPaidFridays}
                  onChange={(e) =>
                    setAttForm({ ...attForm, weeklyPaidFridays: Number(e.target.value) })
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-blue-300 dark:border-blue-800 bg-white dark:bg-slate-900 text-sm font-bold tabular-nums"
                />
                <span className="block text-[10px] text-slate-500 mt-1">
                  به ساعات کار واقعی اضافه نمی‌شود
                </span>
              </div>

              <div className="p-3 rounded-xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900">
                <label className="block text-xs font-bold text-blue-900 dark:text-blue-200 mb-1">
                  روزهای جمعه‌کاری (حضور در جمعه)
                </label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={attForm.fridayWorkDays}
                  onChange={(e) => {
                    const fDays = Number(e.target.value);
                    setAttForm({
                      ...attForm,
                      fridayWorkDays: fDays,
                      fridayWorkHours: Number((fDays * currentLaw.standardDailyHours).toFixed(2)),
                    });
                  }}
                  className="w-full px-3 py-1.5 rounded-lg border border-blue-300 dark:border-blue-800 bg-white dark:bg-slate-900 text-sm font-bold tabular-nums"
                />
                <span className="block text-[10px] text-slate-500 mt-1">
                  محاسبه مستقل فوق‌العاده ۴۰٪ جمعه‌کاری
                </span>
              </div>

              <div className="p-3 rounded-xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900">
                <label className="block text-xs font-bold text-blue-900 dark:text-blue-200 mb-1">
                  ساعات کار در روز جمعه
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={attForm.fridayWorkHours}
                  onChange={(e) =>
                    setAttForm({ ...attForm, fridayWorkHours: Number(e.target.value) })
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-blue-300 dark:border-blue-800 bg-white dark:bg-slate-900 text-sm font-bold tabular-nums"
                />
                <span className="block text-[10px] text-slate-500 mt-1">
                  تفکیک‌شده از اضافه‌کاری عادی
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">ساعات شب‌کاری (نرخ ۳۵٪)</label>
                <input
                  type="number"
                  step="0.5"
                  value={attForm.nightWorkHours}
                  onChange={(e) =>
                    setAttForm({ ...attForm, nightWorkHours: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">روزهای مأموریت</label>
                <input
                  type="number"
                  min={0}
                  value={attForm.missionDays}
                  onChange={(e) =>
                    setAttForm({ ...attForm, missionDays: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">مرخصی با حقوق (روز)</label>
                <input
                  type="number"
                  min={0}
                  value={attForm.paidLeaveDays}
                  onChange={(e) =>
                    setAttForm({ ...attForm, paidLeaveDays: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">غیبت / مرخصی بدون حقوق (روز)</label>
                <input
                  type="number"
                  min={0}
                  value={attForm.absenceDays}
                  onChange={(e) =>
                    setAttForm({ ...attForm, absenceDays: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">پاداش ماهانه (بدون ضریب کارکرد - تومان)</label>
                <input
                  type="number"
                  min={0}
                  value={attForm.agreedBonus}
                  onChange={(e) =>
                    setAttForm({ ...attForm, agreedBonus: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">مساعده دریافتی ماه جاری (تومان)</label>
                <input
                  type="number"
                  min={0}
                  value={attForm.advancePayment}
                  onChange={(e) =>
                    setAttForm({ ...attForm, advancePayment: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums"
                />
              </div>
            </div>
          </form>

          {/* خلاصه زنده محاسبه حقوق کارمند انتخاب‌شده */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-3">
              خروجی لحظه‌ای موتور محاسباتی
            </h3>

            <div className="space-y-2 text-xs">
              {currentPayroll.earnings.map((e) => (
                <div key={e.code} className="flex items-center justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                  <div>
                    <span className="font-semibold">{e.title}</span>
                    {e.coefficientApplied && currentPayroll.workCoefficient < 1 && (
                      <span className="mr-1.5 text-[10px] text-blue-600 font-bold">
                        (با ضریب {toPersianDigits(currentPayroll.effectivePaidDays)}/۳۰)
                      </span>
                    )}
                  </div>
                  <span className="font-bold tabular-nums">{formatToman(e.amount)} تومان</span>
                </div>
              ))}
            </div>

            <div className="pt-2 space-y-2 text-xs border-t border-slate-200 dark:border-slate-700">
              <div className="flex justify-between font-bold text-slate-800 dark:text-slate-200">
                <span>جمع حقوق و مزایا (ناخالص):</span>
                <span className="tabular-nums">{formatToman(currentPayroll.grossSalary)} تومان</span>
              </div>
              <div className="flex justify-between text-rose-600 font-semibold">
                <span>بیمه سهم کارگر (۷٪):</span>
                <span className="tabular-nums">{formatToman(currentPayroll.workerInsurance)} تومان</span>
              </div>
              <div className="flex justify-between text-slate-500">
                <span>بیمه سهم کارفرما و بیکاری (۲۳٪):</span>
                <span className="tabular-nums">
                  {formatToman(currentPayroll.employerInsurance + currentPayroll.unemploymentInsurance)} تومان
                </span>
              </div>
              <div className="flex justify-between text-rose-600 font-semibold">
                <span>مالیات حقوق:</span>
                <span className="tabular-nums">{formatToman(currentPayroll.incomeTax)} تومان</span>
              </div>
              <div className="flex justify-between text-rose-700 font-bold">
                <span>مجموع کل کسورات:</span>
                <span className="tabular-nums">{formatToman(currentPayroll.totalDeductions)} تومان</span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#133863] text-white space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs opacity-90">خالص پرداختی نهایی:</span>
                <span className="text-base font-extrabold tabular-nums">
                  {formatToman(currentPayroll.netPayable)} تومان
                </span>
              </div>
              <div className="text-[11px] opacity-85 pt-1 border-t border-white/15">
                به حروف: {currentPayroll.netPayableInWords}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* جدول تنظیمات آیتم‌های حقوق و مزایا و کنترل ضریب کارکرد (بخش پنجم پرامپت) */
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              مدیریت آیتم‌های حقوق و مزایا و کنترل مستقل ضریب کارکرد (۲۰ ÷ ۳۰)
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              برای هر آیتم می‌توانید مشخص کنید که آیا ضریب کارکرد ماهانه (مثلاً ۲۰ روز از ۳۰ روز) روی آن اعمال شود یا خیر، و مشمول بیمه و مالیات بودن آن را تنظیم نمایید.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-3 px-3 text-right">عنوان آیتم حقوقی</th>
                  <th className="py-3 px-3 text-center">نوع محاسبه</th>
                  <th className="py-3 px-3 text-center">اعمال ضریب کارکرد (۲۰÷۳۰)</th>
                  <th className="py-3 px-3 text-center">مشمول بیمه</th>
                  <th className="py-3 px-3 text-center">مشمول مالیات</th>
                  <th className="py-3 px-3 text-center">وضعیت فعال</th>
                  <th className="py-3 px-3 text-right">مستند قانونی</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {salaryItemConfigs.map((cfg) => (
                  <tr key={cfg.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-3 font-bold text-slate-900 dark:text-white">
                      {cfg.title}
                    </td>
                    <td className="py-3 px-3 text-center text-slate-600 dark:text-slate-400">
                      {cfg.calcType === 'monthly'
                        ? 'ماهانه'
                        : cfg.calcType === 'hourly'
                        ? 'ساعتی / فرمولی'
                        : cfg.calcType === 'daily'
                        ? 'روزانه'
                        : cfg.calcType === 'percentage'
                        ? 'درصدی'
                        : 'مبلغ ثابت'}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={cfg.applyWorkCoefficient}
                        onChange={() => handleToggleItemProperty(cfg.id, 'applyWorkCoefficient')}
                        className="w-4 h-4 accent-blue-600 cursor-pointer"
                      />
                    </td>
                    <td className="py-3 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={cfg.isInsurable}
                        onChange={() => handleToggleItemProperty(cfg.id, 'isInsurable')}
                        className="w-4 h-4 accent-blue-600 cursor-pointer"
                      />
                    </td>
                    <td className="py-3 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={cfg.isTaxable}
                        onChange={() => handleToggleItemProperty(cfg.id, 'isTaxable')}
                        className="w-4 h-4 accent-blue-600 cursor-pointer"
                      />
                    </td>
                    <td className="py-3 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={cfg.isActive}
                        onChange={() => handleToggleItemProperty(cfg.id, 'isActive')}
                        className="w-4 h-4 accent-emerald-600 cursor-pointer"
                      />
                    </td>
                    <td className="py-3 px-3 text-slate-500">{cfg.legalReference}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
