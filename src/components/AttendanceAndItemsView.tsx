import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  AlertTriangle,
  CheckCircle2,
  Save,
  RotateCcw,
  Lock,
  Layers,
  FileSignature,
  Eye,
  X,
  History,
  ShieldCheck,
  CalendarDays,
  Calculator,
  Info,
} from 'lucide-react';
import {
  AnnualLaw,
  AttendanceRecord,
  AttendanceRevisionEntry,
  Employee,
  EmployeeLoan,
  EmployeeSalaryItemOverride,
  EmploymentContractTemplate,
  FinalizedPayslipRecord,
  FiscalYearRecord,
  SalaryItemConfig,
  Workshop,
} from '../types/payroll';
import {
  calculateMonthlyDutyHours,
  calculateMonthlyPayroll,
  computeAttendanceDeficitBreakdown,
  getContractDailyWorkHours,
  getContractWorkingDaysPerWeek,
  getShiftPatternLabel,
  getShiftRotationLabel,
  getShiftRotationPercent,
  LEGAL_WEEKLY_HOURS,
  resolveContractForPeriod,
} from '../utils/payrollEngine';
import {
  formatToman,
  getMonthName,
  PERSIAN_MONTHS,
  toPersianDigits,
} from '../utils/numberToPersianWords';
import { PayslipA4View } from './PayslipA4View';

interface AttendanceAndItemsViewProps {
  employees: Employee[];
  workshops: Workshop[];
  contracts: EmploymentContractTemplate[];
  selectedEmployeeId: string;
  onSelectEmployee: (id: string) => void;
  fiscalYears: FiscalYearRecord[];
  selectedYear: number;
  onSelectYear: (year: number) => void;
  selectedMonth: number;
  onSelectMonth: (month: number) => void;
  savedAttendance?: AttendanceRecord;
  fallbackAttendance?: AttendanceRecord;
  onSaveAttendance: (att: AttendanceRecord) => void;
  salaryItemConfigs: SalaryItemConfig[];
  salaryItemOverrides: EmployeeSalaryItemOverride[];
  loans: EmployeeLoan[];
  finalizedRecord?: FinalizedPayslipRecord;
  onFinalizePayslip?: (payroll: ReturnType<typeof calculateMonthlyPayroll>) => void;
  currentLaw: AnnualLaw;
}

const CONTRACT_TYPE_LABELS: Record<string, string> = {
  full_time: 'تمام‌وقت',
  part_time: 'پاره‌وقت',
  hourly: 'ساعتی',
  daily: 'روزمزد',
};

function buildInitialDraft(
  base: AttendanceRecord,
  contract: EmploymentContractTemplate | undefined,
  law: AnnualLaw
): AttendanceRecord {
  const weeklyHours = contract?.weeklyWorkHours ?? base.weeklyWorkHours ?? LEGAL_WEEKLY_HOURS;
  const dailyHours = getContractDailyWorkHours(contract, law);
  const workingDaysPerWeek = getContractWorkingDaysPerWeek(contract);
  const standardMonthDays = base.standardMonthDays || 30;
  const actualWorkDays = base.actualWorkDays ?? standardMonthDays;
  const weeklyPaidFridays = base.weeklyPaidFridays ?? 4;
  const officialHolidayDays = base.officialHolidayDays ?? 1;

  const autoDuty = calculateMonthlyDutyHours({
    calendarEmploymentDays: actualWorkDays,
    weeklyPaidFridays,
    officialHolidayDays,
    dailyWorkHours: dailyHours,
    workingDaysPerWeek,
  });

  const monthlyDutyHours =
    base.monthlyDutyHours !== undefined && base.monthlyDutyHours > 0
      ? base.monthlyDutyHours
      : autoDuty;

  const scheduledWorkHours =
    base.scheduledWorkHours !== undefined && base.scheduledWorkHours >= 0
      ? base.scheduledWorkHours
      : monthlyDutyHours;

  const shiftPercent = contract
    ? getShiftRotationPercent(contract.shiftRotationType)
    : base.shiftWorkPercent ?? 0;

  return {
    ...base,
    standardMonthDays,
    calculationBaseDays: base.calculationBaseDays ?? standardMonthDays,
    weeklyWorkHours: weeklyHours,
    actualWorkDays,
    weeklyPaidFridays,
    officialHolidayDays,
    monthlyDutyHours,
    scheduledWorkHours,
    missionType: base.missionType ?? (base.missionHours > 0 && base.missionDays === 0 ? 'hourly' : 'daily'),
    paidLeaveHours:
      base.paidLeaveHours !== undefined
        ? base.paidLeaveHours
        : Number(((base.paidLeaveDays || 0) * dailyHours).toFixed(2)),
    sickLeaveHours:
      base.sickLeaveHours !== undefined
        ? base.sickLeaveHours
        : Number(((base.sickLeaveDays || 0) * dailyHours).toFixed(2)),
    unpaidLeaveHours:
      base.unpaidLeaveHours !== undefined
        ? base.unpaidLeaveHours
        : Number(((base.unpaidLeaveDays || 0) * dailyHours).toFixed(2)),
    absenceHours:
      base.absenceHours !== undefined
        ? base.absenceHours
        : Number(((base.absenceDays || 0) * dailyHours).toFixed(2)),
    shiftWorkPercent: shiftPercent,
    verifiedShiftRotation:
      base.verifiedShiftRotation !== undefined
        ? base.verifiedShiftRotation
        : contract?.shiftRotationType !== 'fixed',
    approvedDeficitHours: base.approvedDeficitHours ?? 0,
    deductibleDeficitHours: base.deductibleDeficitHours,
    manualAdjustmentReason: base.manualAdjustmentReason ?? '',
  };
}

export const AttendanceAndItemsView: React.FC<AttendanceAndItemsViewProps> = ({
  employees,
  workshops,
  contracts,
  selectedEmployeeId,
  onSelectEmployee,
  fiscalYears,
  selectedYear,
  onSelectYear,
  selectedMonth,
  onSelectMonth,
  savedAttendance,
  fallbackAttendance,
  onSaveAttendance,
  salaryItemConfigs,
  salaryItemOverrides,
  loans,
  finalizedRecord,
  onFinalizePayslip,
  currentLaw,
}) => {
  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === selectedEmployeeId) || employees[0],
    [employees, selectedEmployeeId]
  );

  const resolvedContract = useMemo(() => {
    if (!selectedEmployee) return undefined;
    return resolveContractForPeriod(selectedEmployee, contracts, selectedYear, selectedMonth);
  }, [selectedEmployee, contracts, selectedYear, selectedMonth]);

  const employeeWorkshop = useMemo(() => {
    if (!selectedEmployee) return workshops[0];
    return workshops.find((w) => w.id === selectedEmployee.workshopId) || workshops[0];
  }, [selectedEmployee, workshops]);

  const sourceRecord = savedAttendance || fallbackAttendance;
  const periodKey = `${selectedEmployee?.id || ''}-${selectedYear}-${selectedMonth}-${savedAttendance?.submittedAt || savedAttendance?.id || 'draft'}`;

  const [attDraft, setAttDraft] = useState<AttendanceRecord | undefined>(() =>
    sourceRecord ? buildInitialDraft(sourceRecord, resolvedContract, currentLaw) : undefined
  );
  const [dutyAutoSync, setDutyAutoSync] = useState<boolean>(true);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [showPayslipPreview, setShowPayslipPreview] = useState<boolean>(false);
  const [showRevisionHistory, setShowRevisionHistory] = useState<boolean>(false);

  // همگام‌سازی پیش‌نویس فقط هنگام تغییر کارمند، سال، ماه یا نسخه ذخیره‌شده
  useEffect(() => {
    if (sourceRecord) {
      const initialized = buildInitialDraft(sourceRecord, resolvedContract, currentLaw);
      setAttDraft(initialized);
      setDutyAutoSync(true);
      setHasUnsavedChanges(false);
      setValidationError(null);
    } else {
      setAttDraft(undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodKey]);

  const contractDailyHours = useMemo(
    () => getContractDailyWorkHours(resolvedContract, currentLaw),
    [resolvedContract, currentLaw]
  );
  const contractWorkingDaysPerWeek = useMemo(
    () => getContractWorkingDaysPerWeek(resolvedContract),
    [resolvedContract]
  );

  const autoCalendarDutyHours = useMemo(() => {
    if (!attDraft) return 0;
    return calculateMonthlyDutyHours({
      calendarEmploymentDays: attDraft.actualWorkDays,
      weeklyPaidFridays: attDraft.weeklyPaidFridays,
      officialHolidayDays: attDraft.officialHolidayDays,
      dailyWorkHours: contractDailyHours,
      workingDaysPerWeek: contractWorkingDaysPerWeek,
    });
  }, [
    attDraft,
    contractDailyHours,
    contractWorkingDaysPerWeek,
  ]);

  const deficitBreakdown = useMemo(() => {
    if (!attDraft) return undefined;
    return computeAttendanceDeficitBreakdown({
      attendance: attDraft,
      contract: resolvedContract,
      law: currentLaw,
    });
  }, [attDraft, resolvedContract, currentLaw]);

  // محاسبه کاملاً زنده (Live) روی پیش‌نویس بدون ذخیره خودکار در پایگاه داده
  const livePayroll = useMemo(() => {
    if (!selectedEmployee || !employeeWorkshop || !attDraft) return undefined;
    return calculateMonthlyPayroll({
      employee: selectedEmployee,
      workshop: employeeWorkshop,
      contract: resolvedContract,
      attendance: attDraft,
      law: currentLaw,
      itemConfigs: salaryItemConfigs,
      salaryItemOverrides,
      loans,
      finalizedRecord,
    });
  }, [
    selectedEmployee,
    employeeWorkshop,
    resolvedContract,
    attDraft,
    currentLaw,
    salaryItemConfigs,
    salaryItemOverrides,
    loans,
    finalizedRecord,
  ]);

  const isLocked = Boolean(finalizedRecord);
  const isEditingExistingSaved = Boolean(savedAttendance && !savedAttendance.isSeedData);

  const updateDraft = (updater: (prev: AttendanceRecord) => AttendanceRecord) => {
    if (isLocked) return;
    setAttDraft((prev) => {
      if (!prev) return prev;
      const next = updater(prev);
      return next;
    });
    setHasUnsavedChanges(true);
    setValidationError(null);
  };

  const handlePeriodCalendarChange = (
    field: 'actualWorkDays' | 'weeklyPaidFridays' | 'officialHolidayDays' | 'standardMonthDays',
    value: number
  ) => {
    updateDraft((prev) => {
      const safeVal = Math.max(0, value);
      const next: AttendanceRecord = {
        ...prev,
        [field]: safeVal,
      };
      if (field === 'standardMonthDays') {
        next.calculationBaseDays = safeVal;
      }
      if (dutyAutoSync) {
        const nextDuty = calculateMonthlyDutyHours({
          calendarEmploymentDays: next.actualWorkDays,
          weeklyPaidFridays: next.weeklyPaidFridays,
          officialHolidayDays: next.officialHolidayDays,
          dailyWorkHours: contractDailyHours,
          workingDaysPerWeek: contractWorkingDaysPerWeek,
        });
        const prevWasSyncedToDuty =
          prev.scheduledWorkHours === undefined ||
          Math.abs((prev.scheduledWorkHours ?? 0) - (prev.monthlyDutyHours ?? 0)) < 0.05;
        next.monthlyDutyHours = nextDuty;
        if (prevWasSyncedToDuty) {
          next.scheduledWorkHours = nextDuty;
        }
      }
      return next;
    });
  };

  const handleResetToSaved = () => {
    if (!sourceRecord) return;
    setAttDraft(buildInitialDraft(sourceRecord, resolvedContract, currentLaw));
    setDutyAutoSync(true);
    setHasUnsavedChanges(false);
    setValidationError(null);
  };

  const handleSubmitAttendance = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!attDraft || !selectedEmployee || !deficitBreakdown) return;

    if (isLocked) {
      setValidationError(
        'فیش حقوقی این ماه به‌صورت قطعی ثبت و قفل شده است و کارکرد آن قابل تغییر نیست.'
      );
      return;
    }

    if (!resolvedContract) {
      setValidationError(
        'برای این کارمند در دوره انتخابی هیچ قرارداد معتبری تعریف نشده است. ابتدا در بخش «پرسنل و کارگاه» قرارداد معتبر اختصاص دهید.'
      );
      return;
    }

    if (attDraft.actualWorkDays > attDraft.standardMonthDays) {
      setValidationError(
        'تعداد روزهای تقویمی اشتغال نمی‌تواند بیشتر از روزهای مبنای محاسبه ماه باشد.'
      );
      return;
    }

    if (
      isEditingExistingSaved &&
      hasUnsavedChanges &&
      !(attDraft.manualAdjustmentReason || '').trim()
    ) {
      setValidationError(
        'برای ثبت ویرایش روی کارکرد ذخیره‌شده قبلی، وارد کردن «علت اصلاح / ویرایش کارکرد» الزامی است تا تاریخچه بازبینی به‌صورت دقیق ثبت شود.'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const prevHistory: AttendanceRevisionEntry[] = savedAttendance?.revisionHistory
      ? [...savedAttendance.revisionHistory]
      : [];

    if (isEditingExistingSaved && savedAttendance) {
      prevHistory.unshift({
        editedAt: nowIso,
        editedBy: 'مدیر سیستم',
        reason:
          (attDraft.manualAdjustmentReason || '').trim() || 'اصلاح کارکرد ماهانه',
        previousActualWorkHours: savedAttendance.actualWorkHours,
        newActualWorkHours: attDraft.actualWorkHours,
        previousDeductibleDeficitHours:
          savedAttendance.deductibleDeficitHours ?? savedAttendance.undertimeHours ?? 0,
        newDeductibleDeficitHours: deficitBreakdown.deductibleDeficitHours,
      });
    }

    const finalRecord: AttendanceRecord = {
      ...attDraft,
      id: savedAttendance?.id || `att-${selectedEmployee.id}-${selectedYear}-${selectedMonth}`,
      employeeId: selectedEmployee.id,
      year: selectedYear,
      month: selectedMonth,
      weeklyWorkHours: resolvedContract.weeklyWorkHours,
      calculationBaseDays: attDraft.calculationBaseDays ?? attDraft.standardMonthDays,
      monthlyDutyHours: deficitBreakdown.monthlyDutyHours,
      scheduledWorkHours: deficitBreakdown.scheduledWorkHours,
      employerCausedDeficitHours: deficitBreakdown.employerCausedDeficitHours,
      employeeCausedDeficitHours: deficitBreakdown.employeeCausedDeficitHours,
      approvedDeficitHours: deficitBreakdown.approvedDeficitHours,
      deductibleDeficitHours: deficitBreakdown.deductibleDeficitHours,
      unapprovedDeficitHours: deficitBreakdown.unapprovedDeficitHours,
      undertimeHours: deficitBreakdown.deductibleDeficitHours,
      paidLeaveDays: Number(((attDraft.paidLeaveHours || 0) / Math.max(contractDailyHours, 1)).toFixed(2)),
      sickLeaveDays: Number(((attDraft.sickLeaveHours || 0) / Math.max(contractDailyHours, 1)).toFixed(2)),
      unpaidLeaveDays: Number(((attDraft.unpaidLeaveHours || 0) / Math.max(contractDailyHours, 1)).toFixed(2)),
      absenceDays: Number(((attDraft.absenceHours || 0) / Math.max(contractDailyHours, 1)).toFixed(2)),
      shiftWorkPercent: getShiftRotationPercent(resolvedContract.shiftRotationType),
      isSubmitted: true,
      submittedAt: nowIso,
      revisionHistory: prevHistory.slice(0, 30),
      isSeedData: false,
    };

    onSaveAttendance(finalRecord);
    setAttDraft(finalRecord);
    setHasUnsavedChanges(false);
    setValidationError(null);
    setSavedNotice(
      `کارکرد ماه ${getMonthName(selectedMonth)} ${toPersianDigits(selectedYear)} برای «${selectedEmployee.fullName}» با موفقیت ثبت نهایی شد.`
    );
    setTimeout(() => setSavedNotice(null), 5000);
  };

  if (employees.length === 0 || !selectedEmployee || !attDraft || !livePayroll || !deficitBreakdown) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-3">
        <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
          <Clock className="w-7 h-7" />
        </div>
        <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
          هنوز پرسنلی برای ثبت کارکرد ماهانه تعریف نشده است
        </h3>
        <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
          ابتدا در بخش «پرسنل و کارگاه» کارگاه، قرارداد و پرسنل خود را ثبت نمایید تا فرم کارکرد ماهانه و پنل محاسبه زنده فعال شود.
        </p>
      </div>
    );
  }

  const activeFiscalYears = [...fiscalYears]
    .filter((fy) => fy.isActive || fy.year === selectedYear)
    .sort((a, b) => a.year - b.year);

  const payBasisLabel =
    resolvedContract?.payBasis === 'hourly' || resolvedContract?.contractType === 'hourly'
      ? 'ساعتی'
      : 'ماهانه';

  const shiftHasRotation =
    resolvedContract && resolvedContract.shiftRotationType !== 'fixed';

  return (
    <div className="space-y-5">
      {/* نوار انتخاب کارمند، سال مالی و ماه محاسبه */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#163B6D] text-white flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              ثبت کارکرد ماهانه و محاسبه زنده حقوق
            </h2>
            <p className="text-[11px] text-slate-500 mt-0.5">
              اطلاعات قرارداد به‌صورت خودکار بارگذاری می‌شود؛ خروجی سمت چپ زنده محاسبه شده و تا پیش از ثبت نهایی در پایگاه داده ذخیره نمی‌گردد.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <select
            value={selectedEmployee.id}
            onChange={(e) => onSelectEmployee(e.target.value)}
            aria-label="انتخاب پرسنل"
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold min-w-[200px]"
          >
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.fullName} (کد: {toPersianDigits(emp.personnelCode)})
                {!emp.isActive ? ' [غیرفعال]' : ''}
              </option>
            ))}
          </select>

          <select
            value={selectedYear}
            onChange={(e) => onSelectYear(Number(e.target.value))}
            aria-label="انتخاب سال مالی"
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
          >
            {activeFiscalYears.map((fy) => (
              <option key={fy.year} value={fy.year}>
                سال {toPersianDigits(fy.year)}
              </option>
            ))}
          </select>

          <select
            value={selectedMonth}
            onChange={(e) => onSelectMonth(Number(e.target.value))}
            aria-label="انتخاب ماه"
            className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
          >
            {PERSIAN_MONTHS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* اعلان‌های وضعیت */}
      {savedNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {validationError && (
        <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{validationError}</span>
        </div>
      )}

      {isLocked && (
        <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-300 dark:border-blue-800 text-blue-900 dark:text-blue-200 text-xs font-bold flex items-center gap-2">
          <Lock className="w-4 h-4 text-blue-600 shrink-0" />
          <span>
            فیش حقوقی {getMonthName(selectedMonth)} {toPersianDigits(selectedYear)} برای «
            {selectedEmployee.fullName}» به صورت قطعی ثبت و قفل شده است؛ فرم کارکرد این دوره فقط برای مشاهده باز است و تغییر نمی‌کند.
          </span>
        </div>
      )}

      {/* چیدمان دو ستونه: فرم کارکرد در راست + پنل محاسبه زنده Sticky در چپ */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* ستون راست: فرم ساختاریافته ۴ بخشی */}
        <form
          onSubmit={handleSubmitAttendance}
          className="xl:col-span-7 space-y-5"
        >
          {/* بخش الف: اطلاعات قرارداد (فقط خواندنی / بارگذاری خودکار) */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <FileSignature className="w-4 h-4 text-[#163B6D] dark:text-sky-400" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  الف) اطلاعات قرارداد فعال (بارگذاری خودکار — فقط خواندنی)
                </h3>
              </div>
              {resolvedContract ? (
                <span className="text-[11px] font-bold text-[#163B6D] dark:text-sky-300 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900 px-2.5 py-1 rounded-lg tabular-nums">
                  کد قرارداد: {resolvedContract.code}
                </span>
              ) : (
                <span className="text-[11px] font-bold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg">
                  فاقد قرارداد معتبر در این دوره
                </span>
              )}
            </div>

            {resolvedContract ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 col-span-2 sm:col-span-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] text-slate-500">عنوان قرارداد معتبر دوره</div>
                    <div className="font-extrabold text-slate-900 dark:text-white mt-0.5">
                      {resolvedContract.title}
                    </div>
                  </div>
                  <div className="text-left">
                    <div className="text-[10px] text-slate-500">مبنای پرداخت و وضعیت</div>
                    <div className="font-bold text-[#163B6D] dark:text-sky-300 mt-0.5">
                      {payBasisLabel} · {CONTRACT_TYPE_LABELS[resolvedContract.contractType] || resolvedContract.contractType}
                    </div>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
                  <div className="text-[10px] text-slate-500">ساعات کار هفتگی</div>
                  <div className="font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                    {toPersianDigits(resolvedContract.weeklyWorkHours)} ساعت
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
                  <div className="text-[10px] text-slate-500">ساعات کار روزانه قرارداد</div>
                  <div className="font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                    {toPersianDigits(Number(contractDailyHours.toFixed(2)))} ساعت ({toPersianDigits(contractWorkingDaysPerWeek)} روز/هفته)
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900">
                  <div className="text-[10px] text-slate-500">ضریب پاره‌وقت قرارداد</div>
                  <div className="font-extrabold text-[#163B6D] dark:text-sky-300 tabular-nums mt-0.5">
                    {toPersianDigits((livePayroll.partTimeCoefficient * 100).toFixed(2))}٪ ({toPersianDigits(livePayroll.partTimeCoefficient.toFixed(4))})
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
                  <div className="text-[10px] text-slate-500">الگوی شیفت کاری</div>
                  <div className="font-bold text-slate-800 dark:text-slate-200 mt-0.5">
                    {getShiftPatternLabel(resolvedContract.shiftPattern)}
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
                  <div className="text-[10px] text-slate-500">نوع نوبت‌کاری (ماده ۵۶)</div>
                  <div className="font-bold text-slate-800 dark:text-slate-200 mt-0.5">
                    {getShiftRotationLabel(resolvedContract.shiftRotationType)}
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
                  <div className="text-[10px] text-slate-500">تاریخ شروع قرارداد / نرخ ساعت عادی</div>
                  <div className="font-bold text-slate-800 dark:text-slate-200 tabular-nums mt-0.5">
                    {toPersianDigits(selectedEmployee.contractStartDate || resolvedContract.validFrom)} ·{' '}
                    {formatToman(livePayroll.normalHourlyRate)} ت
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200 font-semibold">
                برای این کارمند در دوره انتخابی قرارداد معتبری یافت نشد. جهت محاسبه دقیق حقوق، از بخش «پرسنل و کارگاه» قرارداد فعال را به کارمند متصل کنید.
              </div>
            )}
          </section>

          {/* بخش ب: اطلاعات دوره محاسبه */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <CalendarDays className="w-4 h-4 text-[#163B6D] dark:text-sky-400" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  ب) اطلاعات دوره محاسبه — {getMonthName(selectedMonth)} {toPersianDigits(selectedYear)}
                </h3>
              </div>
              <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                ضریب کارکرد ماهانه: {toPersianDigits((livePayroll.monthlyWorkCoefficient * 100).toFixed(2))}٪
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  روزهای مبنای محاسبه ماه
                </label>
                <select
                  disabled={isLocked}
                  value={attDraft.standardMonthDays}
                  onChange={(e) =>
                    handlePeriodCalendarChange('standardMonthDays', Number(e.target.value))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums disabled:opacity-60"
                >
                  <option value={29}>۲۹ روز (اسفند غیرکبیسه)</option>
                  <option value={30}>۳۰ روز (نیمه دوم سال)</option>
                  <option value={31}>۳۱ روز (نیمه اول سال)</option>
                </select>
                <span className="block text-[10px] text-slate-500 mt-1">
                  مخرج کسر ضریب کارکرد ماهانه (مستقل از روز اشتغال)
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  روزهای تقویمی اشتغال در ماه
                </label>
                <input
                  type="number"
                  min={0}
                  max={attDraft.standardMonthDays}
                  disabled={isLocked}
                  value={attDraft.actualWorkDays}
                  onChange={(e) =>
                    handlePeriodCalendarChange('actualWorkDays', Number(e.target.value))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums disabled:opacity-60"
                />
                <span className="block text-[10px] text-slate-500 mt-1">
                  شامل جمعه‌های تعطیل با مزد در بازه اشتغال کارمند
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  جمعه‌های تعطیل هفتگی با مزد (ماده ۶۲)
                </label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  disabled={isLocked}
                  value={attDraft.weeklyPaidFridays}
                  onChange={(e) =>
                    handlePeriodCalendarChange('weeklyPaidFridays', Number(e.target.value))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  تعداد تعطیلات رسمی ماه
                </label>
                <input
                  type="number"
                  min={0}
                  max={10}
                  disabled={isLocked}
                  value={attDraft.officialHolidayDays}
                  onChange={(e) =>
                    handlePeriodCalendarChange('officialHolidayDays', Number(e.target.value))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    ساعات موظفی ماهانه
                  </label>
                  {!dutyAutoSync && !isLocked && (
                    <button
                      type="button"
                      onClick={() => {
                        setDutyAutoSync(true);
                        updateDraft((prev) => ({
                          ...prev,
                          monthlyDutyHours: autoCalendarDutyHours,
                        }));
                      }}
                      className="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer"
                    >
                      بازگشت به تقویم ({toPersianDigits(autoCalendarDutyHours)})
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  disabled={isLocked}
                  value={attDraft.monthlyDutyHours ?? autoCalendarDutyHours}
                  onChange={(e) => {
                    setDutyAutoSync(false);
                    updateDraft((prev) => ({
                      ...prev,
                      monthlyDutyHours: Math.max(0, Number(e.target.value)),
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-blue-300 dark:border-blue-800 bg-blue-50/50 dark:bg-slate-800 text-sm font-extrabold tabular-nums disabled:opacity-60"
                />
                <span className="block text-[10px] text-slate-500 mt-1 tabular-nums">
                  محاسبه تقویمی: ({toPersianDigits(attDraft.actualWorkDays)} − {toPersianDigits(attDraft.weeklyPaidFridays)} − {toPersianDigits(attDraft.officialHolidayDays)}) × {toPersianDigits(Number(contractDailyHours.toFixed(2)))} = {toPersianDigits(autoCalendarDutyHours)} ساعت
                </span>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    ساعات برنامه‌ریزی‌شده کارفرما
                  </label>
                  {!isLocked &&
                    Math.abs((attDraft.scheduledWorkHours ?? 0) - (attDraft.monthlyDutyHours ?? autoCalendarDutyHours)) > 0.05 && (
                      <button
                        type="button"
                        onClick={() =>
                          updateDraft((prev) => ({
                            ...prev,
                            scheduledWorkHours: prev.monthlyDutyHours ?? autoCalendarDutyHours,
                          }))
                        }
                        className="text-[10px] font-bold text-blue-600 hover:underline cursor-pointer"
                      >
                        همسان با موظفی
                      </button>
                    )}
                </div>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  disabled={isLocked}
                  value={attDraft.scheduledWorkHours ?? deficitBreakdown.monthlyDutyHours}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      scheduledWorkHours: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-slate-800 text-sm font-extrabold tabular-nums disabled:opacity-60"
                />
                <span className="block text-[10px] text-slate-500 mt-1">
                  اگر کمتر از موظفی باشد، اختلاف آن «کسری کارفرما» و غیرقابل کسر است
                </span>
              </div>
            </div>
          </section>

          {/* بخش ج: ثبت کارکرد و عدم حضور واقعی */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <Calculator className="w-4 h-4 text-[#163B6D] dark:text-sky-400" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  ج) ثبت کارکرد واقعی، فوق‌العاده‌ها و مرخصی / غیبت
                </h3>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  ساعات حضور و کارکرد واقعی
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  disabled={isLocked}
                  value={attDraft.actualWorkHours}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      actualWorkHours: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-extrabold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  ساعات اضافه‌کاری (ضریب {toPersianDigits(currentLaw.overtimeRatePercent)}٪)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  disabled={isLocked}
                  value={attDraft.overtimeHours}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      overtimeHours: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  ساعات شب‌کاری (ضریب {toPersianDigits(currentLaw.nightShiftRatePercent)}٪)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  disabled={isLocked}
                  value={attDraft.nightWorkHours}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      nightWorkHours: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  روزهای کار در روز جمعه
                </label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  disabled={isLocked}
                  value={attDraft.fridayWorkDays}
                  onChange={(e) => {
                    const fDays = Math.max(0, Number(e.target.value));
                    updateDraft((prev) => ({
                      ...prev,
                      fridayWorkDays: fDays,
                      fridayWorkHours: Number((fDays * contractDailyHours).toFixed(2)),
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  ساعات کار در روز جمعه (ضریب {toPersianDigits(currentLaw.fridayWorkRatePercent)}٪)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  disabled={isLocked}
                  value={attDraft.fridayWorkHours}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      fridayWorkHours: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              {/* مأموریت روزانه یا ساعتی */}
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                    مأموریت
                  </label>
                  <div className="flex items-center gap-1 text-[10px]">
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() =>
                        updateDraft((prev) => ({
                          ...prev,
                          missionType: 'daily',
                          missionHours: 0,
                        }))
                      }
                      className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                        (attDraft.missionType || 'daily') === 'daily'
                          ? 'bg-[#163B6D] text-white'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      روزانه
                    </button>
                    <button
                      type="button"
                      disabled={isLocked}
                      onClick={() =>
                        updateDraft((prev) => ({
                          ...prev,
                          missionType: 'hourly',
                          missionDays: 0,
                        }))
                      }
                      className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                        attDraft.missionType === 'hourly'
                          ? 'bg-[#163B6D] text-white'
                          : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-slate-700'
                      }`}
                    >
                      ساعتی
                    </button>
                  </div>
                </div>
                {(attDraft.missionType || 'daily') === 'daily' ? (
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    disabled={isLocked}
                    placeholder="تعداد روز مأموریت"
                    value={attDraft.missionDays}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        missionDays: Math.max(0, Number(e.target.value)),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-bold tabular-nums disabled:opacity-60"
                  />
                ) : (
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    disabled={isLocked}
                    placeholder="ساعات مأموریت"
                    value={attDraft.missionHours}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        missionHours: Math.max(0, Number(e.target.value)),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-bold tabular-nums disabled:opacity-60"
                  />
                )}
              </div>

              {/* مرخصی‌ها و غیبت */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  مرخصی استحقاقی با حقوق (ساعت)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  disabled={isLocked}
                  value={attDraft.paidLeaveHours ?? 0}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      paidLeaveHours: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  مرخصی استعلاجی با حقوق (ساعت)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  disabled={isLocked}
                  value={attDraft.sickLeaveHours ?? 0}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      sickLeaveHours: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-rose-700 dark:text-rose-300 mb-1">
                  مرخصی بدون حقوق (ساعت)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  disabled={isLocked}
                  value={attDraft.unpaidLeaveHours ?? 0}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      unpaidLeaveHours: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/40 dark:bg-slate-800 text-sm font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-rose-700 dark:text-rose-300 mb-1">
                  ساعات غیبت غیرمجاز
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  disabled={isLocked}
                  value={attDraft.absenceHours ?? 0}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      absenceHours: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50/40 dark:bg-slate-800 text-sm font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              {/* اقلام مالی متغیر ماه */}
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  پاداش ماهانه (تومان)
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={isLocked}
                  value={attDraft.agreedBonus}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      agreedBonus: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  سایر مزایای توافقی (تومان)
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={isLocked}
                  value={attDraft.otherBenefits}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      otherBenefits: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  مساعده دریافتی ماه جاری (تومان)
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={isLocked}
                  value={attDraft.advancePayment}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      advancePayment: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  سایر کسورات (تومان)
                </label>
                <input
                  type="number"
                  min={0}
                  disabled={isLocked}
                  value={attDraft.otherDeductions}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      otherDeductions: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums disabled:opacity-60"
                />
              </div>
            </div>

            {/* کنترل احراز گردش واقعی شیفت برای نوبت‌کاری ماده ۵۶ */}
            {shiftHasRotation && (
              <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-start gap-2.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isLocked}
                    checked={Boolean(attDraft.verifiedShiftRotation)}
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        verifiedShiftRotation: e.target.checked,
                      }))
                    }
                    className="w-4 h-4 mt-0.5 accent-[#163B6D] cursor-pointer"
                  />
                  <div>
                    <div className="font-extrabold text-slate-900 dark:text-white">
                      احراز گردش واقعی شیفت در این ماه (شرط قانونی ماده ۵۶)
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                      نوع نوبت‌کاری قرارداد: {getShiftRotationLabel(resolvedContract!.shiftRotationType)}. در صورت عدم احراز گردش واقعی، فوق‌العاده نوبت‌کاری در این ماه صفر محاسبه می‌شود.
                    </div>
                  </div>
                </label>
                <span
                  className={`text-[11px] font-extrabold px-2.5 py-1 rounded-lg ${
                    livePayroll.shiftAllowanceVerified
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                  }`}
                >
                  {livePayroll.shiftAllowanceVerified
                    ? `فعال (${toPersianDigits(getShiftRotationPercent(resolvedContract!.shiftRotationType))}٪)`
                    : 'تعلیق (عدم احراز گردش)'}
                </span>
              </div>
            )}
          </section>

          {/* بخش د: تفکیک علل کسری کار */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#163B6D] dark:text-sky-400" />
                <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  د) تفکیک علل کسری کار و کنترل عدم کسر مضاعف
                </h3>
              </div>
              <span className="text-[11px] text-slate-500 tabular-nums">
                مجموع ساعات قابل قبول (حضور + مرخصی باحقوق + مأموریت):{' '}
                <strong className="text-slate-800 dark:text-slate-200">
                  {toPersianDigits(deficitBreakdown.acceptableWorkedHours)} ساعت
                </strong>
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
              {/* ۱. کسری ناشی از کارفرما */}
              <div className="p-3.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 space-y-1">
                <div className="text-[11px] font-bold text-emerald-900 dark:text-emerald-200">
                  ۱. کسری ناشی از کمبود شیفت کارفرما
                </div>
                <div className="text-lg font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {toPersianDigits(deficitBreakdown.employerCausedDeficitHours)} ساعت
                </div>
                <div className="text-[10px] text-emerald-700/80 dark:text-emerald-400">
                  محافظت‌شده — هرگز از حقوق کارمند کسر نمی‌شود
                </div>
              </div>

              {/* ۲. کسری ناشی از کارمند */}
              <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 space-y-1">
                <div className="text-[11px] font-bold text-amber-900 dark:text-amber-200">
                  ۲. کل کسری ناشی از کارمند
                </div>
                <div className="text-lg font-extrabold text-amber-800 dark:text-amber-300 tabular-nums">
                  {toPersianDigits(deficitBreakdown.employeeCausedDeficitHours)} ساعت
                </div>
                <div className="text-[10px] text-amber-800/80 dark:text-amber-400">
                  اختلاف برنامه کارفرما با حضور قابل قبول (بدون دوگانه‌سازی غیبت)
                </div>
              </div>

              {/* ۵. کسری تأییدنشده */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-1">
                <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  ۵. کسری تأییدنشده (در انتظار بررسی)
                </div>
                <div className="text-lg font-extrabold text-slate-900 dark:text-white tabular-nums">
                  {toPersianDigits(deficitBreakdown.unapprovedDeficitHours)} ساعت
                </div>
                <div className="text-[10px] text-slate-500">
                  تعیین‌تکلیف نشده — تا زمان تأیید از حقوق کسر نمی‌شود
                </div>
              </div>

              {/* ۳. کسری مجاز / مورد تأیید */}
              <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1.5">
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  ۳. کسری مجاز / مورد تأیید (ساعت)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  disabled={isLocked}
                  value={attDraft.approvedDeficitHours ?? 0}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      approvedDeficitHours: Math.max(0, Number(e.target.value)),
                    }))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-bold tabular-nums disabled:opacity-60"
                />
                <span className="block text-[10px] text-slate-500">
                  کسری پذیرفته‌شده توسط مدیریت (بدون کسر حقوق)
                </span>
              </div>

              {/* ۴. کسری قابل کسر از حقوق */}
              <div className="p-3 rounded-xl bg-rose-50/40 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/70 space-y-1.5 sm:col-span-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] font-bold text-rose-800 dark:text-rose-200">
                    ۴. ساعات کسری قابل کسر از حقوق (تأییدشده)
                  </label>
                  {!isLocked && (
                    <button
                      type="button"
                      onClick={() => {
                        const autoDeductible = Number(
                          Math.max(
                            0,
                            deficitBreakdown.employeeCausedDeficitHours -
                              (attDraft.approvedDeficitHours ?? 0)
                          ).toFixed(2)
                        );
                        updateDraft((prev) => ({
                          ...prev,
                          deductibleDeficitHours: autoDeductible,
                        }));
                      }}
                      className="text-[10px] font-bold text-rose-700 dark:text-rose-300 hover:underline cursor-pointer"
                    >
                      تنظیم خودکار از مانده کسری کارمند
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    disabled={isLocked}
                    value={
                      attDraft.deductibleDeficitHours !== undefined
                        ? attDraft.deductibleDeficitHours
                        : deficitBreakdown.deductibleDeficitHours
                    }
                    onChange={(e) =>
                      updateDraft((prev) => ({
                        ...prev,
                        deductibleDeficitHours: Math.max(0, Number(e.target.value)),
                      }))
                    }
                    className="w-36 px-2.5 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 text-sm font-extrabold tabular-nums text-rose-800 dark:text-rose-200 disabled:opacity-60"
                  />
                  <div className="text-[11px] text-rose-700 dark:text-rose-300 font-bold tabular-nums">
                    مبلغ کسر کار: {formatToman(livePayroll.workDeficitDeduction)} تومان
                    <span className="block text-[10px] font-normal text-slate-500">
                      بر مبنای نرخ ساعت عادی قرارداد ({formatToman(livePayroll.normalHourlyRate)} تومان/ساعت)
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* هشدارهای تناقض و کنترل کیفیت کارکرد */}
            {(deficitBreakdown.consistencyWarnings.length > 0 ||
              livePayroll.warnings.length > 0) && (
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs space-y-1.5">
                {Array.from(
                  new Set([...deficitBreakdown.consistencyWarnings, ...livePayroll.warnings])
                ).map((w, idx) => (
                  <div key={idx} className="flex items-start gap-2 font-semibold">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            {/* علت اصلاح دستی و توضیحات */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  علت اصلاح دستی / ویرایش کارکرد{' '}
                  {isEditingExistingSaved && hasUnsavedChanges && (
                    <span className="text-rose-600">*</span>
                  )}
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={attDraft.manualAdjustmentReason || ''}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      manualAdjustmentReason: e.target.value,
                    }))
                  }
                  placeholder="مثلاً: تأیید کمبود شیفت کارفرما یا اصلاح ساعات مأموریت"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  توضیحات درج در فیش حقوقی
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={attDraft.description}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold disabled:opacity-60"
                />
              </div>
            </div>
          </section>

          {/* تاریخچه ویرایش‌های کارکرد ذخیره‌شده */}
          {savedAttendance?.revisionHistory && savedAttendance.revisionHistory.length > 0 && (
            <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <button
                type="button"
                onClick={() => setShowRevisionHistory((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-extrabold text-slate-800 dark:text-slate-200 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <History className="w-4 h-4 text-blue-600" />
                  <span>
                    تاریخچه ویرایش‌های کارکرد این دوره ({toPersianDigits(savedAttendance.revisionHistory.length)} مورد)
                  </span>
                </span>
                <span className="text-blue-600">{showRevisionHistory ? 'بستن' : 'مشاهده جزئیات'}</span>
              </button>

              {showRevisionHistory && (
                <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px]">
                  {savedAttendance.revisionHistory.map((rev, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <div className="font-bold text-slate-800 dark:text-slate-200">
                          {rev.reason}
                        </div>
                        <div className="text-slate-500 mt-0.5 tabular-nums">
                          توسط {rev.editedBy} · حضور: {toPersianDigits(rev.previousActualWorkHours)} ←{' '}
                          {toPersianDigits(rev.newActualWorkHours)} ساعت · کسری قابل کسر:{' '}
                          {toPersianDigits(rev.previousDeductibleDeficitHours)} ←{' '}
                          {toPersianDigits(rev.newDeductibleDeficitHours)} ساعت
                        </div>
                      </div>
                      <span className="text-[10px] text-slate-400 tabular-nums" dir="ltr">
                        {rev.editedAt.slice(0, 16).replace('T', ' ')}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </form>

        {/* ستون چپ: پنل زنده محاسبه حقوق (Sticky روی دسکتاپ، بدون ذخیره خودکار) */}
        <aside className="xl:col-span-5 xl:sticky xl:top-0 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#163B6D] dark:text-sky-400" />
              <span>پنل زنده محاسبه حقوق</span>
            </h3>
            {isLocked ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 bg-blue-50 dark:bg-blue-950/60 dark:text-blue-300 px-2.5 py-1 rounded-lg">
                <Lock className="w-3 h-3" /> قطعی و قفل‌شده
              </span>
            ) : hasUnsavedChanges ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-amber-100 dark:bg-amber-950/60 dark:text-amber-300 px-2.5 py-1 rounded-lg">
                <Info className="w-3 h-3" /> پیش‌نمایش زنده (ذخیره‌نشده)
              </span>
            ) : savedAttendance && !savedAttendance.isSeedData ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 px-2.5 py-1 rounded-lg">
                <CheckCircle2 className="w-3 h-3" /> مطابق نسخه ثبت‌شده
              </span>
            ) : (
              <span className="text-[11px] font-bold text-slate-500 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-lg">
                پیش‌نویس دوره
              </span>
            )}
          </div>

          {/* الف) خلاصه کارکرد و کسری‌ها */}
          <div className="grid grid-cols-3 gap-2 text-[11px]">
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
              <div className="text-slate-500">ضریب پاره‌وقت</div>
              <div className="font-extrabold text-[#163B6D] dark:text-sky-300 tabular-nums mt-0.5">
                {toPersianDigits((livePayroll.partTimeCoefficient * 100).toFixed(2))}٪
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
              <div className="text-slate-500">ضریب ماهانه</div>
              <div className="font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums mt-0.5">
                {toPersianDigits((livePayroll.monthlyWorkCoefficient * 100).toFixed(2))}٪
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
              <div className="text-slate-500">ضریب نهایی</div>
              <div className="font-extrabold text-slate-900 dark:text-white tabular-nums mt-0.5">
                {toPersianDigits((livePayroll.finalCoefficient * 100).toFixed(2))}٪
              </div>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-[11px] grid grid-cols-2 gap-y-1.5 gap-x-3 tabular-nums">
            <div className="flex justify-between">
              <span className="text-slate-500">موظفی ماه:</span>
              <span className="font-bold">{toPersianDigits(livePayroll.monthlyDutyHours)} ساعت</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">برنامه کارفرما:</span>
              <span className="font-bold">{toPersianDigits(livePayroll.scheduledWorkHours)} ساعت</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">کسری کارفرما (معاف):</span>
              <span className="font-bold text-emerald-700 dark:text-emerald-400">
                {toPersianDigits(livePayroll.employerCausedDeficitHours)} ساعت
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">کسری قابل کسر:</span>
              <span className="font-bold text-rose-600 dark:text-rose-400">
                {toPersianDigits(livePayroll.deductibleDeficitHours)} ساعت
              </span>
            </div>
          </div>

          {/* ب) خلاصه حقوق و مزایا */}
          <div className="space-y-1.5 text-xs max-h-60 overflow-y-auto pl-1">
            {livePayroll.earnings.map((e) => (
              <div
                key={e.code}
                className="py-1.5 border-b border-slate-100 dark:border-slate-800 space-y-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-800 dark:text-slate-200">{e.title}</span>
                  <span className="font-extrabold tabular-nums text-slate-900 dark:text-white">
                    {formatToman(e.amount)} تومان
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
                  <span className="truncate">{e.coefficientLabel}</span>
                  {e.baseAmount > 0 && e.baseAmount !== e.amount && (
                    <span className="tabular-nums shrink-0">
                      مبنا: {formatToman(e.baseAmount)}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* ج) مشمول بیمه و مالیات + کسورات */}
          <div className="grid grid-cols-2 gap-2 text-[11px] pt-1">
            <div className="p-2.5 rounded-xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900">
              <div className="text-slate-500">جمع مشمول بیمه</div>
              <div className="font-extrabold text-[#163B6D] dark:text-sky-300 tabular-nums mt-0.5">
                {formatToman(livePayroll.insurableSalary)} ت
              </div>
            </div>
            <div className="p-2.5 rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-900">
              <div className="text-slate-500">جمع مشمول مالیات</div>
              <div className="font-extrabold text-indigo-800 dark:text-indigo-300 tabular-nums mt-0.5">
                {formatToman(livePayroll.taxableSalary)} ت
              </div>
            </div>
          </div>

          <div className="pt-2 space-y-1.5 text-xs border-t border-slate-200 dark:border-slate-800">
            <div className="flex justify-between font-bold text-slate-800 dark:text-slate-200">
              <span>جمع حقوق و مزایا (ناخالص):</span>
              <span className="tabular-nums">{formatToman(livePayroll.grossSalary)} تومان</span>
            </div>
            {livePayroll.workDeficitDeduction > 0 && (
              <div className="flex justify-between text-rose-600 font-semibold">
                <span>کسر کار قابل کسر ({toPersianDigits(livePayroll.deductibleDeficitHours)} ساعت):</span>
                <span className="tabular-nums">
                  {formatToman(livePayroll.workDeficitDeduction)} تومان
                </span>
              </div>
            )}
            <div className="flex justify-between text-rose-600 font-semibold">
              <span>بیمه سهم کارگر (۷٪):</span>
              <span className="tabular-nums">{formatToman(livePayroll.workerInsurance)} تومان</span>
            </div>
            <div className="flex justify-between text-rose-600 font-semibold">
              <span>مالیات حقوق:</span>
              <span className="tabular-nums">{formatToman(livePayroll.incomeTax)} تومان</span>
            </div>
            {livePayroll.advanceDeduction > 0 && (
              <div className="flex justify-between text-rose-600">
                <span>مساعده:</span>
                <span className="tabular-nums">{formatToman(livePayroll.advanceDeduction)} تومان</span>
              </div>
            )}
            {livePayroll.loanDeduction > 0 && (
              <div className="flex justify-between text-rose-600">
                <span>قسط وام:</span>
                <span className="tabular-nums">{formatToman(livePayroll.loanDeduction)} تومان</span>
              </div>
            )}
            <div className="flex justify-between text-slate-500 text-[11px]">
              <span>بیمه کارفرما و بیکاری (۲۳٪ — سهم کارفرما):</span>
              <span className="tabular-nums">
                {formatToman(livePayroll.employerInsurance + livePayroll.unemploymentInsurance)} تومان
              </span>
            </div>
            <div className="flex justify-between text-rose-700 dark:text-rose-400 font-extrabold pt-1 border-t border-slate-100 dark:border-slate-800">
              <span>مجموع کل کسورات:</span>
              <span className="tabular-nums">{formatToman(livePayroll.totalDeductions)} تومان</span>
            </div>
          </div>

          {/* د) خالص پرداختی نهایی */}
          <div className="p-4 rounded-xl bg-[#133863] text-white space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs opacity-90">خالص پرداختی نهایی:</span>
              <span className="text-lg font-extrabold tabular-nums">
                {formatToman(livePayroll.netPayable)} تومان
              </span>
            </div>
            <div className="text-[11px] opacity-85 pt-1.5 border-t border-white/15 leading-relaxed">
              به حروف: {livePayroll.netPayableInWords}
            </div>
          </div>

          {/* دکمه‌های اقدام: ثبت نهایی، پیش‌نمایش فیش و بازگردانی */}
          <div className="space-y-2 pt-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isLocked}
                onClick={() => handleSubmitAttendance()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#163B6D] hover:bg-[#102C54] disabled:opacity-50 text-white text-xs font-extrabold shadow-sm cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>ثبت نهایی کارکرد</span>
              </button>

              <button
                type="button"
                onClick={() => setShowPayslipPreview(true)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#163B6D] dark:border-sky-500 text-[#163B6D] dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-xs font-extrabold cursor-pointer"
              >
                <Eye className="w-4 h-4" />
                <span>پیش‌نمایش فیش حقوقی</span>
              </button>
            </div>

            {hasUnsavedChanges && !isLocked && (
              <button
                type="button"
                onClick={handleResetToSaved}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-bold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>لغو تغییرات و بازگشت به نسخه ذخیره‌شده</span>
              </button>
            )}
          </div>
        </aside>
      </div>

      {/* مودال پیش‌نمایش فیش حقوقی قبل از ثبت نهایی */}
      {showPayslipPreview && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
          <div className="bg-[#F4F7FB] dark:bg-slate-950 rounded-2xl border border-slate-300 dark:border-slate-700 max-w-5xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <Eye className="w-5 h-5 text-[#163B6D] dark:text-sky-400" />
                <div>
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    پیش‌نمایش زنده فیش حقوقی — {selectedEmployee.fullName} ({getMonthName(selectedMonth)} {toPersianDigits(selectedYear)})
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    {hasUnsavedChanges
                      ? 'این پیش‌نمایش بر اساس تغییرات ذخیره‌نشده فرم کارکرد محاسبه شده است.'
                      : 'این پیش‌نمایش منطبق با نسخه ثبت‌شده کارکرد است.'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {hasUnsavedChanges && !isLocked && (
                  <button
                    type="button"
                    onClick={() => {
                      handleSubmitAttendance();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>ثبت نهایی کارکرد</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowPayslipPreview(false)}
                  className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 sm:p-6 overflow-y-auto flex-1">
              <PayslipA4View
                payroll={livePayroll}
                onFinalizePayslip={!hasUnsavedChanges ? onFinalizePayslip : undefined}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
