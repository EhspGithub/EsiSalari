import React, { useState } from 'react';
import {
  Clock,
  Sliders,
  AlertTriangle,
  CheckCircle2,
  Save,
  RotateCcw,
  Lock,
  Layers,
} from 'lucide-react';
import {
  AnnualLaw,
  AttendanceRecord,
  CalculatedPayrollResult,
  Employee,
  EmploymentContractTemplate,
  SalaryItemConfig,
} from '../types/payroll';
import {
  convertHoursToEquivalentDays,
  LEGAL_WEEKLY_HOURS,
} from '../utils/payrollEngine';
import {
  formatToman,
  getMonthName,
  PERSIAN_MONTHS,
  toPersianDigits,
} from '../utils/numberToPersianWords';

interface AttendanceAndItemsViewProps {
  employees: Employee[];
  contracts: EmploymentContractTemplate[];
  selectedEmployeeId: string;
  onSelectEmployee: (id: string) => void;
  selectedYear: number;
  selectedMonth: number;
  onSelectMonth: (month: number) => void;
  currentAttendance?: AttendanceRecord;
  onSaveAttendance: (att: AttendanceRecord) => void;
  salaryItemConfigs: SalaryItemConfig[];
  onUpdateSalaryItemConfigs: (configs: SalaryItemConfig[]) => void;
  currentPayroll?: CalculatedPayrollResult;
  currentLaw: AnnualLaw;
  initialSubTab?: 'attendance' | 'items';
}

export const AttendanceAndItemsView: React.FC<AttendanceAndItemsViewProps> = ({
  employees,
  contracts,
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
  const [attForm, setAttForm] = useState<AttendanceRecord | undefined>(currentAttendance);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  React.useEffect(() => {
    setAttForm(currentAttendance);
  }, [currentAttendance]);

  React.useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  if (employees.length === 0 || !currentPayroll || !attForm) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-3">
        <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
          <Clock className="w-7 h-7" />
        </div>
        <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
          هنوز پرسنلی برای ثبت کارکرد ماهانه تعریف نشده است
        </h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
          ابتدا در بخش «پرسنل و کارگاه» کارگاه و پرسنل خود را ثبت نمایید تا امکان ثبت کارکرد ماهانه و محاسبه حقوق فعال شود.
        </p>
      </div>
    );
  }

  const activeContract =
    currentPayroll.contract ||
    contracts.find((c) => c.id === currentPayroll.employee.currentContractId);

  const effectiveWeeklyHours =
    attForm.weeklyWorkHours ?? activeContract?.weeklyWorkHours ?? LEGAL_WEEKLY_HOURS;

  const handleApplyQuickScenario = (
    scenario:
      | '30_days'
      | '20_days_coeff'
      | '130_hours_article62'
      | 'friday_work'
      | 'edris_parttime_shift'
  ) => {
    let nextAtt: AttendanceRecord = { ...attForm };
    if (scenario === '30_days') {
      nextAtt = {
        ...attForm,
        standardMonthDays: 30,
        weeklyWorkHours: 44,
        actualWorkDays: 30,
        actualWorkHours: 220,
        overtimeHours: 13.1,
        fridayWorkDays: 0,
        fridayWorkHours: 0,
        shiftWorkPercent: 0,
        unpaidLeaveDays: 0,
        absenceDays: 0,
        advancePayment: 1000000,
        description: 'پرداخت حقوق ماه جاری طبق قوانین کشور (۳۰ روز کارکرد کامل تمام‌وقت)',
      };
    } else if (scenario === '20_days_coeff') {
      nextAtt = {
        ...attForm,
        standardMonthDays: 30,
        weeklyWorkHours: 44,
        actualWorkDays: 20,
        actualWorkHours: 146.67,
        overtimeHours: 10,
        unpaidLeaveDays: 10,
        fridayWorkDays: 0,
        fridayWorkHours: 0,
        shiftWorkPercent: 0,
        agreedBonus: 3000000,
        description: '۲۰ روز کارکرد از ۳۰ روز (ضریب کارکرد ماهانه ۲۰÷۳۰ = ۰.۶۶۶۷) با پاداش بدون ضریب',
      };
    } else if (scenario === '130_hours_article62') {
      nextAtt = {
        ...attForm,
        standardMonthDays: 30,
        weeklyWorkHours: 44,
        actualWorkDays: 18,
        actualWorkHours: 130,
        weeklyPaidFridays: 4,
        fridayWorkDays: 0,
        fridayWorkHours: 0,
        shiftWorkPercent: 0,
        description:
          'ثبت ۱۳۰ ساعت کارکرد واقعی (معادل ۱۷.۷۳ روز حضور)؛ ۴ جمعه تعطیل هفتگی طبق ماده ۶۲ به ساعات حضور واقعی اضافه نمی‌شوند.',
      };
    } else if (scenario === 'friday_work') {
      nextAtt = {
        ...attForm,
        standardMonthDays: 30,
        weeklyWorkHours: 44,
        actualWorkDays: 30,
        actualWorkHours: 220,
        fridayWorkDays: 2,
        fridayWorkHours: 14.66,
        overtimeHours: 10,
        shiftWorkPercent: 0,
        description: 'ثبت ۲ روز کار در روز جمعه با محاسبه مستقل فوق‌العاده ۴۰٪ جمعه‌کاری طبق ماده ۶۲ قانون کار',
      };
    } else if (scenario === 'edris_parttime_shift') {
      nextAtt = {
        ...attForm,
        standardMonthDays: 30,
        weeklyWorkHours: 36,
        actualWorkDays: 22,
        actualWorkHours: 114,
        weeklyPaidFridays: 3,
        fridayWorkDays: 0,
        fridayWorkHours: 0,
        overtimeHours: 0,
        shiftWorkPercent: 10,
        unpaidLeaveDays: 0,
        absenceDays: 0,
        advancePayment: 0,
        description:
          'سناریوی پاره‌وقت ۳۶ ساعت هفتگی (ضریب ۰.۸۱۸۲) + شروع اشتغال از روز ۹ ماه (۲۲ روز، ضریب ۰.۷۳۳۳، ضریب نهایی ۰.۶۰۰۰) + نوبت‌کاری ۱۰٪ صبح و عصر',
      };
    }
    const savedPayload: AttendanceRecord = { ...nextAtt, isSeedData: false };
    setAttForm(savedPayload);
    onSaveAttendance(savedPayload);
    setSavedNotice('سناریوی کارکرد با موفقیت اعمال و حقوق با سه ضریب مستقل بازمحاسبه شد.');
    setTimeout(() => setSavedNotice(null), 4000);
  };

  const handleSubmitAttendance = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveAttendance({ ...attForm, isSeedData: false });
    setSavedNotice(
      `کارکرد ماه ${getMonthName(selectedMonth)} ${toPersianDigits(selectedYear)} برای «${currentPayroll.employee.fullName}» ثبت و فیش حقوقی به‌روز شد.`
    );
    setTimeout(() => setSavedNotice(null), 4000);
  };

  const handleToggleItemProperty = (
    id: string,
    prop:
      | 'isActive'
      | 'isInsurable'
      | 'isTaxable'
      | 'applyPartTimeCoefficient'
      | 'applyMonthlyWorkCoefficient'
  ) => {
    const next = salaryItemConfigs.map((item) => {
      if (item.id !== id) return item;
      const updated = { ...item, [prop]: !item[prop] };
      if (prop === 'applyMonthlyWorkCoefficient') {
        updated.applyWorkCoefficient = updated.applyMonthlyWorkCoefficient;
      }
      return updated;
    });
    onUpdateSalaryItemConfigs(next);
  };

  const handleResetRecommendedCoefficientPolicy = () => {
    const resetConfigs = salaryItemConfigs.map((item) => {
      if (item.code === 'base_salary') {
        return {
          ...item,
          applyPartTimeCoefficient: true,
          applyMonthlyWorkCoefficient: true,
          applyWorkCoefficient: true,
        };
      }
      if (
        [
          'grocery',
          'housing',
          'marriage',
          'shift_work',
          'seniority_base',
          'overtime',
          'friday_work',
        ].includes(item.code)
      ) {
        return {
          ...item,
          applyPartTimeCoefficient: false,
          applyMonthlyWorkCoefficient: true,
          applyWorkCoefficient: true,
        };
      }
      return {
        ...item,
        applyPartTimeCoefficient: false,
        applyMonthlyWorkCoefficient: false,
        applyWorkCoefficient: false,
      };
    });
    onUpdateSalaryItemConfigs(resetConfigs);
    setSavedNotice(
      'سیاست پیش‌فرض پیشنهادی (اعمال ضریب پاره‌وقت فقط روی حقوق پایه و اعمال ضریب کارکرد ماهانه روی مزایای مستمر) بازنشانی شد.'
    );
    setTimeout(() => setSavedNotice(null), 5000);
  };

  const equivalentDaysFromHours = convertHoursToEquivalentDays(
    attForm.actualWorkHours,
    currentLaw.standardDailyHours
  );

  return (
    <div className="space-y-6">
      {/* نوار انتخاب زیربخش */}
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
            <span>ثبت کارکرد ماهانه، ساعات هفتگی و نوبت‌کاری</span>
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
            <span>حقوق و مزایا (کنترل مستقل ضریب پاره‌وقت و ضریب ماهانه)</span>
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

      {currentPayroll.isFinalized && (
        <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-300 dark:border-blue-800 text-blue-900 dark:text-blue-200 text-xs font-bold flex items-center gap-2">
          <Lock className="w-4 h-4 text-blue-600 shrink-0" />
          <span>
            فیش این ماه برای «{currentPayroll.employee.fullName}» به صورت قطعی ثبت و قفل شده است؛ تغییر قوانین یا تنظیمات آیتم‌ها روی مبلغ نهایی این فیش تاریخی تأثیری نخواهد داشت.
          </span>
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
                  قرارداد فعال: <strong className="text-slate-700 dark:text-slate-300">{activeContract?.title || 'پیش‌فرض'}</strong>
                </p>
              </div>
              <button
                type="submit"
                disabled={currentPayroll.isFinalized}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#163B6D] hover:bg-[#102C54] disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>ثبت کارکرد و محاسبه حقوق</span>
              </button>
            </div>

            {/* کارت نمایش زنده سه ضریب مستقل (بخش اول پرامپت) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900">
                <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                  ۱. ضریب پاره‌وقت (ساعات ÷ ۴۴)
                </div>
                <div className="text-base font-extrabold text-[#163B6D] dark:text-sky-300 tabular-nums mt-1">
                  {toPersianDigits((currentPayroll.partTimeCoefficient * 100).toFixed(2))}٪
                  <span className="text-xs font-semibold mr-1.5 opacity-80">
                    ({toPersianDigits(currentPayroll.partTimeCoefficient.toFixed(4))})
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 tabular-nums mt-0.5">
                  {toPersianDigits(currentPayroll.weeklyWorkHours)} ÷ ۴۴ ساعت هفتگی
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
                <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                  ۲. ضریب کارکرد ماهانه (روزها ÷ ماه)
                </div>
                <div className="text-base font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums mt-1">
                  {toPersianDigits((currentPayroll.monthlyWorkCoefficient * 100).toFixed(2))}٪
                  <span className="text-xs font-semibold mr-1.5 opacity-80">
                    ({toPersianDigits(currentPayroll.monthlyWorkCoefficient.toFixed(4))})
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 tabular-nums mt-0.5">
                  {toPersianDigits(currentPayroll.effectivePaidDays)} ÷ {toPersianDigits(attForm.standardMonthDays)} روز تقویمی
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700">
                <div className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                  ۳. ضریب نهایی ترکیبی
                </div>
                <div className="text-base font-extrabold text-slate-900 dark:text-white tabular-nums mt-1">
                  {toPersianDigits((currentPayroll.finalCoefficient * 100).toFixed(2))}٪
                  <span className="text-xs font-semibold mr-1.5 opacity-80">
                    ({toPersianDigits(currentPayroll.finalCoefficient.toFixed(4))})
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 tabular-nums mt-0.5">
                  حاصل‌ضرب ضریب پاره‌وقت × ضریب ماهانه
                </div>
              </div>
            </div>

            {/* دکمه‌های تست سریع سناریوها */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
                آزمایش سریع سناریوهای قانونی و ضرایب سه‌گانه:
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleApplyQuickScenario('30_days')}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-blue-500 text-xs font-bold cursor-pointer"
                >
                  ۱. تمام‌وقت ۳۰ روز (۴۴ ساعت)
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyQuickScenario('edris_parttime_shift')}
                  className="px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-400 text-[#163B6D] dark:text-sky-300 text-xs font-bold cursor-pointer"
                >
                  ۲. پاره‌وقت ۳۶ ساعت + ۲۲ روز + نوبت‌کاری ۱۰٪ (ضریب نهایی ۶۰٪)
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyQuickScenario('20_days_coeff')}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-blue-500 text-xs font-bold cursor-pointer"
                >
                  ۳. کارکرد ۲۰ روز از ۳۰ روز
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyQuickScenario('130_hours_article62')}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-blue-500 text-xs font-bold cursor-pointer"
                >
                  ۴. ۱۳۰ ساعت واقعی (ماده ۶۲)
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyQuickScenario('friday_work')}
                  className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:border-blue-500 text-xs font-bold cursor-pointer"
                >
                  ۵. جمعه‌کاری ۴۰٪
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold mb-1">
                  ساعات کار هفتگی (قانونی: ۴۴ ساعت)
                </label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  step="0.5"
                  value={effectiveWeeklyHours}
                  onChange={(e) =>
                    setAttForm({ ...attForm, weeklyWorkHours: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-blue-300 dark:border-blue-800 bg-blue-50/40 dark:bg-slate-800 text-sm font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">
                  روزهای تقویمی اشتغال در ماه (از {toPersianDigits(attForm.standardMonthDays)} روز)
                </label>
                <input
                  type="number"
                  min={0}
                  max={31}
                  value={attForm.actualWorkDays}
                  onChange={(e) => {
                    const days = Number(e.target.value);
                    const dailyAvg = (effectiveWeeklyHours / 6) * (26 / 30);
                    setAttForm({
                      ...attForm,
                      actualWorkDays: days,
                      actualWorkHours: Number((days * dailyAvg).toFixed(1)),
                    });
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">
                  نوبت‌کاری ماه (ماده ۵۶ قانون کار)
                </label>
                <select
                  value={attForm.shiftWorkPercent}
                  onChange={(e) =>
                    setAttForm({ ...attForm, shiftWorkPercent: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                >
                  <option value={0}>۰٪ — شیفت ثابت بدون گردش</option>
                  <option value={10}>۱۰٪ — گردش صبح و عصر</option>
                  <option value={15}>۱۵٪ — گردش صبح، عصر و شب</option>
                  <option value={22.5}>۲۲.۵٪ — گردش صبح و شب / عصر و شب</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">
                  ساعات حضور واقعی (معادل: {toPersianDigits(equivalentDaysFromHours)} روز)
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

              <div>
                <label className="block text-xs font-bold mb-1">روزهای مبنای ماه (۲۹ / ۳۰ / ۳۱)</label>
                <input
                  type="number"
                  min={29}
                  max={31}
                  value={attForm.standardMonthDays}
                  onChange={(e) =>
                    setAttForm({ ...attForm, standardMonthDays: Number(e.target.value) })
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
                  در بازه اشتغال حذف نمی‌شود و به ساعات حضور اضافه نمی‌گردد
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
                <label className="block text-xs font-bold mb-1">پاداش ماهانه (تومان)</label>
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

              <div>
                <label className="block text-xs font-bold mb-1">سایر کسورات (تومان)</label>
                <input
                  type="number"
                  min={0}
                  value={attForm.otherDeductions}
                  onChange={(e) =>
                    setAttForm({ ...attForm, otherDeductions: Number(e.target.value) })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums"
                />
              </div>
            </div>
          </form>

          {/* خلاصه زنده محاسبه حقوق کارمند انتخاب‌شده با شفافیت ضرایب هر ردیف */}
          <div className="lg:col-span-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-3 flex items-center gap-2">
              <Layers className="w-4 h-4 text-blue-600" />
              <span>خروجی لحظه‌ای موتور محاسباتی</span>
            </h3>

            <div className="space-y-2.5 text-xs">
              {currentPayroll.earnings.map((e) => (
                <div
                  key={e.code}
                  className="py-1.5 border-b border-slate-100 dark:border-slate-800 space-y-0.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 dark:text-slate-200">{e.title}</span>
                    <span className="font-extrabold tabular-nums text-slate-900 dark:text-white">
                      {formatToman(e.amount)} تومان
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-500">
                    <span>{e.coefficientLabel}</span>
                    {e.baseAmount > 0 && e.baseAmount !== e.amount && (
                      <span className="tabular-nums">مبنا: {formatToman(e.baseAmount)}</span>
                    )}
                  </div>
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
                  {formatToman(
                    currentPayroll.employerInsurance + currentPayroll.unemploymentInsurance
                  )}{' '}
                  تومان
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
        /* جدول تنظیمات آیتم‌های حقوق و مزایا و کنترل دو ضریب کاملاً مستقل (بخش اول پرامپت) */
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                تنظیمات حقوق و مزایا — کنترل مستقل ضریب پاره‌وقت و ضریب کارکرد ماهانه
              </h3>
              <p className="text-xs text-slate-500 mt-1 max-w-3xl leading-relaxed">
                برای هر آیتم حقوقی می‌توانید به‌صورت کاملاً مستقل مشخص کنید که آیا{' '}
                <strong>ضریب پاره‌وقت (ساعات کار هفتگی ÷ ۴۴)</strong> و/یا{' '}
                <strong>ضریب کارکرد ماهانه (روزهای تقویمی اشتغال ÷ روزهای ماه)</strong> روی آن اعمال شود.
                تغییر این تنظیمات هرگز باعث تغییر فیش‌های قطعی‌شده قبلی نخواهد شد.
              </p>
            </div>
            <button
              type="button"
              onClick={handleResetRecommendedCoefficientPolicy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>بازنشانی سیاست پیش‌فرض پیشنهادی</span>
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-3 px-3 text-right">عنوان آیتم حقوقی</th>
                  <th className="py-3 px-3 text-center">نوع محاسبه</th>
                  <th className="py-3 px-3 text-center bg-blue-50/70 dark:bg-blue-950/40">
                    ضریب پاره‌وقت
                    <span className="block text-[10px] font-normal text-slate-500">
                      (ساعات ÷ ۴۴)
                    </span>
                  </th>
                  <th className="py-3 px-3 text-center bg-emerald-50/70 dark:bg-emerald-950/40">
                    ضریب کارکرد ماهانه
                    <span className="block text-[10px] font-normal text-slate-500">
                      (روزهای اشتغال ÷ ماه)
                    </span>
                  </th>
                  <th className="py-3 px-3 text-center">مشمول بیمه</th>
                  <th className="py-3 px-3 text-center">مشمول مالیات</th>
                  <th className="py-3 px-3 text-center">فعال</th>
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
                    <td className="py-3 px-3 text-center bg-blue-50/30 dark:bg-blue-950/20">
                      <input
                        type="checkbox"
                        checked={cfg.applyPartTimeCoefficient}
                        onChange={() =>
                          handleToggleItemProperty(cfg.id, 'applyPartTimeCoefficient')
                        }
                        className="w-4 h-4 accent-[#163B6D] cursor-pointer"
                      />
                    </td>
                    <td className="py-3 px-3 text-center bg-emerald-50/30 dark:bg-emerald-950/20">
                      <input
                        type="checkbox"
                        checked={cfg.applyMonthlyWorkCoefficient}
                        onChange={() =>
                          handleToggleItemProperty(cfg.id, 'applyMonthlyWorkCoefficient')
                        }
                        className="w-4 h-4 accent-emerald-600 cursor-pointer"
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
