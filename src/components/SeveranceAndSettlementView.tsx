import React, { useState } from 'react';
import {
  Award,
  Briefcase,
  CreditCard,
  CheckCircle2,
  Calculator,
  Plus,
} from 'lucide-react';
import {
  AnnualLaw,
  Employee,
  EmployeeLoan,
  EndOfServiceSettlement,
} from '../types/payroll';
import { calculateEndOfServiceSettlement } from '../utils/payrollEngine';
import { formatToman, numberToPersianWords, toPersianDigits } from '../utils/numberToPersianWords';

interface SeveranceAndSettlementViewProps {
  employees: Employee[];
  currentLaw: AnnualLaw;
  settlements: EndOfServiceSettlement[];
  onAddSettlement: (s: EndOfServiceSettlement) => void;
  loans: EmployeeLoan[];
  onAddLoan: (loan: EmployeeLoan) => void;
  onUpdateEmployeeSeniority: (empId: string, newMonthlySeniority: number) => void;
}

export const SeveranceAndSettlementView: React.FC<SeveranceAndSettlementViewProps> = ({
  employees,
  currentLaw,
  settlements,
  onAddSettlement,
  loans,
  onAddLoan,
  onUpdateEmployeeSeniority,
}) => {
  const [activeTab, setActiveTab] = useState<'daily_base' | 'end_of_service' | 'loans'>('daily_base');
  const [selectedEmpId, setSelectedEmpId] = useState(employees[0]?.id || 'emp-1023');
  const [totalServiceDays, setTotalServiceDays] = useState(1095); // ۳ سال
  const [currentYearWorkDays, setCurrentYearWorkDays] = useState(240); // ۸ ماه
  const [unusedLeaveDays, setUnusedLeaveDays] = useState(15);
  const [delayedSalary, setDelayedSalary] = useState(0);
  const [otherClaims, setOtherClaims] = useState(0);
  const [finalDeductions, setFinalDeductions] = useState(0);
  const [endDate, setEndDate] = useState(`${currentLaw.year}/08/30`);
  const [notice, setNotice] = useState<string | null>(null);

  // فرم وام جدید
  const [loanEmpId, setLoanEmpId] = useState(employees[0]?.id || 'emp-1023');
  const [loanTitle, setLoanTitle] = useState('وام قرض‌الحسنه پرسنلی');
  const [loanTotal, setLoanTotal] = useState(36000000);
  const [loanCount, setLoanCount] = useState(12);

  const selectedEmployee = employees.find((e) => e.id === selectedEmpId) || employees[0];

  const livePreviewSettlement = calculateEndOfServiceSettlement({
    employee: selectedEmployee,
    law: currentLaw,
    totalServiceDays,
    currentYearWorkDays,
    unusedLeaveDays,
    delayedSalary,
    otherClaims,
    finalDeductions,
    endDate,
  });

  const handleRegisterSettlement = (e: React.FormEvent) => {
    e.preventDefault();
    onAddSettlement(livePreviewSettlement);
    setNotice(
      `برگ تسویه‌حساب و سنوات پایان کار (ماده ۲۴) برای «${selectedEmployee.fullName}» به مبلغ خالص ${formatToman(livePreviewSettlement.netSettlementPayable)} تومان صادر و ثبت شد.`
    );
    setTimeout(() => setNotice(null), 5000);
  };

  const handleCreateLoan = (e: React.FormEvent) => {
    e.preventDefault();
    const monthlyInstallment = Math.round(loanTotal / Math.max(1, loanCount));
    const newLoan: EmployeeLoan = {
      id: `loan-${Date.now()}`,
      employeeId: loanEmpId,
      title: loanTitle,
      totalAmount: loanTotal,
      installmentsCount: loanCount,
      monthlyInstallment,
      paidInstallments: 0,
      remainingAmount: loanTotal,
      startYear: currentLaw.year,
      startMonth: 8,
      isActive: true,
    };
    onAddLoan(newLoan);
    setNotice(`وام جدید با قسط ماهانه ${formatToman(monthlyInstallment)} تومان ثبت شد و به‌طور خودکار در فیش حقوقی کسر می‌گردد.`);
    setTimeout(() => setNotice(null), 5000);
  };

  // مجموع ذخیره سنوات تعهدشده به کل پرسنل
  const totalSeveranceReserve = employees.reduce(
    (sum, emp) => sum + emp.agreedBaseMonthly * Math.max(1, emp.previousYearsExperience),
    0
  );

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
          <button
            onClick={() => setActiveTab('daily_base')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'daily_base'
                ? 'bg-[#163B6D] text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Award className="w-4 h-4" />
            <span>الف) مدیریت پایه سنوات ماهانه/روزانه</span>
          </button>
          <button
            onClick={() => setActiveTab('end_of_service')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'end_of_service'
                ? 'bg-[#163B6D] text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Briefcase className="w-4 h-4" />
            <span>ب) سنوات پایان کار (ماده ۲۴)، عیدی و تسویه‌حساب</span>
          </button>
          <button
            onClick={() => setActiveTab('loans')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'loans'
                ? 'bg-[#163B6D] text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <CreditCard className="w-4 h-4" />
            <span>ج) مدیریت وام، اقساط و مساعده</span>
          </button>
        </div>

        <div className="text-xs font-bold text-slate-700 dark:text-slate-300">
          ذخیره سنوات پایان کار تعهدشده کارگاه:{' '}
          <span className="text-blue-700 dark:text-blue-400 tabular-nums">
            {formatToman(totalSeveranceReserve)} تومان
          </span>
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {activeTab === 'daily_base' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              الف) جدول استحقاق و مبالغ «پایه سنوات» کارکنان (مستقل از سنوات پایان خدمت ماده ۲۴)
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              پایه سنوات جزء مزد ثابت/مبنا بوده و پس از تکمیل یک سال سابقه در کارگاه یا طبق جدول طبقه‌بندی مشاغل به صورت روزانه/ماهانه پرداخت می‌شود.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-3 px-3 text-right">نام کارمند</th>
                  <th className="py-3 px-3 text-center">تاریخ شروع همکاری</th>
                  <th className="py-3 px-3 text-center">سنوات سابقه (سال)</th>
                  <th className="py-3 px-3 text-center">وضعیت استحقاق قانونی</th>
                  <th className="py-3 px-3 text-center">پایه سنوات روزانه (تومان)</th>
                  <th className="py-3 px-3 text-center">پایه سنوات ماهانه ۳۰ روزه (تومان)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {employees.map((emp) => {
                  const eligible = emp.previousYearsExperience >= 1;
                  const dailySen = Math.round(emp.agreedSeniorityMonthly / 30);
                  return (
                    <tr key={emp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-3 font-bold text-slate-900 dark:text-white">
                        {emp.fullName}
                      </td>
                      <td className="py-3 px-3 text-center tabular-nums">
                        {toPersianDigits(emp.startDate)}
                      </td>
                      <td className="py-3 px-3 text-center font-bold tabular-nums">
                        {toPersianDigits(emp.previousYearsExperience)} سال
                      </td>
                      <td className="py-3 px-3 text-center">
                        {eligible ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-bold">
                            واجد شرایط دریافت پایه سنوات
                          </span>
                        ) : (
                          <span className="text-amber-600 font-bold">زیر ۱ سال سابقه</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center tabular-nums font-semibold">
                        {formatToman(dailySen)}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <input
                          type="number"
                          value={emp.agreedSeniorityMonthly}
                          onChange={(e) =>
                            onUpdateEmployeeSeniority(emp.id, Number(e.target.value))
                          }
                          className="w-36 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-center font-bold tabular-nums"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'end_of_service' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleRegisterSettlement}
            className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Calculator className="w-5 h-5 text-blue-600" />
              <span>محاسبه سنوات پایان کار (ماده ۲۴ قانون کار)، عیدی و تسویه‌حساب نهایی</span>
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold mb-1">انتخاب کارمند</label>
                <select
                  value={selectedEmpId}
                  onChange={(e) => setSelectedEmpId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} (حقوق مبنا: {formatToman(emp.agreedBaseMonthly)} تومان)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">تاریخ پایان همکاری / تسویه</label>
                <input
                  type="text"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">
                  کل روزهای سابقه خدمت (معادل {toPersianDigits(livePreviewSettlement.serviceYearsExact)} سال)
                </label>
                <input
                  type="number"
                  min={1}
                  value={totalServiceDays}
                  onChange={(e) => setTotalServiceDays(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">
                  روزهای کارکرد در سال جاری (جهت محاسبه عیدی و پاداش)
                </label>
                <input
                  type="number"
                  min={0}
                  max={366}
                  value={currentYearWorkDays}
                  onChange={(e) => setCurrentYearWorkDays(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">مانده مرخصی قابل بازخرید (روز)</label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  value={unusedLeaveDays}
                  onChange={(e) => setUnusedLeaveDays(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">حقوق معوقه / سایر مطالبات (تومان)</label>
                <input
                  type="number"
                  min={0}
                  value={delayedSalary}
                  onChange={(e) => setDelayedSalary(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-bold mb-1">کسورات نهایی و تسویه بدهی وام (تومان)</label>
                <input
                  type="number"
                  min={0}
                  value={finalDeductions}
                  onChange={(e) => setFinalDeductions(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums"
                />
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold cursor-pointer"
            >
              ثبت قطعی برگ تسویه‌حساب و سنوات پایان کار
            </button>
          </form>

          {/* جزئیات تسویه‌حساب */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-3">
              ریز محاسبات مزایای پایان خدمت ({selectedEmployee.fullName})
            </h3>

            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">آخرین حقوق مبنای قانونی (ماده ۲۴):</span>
                <span className="font-bold tabular-nums">
                  {formatToman(livePreviewSettlement.lastLegalBaseMonthly)} تومان
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">
                  سنوات پایان کار ({toPersianDigits(livePreviewSettlement.serviceYearsExact)} سال):
                </span>
                <span className="font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {formatToman(livePreviewSettlement.severancePayTotal)} تومان
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">
                  عیدی و پاداش ({toPersianDigits(currentYearWorkDays)} روز کارکرد سال):
                </span>
                <span className="font-bold tabular-nums">
                  {formatToman(livePreviewSettlement.eidiPayTotal)} تومان
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-400">
                  بازخرید {toPersianDigits(unusedLeaveDays)} روز مرخصی استحقاقی:
                </span>
                <span className="font-bold tabular-nums">
                  {formatToman(livePreviewSettlement.unusedLeavePay)} تومان
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-100 dark:border-slate-800 text-rose-600">
                <span>کسورات نهایی تسویه‌حساب:</span>
                <span className="font-bold tabular-nums">
                  {formatToman(livePreviewSettlement.finalDeductions)} تومان
                </span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#133863] text-white space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-xs">خالص قابل پرداخت تسویه‌حساب:</span>
                <span className="text-base font-extrabold tabular-nums">
                  {formatToman(livePreviewSettlement.netSettlementPayable)} تومان
                </span>
              </div>
              <div className="text-[11px] opacity-85 pt-1 border-t border-white/15">
                به حروف: {numberToPersianWords(livePreviewSettlement.netSettlementPayable, 'تومان')}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'loans' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              فهرست وام‌ها و اقساط فعال کارکنان
            </h3>
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2.5 px-3 text-right">کارمند</th>
                  <th className="py-2.5 px-3 text-right">عنوان وام</th>
                  <th className="py-2.5 px-3 text-center">مبلغ کل</th>
                  <th className="py-2.5 px-3 text-center">قسط ماهانه</th>
                  <th className="py-2.5 px-3 text-center">مانده بدهی</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {loans.map((ln) => {
                  const emp = employees.find((e) => e.id === ln.employeeId);
                  return (
                    <tr key={ln.id}>
                      <td className="py-2.5 px-3 font-bold">{emp?.fullName || '—'}</td>
                      <td className="py-2.5 px-3">{ln.title}</td>
                      <td className="py-2.5 px-3 text-center tabular-nums">
                        {formatToman(ln.totalAmount)}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold text-rose-600 tabular-nums">
                        {formatToman(ln.monthlyInstallment)}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold tabular-nums">
                        {formatToman(ln.remainingAmount)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <form
            onSubmit={handleCreateLoan}
            className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4"
          >
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-600" />
              <span>تعریف وام جدید و تقسیط خودکار</span>
            </h3>
            <div>
              <label className="block text-xs font-bold mb-1">انتخاب کارمند</label>
              <select
                value={loanEmpId}
                onChange={(e) => setLoanEmpId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
              >
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">عنوان وام</label>
              <input
                type="text"
                value={loanTitle}
                onChange={(e) => setLoanTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold mb-1">مبلغ کل وام (تومان)</label>
                <input
                  type="number"
                  value={loanTotal}
                  onChange={(e) => setLoanTotal(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">تعداد اقساط (ماه)</label>
                <input
                  type="number"
                  min={1}
                  value={loanCount}
                  onChange={(e) => setLoanCount(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold cursor-pointer"
            >
              ثبت وام و اعمال در فیش حقوقی
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
