import { SeniorityTableView } from './SeniorityTableView';
import type { SeniorityTable } from '../types/payroll';
import { resolveSeniorityBase } from '../utils/seniorityBase';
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
  EmploymentContractTemplate,
  EndOfServiceSettlement,
} from '../types/payroll';
import { calculateEndOfServiceSettlement } from '../utils/payrollEngine';
import { createLoanFacility, formatJalaliDateString } from '../utils/loanEngine';
import { formatToman, numberToPersianWords, toPersianDigits } from '../utils/numberToPersianWords';
import { PersianDatePicker } from './PersianDatePicker';
import { SmartNumberInput } from './SmartNumberInput';

interface SeveranceAndSettlementViewProps {
  employees: Employee[];
  contracts: EmploymentContractTemplate[];
  currentLaw: AnnualLaw;
  periodYear: number;
  annualLaws: Record<number, AnnualLaw>;
  onSaveTable: (year: number, table?: SeniorityTable) => void;
  settlements: EndOfServiceSettlement[];
  onAddSettlement: (s: EndOfServiceSettlement) => void;
  loans: EmployeeLoan[];
  onAddLoan: (loan: EmployeeLoan) => void;
  onOpenLoansModule?: () => void;
}

export const SeveranceAndSettlementView: React.FC<SeveranceAndSettlementViewProps> = ({
  employees,
  contracts,
  currentLaw, periodYear, annualLaws, onSaveTable,
  settlements,
  onAddSettlement,
  loans,
  onAddLoan,
  onOpenLoansModule,
}) => {
  const [activeTab, setActiveTab] = useState<'daily_base' | 'end_of_service' | 'loans' | 'table'>('daily_base');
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

  const resolveEmployeeContract = (emp: Employee): EmploymentContractTemplate | undefined =>
    contracts.find((c) => c.id === emp.currentContractId);

  const resolveEmployeeBaseMonthly = (emp: Employee): number => {
    const cnt = resolveEmployeeContract(emp);
    if (cnt?.method === 'labor_law') return currentLaw.minMonthlyWage;
    if (cnt?.baseMonthlySalary && cnt.baseMonthlySalary > 0) return cnt.baseMonthlySalary;
    if (emp.agreedBaseMonthly && emp.agreedBaseMonthly > 0) return emp.agreedBaseMonthly;
    return currentLaw.minMonthlyWage;
  };

  const selectedEmployee = employees.find((e) => e.id === selectedEmpId) || employees[0];

  const table = <SeniorityTableView laws={annualLaws} initialYear={periodYear} onSave={onSaveTable} />;
  if (employees.length === 0 || !selectedEmployee) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-3">
        <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
          <Award className="w-7 h-7" />
        </div>
        <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
          هنوز پرسنلی برای محاسبه سنوات و تسویه‌حساب ثبت نشده است
        </h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
          ابتدا در بخش «پرسنل و کارگاه» کارکنان خود را ثبت نمایید تا امکان محاسبه پایه سنوات، سنوات پایان کار، عیدی و مدیریت وام فعال شود.
        </p>
        {table}
      </div>
    );
  }

  const selectedEmployeeContract = resolveEmployeeContract(selectedEmployee);

  const livePreviewSettlement = calculateEndOfServiceSettlement({
    employee: selectedEmployee,
    contract: selectedEmployeeContract,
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
    onAddSettlement({ ...livePreviewSettlement, isSeedData: false });
    setNotice(
      `برگ تسویه‌حساب و سنوات پایان کار (ماده ۲۴) برای «${selectedEmployee.fullName}» به مبلغ خالص ${formatToman(livePreviewSettlement.netSettlementPayable)} تومان صادر و ثبت شد.`
    );
    setTimeout(() => setNotice(null), 5000);
  };

  const handleCreateLoan = (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmp =
      employees.find((emp) => emp.id === loanEmpId) || selectedEmployee;
    const newLoan = createLoanFacility({
      employee: targetEmp,
      type: 'loan',
      title: loanTitle,
      totalAmount: loanTotal,
      paymentDate: formatJalaliDateString(currentLaw.year, 8, 1),
      installmentsCount: Math.max(1, loanCount),
      startYear: currentLaw.year,
      startMonth: 8,
      intervalMonths: 1,
      isSeedData: false,
    });
    onAddLoan(newLoan);
    setNotice(
      `وام جدید با قسط ماهانه ${formatToman(newLoan.monthlyInstallment)} تومان و برنامه ${toPersianDigits(newLoan.installmentsCount)} قسط ثبت شد؛ هنگام ثبت کارکرد ماهانه با تأیید کارفرما قابل کسر از حقوق است.`
    );
    setTimeout(() => setNotice(null), 5000);
  };

  // مجموع ذخیره سنوات تعهدشده به پرسنل فعال بر مبنای سنوات تکمیل‌شده و حقوق پایه قرارداد فعال هر کارمند
  const totalSeveranceReserve = employees.reduce(
    (sum, emp) =>
      emp.isActive
        ? sum + resolveEmployeeBaseMonthly(emp) * Math.max(0, emp.previousYearsExperience || 0)
        : sum,
    0
  );

  return (
    <div className="space-y-4">
      <div className="bg-gradient-to-l from-[#12335D] to-[#1D4E89] dark:from-[#0F294A] dark:to-[#183C6E] text-white rounded-2xl border border-[#1E4F8A]/40 shadow-sm px-4 py-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 text-sky-200 flex items-center justify-center shrink-0">
              <Award className="w-4 h-4" />
            </div>
            <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
              سنوات و تسویه‌حساب
            </h2>
          </div>

          <div
            title="مجموع ذخیره سنوات سنوات تکمیل‌شده پرسنل فعال بر مبنای حقوق پایه قرارداد جاری"
            className="text-xs font-bold text-white bg-white/15 px-3 py-1.5 rounded-xl border border-white/20"
          >
            ذخیره سنوات پرسنل فعال:{' '}
            <span className="text-sky-200 tabular-nums font-extrabold">
              {formatToman(totalSeveranceReserve)} تومان
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-stretch sm:items-center gap-1.5 p-1 bg-white/10 rounded-xl border border-white/15">
          <button
            onClick={() => setActiveTab('daily_base')}
            className={`inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'daily_base'
                ? 'bg-white text-[#12335D] shadow-sm'
                : 'text-white/90 hover:bg-white/15'
            }`}
          >
            <Award className="w-3.5 h-3.5 shrink-0" />
            <span>الف) وضعیت پایه سنوات</span>
          </button>
          <button
            onClick={() => setActiveTab('end_of_service')}
            className={`inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'end_of_service'
                ? 'bg-white text-[#12335D] shadow-sm'
                : 'text-white/90 hover:bg-white/15'
            }`}
          >
            <Briefcase className="w-3.5 h-3.5 shrink-0" />
            <span>ب) سنوات پایان کار (ماده ۲۴)، عیدی و تسویه‌حساب</span>
          </button>
          <button
            onClick={() => {
              if (onOpenLoansModule) {
                onOpenLoansModule();
              } else {
                setActiveTab('loans');
              }
            }}
            className={`inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'loans'
                ? 'bg-white text-[#12335D] shadow-sm'
                : 'text-white/90 hover:bg-white/15'
            }`}
          >
            <CreditCard className="w-3.5 h-3.5 shrink-0" />
            <span>ج) ماژول مساعده‌ها و وام‌ها</span>
          </button>
          <button
            onClick={() => setActiveTab('table')}
            className={`inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 py-2 sm:py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeTab === 'table'
                ? 'bg-white text-[#12335D] shadow-sm'
                : 'text-white/90 hover:bg-white/15'
            }`}
          >
            <Award className="w-3.5 h-3.5 shrink-0" />
            <span>جدول پایه سنوات</span>
          </button>
        </div>
      </div>

      {activeTab === 'table' && table}
      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {activeTab === 'daily_base' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-4">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              الف) جدول استحقاق و مبالغ «پایه سنوات» کارکنان (خوانده‌شده از قرارداد کاری و قوانین سالانه)
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              پایه سنوات بر اساس سال‌های کامل سابقه در همین کارگاه محاسبه می‌شود. در سال‌های ۱۴۰۴ و ۱۴۰۵ نرخ‌های جدول تجمیعی کارگاه‌های فاقد طبقه‌بندی و گروه یک بر مبلغ ثابت اولویت دارند.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-3 px-3 text-right">نام کارمند</th>
                  <th className="py-3 px-3 text-right">قرارداد فعال</th>
                  <th className="py-3 px-3 text-center">تاریخ شروع همکاری</th>
                  <th className="py-3 px-3 text-center">سابقه (سال)</th>
                  <th className="py-3 px-3 text-center">وضعیت استحقاق قانونی</th>
                  <th className="py-3 px-3 text-center">پایه سنوات روزانه (تومان)</th>
                  <th className="py-3 px-3 text-center">پایه سنوات ماهانه ۳۰ روزه</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {employees.map((emp) => {
                  const cnt = resolveEmployeeContract(emp);
                  const eligible = emp.previousYearsExperience >= 1;
                  const { monthlyToman: monthlySen, dailyRial, warning } = resolveSeniorityBase(emp, currentLaw, cnt, null, periodYear);
                  const dailySen = dailyRial != null ? dailyRial / 10 : Math.round(monthlySen / 30);
                  return (
                    <tr key={emp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-3 font-bold text-slate-900 dark:text-white">
                        {emp.fullName}
                      </td>
                      <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                        {cnt?.title || '—'}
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
                        {dailySen.toLocaleString('fa-IR', { maximumFractionDigits: 0 })}
                      </td>
                      <td className="py-3 px-3 text-center font-extrabold tabular-nums text-[#163B6D] dark:text-sky-300">
                        {formatToman(monthlySen)} تومان
                        {warning && <div className="text-amber-700 text-xs">{warning}</div>}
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
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
          <form
            onSubmit={handleRegisterSettlement}
            className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-4"
          >
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Calculator className="w-5 h-5 text-blue-600 shrink-0" />
              <span>محاسبه سنوات پایان کار (ماده ۲۴ قانون کار)، عیدی و تسویه‌حساب نهایی</span>
            </h3>

            <div className="grid grid-cols-2 gap-2.5 sm:gap-4">
              <div className="col-span-2 sm:col-span-1">
                <label className="block text-[11px] sm:text-xs font-bold mb-1">انتخاب کارمند</label>
                <select
                  value={selectedEmpId}
                  onChange={(e) => setSelectedEmpId(e.target.value)}
                  className="w-full px-2.5 sm:px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.fullName} (مبنای قرارداد: {formatToman(resolveEmployeeBaseMonthly(emp))} تومان)
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-span-2 sm:col-span-1">
                <label className="block text-[11px] sm:text-xs font-bold mb-1">تاریخ پایان همکاری / تسویه</label>
                <PersianDatePicker
                  value={endDate}
                  onChange={setEndDate}
                  placeholder="1405/12/29"
                  ariaLabel="تاریخ پایان همکاری یا تسویه"
                  inputClassName="py-2 bg-slate-50 dark:bg-slate-800"
                />
              </div>

              <div>
                <label className="block text-[11px] sm:text-xs font-bold mb-1 leading-snug">
                  کل روزهای سابقه ({toPersianDigits(livePreviewSettlement.serviceYearsExact)} سال)
                </label>
                <SmartNumberInput
                  min={1}
                  allowDecimal={false}
                  value={totalServiceDays}
                  onChange={(val) => setTotalServiceDays(Math.max(1, Math.round(val)))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">
                  روزهای کارکرد در سال جاری (جهت محاسبه عیدی و پاداش)
                </label>
                <SmartNumberInput
                  min={0}
                  max={366}
                  allowDecimal={false}
                  value={currentYearWorkDays}
                  onChange={(val) => setCurrentYearWorkDays(Math.round(val))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">مانده مرخصی قابل بازخرید (روز)</label>
                <SmartNumberInput
                  min={0}
                  allowDecimal={true}
                  value={unusedLeaveDays}
                  onChange={setUnusedLeaveDays}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">حقوق معوقه / سایر مطالبات (تومان)</label>
                <SmartNumberInput
                  min={0}
                  allowDecimal={false}
                  value={delayedSalary}
                  onChange={(val) => setDelayedSalary(Math.round(val))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">سایر مطالبات توافقی (تومان)</label>
                <SmartNumberInput
                  min={0}
                  allowDecimal={false}
                  value={otherClaims}
                  onChange={(val) => setOtherClaims(Math.round(val))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums"
                />
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">کسورات نهایی و تسویه بدهی وام (تومان)</label>
                <SmartNumberInput
                  min={0}
                  allowDecimal={false}
                  value={finalDeductions}
                  onChange={(val) => setFinalDeductions(Math.round(val))}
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
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-4">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white border-b border-slate-200 dark:border-slate-800 pb-3">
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

            {settlements.length > 0 && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
                <div className="text-xs font-bold text-slate-600 dark:text-slate-400">
                  سوابق تسویه‌حساب ثبت‌شده ({toPersianDigits(settlements.length)} مورد):
                </div>
                {settlements.slice(0, 3).map((st) => (
                  <div
                    key={st.id}
                    className="flex justify-between text-[11px] p-2 rounded-lg bg-slate-50 dark:bg-slate-800"
                  >
                    <span className="font-bold">{st.employeeName}</span>
                    <span className="tabular-nums text-emerald-700 dark:text-emerald-400 font-bold">
                      {formatToman(st.netSettlementPayable)} تومان
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'loans' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-4">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              فهرست وام‌ها و اقساط فعال کارکنان
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-xs border-collapse">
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
          </div>

          <form
            onSubmit={handleCreateLoan}
            className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-4"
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
                  type="text"
                  inputMode="numeric"
                  value={loanTotal === 0 ? '' : String(loanTotal)}
                  onChange={(e) => {
                    const cleaned = String(e.target.value)
                      .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
                      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
                      .replace(/[^0-9]/g, '');
                    setLoanTotal(cleaned ? Math.max(0, Number(cleaned)) : 0);
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1">تعداد اقساط (ماه)</label>
                <SmartNumberInput
                  min={1}
                  allowDecimal={false}
                  value={loanCount}
                  onChange={(val) => setLoanCount(Math.max(1, Math.round(val)))}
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
