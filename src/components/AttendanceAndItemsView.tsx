import { InsuranceDaysPanel } from './InsuranceDaysPanel';
import { ArchiveButton, ArchiveTrigger } from './ArchiveButton';
import { periodId } from '../utils/archive';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  AlertTriangle,
  CheckCircle2,
  Save,
  RotateCcw,
  Lock,
  Unlock,
  Layers,
  FileSignature,
  Eye,
  ArrowRight,
  History,
  ShieldCheck,
  CalendarDays,
  Calculator,
  Info,
  FileEdit,
  Wallet,
  Search,
  RefreshCw,
  Trash2,
  X,
  Check,
} from 'lucide-react';
import { SmartNumberInput } from './SmartNumberInput';
import {
  AnnualLaw,
  AttendanceDeletionAuditLog,
  AttendanceInstallmentDeduction,
  AttendanceRecord,
  AttendanceRevisionEntry,
  CalculatedPayrollResult,
  Employee,
  EmployeeLoan,
  EmployeeSalaryItemOverride,
  EmploymentContractTemplate,
  FinalizedPayslipRecord,
  FiscalYearRecord,
  PayrollRefreshComparisonResult,
  SalaryItemConfig,
  Workshop,
} from '../types/payroll';
import {
  calculateMonthlyDutyBreakdown,
  calculateMonthlyDutyHours,
  calculateMonthlyPayroll,
  comparePayrollWithCurrentReferences,
  computeAttendanceDeficitBreakdown,
  formatPartTimeCoefficientPercent,
  getContractDailyWorkHours,
  getContractWorkingDaysList,
  getContractWorkingDaysPerWeek,
  getShiftPatternLabel,
  getShiftRotationLabel,
  getShiftRotationPercent,
  LEGAL_WEEKLY_HOURS,
  recalculateFinalizedPayslipWithFrozenContext,
  resolveAnnualLawForPeriod,
  resolveContractAssignmentForPeriod,
  resolveContractForPeriod,
  resolveSalaryItemConfigsForYear,
} from '../utils/payrollEngine';
import {
  formatToman,
  getMonthName,
  PERSIAN_MONTHS,
  toPersianDigits,
} from '../utils/numberToPersianWords';
import {
  buildAttendanceInstallmentSelections,
  getFacilityTypeLabel,
  recomputeLoanMetrics,
  toAbsoluteMonthIndex,
} from '../utils/loanEngine';
import { syncAutoCalculationNotes } from '../utils/payslipHelpers';
import { PayslipA4View } from './PayslipA4View';

export interface SaveAttendanceOptions {
  mode: 'draft' | 'final';
  payrollSnapshot?: CalculatedPayrollResult;
  isFinalizedEdit?: boolean;
}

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
  onSaveAttendance: (att: AttendanceRecord, options: SaveAttendanceOptions) => void;
  salaryItemConfigs: SalaryItemConfig[];
  salaryItemConfigsByYear?: Record<number, SalaryItemConfig[]>;
  salaryItemOverrides: EmployeeSalaryItemOverride[];
  loans: EmployeeLoan[];
  finalizedRecord?: FinalizedPayslipRecord;
  canDelete?: (a: AttendanceRecord) => boolean;
  allAttendanceRecords?: AttendanceRecord[];
  allFinalizedPayslips?: FinalizedPayslipRecord[];
  openFormSignal?: number;
  resetListSignal?: number;
  highlightedTarget?: {
    employeeId: string;
    year: number;
    month: number;
    signal: number;
  } | null;
  onClearHighlight?: () => void;
  onFinalizePayslip?: (payroll: CalculatedPayrollResult) => void;
  onOpenLoansModule?: () => void;
  currentLaw: AnnualLaw;
  annualLaws?: Record<number, AnnualLaw>;
  onDeleteAttendance?: (empId: string, year: number, month: number, reason?: string) => void;
  onBatchRefreshCalculations?: (
    items: Array<{
      attendance: AttendanceRecord;
      payrollSnapshot: CalculatedPayrollResult;
    }>
  ) => void;
  deletionAuditLogs?: AttendanceDeletionAuditLog[];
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
  law: AnnualLaw,
  employee?: Employee
): AttendanceRecord {
  const weeklyHours = contract?.weeklyWorkHours ?? base.weeklyWorkHours ?? LEGAL_WEEKLY_HOURS;
  const dailyHours = getContractDailyWorkHours(contract, law, employee);
  const workingDaysList = getContractWorkingDaysList(contract, employee);
  const workingDaysPerWeek = workingDaysList.length;

  const baseCalendar = calculateMonthlyDutyBreakdown({
    year: base.year,
    month: base.month,
    calendarEmploymentDays: base.actualWorkDays,
    weeklyPaidFridays: base.weeklyPaidFridays,
    officialHolidayDays: base.officialHolidayDays ?? 0,
    dailyWorkHours: dailyHours,
    workingDaysPerWeek,
    workingDaysList,
    contractStartDate: contract?.validFrom || employee?.contractStartDate,
    contractEndDate: contract?.validTo || employee?.contractEndDate,
    hireDate: employee?.hireDate || employee?.startDate,
  });

  const standardMonthDays = base.standardMonthDays || baseCalendar.monthDays;
  const actualWorkDays = base.actualWorkDays ?? baseCalendar.employedDays;
  const weeklyPaidFridays = base.weeklyPaidFridays ?? baseCalendar.calendarFridaysCount;
  const officialHolidayDays = base.officialHolidayDays ?? 0;

  const autoDuty = baseCalendar.monthlyDutyHours;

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
    missionType:
      base.missionType ?? (base.missionHours > 0 && base.missionDays === 0 ? 'hourly' : 'daily'),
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
  salaryItemConfigsByYear,
  salaryItemOverrides,
  loans,
  finalizedRecord,
  canDelete,
  allAttendanceRecords = [],
  allFinalizedPayslips = [],
  openFormSignal = 0,
  resetListSignal = 0,
  highlightedTarget = null,
  onClearHighlight,
  onFinalizePayslip,
  onOpenLoansModule,
  currentLaw,
  annualLaws,
  onDeleteAttendance,
  onBatchRefreshCalculations,
  deletionAuditLogs = [],
}) => {
  const [viewStep, setViewStep] = useState<'list' | 'form'>(() =>
    openFormSignal > 0 && !highlightedTarget ? 'form' : 'list'
  );
  const [listYearFilter, setListYearFilter] = useState<'all' | number>(
    highlightedTarget ? highlightedTarget.year : selectedYear
  );
  const [listWorkshopId, setListWorkshopId] = useState<string>('all');
  const [listMonthFilter, setListMonthFilter] = useState<'all' | number>(
    highlightedTarget ? highlightedTarget.month : selectedMonth
  );
  const [listSearchQuery, setListSearchQuery] = useState<string>('');
  const [listNotice, setListNotice] = useState<string | null>(null);
  const [showDeletionAuditHistory, setShowDeletionAuditHistory] = useState<boolean>(false);

  // وضعیت مودال حذف کارکرد (ثبت موقت یا ثبت نهایی)
  const [deleteModalTarget, setDeleteModalTarget] = useState<{
    employee: Employee;
    workshop?: Workshop;
    year: number;
    month: number;
    attRec?: AttendanceRecord;
    finRec?: FinalizedPayslipRecord;

  } | null>(null);
  const [deleteReasonInput, setDeleteReasonInput] = useState<string>('');

  // وضعیت بروزرسانی محاسبات تکی و گروهی
  const [useRefreshedReferenceContext, setUseRefreshedReferenceContext] =
    useState<boolean>(false);
  const [singleRefreshModalData, setSingleRefreshModalData] =
    useState<PayrollRefreshComparisonResult | null>(null);
  const [showUnchangedInSingleRefresh, setShowUnchangedInSingleRefresh] =
    useState<boolean>(false);
  const [batchRefreshModalItems, setBatchRefreshModalItems] = useState<Array<{
    rowKey: string;
    attendance: AttendanceRecord;
    comparison: PayrollRefreshComparisonResult;
    selected: boolean;
  }> | null>(null);

  useEffect(() => {
    setListYearFilter((prev) => (prev === 'all' ? 'all' : selectedYear));
  }, [selectedYear]);

  useEffect(() => {
    setListMonthFilter((prev) => (prev === 'all' ? 'all' : selectedMonth));
  }, [selectedMonth]);

  useEffect(() => {
    if (highlightedTarget) {
      setListYearFilter(highlightedTarget.year);
      setListMonthFilter(highlightedTarget.month);
      setListWorkshopId('all');
      setListSearchQuery('');
    }
  }, [highlightedTarget?.signal]);

  useEffect(() => {
    if (openFormSignal > 0) {
      setViewStep('form');
    }
  }, [openFormSignal]);

  useEffect(() => {
    if (resetListSignal > 0) {
      setViewStep('list');
      setShowPayslipPreview(false);
      if (!highlightedTarget) {
        setListYearFilter(selectedYear);
        setListWorkshopId('all');
        setListMonthFilter(selectedMonth);
        setListSearchQuery('');
      }
    }
  }, [resetListSignal, highlightedTarget, selectedYear, selectedMonth]);

  useEffect(() => {
    if (viewStep === 'list' && highlightedTarget) {
      const timer = setTimeout(() => {
        const el = document.querySelector('[data-payslip-highlighted="true"]');
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, 120);
      return () => clearTimeout(timer);
    }
  }, [viewStep, highlightedTarget?.signal]);

  const selectedEmployee = useMemo(
    () => employees.find((e) => e.id === selectedEmployeeId) || employees[0],
    [employees, selectedEmployeeId]
  );

  const resolvedContractAssignment = useMemo(() => {
    if (!selectedEmployee) return undefined;
    return resolveContractAssignmentForPeriod(selectedEmployee, selectedYear, selectedMonth);
  }, [selectedEmployee, selectedYear, selectedMonth]);

  const resolvedContract = useMemo(() => {
    if (!selectedEmployee) return undefined;
    return resolveContractForPeriod(selectedEmployee, contracts, selectedYear, selectedMonth);
  }, [selectedEmployee, contracts, selectedYear, selectedMonth]);

  // در صورت وجود فیش نهایی، تا زمانی که کاربر صریحاً «بروزرسانی محاسبات» را نزده باشد، زمینه تاریخی منجمد همان دوره مرجع انحصاری است
  const useFrozenSnapshotContext = Boolean(finalizedRecord && !useRefreshedReferenceContext);

  const effectiveEmployeeForPeriod = useMemo(
    () => (useFrozenSnapshotContext && finalizedRecord ? finalizedRecord.snapshot.employee : selectedEmployee),
    [useFrozenSnapshotContext, finalizedRecord, selectedEmployee]
  );
  const effectiveContractForPeriod = useMemo(
    () =>
      useFrozenSnapshotContext && finalizedRecord
        ? finalizedRecord.snapshot.contract || resolvedContract
        : resolvedContract,
    [useFrozenSnapshotContext, finalizedRecord, resolvedContract]
  );
  const effectiveAssignmentForPeriod = useMemo(
    () =>
      useFrozenSnapshotContext && finalizedRecord
        ? finalizedRecord.snapshot.contractAssignmentSnapshot || resolvedContractAssignment
        : resolvedContractAssignment,
    [useFrozenSnapshotContext, finalizedRecord, resolvedContractAssignment]
  );
  const periodAnnualLaw = useMemo(
    () => (annualLaws ? resolveAnnualLawForPeriod(selectedYear, annualLaws, fiscalYears) : currentLaw),
    [annualLaws, selectedYear, fiscalYears, currentLaw]
  );
  const periodSalaryItemConfigs = useMemo(
    () =>
      resolveSalaryItemConfigsForYear(
        selectedYear,
        salaryItemConfigsByYear,
        salaryItemConfigs,
        periodAnnualLaw
      ),
    [selectedYear, salaryItemConfigsByYear, salaryItemConfigs, periodAnnualLaw]
  );
  const effectiveLawForPeriod = useMemo(
    () => (useFrozenSnapshotContext && finalizedRecord ? finalizedRecord.snapshot.law : periodAnnualLaw),
    [useFrozenSnapshotContext, finalizedRecord, periodAnnualLaw]
  );

  const employeeWorkshop = useMemo(() => {
    if (useFrozenSnapshotContext && finalizedRecord) return finalizedRecord.snapshot.workshop;
    if (!selectedEmployee) return workshops[0];
    return workshops.find((w) => w.id === selectedEmployee.workshopId) || workshops[0];
  }, [useFrozenSnapshotContext, finalizedRecord, selectedEmployee, workshops]);

  const sourceRecord = savedAttendance?.archivedAt ? undefined : savedAttendance || fallbackAttendance;
  const periodKey = `${selectedEmployee?.id || ''}-${selectedYear}-${selectedMonth}-${savedAttendance?.archivedAt || ''}-${savedAttendance?.submittedAt || savedAttendance?.status || savedAttendance?.id || 'draft'}-${effectiveContractForPeriod?.id || 'none'}-${effectiveContractForPeriod?.weeklyWorkHours || 0}-${effectiveContractForPeriod?.dailyWorkHours || 0}-${effectiveContractForPeriod?.workingDaysPerWeek || 0}-${(effectiveContractForPeriod?.workingDaysList || []).join(',')}-${effectiveContractForPeriod?.shiftRotationType || 'fixed'}-${effectiveAssignmentForPeriod?.startDate || effectiveContractForPeriod?.validFrom || ''}-${effectiveAssignmentForPeriod?.endDate || effectiveContractForPeriod?.validTo || ''}-${effectiveContractForPeriod?.updatedAt || ''}`;

  const [attDraft, setAttDraft] = useState<AttendanceRecord | undefined>(() =>
    sourceRecord
      ? buildInitialDraft(sourceRecord, effectiveContractForPeriod, effectiveLawForPeriod, effectiveEmployeeForPeriod)
      : undefined
  );
  const [dutyAutoSync, setDutyAutoSync] = useState<boolean>(true);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);
  const [editingFinalizedUnlocked, setEditingFinalizedUnlocked] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [showPayslipPreview, setShowPayslipPreview] = useState<boolean>(false);
  const [showRevisionHistory, setShowRevisionHistory] = useState<boolean>(false);

  // همگام‌سازی پیش‌نویس فقط هنگام تغییر کارمند، سال، ماه یا نسخه ذخیره‌شده
  useEffect(() => {
    if (sourceRecord) {
      const initialized = buildInitialDraft(
        sourceRecord,
        effectiveContractForPeriod,
        effectiveLawForPeriod,
        effectiveEmployeeForPeriod
      );
      setAttDraft(initialized);
      setDutyAutoSync(true);
      setHasUnsavedChanges(false);
      setEditingFinalizedUnlocked(false);
      setUseRefreshedReferenceContext(false);
      setSingleRefreshModalData(null);
      setShowPayslipPreview(false);
      setValidationError(null);
    } else {
      setAttDraft(undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodKey]);

  const contractDailyHours = useMemo(
    () => getContractDailyWorkHours(effectiveContractForPeriod, effectiveLawForPeriod, effectiveEmployeeForPeriod),
    [effectiveContractForPeriod, effectiveLawForPeriod, effectiveEmployeeForPeriod]
  );
  const contractWorkingDaysList = useMemo(
    () => getContractWorkingDaysList(effectiveContractForPeriod, effectiveEmployeeForPeriod),
    [effectiveContractForPeriod, effectiveEmployeeForPeriod]
  );
  const contractWorkingDaysPerWeek = useMemo(
    () => getContractWorkingDaysPerWeek(effectiveContractForPeriod, effectiveEmployeeForPeriod),
    [effectiveContractForPeriod, effectiveEmployeeForPeriod]
  );

  const calendarDutyBreakdown = useMemo(() => {
    if (!attDraft) return undefined;
    return calculateMonthlyDutyBreakdown({
      year: attDraft.year,
      month: attDraft.month,
      calendarEmploymentDays: attDraft.actualWorkDays,
      weeklyPaidFridays: attDraft.weeklyPaidFridays,
      officialHolidayDays: attDraft.officialHolidayDays,
      dailyWorkHours: contractDailyHours,
      workingDaysPerWeek: contractWorkingDaysPerWeek,
      workingDaysList: contractWorkingDaysList,
      contractStartDate:
        effectiveAssignmentForPeriod?.startDate ||
        effectiveContractForPeriod?.validFrom ||
        effectiveEmployeeForPeriod?.contractStartDate,
      contractEndDate:
        effectiveAssignmentForPeriod?.endDate ||
        effectiveContractForPeriod?.validTo ||
        effectiveEmployeeForPeriod?.contractEndDate,
      hireDate: effectiveEmployeeForPeriod?.hireDate || effectiveEmployeeForPeriod?.startDate,
    });
  }, [
    attDraft,
    contractDailyHours,
    contractWorkingDaysPerWeek,
    contractWorkingDaysList,
    effectiveEmployeeForPeriod,
    effectiveContractForPeriod,
    effectiveAssignmentForPeriod,
  ]);

  const autoCalendarDutyHours = calendarDutyBreakdown?.monthlyDutyHours ?? 0;

  const deficitBreakdown = useMemo(() => {
    if (!attDraft) return undefined;
    return computeAttendanceDeficitBreakdown({
      attendance: attDraft,
      contract: effectiveContractForPeriod,
      law: effectiveLawForPeriod,
      employee: effectiveEmployeeForPeriod,
    });
  }, [attDraft, effectiveContractForPeriod, effectiveLawForPeriod, effectiveEmployeeForPeriod]);

  const hasFinalizedRecord = Boolean(finalizedRecord);
  const isLocked = hasFinalizedRecord && !editingFinalizedUnlocked;
  const isSavedDraft = Boolean(
    savedAttendance && !savedAttendance.isSeedData && savedAttendance.status === 'draft'
  );
  const isSavedFinal = Boolean(
    hasFinalizedRecord ||
      (savedAttendance &&
        !savedAttendance.isSeedData &&
        (savedAttendance.status === 'final' || savedAttendance.isSubmitted))
  );

  // همگام‌سازی خودکار اقساط سررسیدشده و معوق قابل کسر برای کارمند در ماه و سال جاری
  const reconciledInstallmentSelections = useMemo<AttendanceInstallmentDeduction[]>(() => {
    if (!selectedEmployee) return [];
    return buildAttendanceInstallmentSelections({
      loans,
      employeeId: selectedEmployee.id,
      year: selectedYear,
      month: selectedMonth,
      existingSelections: attDraft?.loanInstallmentDeductions,
    });
  }, [loans, selectedEmployee, selectedYear, selectedMonth, attDraft?.loanInstallmentDeductions]);

  const effectiveAttDraft = useMemo<AttendanceRecord | undefined>(() => {
    if (!attDraft) return undefined;
    return {
      ...attDraft,
      loanInstallmentDeductions: reconciledInstallmentSelections,
    };
  }, [attDraft, reconciledInstallmentSelections]);

  // محاسبه زنده روی پیش‌نویس؛ در حالت ویرایش کنترل‌شده روی دوره نهایی‌شده، تا قبل از تأیید «بروزرسانی محاسبات»، اسنپ‌شات منجمد حفظ می‌شود
  const livePayroll = useMemo(() => {
    if (savedAttendance?.archivedAt || !selectedEmployee || !employeeWorkshop || !effectiveAttDraft) return undefined;
    if (finalizedRecord && editingFinalizedUnlocked && !useRefreshedReferenceContext) {
      return recalculateFinalizedPayslipWithFrozenContext({
        finalizedRecord,
        revisedAttendance: effectiveAttDraft,
        loans,
        fallbackContracts: contracts,
        fallbackItemConfigs: periodSalaryItemConfigs,
        fallbackSalaryItemOverrides: salaryItemOverrides,
      });
    }
    return calculateMonthlyPayroll({
      employee: selectedEmployee,
      workshop: employeeWorkshop,
      contract: resolvedContract,
      contractAssignment: resolvedContractAssignment,
      attendance: effectiveAttDraft,
      law: periodAnnualLaw,
      itemConfigs: periodSalaryItemConfigs,
      salaryItemOverrides,
      loans,
      finalizedRecord: useRefreshedReferenceContext ? undefined : finalizedRecord,
    });
  }, [
    selectedEmployee,
    employeeWorkshop,
    resolvedContract,
    resolvedContractAssignment,
    effectiveAttDraft,
    savedAttendance?.archivedAt,
    periodAnnualLaw,
    contracts,
    periodSalaryItemConfigs,
    salaryItemOverrides,
    loans,
    finalizedRecord,
    editingFinalizedUnlocked,
    useRefreshedReferenceContext,
  ]);

  // انتقال خودکار توضیحات محاسباتی فیش حقوقی به فیلد توضیحات فرم کارکرد (بدون تکرار و بدون بازنویسی یادداشت‌های دستی)
  const liveAutoExplanationsKey = useMemo(
    () => (livePayroll?.dynamicExplanations || []).join(' || '),
    [livePayroll?.dynamicExplanations]
  );

  useEffect(() => {
    if (isLocked || !livePayroll) return;
    const nextAuto = livePayroll.dynamicExplanations || [];
    if (nextAuto.length === 0) return;
    setAttDraft((prev) => {
      if (!prev) return prev;
      const prevSynced = prev.syncedAutoNotes || [];
      const synced = syncAutoCalculationNotes(prev.description || '', prevSynced, nextAuto);
      const sameDesc = synced.description === (prev.description || '');
      const sameAuto =
        synced.syncedAutoNotes.length === prevSynced.length &&
        synced.syncedAutoNotes.every((line, idx) => line === prevSynced[idx]);
      if (sameDesc && sameAuto) return prev;
      return {
        ...prev,
        description: synced.description,
        syncedAutoNotes: synced.syncedAutoNotes,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveAutoExplanationsKey, isLocked, periodKey]);

  const updateDraft = (updater: (prev: AttendanceRecord) => AttendanceRecord) => {
    if (isLocked) return;
    setAttDraft((prev) => (prev ? updater(prev) : prev));
    setHasUnsavedChanges(true);
    setValidationError(null);
  };

  const handleToggleInstallmentDeduction = (
    loanId: string,
    installmentId: string,
    checked: boolean
  ) => {
    updateDraft((prev) => {
      const currentList = buildAttendanceInstallmentSelections({
        loans,
        employeeId: prev.employeeId,
        year: prev.year,
        month: prev.month,
        existingSelections: prev.loanInstallmentDeductions,
      });
      const nextList = currentList.map((item) => {
        if (item.loanId !== loanId || item.installmentId !== installmentId) return item;
        return {
          ...item,
          enabled: checked,
          deductionAmount: item.availableBalanceBeforeDeduction,
        };
      });
      return {
        ...prev,
        loanInstallmentDeductions: nextList,
      };
    });
  };

  const handleChangeInstallmentDeductionAmount = (
    loanId: string,
    installmentId: string,
    rawAmount: number
  ) => {
    updateDraft((prev) => {
      const currentList = buildAttendanceInstallmentSelections({
        loans,
        employeeId: prev.employeeId,
        year: prev.year,
        month: prev.month,
        existingSelections: prev.loanInstallmentDeductions,
      });
      const nextList = currentList.map((item) => {
        if (item.loanId !== loanId || item.installmentId !== installmentId) return item;
        const safeNum = Number.isFinite(rawAmount) ? rawAmount : 0;
        const clamped = Math.min(
          item.availableBalanceBeforeDeduction,
          Math.max(0, Math.round(safeNum))
        );
        return {
          ...item,
          deductionAmount: clamped,
        };
      });
      return {
        ...prev,
        loanInstallmentDeductions: nextList,
      };
    });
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
          year: next.year,
          month: next.month,
          calendarEmploymentDays: next.actualWorkDays,
          weeklyPaidFridays: next.weeklyPaidFridays,
          officialHolidayDays: next.officialHolidayDays,
          dailyWorkHours: contractDailyHours,
          workingDaysPerWeek: contractWorkingDaysPerWeek,
          workingDaysList: contractWorkingDaysList,
          contractStartDate:
            resolvedContractAssignment?.startDate ||
            resolvedContract?.validFrom ||
            selectedEmployee?.contractStartDate,
          contractEndDate:
            resolvedContractAssignment?.endDate ||
            resolvedContract?.validTo ||
            selectedEmployee?.contractEndDate,
          hireDate: selectedEmployee?.hireDate || selectedEmployee?.startDate,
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
    setAttDraft(buildInitialDraft(sourceRecord, resolvedContract, currentLaw, selectedEmployee));
    setDutyAutoSync(true);
    setHasUnsavedChanges(false);
    setEditingFinalizedUnlocked(false);
    setUseRefreshedReferenceContext(false);
    setValidationError(null);
  };

  /**
   * باز کردن مودال پیش‌نمایش و مقایسه «بروزرسانی محاسبات» برای کارکرد فعلی
   */
  const handleOpenSingleRefreshModal = () => {
    if (!selectedEmployee || !employeeWorkshop || !effectiveAttDraft) return;
    const comparison = comparePayrollWithCurrentReferences({
      employee: selectedEmployee,
      workshop:
        workshops.find((w) => w.id === selectedEmployee.workshopId) || employeeWorkshop,
      attendance: effectiveAttDraft,
      finalizedRecord,
      previousPayroll: livePayroll,
      contracts,
      annualLaws: annualLaws || { [selectedYear]: periodAnnualLaw },
      fiscalYears,
      salaryItemConfigs,
      salaryItemConfigsByYear,
      salaryItemOverrides,
      loans,
    });
    setShowUnchangedInSingleRefresh(false);
    setSingleRefreshModalData(comparison);
  };

  /**
   * اعمال محاسبات بروزشده در فرم ویرایش فعلی (بدون ذخیره فوری، جهت بررسی بیشتر توسط کاربر)
   */
  const handleApplyRefreshToEditForm = () => {
    if (!singleRefreshModalData) return;
    setEditingFinalizedUnlocked(true);
    setUseRefreshedReferenceContext(true);
    setHasUnsavedChanges(true);
    setAttDraft((prev) => {
      if (!prev) return prev;
      const defaultReason = `بروزرسانی محاسبات بر اساس آخرین مقادیر مرجع (${singleRefreshModalData.referenceSummaryText})`;
      return {
        ...prev,
        manualAdjustmentReason: prev.manualAdjustmentReason?.trim()
          ? prev.manualAdjustmentReason
          : defaultReason,
      };
    });
    setSingleRefreshModalData(null);
    setSavedNotice(
      'مقادیر مرجع جدید در پنل زنده محاسبه حقوق اعمال شد. پس از بررسی، دکمه «ثبت نهایی اصلاحات» را بزنید.'
    );
    setTimeout(() => setSavedNotice(null), 6000);
  };

  /**
   * تأیید و ذخیره مستقیم محاسبات بروزشده در کارکرد و فیش حقوقی نهایی همراه با ثبت در تاریخچه
   */
  const handleConfirmAndSaveSingleRefresh = () => {
    if (
      !singleRefreshModalData ||
      !attDraft ||
      !selectedEmployee ||
      !deficitBreakdown ||
      !resolvedContract
    ) {
      return;
    }

    const nowIso = new Date().toISOString();
    const prevHistory: AttendanceRevisionEntry[] = savedAttendance?.revisionHistory
      ? [...savedAttendance.revisionHistory]
      : [];

    const changedSummaryList = singleRefreshModalData.changedItems.map(
      (c) =>
        `${c.title}: ${formatToman(c.previousAmount)} ← ${formatToman(c.newAmount)} تومان`
    );

    const refreshReason =
      (attDraft.manualAdjustmentReason || '').trim() ||
      `بروزرسانی محاسبات بر اساس آخرین مقادیر مرجع سال ${toPersianDigits(selectedYear)}`;

    prevHistory.unshift({
      editedAt: nowIso,
      editedBy: 'مدیر سیستم',
      reason: refreshReason,
      actionType: 'refresh_calculations',
      previousActualWorkHours: savedAttendance?.actualWorkHours ?? attDraft.actualWorkHours,
      newActualWorkHours: attDraft.actualWorkHours,
      previousDeductibleDeficitHours:
        savedAttendance?.deductibleDeficitHours ?? deficitBreakdown.deductibleDeficitHours,
      newDeductibleDeficitHours: deficitBreakdown.deductibleDeficitHours,
      previousNetPayable: singleRefreshModalData.previousResult.netPayable,
      newNetPayable: singleRefreshModalData.refreshedResult.netPayable,
      referenceSummary: singleRefreshModalData.referenceSummaryText,
      changedItemsSummary: changedSummaryList,
    });

    const targetMode: 'draft' | 'final' = isSavedFinal ? 'final' : 'draft';

    const normalizedRecord: AttendanceRecord = {
      ...attDraft,
      insuranceCompletionSnapshot: singleRefreshModalData.refreshedResult.insuranceCompletion,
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
      paidLeaveDays: Number(
        ((attDraft.paidLeaveHours || 0) / Math.max(contractDailyHours, 1)).toFixed(2)
      ),
      sickLeaveDays: Number(
        ((attDraft.sickLeaveHours || 0) / Math.max(contractDailyHours, 1)).toFixed(2)
      ),
      unpaidLeaveDays: Number(
        ((attDraft.unpaidLeaveHours || 0) / Math.max(contractDailyHours, 1)).toFixed(2)
      ),
      absenceDays: Number(
        ((attDraft.absenceHours || 0) / Math.max(contractDailyHours, 1)).toFixed(2)
      ),
      shiftWorkPercent: getShiftRotationPercent(resolvedContract.shiftRotationType),
      loanInstallmentDeductions: reconciledInstallmentSelections,
      manualAdjustmentReason: refreshReason,
      status: targetMode,
      payslipDraftStatus: targetMode,
      isSubmitted: targetMode === 'final',
      submittedAt: nowIso,
      revisionHistory: prevHistory.slice(0, 30),
      isSeedData: false,
    };

    const refreshedSnapWithAtt: CalculatedPayrollResult = {
      ...singleRefreshModalData.refreshedResult,
      attendance: normalizedRecord,
    };

    onSaveAttendance(normalizedRecord, {
      mode: targetMode,
      payrollSnapshot: targetMode === 'final' ? refreshedSnapWithAtt : undefined,
      isFinalizedEdit: isSavedFinal,
    });

    setAttDraft(normalizedRecord);
    setHasUnsavedChanges(false);
    setEditingFinalizedUnlocked(false);
    setUseRefreshedReferenceContext(false);
    setSingleRefreshModalData(null);
    setValidationError(null);
    setSavedNotice(
      `محاسبات کارکرد و فیش حقوقی ${getMonthName(selectedMonth)} ${toPersianDigits(
        selectedYear
      )} برای «${selectedEmployee.fullName}» بر اساس آخرین مقادیر مرجع قانونی و تنظیمات حقوق بروزرسانی و ذخیره شد.`
    );
    setTimeout(() => setSavedNotice(null), 6000);
  };

  /**
   * باز کردن مودال پیش‌نمایش «بروزرسانی گروهی محاسبات» صرفاً برای کارکردهای ثبت‌شده در محدوده فیلتر فعلی
   */
  const handleOpenBatchRefreshModal = () => {
    const savedRowsInScope = periodRows.filter((r) => Boolean(r.attRec));
    if (savedRowsInScope.length === 0) {
      setListNotice('در محدوده فیلتر فعلی، هیچ کارکرد ثبت‌شده‌ای برای بروزرسانی محاسبات یافت نشد.');
      setTimeout(() => setListNotice(null), 4500);
      return;
    }

    const items = savedRowsInScope.map((r) => {
      const att = r.attRec!;
      const ws =
        r.workshop || workshops.find((w) => w.id === r.employee.workshopId) || workshops[0];
      const comparison = comparePayrollWithCurrentReferences({
        employee: r.employee,
        workshop: ws,
        attendance: att,
        finalizedRecord: r.finRec,
        contracts,
        annualLaws: annualLaws || { [r.year]: currentLaw },
        fiscalYears,
        salaryItemConfigs,
        salaryItemConfigsByYear,
        salaryItemOverrides,
        loans,
      });
      return {
        rowKey: r.key,
        attendance: att,
        comparison,
        selected: comparison.hasChanges,
      };
    });

    setBatchRefreshModalItems(items);
  };

  /**
   * تأیید و اجرای بروزرسانی گروهی محاسبات روی رکوردهای انتخاب‌شده
   */
  const handleConfirmBatchRefresh = () => {
    if (!batchRefreshModalItems || !onBatchRefreshCalculations) return;
    const selectedItems = batchRefreshModalItems.filter((item) => item.selected);
    if (selectedItems.length === 0) {
      setBatchRefreshModalItems(null);
      return;
    }

    const nowIso = new Date().toISOString();
    const payload = selectedItems.map((item) => {
      const prevHist = item.attendance.revisionHistory
        ? [...item.attendance.revisionHistory]
        : [];
      const changedSummary = item.comparison.changedItems.map(
        (c) =>
          `${c.title}: ${formatToman(c.previousAmount)} ← ${formatToman(c.newAmount)} تومان`
      );
      const reasonText = `بروزرسانی گروهی محاسبات بر اساس آخرین مقادیر مرجع سال ${toPersianDigits(
        item.attendance.year
      )}`;
      prevHist.unshift({
        editedAt: nowIso,
        editedBy: 'مدیر سیستم',
        reason: reasonText,
        actionType: 'batch_refresh',
        previousActualWorkHours: item.attendance.actualWorkHours,
        newActualWorkHours: item.attendance.actualWorkHours,
        previousDeductibleDeficitHours:
          item.attendance.deductibleDeficitHours ?? item.attendance.undertimeHours ?? 0,
        newDeductibleDeficitHours:
          item.attendance.deductibleDeficitHours ?? item.attendance.undertimeHours ?? 0,
        previousNetPayable: item.comparison.previousResult.netPayable,
        newNetPayable: item.comparison.refreshedResult.netPayable,
        referenceSummary: item.comparison.referenceSummaryText,
        changedItemsSummary: changedSummary,
      });

      const updatedAtt: AttendanceRecord = {
        ...item.attendance,
        insuranceCompletionSnapshot: item.comparison.refreshedResult.insuranceCompletion,
        manualAdjustmentReason: reasonText,
        revisionHistory: prevHist.slice(0, 30),
        isSeedData: false,
      };
      return {
        attendance: updatedAtt,
        payrollSnapshot: {
          ...item.comparison.refreshedResult,
          attendance: updatedAtt,
        },
      };
    });

    onBatchRefreshCalculations(payload);
    setBatchRefreshModalItems(null);
    setListNotice(
      `بروزرسانی محاسبات برای ${toPersianDigits(
        selectedItems.length
      )} کارکرد انتخاب‌شده بر اساس آخرین مقادیر مرجع با موفقیت انجام و ذخیره شد.`
    );
    setTimeout(() => setListNotice(null), 6000);
  };

  /**
   * باز کردن مودال تأیید حذف کارکرد (همراه با بررسی وابستگی فیش نهایی و اقساط وام)
   */
  const handleRequestDeleteAttendance = (params: {
    employee: Employee;
    workshop?: Workshop;
    year: number;
    month: number;
    attRec?: AttendanceRecord;
    finRec?: FinalizedPayslipRecord;
  }) => {
    if (!params.attRec || !canDelete?.(params.attRec)) return;
    setDeleteReasonInput('');
    setDeleteModalTarget(params);
  };

  const handleConfirmDeleteAttendance = () => {
    if (!deleteModalTarget || !onDeleteAttendance) return;
    const { employee: emp, year, month } = deleteModalTarget;
    onDeleteAttendance(emp.id, year, month, deleteReasonInput);
    setDeleteModalTarget(null);
    setDeleteReasonInput('');
    if (
      viewStep === 'form' &&
      selectedEmployee?.id === emp.id &&
      selectedYear === year &&
      selectedMonth === month
    ) {
      setViewStep('list');
    }
    setListNotice(
      `کارکرد ثبت موقت ${getMonthName(month)} ${toPersianDigits(year)} برای «${
            emp.fullName
          }» حذف شد.`
    );
    setTimeout(() => setListNotice(null), 6000);
  };

  const handleSaveRecord = (mode: 'draft' | 'final', e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!attDraft || !selectedEmployee || !employeeWorkshop || !deficitBreakdown) return;

    if (isLocked) {
      setValidationError(
        'کارکرد و فیش حقوقی این دوره نهایی شده است. برای اصلاح، ابتدا دکمه «ویرایش کارکرد نهایی‌شده» را فعال کنید.'
      );
      return;
    }

    if (mode === 'draft' && hasFinalizedRecord) {
      setValidationError(
        'برای دوره نهایی‌شده نمی‌توان حالت ثبت موقت ذخیره کرد؛ پس از اصلاح با درج علت، «ثبت نهایی» را بزنید.'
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

    const requiresRevisionReason =
      mode === 'final' &&
      (editingFinalizedUnlocked || useRefreshedReferenceContext || (isSavedFinal && hasUnsavedChanges));

    if (requiresRevisionReason && !(attDraft.manualAdjustmentReason || '').trim()) {
      setValidationError(
        'برای ویرایش کارکرد نهایی‌شده، وارد کردن «علت اصلاح / ویرایش کارکرد» الزامی است تا تاریخچه بازبینی به‌صورت دقیق ثبت شود.'
      );
      return;
    }

    const nowIso = new Date().toISOString();
    const prevHistory: AttendanceRevisionEntry[] = savedAttendance?.revisionHistory
      ? [...savedAttendance.revisionHistory]
      : [];

    if (
      (editingFinalizedUnlocked || useRefreshedReferenceContext || isSavedFinal) &&
      savedAttendance &&
      hasUnsavedChanges
    ) {
      prevHistory.unshift({
        editedAt: nowIso,
        editedBy: 'مدیر سیستم',
        reason:
          (attDraft.manualAdjustmentReason || '').trim() ||
          (useRefreshedReferenceContext
            ? 'بروزرسانی محاسبات بر اساس آخرین مقادیر مرجع'
            : editingFinalizedUnlocked
            ? 'ویرایش کنترل‌شده دوره نهایی‌شده'
            : 'اصلاح کارکرد ماهانه'),
        actionType: useRefreshedReferenceContext ? 'refresh_calculations' : 'edit',
        previousActualWorkHours: savedAttendance.actualWorkHours,
        newActualWorkHours: attDraft.actualWorkHours,
        previousDeductibleDeficitHours:
          savedAttendance.deductibleDeficitHours ?? savedAttendance.undertimeHours ?? 0,
        newDeductibleDeficitHours: deficitBreakdown.deductibleDeficitHours,
        previousNetPayable: finalizedRecord?.snapshot.netPayable,
        newNetPayable: livePayroll?.netPayable,
      });
    }

    const normalizedRecord: AttendanceRecord = {
      ...attDraft,
      insuranceCompletionSnapshot: livePayroll?.insuranceCompletion,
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
      loanInstallmentDeductions: reconciledInstallmentSelections,
      status: mode,
      isSubmitted: mode === 'final',
      submittedAt: nowIso,
      revisionHistory: prevHistory.slice(0, 30),
      isSeedData: false,
    };

    const freshPayrollSnapshot =
      mode === 'final'
        ? editingFinalizedUnlocked && finalizedRecord && !useRefreshedReferenceContext
          ? recalculateFinalizedPayslipWithFrozenContext({
              finalizedRecord,
              revisedAttendance: normalizedRecord,
              loans,
              fallbackContracts: contracts,
              fallbackItemConfigs: periodSalaryItemConfigs,
              fallbackSalaryItemOverrides: salaryItemOverrides,
            })
          : calculateMonthlyPayroll({
              employee: selectedEmployee,
              workshop:
                workshops.find((w) => w.id === selectedEmployee.workshopId) || employeeWorkshop,
              contract: resolvedContract,
              contractAssignment: resolvedContractAssignment,
              attendance: normalizedRecord,
              law: periodAnnualLaw,
              itemConfigs: periodSalaryItemConfigs,
              salaryItemOverrides,
              loans,
              finalizedRecord: undefined,
            })
        : undefined;

    if (freshPayrollSnapshot && freshPayrollSnapshot.insuranceCompletion?.deduction !== livePayroll?.insuranceCompletion?.deduction) {
      setValidationError('مبلغ تکمیل سابقه پس از محاسبه نهایی تغییر کرد. روزهای بیمه و تأیید کسر را دوباره بررسی کنید.');
      return;
    }
    onSaveAttendance(normalizedRecord, {
      mode,
      payrollSnapshot: freshPayrollSnapshot,
      isFinalizedEdit: editingFinalizedUnlocked || useRefreshedReferenceContext,
    });

    setAttDraft(normalizedRecord);
    setHasUnsavedChanges(false);
    setEditingFinalizedUnlocked(false);
    setUseRefreshedReferenceContext(false);
    setValidationError(null);
    setSavedNotice(
      mode === 'draft'
        ? `کارکرد ماه ${getMonthName(selectedMonth)} ${toPersianDigits(selectedYear)} برای «${selectedEmployee.fullName}» به‌صورت موقت ذخیره شد و هر زمان قابل تکمیل و ویرایش است.`
        : useRefreshedReferenceContext
        ? `کارکرد و فیش نهایی ماه ${getMonthName(selectedMonth)} ${toPersianDigits(selectedYear)} برای «${selectedEmployee.fullName}» با آخرین مقادیر مرجع جدید بروزرسانی و ثبت نهایی شد.`
        : editingFinalizedUnlocked
        ? `ویرایش کنترل‌شده کارکرد و فیش نهایی ماه ${getMonthName(selectedMonth)} ${toPersianDigits(selectedYear)} برای «${selectedEmployee.fullName}» با ثبت در تاریخچه جایگزین شد.`
        : `کارکرد و فیش حقوقی ماه ${getMonthName(selectedMonth)} ${toPersianDigits(selectedYear)} برای «${selectedEmployee.fullName}» با موفقیت ثبت نهایی شد.`
    );
    setTimeout(() => setSavedNotice(null), 6000);
  };

  const allSelectableFiscalYears = useMemo(() => {
    const yearMap = new Map<number, FiscalYearRecord>();
    for (const fy of fiscalYears) {
      yearMap.set(fy.year, fy);
    }
    for (const a of allAttendanceRecords) {
      if (!yearMap.has(a.year)) {
        yearMap.set(a.year, {
          year: a.year,
          title: `سال مالی ${toPersianDigits(a.year)}`,
          startDate: `${a.year}/01/01`,
          endDate: `${a.year}/12/29`,
          lawReferenceYear: a.year,
          isActive: true,
          isDefault: false,
          isClosed: false,
          createdAt: `${a.year}/01/01`,
        });
      }
    }
    return Array.from(yearMap.values()).sort((a, b) => a.year - b.year);
  }, [fiscalYears, allAttendanceRecords]);

  const workshopFilteredEmployees = useMemo(() => {
    if (listWorkshopId === 'all') return employees;
    return employees.filter((e) => e.workshopId === listWorkshopId);
  }, [employees, listWorkshopId]);

  const displayedListEmployees = useMemo(() => {
    const q = listSearchQuery.trim().toLowerCase();
    if (!q) return workshopFilteredEmployees;
    return workshopFilteredEmployees.filter((emp) => {
      const ws = workshops.find((w) => w.id === emp.workshopId);
      const haystack = `${emp.fullName} ${emp.personnelCode} ${emp.nationalCode} ${emp.jobTitle} ${ws?.name || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [workshopFilteredEmployees, listSearchQuery, workshops]);

  // تولید ردیف‌های دوره برای جدول فهرست پرسنل (پشتیبانی از «همه سال‌ها» و «همه ماه‌ها»)
  const periodRows = useMemo(() => {
    const rows: Array<{
      key: string;
      employee: Employee;
      workshop?: Workshop;
      year: number;
      month: number;
      attRec?: AttendanceRecord;
      finRec?: FinalizedPayslipRecord;
      isFinalized: boolean;
      isDraft: boolean;
    }> = [];

    const isMultiPeriod = listYearFilter === 'all' || listMonthFilter === 'all';

    for (const emp of displayedListEmployees) {
      const ws = workshops.find((w) => w.id === emp.workshopId);
      if (!isMultiPeriod) {
        const y = listYearFilter as number;
        const m = listMonthFilter as number;
        const attRec = allAttendanceRecords.find(
          (a) => a.employeeId === emp.id && a.year === y && a.month === m
        );
        const finRec = allFinalizedPayslips.find(
          (f) => f.employeeId === emp.id && f.year === y && f.month === m
        );
        const isFinalized = Boolean(finRec || attRec?.status === 'final' || attRec?.isSubmitted);
        const isDraft = Boolean(attRec && !isFinalized);
        rows.push({
          key: `${emp.id}-${y}-${m}`,
          employee: emp,
          workshop: ws,
          year: y,
          month: m,
          attRec,
          finRec,
          isFinalized,
          isDraft,
        });
      } else {
        const periodSet = new Set<string>();
        for (const a of allAttendanceRecords) {
          if (a.employeeId !== emp.id) continue;
          if (listYearFilter !== 'all' && a.year !== listYearFilter) continue;
          if (listMonthFilter !== 'all' && a.month !== listMonthFilter) continue;
          periodSet.add(`${a.year}-${a.month}`);
        }
        for (const f of allFinalizedPayslips) {
          if (f.employeeId !== emp.id) continue;
          if (listYearFilter !== 'all' && f.year !== listYearFilter) continue;
          if (listMonthFilter !== 'all' && f.month !== listMonthFilter) continue;
          periodSet.add(`${f.year}-${f.month}`);
        }
        // اگر کارمند هنوز هیچ سابقه ذخیره‌شده‌ای در بازه انتخابی ندارد، دوره فعال فعلی نمایش داده شود
        if (periodSet.size === 0) {
          const fallbackY = listYearFilter === 'all' ? selectedYear : listYearFilter;
          const fallbackM = listMonthFilter === 'all' ? selectedMonth : listMonthFilter;
          periodSet.add(`${fallbackY}-${fallbackM}`);
        }
        const sortedPeriods = Array.from(periodSet)
          .map((p) => {
            const [yStr, mStr] = p.split('-');
            return { year: Number(yStr), month: Number(mStr) };
          })
          .sort((a, b) => (b.year !== a.year ? b.year - a.year : b.month - a.month));

        for (const pr of sortedPeriods) {
          const attRec = allAttendanceRecords.find(
            (a) => a.employeeId === emp.id && a.year === pr.year && a.month === pr.month
          );
          const finRec = allFinalizedPayslips.find(
            (f) => f.employeeId === emp.id && f.year === pr.year && f.month === pr.month
          );
          const isFinalized = Boolean(finRec || attRec?.status === 'final' || attRec?.isSubmitted);
          const isDraft = Boolean(attRec && !isFinalized);
          rows.push({
            key: `${emp.id}-${pr.year}-${pr.month}`,
            employee: emp,
            workshop: ws,
            year: pr.year,
            month: pr.month,
            attRec,
            finRec,
            isFinalized,
            isDraft,
          });
        }
      }
    }
    return rows.filter(r => !r.attRec?.archivedAt && (!r.finRec || r.attRec));
  }, [
    displayedListEmployees,
    workshops,
    listYearFilter,
    listMonthFilter,
    allAttendanceRecords,
    allFinalizedPayslips,
    selectedYear,
    selectedMonth,
  ]);

  const employmentTypeLabel = (t: Employee['employmentType']) => {
    if (t === 'official') return 'رسمی';
    if (t === 'project') return 'پیمانی';
    if (t === 'hourly') return 'ساعتی';
    return 'قراردادی';
  };

  if (employees.length === 0 || !selectedEmployee) {
    return (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-10 text-center space-y-3">
        <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
          <Clock className="w-7 h-7" />
        </div>
        <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
          هنوز پرسنلی برای ثبت کارکرد ماهانه تعریف نشده است
        </h3>
        <ArchiveTrigger/>
        <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
          ابتدا در بخش «پرسنل» و «کارگاه‌ها»، کارگاه، قرارداد و پرسنل خود را ثبت نمایید تا فرم کارکرد ماهانه و پنل محاسبه زنده فعال شود.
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

  const renderModals = () => (
    <>
      {/* ۱. مودال تأیید حذف کارکرد (ثبت موقت یا ثبت نهایی) */}
      {deleteModalTarget && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDeleteModalTarget(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-lg w-full overflow-hidden animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="px-4 py-3 flex items-center justify-between gap-2 text-white bg-amber-600"
            >
              <div className="flex items-center gap-2 font-extrabold text-xs sm:text-sm">
                <Trash2 className="w-4 h-4 shrink-0" />
                <span>
                  تأیید حذف کارکرد ثبت موقت
                </span>
              </div>
              <button
                type="button"
                onClick={() => setDeleteModalTarget(null)}
                className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-3.5 text-xs">
              {/* مشخصات رکورد انتخابی */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 grid grid-cols-2 gap-2">
                <div>
                  <span className="text-slate-500 block text-[11px]">نام پرسنل:</span>
                  <strong className="font-extrabold text-slate-900 dark:text-white">
                    {deleteModalTarget.employee.fullName} (کد:{' '}
                    {toPersianDigits(deleteModalTarget.employee.personnelCode)})
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">کارگاه:</span>
                  <strong className="font-bold text-slate-800 dark:text-slate-200">
                    {deleteModalTarget.workshop?.name || '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">دوره کارکرد (ماه و سال):</span>
                  <strong className="font-extrabold text-[#163B6D] dark:text-sky-300">
                    {getMonthName(deleteModalTarget.month)} {toPersianDigits(deleteModalTarget.year)}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">وضعیت فعلی کارکرد:</span>
                  ثبت موقت
                </div>
              </div>
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-100 font-bold leading-relaxed flex items-start gap-2">
                  <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    آیا از حذف کارکرد ثبت موقت {getMonthName(deleteModalTarget.month)}{' '}
                    {toPersianDigits(deleteModalTarget.year)} برای «{deleteModalTarget.employee.fullName}» اطمینان دارید؟
                  </span>
                </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  علت حذف کارکرد (اختیاری — ثبت در گزارش حذف):
                </label>
                <input
                  type="text"
                  value={deleteReasonInput}
                  onChange={(e) => setDeleteReasonInput(e.target.value)}
                  placeholder="مثال: ثبت اشتباه ماه، اصلاح مجدد کارکرد یا دستور واحد مالی..."
                  className="w-full px-3 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setDeleteModalTarget(null)}
                  className="px-4 h-9 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="button"
                  onClick={handleConfirmDeleteAttendance}
                  className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold shadow-xs cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>تأیید و حذف</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ۲. مودال پیش‌نمایش و مقایسه «بروزرسانی محاسبات» (تک رکورد) */}
      {singleRefreshModalData && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSingleRefreshModalData(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-3xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-gradient-to-l from-[#12335D] to-[#1D4E89] text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-extrabold text-xs sm:text-sm">
                <RefreshCw className="w-4 h-4 text-sky-200 shrink-0" />
                <span>
                  بروزرسانی محاسبات حقوق و مزایا — {singleRefreshModalData.employeeName} (
                  {getMonthName(singleRefreshModalData.month)}{' '}
                  {toPersianDigits(singleRefreshModalData.year)})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSingleRefreshModalData(null)}
                className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5 text-xs">
              {singleRefreshModalData.hasFinalizedPayslip && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-100 flex items-start gap-2 font-bold">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    توجه: این کارکرد قبلاً ثبت نهایی شده و دارای فیش حقوقی صادرشده است. با تأیید بروزرسانی، فیش حقوقی نهایی این دوره بر اساس آخرین مقادیر مرجع قانونی و تنظیمات حقوق بازمحاسبه و جایگزین می‌شود و در تاریخچه بازبینی ثبت می‌گردد.
                  </span>
                </div>
              )}

              {/* منابع مرجع استفاده‌شده در بازمحاسبه */}
              <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 space-y-1.5">
                <div className="font-extrabold text-[#163B6D] dark:text-sky-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>منابع مرجع قانونی و قراردادی مورد استفاده در بازمحاسبه:</span>
                </div>
                <ul className="pr-5 list-disc text-[11px] text-slate-700 dark:text-slate-300 space-y-0.5 font-semibold">
                  {singleRefreshModalData.referenceSourcesUsed.map((src, idx) => (
                    <li key={idx}>{src}</li>
                  ))}
                </ul>
              </div>

              {/* خلاصه تغییرات یا عدم تغییر */}
              {singleRefreshModalData.hasChanges ? (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold text-slate-800 dark:text-slate-100">
                      مقایسه مقادیر قبلی و مقادیر جدید ({toPersianDigits(singleRefreshModalData.changedItems.length)} آیتم تغییریافته):
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowUnchangedInSingleRefresh((v) => !v)}
                      className="text-[11px] font-bold text-blue-600 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      {showUnchangedInSingleRefresh
                        ? 'فقط نمایش آیتم‌های تغییریافته'
                        : `نمایش همه آیتم‌ها (${toPersianDigits(singleRefreshModalData.allItems.length)})`}
                    </button>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                    <table className="w-full text-xs border-collapse">
                      <thead>
                        <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                          <th className="py-2 px-3 text-right">آیتم حقوقی / کسورات</th>
                          <th className="py-2 px-3 text-left">مقدار قبلی (تومان)</th>
                          <th className="py-2 px-3 text-left">مقدار جدید (تومان)</th>
                          <th className="py-2 px-3 text-left">اختلاف</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {(showUnchangedInSingleRefresh
                          ? singleRefreshModalData.allItems
                          : singleRefreshModalData.changedItems
                        ).map((item) => (
                          <tr
                            key={item.code}
                            className={
                              item.code === 'net_payable'
                                ? 'bg-blue-50/80 dark:bg-blue-950/40 font-extrabold'
                                : item.delta !== 0
                                ? 'bg-amber-50/40 dark:bg-amber-950/20'
                                : ''
                            }
                          >
                            <td className="py-2 px-3 font-bold text-slate-800 dark:text-slate-200">
                              {item.title}
                            </td>
                            <td className="py-2 px-3 text-left tabular-nums text-slate-600 dark:text-slate-400">
                              {formatToman(item.previousAmount)}
                            </td>
                            <td className="py-2 px-3 text-left tabular-nums font-extrabold text-slate-900 dark:text-white">
                              {formatToman(item.newAmount)}
                            </td>
                            <td
                              className={`py-2 px-3 text-left tabular-nums font-extrabold ${
                                item.delta > 0
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : item.delta < 0
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : 'text-slate-400'
                              }`}
                            >
                              {item.delta > 0 ? '+' : ''}
                              {formatToman(item.delta)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-100 flex items-center gap-2 font-bold">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    مقادیر محاسبه‌شده فعلی این کارکرد کاملاً منطبق بر آخرین مقادیر مرجع قانونی، تنظیمات حقوق و حکم قراردادی است و اختلافی وجود ندارد.
                  </span>
                </div>
              )}
            </div>

            <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2 text-xs">
              <button
                type="button"
                onClick={() => setSingleRefreshModalData(null)}
                className="px-3.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={handleApplyRefreshToEditForm}
                className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl border border-[#163B6D] dark:border-sky-400 text-[#163B6D] dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 font-extrabold cursor-pointer"
              >
                <FileEdit className="w-3.5 h-3.5" />
                <span>اعمال در فرم ویرایش</span>
              </button>
              <button
                type="button"
                onClick={handleConfirmAndSaveSingleRefresh}
                className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold shadow-xs cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>تأیید و ذخیره نهایی بروزرسانی</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ۳. مودال پیش‌نمایش «بروزرسانی گروهی محاسبات» برای فهرست کارکردها */}
      {batchRefreshModalItems && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setBatchRefreshModalItems(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-gradient-to-l from-[#12335D] to-[#1D4E89] text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-extrabold text-xs sm:text-sm">
                <RefreshCw className="w-4 h-4 text-sky-200 shrink-0" />
                <span>
                  بروزرسانی گروهی محاسبات بر اساس آخرین مقادیر مرجع ({toPersianDigits(batchRefreshModalItems.length)} کارکرد ثبت‌شده)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setBatchRefreshModalItems(null)}
                className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-3.5 text-xs">
              <div className="p-3 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="font-extrabold text-[#163B6D] dark:text-sky-300">
                    پیش‌نمایش تطبیق کارکردهای ثبت‌شده با آخرین جداول قانونی، پایه سنوات و تنظیمات حقوق هر سال
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300">
                    رکوردهای دارای تغییر به‌صورت پیش‌فرض انتخاب شده‌اند. فیش‌های نهایی‌شده فقط در صورت انتخاب و تأیید شما بروزرسانی می‌شوند.
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setBatchRefreshModalItems((prev) =>
                        prev ? prev.map((it) => ({ ...it, selected: true })) : null
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px] font-bold cursor-pointer"
                  >
                    انتخاب همه
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setBatchRefreshModalItems((prev) =>
                        prev
                          ? prev.map((it) => ({ ...it, selected: it.comparison.hasChanges }))
                          : null
                      )
                    }
                    className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-[11px] font-bold cursor-pointer"
                  >
                    فقط رکوردهای دارای تغییر
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                      <th className="py-2 px-2.5 text-center w-10">انتخاب</th>
                      <th className="py-2 px-3 text-right">نام پرسنل</th>
                      <th className="py-2 px-2.5 text-center">دوره</th>
                      <th className="py-2 px-2.5 text-center">وضعیت</th>
                      <th className="py-2 px-3 text-right">آیتم‌های تغییریافته</th>
                      <th className="py-2 px-3 text-left">خالص قبلی</th>
                      <th className="py-2 px-3 text-left">خالص جدید</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {batchRefreshModalItems.map((item) => {
                      const { comparison } = item;
                      return (
                        <tr
                          key={item.rowKey}
                          className={
                            comparison.hasChanges
                              ? 'bg-amber-50/40 dark:bg-amber-950/20'
                              : 'opacity-75'
                          }
                        >
                          <td className="py-2 px-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={item.selected}
                              onChange={(e) =>
                                setBatchRefreshModalItems((prev) =>
                                  prev
                                    ? prev.map((it) =>
                                        it.rowKey === item.rowKey
                                          ? { ...it, selected: e.target.checked }
                                          : it
                                      )
                                    : null
                                )
                              }
                              className="w-4 h-4 rounded accent-[#163B6D] cursor-pointer"
                            />
                          </td>
                          <td className="py-2 px-3 font-bold text-slate-900 dark:text-white">
                            {comparison.employeeName}
                          </td>
                          <td className="py-2 px-2.5 text-center font-bold tabular-nums">
                            {getMonthName(comparison.month)} {toPersianDigits(comparison.year)}
                          </td>
                          <td className="py-2 px-2.5 text-center">
                            {comparison.hasFinalizedPayslip ? (
                              <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 text-[10px] font-bold">
                                ثبت نهایی
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-[10px] font-bold">
                                ثبت موقت
                              </span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-[11px]">
                            {comparison.hasChanges ? (
                              <div className="space-y-0.5">
                                {comparison.changedItems
                                  .filter((c) => c.code !== 'net_payable')
                                  .slice(0, 3)
                                  .map((c) => (
                                    <div key={c.code} className="text-slate-700 dark:text-slate-200">
                                      <strong className="font-bold">{c.title}:</strong>{' '}
                                      {formatToman(c.previousAmount)} ←{' '}
                                      <strong className="text-emerald-700 dark:text-emerald-400">
                                        {formatToman(c.newAmount)}
                                      </strong>
                                    </div>
                                  ))}
                              </div>
                            ) : (
                              <span className="text-slate-400">بدون تغییر (منطبق با مرجع)</span>
                            )}
                          </td>
                          <td className="py-2 px-3 text-left tabular-nums text-slate-600 dark:text-slate-400">
                            {formatToman(comparison.previousResult.netPayable)}
                          </td>
                          <td className="py-2 px-3 text-left tabular-nums font-extrabold text-slate-900 dark:text-white">
                            {formatToman(comparison.refreshedResult.netPayable)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-600 dark:text-slate-300">
                تعداد انتخاب‌شده برای بروزرسانی:{' '}
                <strong className="text-[#163B6D] dark:text-sky-300">
                  {toPersianDigits(batchRefreshModalItems.filter((i) => i.selected).length)}
                </strong>{' '}
                مورد
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBatchRefreshModalItems(null)}
                  className="px-3.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 font-bold cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="button"
                  disabled={batchRefreshModalItems.filter((i) => i.selected).length === 0}
                  onClick={handleConfirmBatchRefresh}
                  className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white font-extrabold shadow-xs cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>تأیید و بروزرسانی رکوردهای انتخاب‌شده</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );

  if (viewStep === 'list') {
    const periodHeaderLabel =
      listYearFilter === 'all' && listMonthFilter === 'all'
        ? 'همه سال‌ها و همه ماه‌ها'
        : listYearFilter === 'all'
        ? `${getMonthName(listMonthFilter as number)} (همه سال‌ها)`
        : listMonthFilter === 'all'
        ? `همه ماه‌های سال ${toPersianDigits(listYearFilter)}`
        : `${getMonthName(listMonthFilter as number)} ${toPersianDigits(listYearFilter)}`;

    return (
      <div className="space-y-4">
        {renderModals()}

        {/* کارت عنوان متمایز و کم‌ارتفاع منوی کارکرد و مأموریت + دکمه بروزرسانی گروهی محاسبات */}
        <div className="bg-gradient-to-l from-[#12335D] to-[#1D4E89] dark:from-[#0F294A] dark:to-[#183C6E] text-white rounded-2xl border border-[#1E4F8A]/40 shadow-sm px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 text-sky-200 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <h2 className="text-xs sm:text-base font-extrabold text-white truncate">
              کارکرد و مأموریت ماهانه — فهرست پرسنل ({toPersianDigits(periodRows.length)} ردیف)
            </h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden sm:inline-block text-[11px] font-bold text-white bg-white/15 px-2.5 py-1.5 rounded-lg border border-white/20 whitespace-nowrap">
              دوره نمایش: {periodHeaderLabel}
            </span>
            <button
              type="button"
              onClick={handleOpenBatchRefreshModal}
              title="بازمحاسبه کارکردهای ثبت‌شده بر اساس آخرین مقادیر مرجع قانونی و تنظیمات حقوق"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-extrabold shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>بروزرسانی گروهی محاسبات</span>
            </button>
          </div>
        </div>

        {listNotice && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{listNotice}</span>
          </div>
        )}

        {/* ۴ فیلتر استاندارد: سال مالی، کارگاه، ماه، جستجو (در دسکتاپ ۴ ستون، در موبایل ۲ ستون و ۲ ردیف) */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4">
          <div className="grid grid-cols-2 lg:grid-cols-[1fr_1.2fr_1fr_2fr] gap-2.5">
            <div className="min-w-0">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1 truncate">
                سال مالی
              </label>
              <select
                value={listYearFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'all') {
                    setListYearFilter('all');
                  } else {
                    const num = Number(val);
                    setListYearFilter(num);
                    onSelectYear(num);
                  }
                }}
                className="w-full px-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
              >
                <option value="all">همه سال‌ها</option>
                {allSelectableFiscalYears.map((fy) => (
                  <option key={fy.year} value={fy.year}>
                    سال {toPersianDigits(fy.year)}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1 truncate">
                کارگاه
              </label>
              <select
                value={listWorkshopId}
                onChange={(e) => setListWorkshopId(e.target.value)}
                className="w-full px-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold truncate"
              >
                <option value="all">همه کارگاه‌ها ({toPersianDigits(workshops.length)})</option>
                {workshops.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name} {!ws.isActive ? '(غیرفعال)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-0">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1 truncate">
                ماه
              </label>
              <select
                value={listMonthFilter}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'all') {
                    setListMonthFilter('all');
                  } else {
                    const num = Number(val);
                    setListMonthFilter(num);
                    onSelectMonth(num);
                  }
                }}
                className="w-full px-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
              >
                <option value="all">همه ماه‌ها</option>
                {PERSIAN_MONTHS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({toPersianDigits(m.days)} روز)
                  </option>
                ))}
              </select>
            </div>

            <div className="col-span-2 lg:col-span-1 min-w-0">
              <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1 truncate">
                جستجو
              </label>
              <div className="flex items-center gap-2 min-w-0 ">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={listSearchQuery}
                    onChange={(e) => setListSearchQuery(e.target.value)}
                    placeholder="نام، کد پرسنلی، سمت..."
                    className="w-full pr-8 pl-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <ArchiveTrigger/>
              </div>
            </div>
          </div>
        </div>

        {/* جدول پرسنل در بخش کارکرد و مأموریت با ۸ ستون استاندارد */}
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-5 space-y-3.5">
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2.5 px-3 text-right">نام و نام خانوادگی</th>
                  <th className="py-2.5 px-3 text-right">کارگاه</th>
                  <th className="py-2.5 px-3 text-center">وضعیت استخدام</th>
                  <th className="py-2.5 px-3 text-center">سال مالی</th>
                  <th className="py-2.5 px-3 text-center">ماه</th>
                  <th className="py-2.5 px-3 text-center">وضعیت کارکرد</th>
                  <th className="py-2.5 px-3 text-center">وضعیت ثبت یا نهایی‌شدن محاسبه</th>
                  <th className="py-2.5 px-3 text-center">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {periodRows.map((row) => {
                  const { employee: emp, workshop: ws, year, month, attRec, finRec, isFinalized, isDraft } = row;
                  const isHighlighted = Boolean(
                    highlightedTarget &&
                      highlightedTarget.employeeId === emp.id &&
                      highlightedTarget.year === year &&
                      highlightedTarget.month === month
                  );
                  return (
                    <tr
                      key={row.key}
                      data-payslip-highlighted={isHighlighted ? 'true' : undefined}
                      onClick={() => {
                        onSelectEmployee(emp.id);
                        onSelectYear(year);
                        onSelectMonth(month);
                        setViewStep('form');
                      }}
                      className={`cursor-pointer transition-colors ${
                        isHighlighted
                          ? 'bg-rose-100/90 dark:bg-rose-950/50 hover:bg-rose-100 dark:hover:bg-rose-950/70 ring-1 ring-inset ring-rose-300 dark:ring-rose-800'
                          : 'hover:bg-blue-50/50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <td
                        className={`py-2.5 px-3 ${
                          isHighlighted ? 'border-r-4 border-r-rose-500' : ''
                        }`}
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {emp.fullName}
                          </span>
                          {isHighlighted && (
                            <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[10px] font-extrabold shadow-xs">
                              فیش انتخاب‌شده
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          کد: {toPersianDigits(emp.personnelCode)} · {emp.jobTitle}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-700 dark:text-slate-300">
                        {ws?.name || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                            emp.isActive
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {emp.isActive ? 'فعال' : 'غیرفعال'} ({employmentTypeLabel(emp.employmentType)})
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center font-extrabold tabular-nums text-[#163B6D] dark:text-sky-300">
                        {toPersianDigits(year)}
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold text-slate-800 dark:text-slate-200">
                        {getMonthName(month)}
                      </td>
                      <td className="py-2.5 px-3 text-center tabular-nums">
                        {attRec ? (
                          <div className="font-bold text-slate-800 dark:text-slate-200">
                            {toPersianDigits(attRec.actualWorkDays)} روز ·{' '}
                            {toPersianDigits(attRec.scheduledWorkHours ?? attRec.monthlyDutyHours ?? 0)}{' '}
                            ساعت
                          </div>
                        ) : (
                          <span className="text-slate-400">کارکرد ثبت نشده</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        {isFinalized ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 font-bold text-[11px]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>ثبت نهایی</span>
                          </span>
                        ) : isDraft ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 font-bold text-[11px]">
                            <FileEdit className="w-3.5 h-3.5" />
                            <span>ثبت موقت</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400 font-bold text-[11px]">
                            <span>ثبت‌نشده</span>
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="flex flex-wrap items-center justify-center gap-1.5 min-w-[170px] max-w-[215px]">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onSelectEmployee(emp.id);
                              onSelectYear(year);
                              onSelectMonth(month);
                              setViewStep('form');
                            }}
                            className={`px-3 py-1.5 rounded-lg text-white font-bold text-[11px] cursor-pointer whitespace-nowrap ${
                              isHighlighted
                                ? 'bg-rose-600 hover:bg-rose-700'
                                : 'bg-[#163B6D] hover:bg-[#102C54]'
                            }`}
                          >
                            ورود به کارکرد
                          </button>
                          {attRec && <ArchiveButton collection="attendanceRecords" id={periodId(attRec)} label={[emp.fullName, year, month].join(" / ")}/>}
                          {attRec && canDelete?.(attRec) && onDeleteAttendance && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRequestDeleteAttendance({
                                  employee: emp,
                                  workshop: ws,
                                  year,
                                  month,
                                  attRec,
                                  finRec,
                                });
                              }}
                              title="حذف کارکرد ثبت موقت"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 font-bold text-[11px] cursor-pointer whitespace-nowrap"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>حذف</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {periodRows.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500 font-medium">
                      هیچ رکوردی مطابق فیلترهای انتخابی یافت نشد.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* نمای کارت موبایل در فهرست پرسنل کارکرد */}
          <div className="md:hidden space-y-2.5">
            {periodRows.map((row) => {
              const { employee: emp, workshop: ws, year, month, attRec, finRec, isFinalized, isDraft } = row;
              const isHighlighted = Boolean(
                highlightedTarget &&
                  highlightedTarget.employeeId === emp.id &&
                  highlightedTarget.year === year &&
                  highlightedTarget.month === month
              );
              return (
                <div
                  key={row.key}
                  data-payslip-highlighted={isHighlighted ? 'true' : undefined}
                  onClick={() => {
                    onSelectEmployee(emp.id);
                    onSelectYear(year);
                    onSelectMonth(month);
                    setViewStep('form');
                  }}
                  className={`p-3.5 rounded-xl border space-y-2 text-xs cursor-pointer transition-colors ${
                    isHighlighted
                      ? 'border-rose-400 border-r-4 border-r-rose-500 bg-rose-100/90 dark:bg-rose-950/50 ring-1 ring-rose-300 dark:ring-rose-800'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-extrabold text-slate-900 dark:text-white truncate">
                          {emp.fullName}
                        </span>
                        {isHighlighted && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-extrabold">
                            فیش انتخاب‌شده
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">
                        {ws?.name || '—'} · کد: {toPersianDigits(emp.personnelCode)}
                      </div>
                    </div>
                    {isFinalized ? (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[11px] font-bold shrink-0">
                        ثبت نهایی
                      </span>
                    ) : isDraft ? (
                      <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[11px] font-bold shrink-0">
                        ثبت موقت
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-700 text-[11px] font-bold shrink-0">
                        ثبت‌نشده
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1.5 border-t border-slate-200 dark:border-slate-700">
                    <span className="text-slate-700 dark:text-slate-200 font-bold">
                      {getMonthName(month)} {toPersianDigits(year)} ·{' '}
                      <span className="font-normal text-slate-500">
                        {attRec
                          ? `${toPersianDigits(attRec.actualWorkDays)} روز کارکرد`
                          : 'ثبت‌نشده'}
                      </span>
                    </span>
                    <div className="flex flex-wrap justify-end items-center gap-2">
                      {attRec && <ArchiveButton collection="attendanceRecords" id={periodId(attRec)} label={[emp.fullName, year, month].join(" / ")}/>}
                      {attRec && canDelete?.(attRec) && onDeleteAttendance && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRequestDeleteAttendance({
                              employee: emp,
                              workshop: ws,
                              year,
                              month,
                              attRec,
                              finRec,
                            });
                          }}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-bold text-[11px] cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>حذف</span>
                        </button>
                      )}
                      <span className="font-bold text-[#163B6D] dark:text-sky-300">
                        ورود به کارکرد ←
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
            {periodRows.length === 0 && (
              <div className="py-8 text-center text-slate-500 text-xs font-medium">
                هیچ رکوردی مطابق فیلترهای انتخابی یافت نشد.
              </div>
            )}
          </div>
        </div>

        {/* گزارش و تاریخچه حذف کارکردها */}
        {deletionAuditLogs.length > 0 && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-2.5">
            <button
              type="button"
              onClick={() => setShowDeletionAuditHistory((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-extrabold text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <History className="w-4 h-4 text-rose-600" />
                <span>
                  گزارش و تاریخچه حذف کارکردها ({toPersianDigits(deletionAuditLogs.length)} مورد)
                </span>
              </span>
              <span className="text-blue-600">{showDeletionAuditHistory ? 'بستن' : 'مشاهده'}</span>
            </button>
            {showDeletionAuditHistory && (
              <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px]">
                {deletionAuditLogs.slice(0, 15).map((log) => (
                  <div
                    key={log.id}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {log.employeeName} — {getMonthName(log.month)} {toPersianDigits(log.year)}{' '}
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            log.hadFinalizedPayslip
                              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                              : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                          }`}
                        >
                          {log.hadFinalizedPayslip ? 'حذف کارکرد نهایی و فیش حقوقی' : 'حذف کارکرد ثبت موقت'}
                        </span>
                      </div>
                      <div className="text-slate-500 mt-0.5">
                        توسط {log.deletedBy}
                        {log.previousNetPayable !== undefined
                          ? ` · خالص فیش حذف‌شده: ${formatToman(log.previousNetPayable)} تومان`
                          : ''}
                        {log.reason ? ` · علت: ${log.reason}` : ''}
                      </div>
                    </div>
                    <span className="text-[10px] text-slate-400 tabular-nums" dir="ltr">
                      {log.deletedAt.slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // نمای کامل پیش‌نمایش فیش حقوقی در صفحه اصلی (بدون هرگونه کانتینر اسکرول داخلی)
  if (savedAttendance?.archivedAt || finalizedRecord?.archivedAt || (finalizedRecord && !savedAttendance) || !attDraft || !livePayroll || !deficitBreakdown) {
    return <button className="p-4 text-sm" onClick={() => setViewStep('list')}>این دوره در دسترس نیست. بازگشت به فهرست کارکردها</button>;
  }
  if (showPayslipPreview) {
    return (
      <div className="space-y-4">
        {renderModals()}
        <div className="bg-gradient-to-l from-[#12335D] to-[#1D4E89] dark:from-[#0F294A] dark:to-[#183C6E] text-white rounded-2xl border border-[#1E4F8A]/40 shadow-sm p-4 flex flex-wrap items-center justify-between gap-3 no-print">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 text-sky-200 flex items-center justify-center shrink-0">
              <Eye className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-white">
                پیش‌نمایش کامل فیش حقوقی — {selectedEmployee.fullName} ({getMonthName(selectedMonth)} {toPersianDigits(selectedYear)})
              </h3>
              <p className="text-[11px] text-sky-100/90 mt-0.5">
                {hasUnsavedChanges
                  ? 'محاسبه‌شده بر اساس تغییرات ذخیره‌نشده فرم کارکرد (برای ذخیره از دکمه‌های زیر استفاده کنید).'
                  : isSavedDraft
                  ? 'وضعیت فعلی: ثبت موقت (پیش‌نویس قابل ویرایش).'
                  : isSavedFinal
                  ? 'وضعیت فعلی: ثبت نهایی.'
                  : 'پیش‌نمایش زنده پیش از ثبت.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPayslipPreview(false)}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-extrabold cursor-pointer"
            >
              <ArrowRight className="w-4 h-4" />
              <span>بازگشت به ویرایش کارکرد</span>
            </button>

            <button
              type="button"
              onClick={handleOpenSingleRefreshModal}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white text-xs font-extrabold cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>بروزرسانی محاسبات</span>
            </button>

            {!isLocked && !hasFinalizedRecord && (
              <button
                type="button"
                onClick={() => handleSaveRecord('draft')}
                className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-bold cursor-pointer"
              >
                <FileEdit className="w-3.5 h-3.5" />
                <span>ثبت موقت</span>
              </button>
            )}

            {!isLocked && (
              <button
                type="button"
                onClick={() => handleSaveRecord('final')}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white border border-emerald-400/30 text-xs font-bold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>ثبت نهایی</span>
              </button>
            )}
          </div>
        </div>

        {validationError && (
          <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-center gap-2 no-print">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        {savedNotice && (
          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2 no-print">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{savedNotice}</span>
          </div>
        )}

        <PayslipA4View
          payroll={livePayroll}
          compactPreview
          onFinalizePayslip={!hasUnsavedChanges && !isLocked ? onFinalizePayslip : undefined}
          onEditAttendance={() => setShowPayslipPreview(false)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {renderModals()}

      {/* نوار انتخاب کارمند، سال مالی و ماه محاسبه + دکمه نارنجی بازگشت به فهرست پرسنل (هماهنگ با کارت عنوان صفحه اصلی) */}
      <div className="bg-gradient-to-l from-[#12335D] to-[#1D4E89] dark:from-[#0F294A] dark:to-[#183C6E] text-white rounded-2xl border border-[#1E4F8A]/40 shadow-sm px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setViewStep('list')}
            className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-extrabold shadow-xs transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <ArrowRight className="w-4 h-4 text-white" />
            <span>بازگشت به فهرست پرسنل</span>
          </button>
          <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 text-sky-200 flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4" />
          </div>
          <h2 className="text-xs sm:text-sm font-extrabold text-white truncate">
            ثبت کارکرد و مأموریت: {selectedEmployee.fullName}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs w-full sm:w-auto text-slate-900 dark:text-white">
          <select
            value={selectedEmployee.id}
            onChange={(e) => onSelectEmployee(e.target.value)}
            aria-label="انتخاب پرسنل"
            className="flex-1 sm:flex-none px-3 h-9 rounded-xl border border-white/25 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold min-w-[160px]"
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
            className="px-2.5 h-9 rounded-xl border border-white/25 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold"
          >
            {allSelectableFiscalYears.map((fy) => (
              <option key={fy.year} value={fy.year}>
                سال {toPersianDigits(fy.year)}
              </option>
            ))}
          </select>

          <select
            value={selectedMonth}
            onChange={(e) => onSelectMonth(Number(e.target.value))}
            aria-label="انتخاب ماه"
            className="px-2.5 h-9 rounded-xl border border-white/25 bg-white dark:bg-slate-900 text-slate-900 dark:text-white font-bold"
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
        <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {validationError && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{validationError}</span>
        </div>
      )}

      {hasFinalizedRecord && !editingFinalizedUnlocked && (
        <div className="p-3.5 rounded-xl bg-blue-50 dark:bg-blue-950/50 border border-blue-300 dark:border-blue-800 text-blue-900 dark:text-blue-200 text-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-bold">
            <Lock className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              فیش حقوقی {getMonthName(selectedMonth)} {toPersianDigits(selectedYear)} برای «
              {selectedEmployee.fullName}» نهایی شده است.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOpenSingleRefreshModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>بروزرسانی محاسبات</span>
            </button>
            <button
              type="button"
              onClick={() => setEditingFinalizedUnlocked(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold cursor-pointer shrink-0"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>ویرایش کارکرد نهایی‌شده</span>
            </button>
            {savedAttendance && <ArchiveButton collection="attendanceRecords" id={periodId(savedAttendance)} label={selectedEmployee.fullName} after={() => setViewStep('list')}/>}
            {savedAttendance && canDelete?.(savedAttendance) && onDeleteAttendance && (
              <button
                type="button"
                onClick={() =>
                  handleRequestDeleteAttendance({
                    employee: selectedEmployee,
                    workshop: employeeWorkshop,
                    year: selectedYear,
                    month: selectedMonth,
                    attRec: savedAttendance,
                    finRec: finalizedRecord,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-xs font-bold cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>حذف کارکرد</span>
              </button>
            )}
          </div>
        </div>
      )}

      {editingFinalizedUnlocked && (
        <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-bold">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              {useRefreshedReferenceContext
                ? 'حالت بروزرسانی محاسبات بر اساس آخرین مقادیر مرجع قانونی و تنظیمات حقوق فعال است. پس از بررسی پنل زنده، دکمه «ثبت نهایی اصلاحات» را بزنید.'
                : 'حالت ویرایش کنترل‌شده روی دوره نهایی‌شده فعال است (با حفظ مقادیر منجمد زمان ثبت اولیه). برای بازمحاسبه با مقادیر مرجع جدید از دکمه «بروزرسانی محاسبات» استفاده کنید.'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOpenSingleRefreshModal}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>بروزرسانی محاسبات</span>
            </button>
            <button
              type="button"
              onClick={handleResetToSaved}
              className="px-3 py-1.5 rounded-lg border border-amber-400 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 text-xs font-bold cursor-pointer shrink-0"
            >
              انصراف از ویرایش
            </button>
          </div>
        </div>
      )}

      {/* نوار خلاصه زنده فشرده ویژه موبایل و تبلت برای مشاهده آنی خالص پرداختی هنگام ورود کارکرد */}
      <div className="xl:hidden bg-gradient-to-b from-[#0E284D] via-[#153D73] to-[#1F508C] text-white rounded-2xl px-3.5 py-2.5 shadow-xs border border-[#1E4F8A]/40 flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[10.5px] text-sky-200/90 font-semibold">خالص پرداختی زنده دوره</div>
          <div className="text-sm font-extrabold tabular-nums">
            {formatToman(livePayroll.netPayable)} <span className="text-[11px] font-bold text-sky-200">تومان</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            const el = document.getElementById('live-payroll-panel');
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
          className="px-2.5 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-[11px] font-bold text-white cursor-pointer shrink-0"
        >
          جزئیات و ثبت نهایی ↓
        </button>
      </div>

      {/* چیدمان دو ستونه: فرم ۵ بخشی یکپارچه در راست + پنل محاسبه زنده در چپ */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <form
          onSubmit={(e) => handleSaveRecord('final', e)}
          className="xl:col-span-7 space-y-4 min-w-0"
        >
          {/* خلاصه محاسباتی پویا بالای فرم ثبت کارکرد (تفکیک تقویم، موظفی، برنامه کارفرما و کارکرد واقعی) */}
          {calendarDutyBreakdown && (
            <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden">
              <div className="bg-gradient-to-b from-[#0E284D] via-[#153D73] to-[#235898] dark:from-[#0B1E38] dark:via-[#12325D] dark:to-[#1B467C] text-white px-4 py-2.5 sm:px-5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CalendarDays className="w-4 h-4 text-sky-200 shrink-0" />
                  <h3 className="text-xs sm:text-sm font-extrabold text-white">
                    خلاصه محاسباتی تقویم و کارکرد — {getMonthName(selectedMonth)}{' '}
                    {toPersianDigits(selectedYear)}
                  </h3>
                </div>
                <span className="text-[10.5px] font-bold text-sky-100 bg-white/15 border border-white/20 px-2.5 py-0.5 rounded-md tabular-nums">
                  {toPersianDigits(calendarDutyBreakdown.netWorkingDays)} روز کاری قرارداد ×{' '}
                  {toPersianDigits(Number(contractDailyHours.toFixed(2)))} س ={' '}
                  {toPersianDigits(deficitBreakdown.monthlyDutyHours)} ساعت موظفی
                </span>
              </div>

              <div className="p-3 sm:p-3.5">
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2 text-[11px] tabular-nums">
                  <div className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-1">
                    <span className="text-slate-500 dark:text-slate-400">مبنای محاسبه:</span>
                    <strong className="font-extrabold text-slate-900 dark:text-white">
                      {toPersianDigits(attDraft.standardMonthDays)} روز
                    </strong>
                  </div>

                  <div className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-1">
                    <span className="text-slate-500 dark:text-slate-400">اشتغال تقویمی:</span>
                    <strong className="font-extrabold text-slate-900 dark:text-white">
                      {toPersianDigits(attDraft.actualWorkDays)} روز
                    </strong>
                  </div>

                  <div className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-1">
                    <span className="text-slate-500 dark:text-slate-400">تعداد جمعه‌ها:</span>
                    <strong className="font-extrabold text-slate-900 dark:text-white">
                      {toPersianDigits(calendarDutyBreakdown.effectiveFridaysCount)} روز
                    </strong>
                  </div>

                  <div className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-1">
                    <span className="text-slate-500 dark:text-slate-400">
                      {calendarDutyBreakdown.nonWorkingContractDayNames.length === 1 &&
                      calendarDutyBreakdown.nonWorkingContractDayNames[0] === 'پنجشنبه'
                        ? 'پنجشنبه‌های غیرکاری:'
                        : 'روزهای غیرکاری:'}
                    </span>
                    <strong className="font-extrabold text-slate-900 dark:text-white">
                      {toPersianDigits(calendarDutyBreakdown.nonWorkingContractDaysCount)} روز
                    </strong>
                  </div>

                  <div className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-1">
                    <span className="text-slate-500 dark:text-slate-400">روزهای کاری قرارداد:</span>
                    <strong className="font-extrabold text-[#163B6D] dark:text-sky-300">
                      {toPersianDigits(calendarDutyBreakdown.netWorkingDays)} روز
                    </strong>
                  </div>

                  <div className="px-2.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-1">
                    <span className="text-slate-500 dark:text-slate-400">ساعت کار روزانه:</span>
                    <strong className="font-extrabold text-slate-900 dark:text-white">
                      {toPersianDigits(Number(contractDailyHours.toFixed(2)))} ساعت
                    </strong>
                  </div>

                  <div className="px-2.5 py-2 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 flex items-center justify-between gap-1">
                    <span className="text-blue-800 dark:text-blue-200 font-semibold">ساعت موظفی:</span>
                    <strong className="font-extrabold text-blue-900 dark:text-white">
                      {toPersianDigits(deficitBreakdown.monthlyDutyHours)} ساعت
                    </strong>
                  </div>

                  <div className="px-2.5 py-2 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 flex items-center justify-between gap-1">
                    <span className="text-emerald-800 dark:text-emerald-200 font-semibold">
                      برنامه کارفرما:
                    </span>
                    <strong className="font-extrabold text-emerald-900 dark:text-white">
                      {toPersianDigits(deficitBreakdown.scheduledWorkHours)} ساعت
                    </strong>
                  </div>

                  <div className="px-2.5 py-2 rounded-xl bg-slate-100/80 dark:bg-slate-800 border border-slate-300/80 dark:border-slate-700 flex items-center justify-between gap-1">
                    <span className="text-slate-700 dark:text-slate-300 font-semibold">کارکرد واقعی:</span>
                    <strong className="font-extrabold text-slate-900 dark:text-white">
                      {toPersianDigits(attDraft.actualWorkHours)} ساعت
                    </strong>
                  </div>

                  <div className="px-2.5 py-2 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-900 flex items-center justify-between gap-1">
                    <span className="text-indigo-800 dark:text-indigo-200 font-semibold">اضافه‌کاری:</span>
                    <strong className="font-extrabold text-indigo-900 dark:text-white">
                      {attDraft.overtimeHours > 0
                        ? `${toPersianDigits(attDraft.overtimeHours)} ساعت`
                        : deficitBreakdown.suggestedOvertimeHours > 0
                        ? `${toPersianDigits(deficitBreakdown.suggestedOvertimeHours)} س پیشنهادی`
                        : 'صفر'}
                    </strong>
                  </div>

                  <div
                    className={`px-2.5 py-2 rounded-xl border flex items-center justify-between gap-1 ${
                      deficitBreakdown.unapprovedDeficitHours > 0
                        ? 'bg-amber-50/80 dark:bg-amber-950/35 border-amber-300 dark:border-amber-800'
                        : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200/80 dark:border-slate-700/80'
                    }`}
                  >
                    <span className="text-amber-800 dark:text-amber-200 font-semibold">
                      تعیین‌تکلیف‌نشده:
                    </span>
                    <strong className="font-extrabold text-amber-900 dark:text-amber-100">
                      {deficitBreakdown.unapprovedDeficitHours > 0
                        ? `${toPersianDigits(deficitBreakdown.unapprovedDeficitHours)} ساعت`
                        : 'صفر'}
                    </strong>
                  </div>

                  <div
                    className={`px-2.5 py-2 rounded-xl border flex items-center justify-between gap-1 ${
                      deficitBreakdown.deductibleDeficitHours > 0
                        ? 'bg-rose-50/80 dark:bg-rose-950/35 border-rose-300 dark:border-rose-800'
                        : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200/80 dark:border-slate-700/80'
                    }`}
                  >
                    <span className="text-rose-800 dark:text-rose-200 font-semibold">کسری قابل کسر:</span>
                    <strong className="font-extrabold text-rose-900 dark:text-rose-100">
                      {deficitBreakdown.deductibleDeficitHours > 0
                        ? `${toPersianDigits(deficitBreakdown.deductibleDeficitHours)} ساعت`
                        : 'صفر'}
                    </strong>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* بخش الف: اطلاعات قرارداد فعال (فقط خواندنی) */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="bg-gradient-to-b from-[#0E284D] via-[#153D73] to-[#235898] dark:from-[#0B1E38] dark:via-[#12325D] dark:to-[#1B467C] text-white px-4 py-2.5 sm:px-5 sm:py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <FileSignature className="w-4 h-4 text-sky-200 shrink-0" />
                <h3 className="text-xs sm:text-sm font-extrabold text-white leading-snug">
                  الف) اطلاعات قرارداد فعال
                  <span className="text-[11px] font-normal text-sky-200/70 mr-1.5">
                    (فقط خواندنی)
                  </span>
                </h3>
              </div>
              {resolvedContract ? (
                <span className="text-[11px] font-bold text-sky-100 bg-white/15 border border-white/20 px-2.5 py-0.5 rounded-md tabular-nums shrink-0">
                  کد: {resolvedContract.code}
                </span>
              ) : (
                <span className="text-[11px] font-bold text-rose-100 bg-rose-500/30 border border-rose-300/40 px-2.5 py-0.5 rounded-md shrink-0">
                  فاقد قرارداد معتبر
                </span>
              )}
            </div>

            <div className="p-3.5 sm:p-4">
              {resolvedContract ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
                  <div className="sm:col-span-2 px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex items-center gap-1.5 flex-wrap">
                    <span className="text-slate-500">عنوان قرارداد معتبر دوره:</span>
                    <strong className="font-extrabold text-slate-900 dark:text-white">
                      {resolvedContract.title}
                    </strong>
                  </div>

                  <div className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex items-center gap-1.5 flex-wrap">
                    <span className="text-slate-500">مبنای پرداخت و وضعیت:</span>
                    <strong className="font-bold text-[#163B6D] dark:text-sky-300">
                      {payBasisLabel} · {CONTRACT_TYPE_LABELS[resolvedContract.contractType] || resolvedContract.contractType}
                    </strong>
                  </div>

                  <div className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex items-center gap-1.5 tabular-nums">
                    <span className="text-slate-500">ساعات هفتگی:</span>
                    <strong className="font-extrabold text-slate-900 dark:text-white">
                      {toPersianDigits(resolvedContract.weeklyWorkHours)} ساعت
                    </strong>
                  </div>

                  <div className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex items-center gap-1.5 tabular-nums">
                    <span className="text-slate-500">ساعات روزانه:</span>
                    <strong className="font-extrabold text-slate-900 dark:text-white">
                      {toPersianDigits(Number(contractDailyHours.toFixed(2)))} س ({toPersianDigits(contractWorkingDaysPerWeek)} روز)
                    </strong>
                  </div>

                  <div className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex items-center gap-1.5 sm:col-span-2 lg:col-span-2">
                    <span className="text-slate-500 shrink-0">روزهای کاری قرارداد:</span>
                    <strong className="font-bold text-slate-800 dark:text-slate-200 truncate">
                      {contractWorkingDaysList.join('، ')}
                    </strong>
                  </div>

                  <div className="px-3 py-1.5 rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 flex items-center gap-1.5 tabular-nums">
                    <span className="text-slate-600 dark:text-slate-400">ضریب پاره‌وقت:</span>
                    <strong className="font-extrabold text-[#163B6D] dark:text-sky-300">
                      {toPersianDigits(formatPartTimeCoefficientPercent(resolvedContract.weeklyWorkHours))}٪
                    </strong>
                  </div>

                  <div className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex items-center gap-1.5">
                    <span className="text-slate-500">الگوی شیفت:</span>
                    <strong className="font-bold text-slate-800 dark:text-slate-200 truncate">
                      {getShiftPatternLabel(resolvedContract.shiftPattern)}
                    </strong>
                  </div>

                  <div className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex items-center gap-1.5">
                    <span className="text-slate-500">نوبت‌کاری:</span>
                    <strong className="font-bold text-slate-800 dark:text-slate-200 truncate">
                      {getShiftRotationLabel(resolvedContract.shiftRotationType)}
                    </strong>
                  </div>

                  <div className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex items-center gap-1.5 tabular-nums">
                    <span className="text-slate-500">بازه قرارداد / نرخ ساعت:</span>
                    <strong className="font-bold text-slate-800 dark:text-slate-200">
                      {toPersianDigits(resolvedContract.validFrom)} تا {toPersianDigits(resolvedContract.validTo)} · {formatToman(livePayroll.normalHourlyRate)} ت
                    </strong>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-200 font-semibold">
                  برای این کارمند در دوره انتخابی قرارداد معتبری یافت نشد. از بخش «پرسنل» قرارداد فعال را به این کارمند متصل کنید.
                </div>
              )}
            </div>
          </section>

          {/* بخش ب: اطلاعات دوره حسابداری */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="bg-gradient-to-b from-[#0E284D] via-[#153D73] to-[#235898] dark:from-[#0B1E38] dark:via-[#12325D] dark:to-[#1B467C] text-white px-4 py-2.5 sm:px-5 sm:py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CalendarDays className="w-4 h-4 text-sky-200 shrink-0" />
                <h3 className="text-xs sm:text-sm font-extrabold text-white">
                  ب) اطلاعات دوره حسابداری — {getMonthName(selectedMonth)} {toPersianDigits(selectedYear)}
                </h3>
              </div>
              <span className="text-[11px] font-bold text-emerald-100 bg-white/15 border border-white/20 px-2.5 py-0.5 rounded-md tabular-nums shrink-0">
                ضریب کارکرد ماهانه: {toPersianDigits((livePayroll.monthlyWorkCoefficient * 100).toFixed(2))}٪
              </span>
            </div>

            <div className="p-3.5 sm:p-4 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  روزهای مبنای محاسبه
                </label>
                <select
                  disabled={isLocked}
                  value={attDraft.standardMonthDays}
                  onChange={(e) =>
                    handlePeriodCalendarChange('standardMonthDays', Number(e.target.value))
                  }
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums disabled:opacity-60"
                >
                  <option value={29}>۲۹ روز</option>
                  <option value={30}>۳۰ روز</option>
                  <option value={31}>۳۱ روز</option>
                </select>
                <span className="block text-[10px] text-slate-500 mt-0.5 truncate">
                  مخرج ضریب کارکرد ماهانه
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  روزهای اشتغال تقویمی
                </label>
                <SmartNumberInput
                  min={0}
                  max={attDraft.standardMonthDays}
                  allowDecimal={false}
                  disabled={isLocked}
                  value={attDraft.actualWorkDays}
                  onChange={(val) => handlePeriodCalendarChange('actualWorkDays', val)}
                  className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums disabled:opacity-60"
                />
                <span className="block text-[10px] text-slate-500 mt-0.5 truncate">
                  با احتساب جمعه‌های با مزد
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  جمعه‌های با مزد (ماده ۶۲)
                </label>
                <SmartNumberInput
                  min={0}
                  max={5}
                  allowDecimal={false}
                  disabled={isLocked}
                  value={attDraft.weeklyPaidFridays}
                  onChange={(val) => handlePeriodCalendarChange('weeklyPaidFridays', val)}
                  className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums disabled:opacity-60"
                />
                <span className="block text-[10px] text-slate-500 mt-0.5 truncate">
                  تقویم {getMonthName(selectedMonth)}:{' '}
                  {toPersianDigits(calendarDutyBreakdown?.calendarFridaysCount ?? attDraft.weeklyPaidFridays)}{' '}
                  جمعه
                </span>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  تعطیلات رسمی در روز کاری
                </label>
                <SmartNumberInput
                  min={0}
                  max={10}
                  allowDecimal={false}
                  disabled={isLocked}
                  value={attDraft.officialHolidayDays}
                  onChange={(val) => handlePeriodCalendarChange('officialHolidayDays', val)}
                  className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums disabled:opacity-60"
                />
                <span className="block text-[10px] text-slate-500 mt-0.5 truncate">
                  کسر از موظفی بدون غیبت
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 sm:gap-3 pt-1">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    ساعت موظفی ماهانه (تعهد قراردادی)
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
                <SmartNumberInput
                  min={0}
                  allowDecimal={true}
                  disabled={isLocked}
                  value={attDraft.monthlyDutyHours ?? autoCalendarDutyHours}
                  onChange={(val) => {
                    setDutyAutoSync(false);
                    updateDraft((prev) => ({
                      ...prev,
                      monthlyDutyHours: Math.max(0, val),
                    }));
                  }}
                  className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-blue-300 dark:border-blue-800 bg-blue-50/50 dark:bg-slate-800 text-xs font-extrabold tabular-nums disabled:opacity-60"
                />
                <div className="text-[10px] text-slate-600 dark:text-slate-400 mt-1 leading-relaxed tabular-nums">
                  <span className="font-bold text-[#163B6D] dark:text-sky-300">تقاطع تقویم و قرارداد: </span>
                  <span>{calendarDutyBreakdown?.formulaText}</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    ساعت برنامه‌ریزی‌شده کارفرما
                  </label>
                  {!isLocked &&
                    Math.abs(
                      (attDraft.scheduledWorkHours ?? 0) -
                        (attDraft.monthlyDutyHours ?? autoCalendarDutyHours)
                    ) > 0.05 && (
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
                        همسان با موظفی ({toPersianDigits(attDraft.monthlyDutyHours ?? autoCalendarDutyHours)})
                      </button>
                    )}
                </div>
                <SmartNumberInput
                  min={0}
                  allowDecimal={true}
                  disabled={isLocked}
                  value={attDraft.scheduledWorkHours ?? deficitBreakdown.monthlyDutyHours}
                  onChange={(val) =>
                    updateDraft((prev) => ({
                      ...prev,
                      scheduledWorkHours: Math.max(0, val),
                    }))
                  }
                  className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50/40 dark:bg-slate-800 text-xs font-extrabold tabular-nums disabled:opacity-60"
                />
                {deficitBreakdown.employerCausedDeficitHours > 0 ? (
                  <div className="text-[10px] text-emerald-700 dark:text-emerald-300 font-bold mt-1 leading-relaxed tabular-nums">
                    {toPersianDigits(deficitBreakdown.employerCausedDeficitHours)} ساعت کسری ناشی از برنامه‌ریزی کارفرما — غیرقابل کسر از حقوق کارمند (موظفی بدون تغییر باقی می‌ماند).
                  </div>
                ) : (
                  <span className="block text-[10px] text-slate-500 mt-1 leading-relaxed">
                    پیش‌فرض برابر ساعت موظفی؛ کاهش دستی باعث کسری کارفرما (غیرقابل کسر از حقوق) می‌شود و ساعت موظفی را تغییر نمی‌دهد.
                  </span>
                )}
              </div>
            </div>
            </div>
          </section>

          {/* بخش ج: ثبت کارکرد واقعی، فوق‌العاده و مرخصی */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="bg-gradient-to-b from-[#0E284D] via-[#153D73] to-[#235898] dark:from-[#0B1E38] dark:via-[#12325D] dark:to-[#1B467C] text-white px-4 py-2.5 sm:px-5 sm:py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Calculator className="w-4 h-4 text-sky-200 shrink-0" />
                <h3 className="text-xs sm:text-sm font-extrabold text-white">
                  ج) ثبت کارکرد واقعی، فوق‌العاده و مرخصی
                </h3>
              </div>
            </div>

            <div className="p-3.5 sm:p-4 space-y-3">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  حضور واقعی (ساعت)
                </label>
                <SmartNumberInput
                  min={0}
                  allowDecimal={true}
                  disabled={isLocked}
                  value={attDraft.actualWorkHours}
                  onChange={(val) =>
                    updateDraft((prev) => ({
                      ...prev,
                      actualWorkHours: Math.max(0, val),
                    }))
                  }
                  className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-extrabold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  اضافه‌کاری (
                  {selectedEmployee.workHoursConfig?.mode === 'manual' &&
                  selectedEmployee.workHoursConfig.overtimeRateEntryMode === 'direct_rate' &&
                  selectedEmployee.workHoursConfig.overtimeHourlyRate
                    ? `نرخ دستی ${formatToman(selectedEmployee.workHoursConfig.overtimeHourlyRate)} ت`
                    : `${toPersianDigits(
                        selectedEmployee.workHoursConfig?.mode === 'manual' &&
                          selectedEmployee.workHoursConfig.overtimeRatePercent != null
                          ? selectedEmployee.workHoursConfig.overtimeRatePercent
                          : selectedEmployee.workHoursConfig?.mode === 'manual' &&
                            selectedEmployee.workHoursConfig.overtimeMultiplier != null
                          ? Number(((selectedEmployee.workHoursConfig.overtimeMultiplier - 1) * 100).toFixed(2))
                          : currentLaw.overtimeRatePercent
                      )}٪`}
                  )
                </label>
                <SmartNumberInput
                  min={0}
                  allowDecimal={true}
                  disabled={isLocked}
                  value={attDraft.overtimeHours}
                  onChange={(val) =>
                    updateDraft((prev) => ({
                      ...prev,
                      overtimeHours: Math.max(0, val),
                    }))
                  }
                  className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  شب‌کاری ({toPersianDigits(currentLaw.nightShiftRatePercent)}٪)
                </label>
                <SmartNumberInput
                  min={0}
                  allowDecimal={true}
                  disabled={isLocked}
                  value={attDraft.nightWorkHours}
                  onChange={(val) =>
                    updateDraft((prev) => ({
                      ...prev,
                      nightWorkHours: Math.max(0, val),
                    }))
                  }
                  className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  روزهای جمعه‌کاری
                </label>
                <SmartNumberInput
                  min={0}
                  max={5}
                  allowDecimal={true}
                  disabled={isLocked}
                  value={attDraft.fridayWorkDays}
                  onChange={(val) => {
                    const fDays = Math.max(0, val);
                    updateDraft((prev) => ({
                      ...prev,
                      fridayWorkDays: fDays,
                      fridayWorkHours: Number((fDays * contractDailyHours).toFixed(2)),
                    }));
                  }}
                  className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  ساعات جمعه‌کاری ({toPersianDigits(currentLaw.fridayWorkRatePercent)}٪)
                </label>
                <SmartNumberInput
                  min={0}
                  allowDecimal={true}
                  disabled={isLocked}
                  value={attDraft.fridayWorkHours}
                  onChange={(val) =>
                    updateDraft((prev) => ({
                      ...prev,
                      fridayWorkHours: Math.max(0, val),
                    }))
                  }
                  className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                    مأموریت
                  </label>
                  <div className="flex items-center gap-0.5 text-[10px]">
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
                      className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                        (attDraft.missionType || 'daily') === 'daily'
                          ? 'bg-[#163B6D] text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      روز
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
                      className={`px-1.5 py-0.5 rounded font-bold cursor-pointer ${
                        attDraft.missionType === 'hourly'
                          ? 'bg-[#163B6D] text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      ساعت
                    </button>
                  </div>
                </div>
                {(attDraft.missionType || 'daily') === 'daily' ? (
                  <SmartNumberInput
                    min={0}
                    allowDecimal={true}
                    disabled={isLocked}
                    value={attDraft.missionDays}
                    onChange={(val) =>
                      updateDraft((prev) => ({
                        ...prev,
                        missionDays: Math.max(0, val),
                      }))
                    }
                    className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums disabled:opacity-60"
                  />
                ) : (
                  <SmartNumberInput
                    min={0}
                    allowDecimal={true}
                    disabled={isLocked}
                    value={attDraft.missionHours}
                    onChange={(val) =>
                      updateDraft((prev) => ({
                        ...prev,
                        missionHours: Math.max(0, val),
                      }))
                    }
                    className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums disabled:opacity-60"
                  />
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  مرخصی استحقاقی (ساعت)
                </label>
                <SmartNumberInput
                  min={0}
                  allowDecimal={true}
                  disabled={isLocked}
                  value={attDraft.paidLeaveHours ?? 0}
                  onChange={(val) =>
                    updateDraft((prev) => ({
                      ...prev,
                      paidLeaveHours: Math.max(0, val),
                    }))
                  }
                  className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  مرخصی استعلاجی (ساعت)
                </label>
                <SmartNumberInput
                  min={0}
                  allowDecimal={true}
                  disabled={isLocked}
                  value={attDraft.sickLeaveHours ?? 0}
                  onChange={(val) =>
                    updateDraft((prev) => ({
                      ...prev,
                      sickLeaveHours: Math.max(0, val),
                    }))
                  }
                  className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-rose-700 dark:text-rose-300 mb-1">
                  مرخصی بدون حقوق (ساعت)
                </label>
                <SmartNumberInput
                  min={0}
                  allowDecimal={true}
                  disabled={isLocked}
                  value={attDraft.unpaidLeaveHours ?? 0}
                  onChange={(val) =>
                    updateDraft((prev) => ({
                      ...prev,
                      unpaidLeaveHours: Math.max(0, val),
                    }))
                  }
                  className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/40 dark:bg-slate-800 text-xs font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-rose-700 dark:text-rose-300 mb-1">
                  غیبت غیرمجاز (ساعت)
                </label>
                <SmartNumberInput
                  min={0}
                  allowDecimal={true}
                  disabled={isLocked}
                  value={attDraft.absenceHours ?? 0}
                  onChange={(val) =>
                    updateDraft((prev) => ({
                      ...prev,
                      absenceHours: Math.max(0, val),
                    }))
                  }
                  className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50/40 dark:bg-slate-800 text-xs font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  پاداش ماهانه (تومان)
                </label>
                <SmartNumberInput
                  min={0}
                  allowDecimal={false}
                  disabled={isLocked}
                  value={attDraft.agreedBonus}
                  onChange={(val) =>
                    updateDraft((prev) => ({
                      ...prev,
                      agreedBonus: Math.max(0, val),
                    }))
                  }
                  className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  سایر مزایا (تومان)
                </label>
                <SmartNumberInput
                  min={0}
                  allowDecimal={false}
                  disabled={isLocked}
                  value={attDraft.otherBenefits}
                  onChange={(val) =>
                    updateDraft((prev) => ({
                      ...prev,
                      otherBenefits: Math.max(0, val),
                    }))
                  }
                  className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  مساعده ماه (تومان)
                </label>
                <SmartNumberInput
                  min={0}
                  allowDecimal={false}
                  disabled={isLocked}
                  value={attDraft.advancePayment}
                  onChange={(val) =>
                    updateDraft((prev) => ({
                      ...prev,
                      advancePayment: Math.max(0, val),
                    }))
                  }
                  className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  سایر کسورات (تومان)
                </label>
                <SmartNumberInput
                  min={0}
                  allowDecimal={false}
                  disabled={isLocked}
                  value={attDraft.otherDeductions}
                  onChange={(val) =>
                    updateDraft((prev) => ({
                      ...prev,
                      otherDeductions: Math.max(0, val),
                    }))
                  }
                  className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums disabled:opacity-60"
                />
              </div>
            </div>

            {/* تشخیص خودکار ساعت مازاد (اضافه‌کاری پیشنهادی) از مقایسه جدول ب و ج */}
            {deficitBreakdown.suggestedOvertimeHours > 0 && (
              <div className="p-3 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/35 border border-indigo-200 dark:border-indigo-800 text-xs flex flex-wrap items-center justify-between gap-2.5">
                <div className="space-y-0.5 min-w-0">
                  <div className="font-extrabold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5 tabular-nums">
                    <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
                    <span>
                      ساعت مازاد شناسایی‌شده (اضافه‌کاری پیشنهادی):{' '}
                      {toPersianDigits(deficitBreakdown.suggestedOvertimeHours)} ساعت
                    </span>
                  </div>
                  <p className="text-[11px] text-indigo-800/90 dark:text-indigo-300 leading-relaxed tabular-nums">
                    کارکرد واقعی ({toPersianDigits(attDraft.actualWorkHours)} ساعت) بیشتر از ساعت برنامه‌ریزی‌شده ({toPersianDigits(deficitBreakdown.scheduledWorkHours)} ساعت) است. پس از احراز شرایط قانونی و موافقت کارگر، می‌توانید ساعت مازاد را در فیلد اضافه‌کاری تأیید کنید.
                  </p>
                </div>
                {!isLocked &&
                  Math.abs((attDraft.overtimeHours || 0) - deficitBreakdown.suggestedOvertimeHours) > 0.05 && (
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((prev) => ({
                          ...prev,
                          overtimeHours: deficitBreakdown.suggestedOvertimeHours,
                        }))
                      }
                      className="px-3 py-1.5 rounded-lg bg-[#163B6D] hover:bg-[#102C54] text-white text-[11px] font-bold cursor-pointer shrink-0 tabular-nums"
                    >
                      تأیید و ثبت {toPersianDigits(deficitBreakdown.suggestedOvertimeHours)} ساعت اضافه‌کاری
                    </button>
                  )}
              </div>
            )}

            {/* تشخیص خودکار کسری کار تعیین‌تکلیف‌نشده با تخصیص تک‌کلیکی علت (بدون کسر خودکار و بدون دوباره‌کاری) */}
            {deficitBreakdown.unapprovedDeficitHours > 0 && (
              <div className="p-3 rounded-xl bg-amber-50/85 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-800 text-xs space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-extrabold text-amber-900 dark:text-amber-200 flex items-center gap-1.5 tabular-nums">
                    <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    <span>
                      کسری کار تعیین‌تکلیف‌نشده:{' '}
                      {toPersianDigits(deficitBreakdown.unapprovedDeficitHours)} ساعت
                    </span>
                  </div>
                  <span className="text-[10.5px] font-bold text-amber-800 dark:text-amber-300">
                    تا پیش از تعیین علت، خودکار از حقوق کسر نمی‌شود
                  </span>
                </div>
                <p className="text-[11px] text-amber-900/90 dark:text-amber-200/90 leading-relaxed tabular-nums">
                  کارکرد قابل قبول ({toPersianDigits(deficitBreakdown.acceptableWorkedHours)} ساعت) کمتر از برنامه کاری ({toPersianDigits(deficitBreakdown.scheduledWorkHours)} ساعت) است. برای جلوگیری از کسر اشتباه یا ثبت تکراری، علت این{' '}
                  {toPersianDigits(deficitBreakdown.unapprovedDeficitHours)} ساعت را مشخص کنید:
                </p>
                {!isLocked && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((prev) => ({
                          ...prev,
                          sickLeaveHours: Number(
                            ((prev.sickLeaveHours ?? 0) + deficitBreakdown.unapprovedDeficitHours).toFixed(2)
                          ),
                        }))
                      }
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 text-[11px] font-bold cursor-pointer"
                    >
                      + ثبت در مرخصی استعلاجی
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((prev) => ({
                          ...prev,
                          paidLeaveHours: Number(
                            ((prev.paidLeaveHours ?? 0) + deficitBreakdown.unapprovedDeficitHours).toFixed(2)
                          ),
                        }))
                      }
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-blue-300 dark:border-blue-800 text-blue-800 dark:text-blue-300 hover:bg-blue-50 text-[11px] font-bold cursor-pointer"
                    >
                      + ثبت در مرخصی استحقاقی
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((prev) => ({
                          ...prev,
                          approvedDeficitHours: Number(
                            ((prev.approvedDeficitHours ?? 0) + deficitBreakdown.unapprovedDeficitHours).toFixed(2)
                          ),
                        }))
                      }
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 text-[11px] font-bold cursor-pointer"
                    >
                      + ثبت به‌عنوان کسری مجاز
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((prev) => ({
                          ...prev,
                          unpaidLeaveHours: Number(
                            ((prev.unpaidLeaveHours ?? 0) + deficitBreakdown.unapprovedDeficitHours).toFixed(2)
                          ),
                          deductibleDeficitHours: undefined,
                        }))
                      }
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 text-[11px] font-bold cursor-pointer"
                    >
                      + ثبت در مرخصی بدون حقوق
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateDraft((prev) => ({
                          ...prev,
                          absenceHours: Number(
                            ((prev.absenceHours ?? 0) + deficitBreakdown.unapprovedDeficitHours).toFixed(2)
                          ),
                          deductibleDeficitHours: undefined,
                        }))
                      }
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-900 border border-rose-400 dark:border-rose-700 text-rose-800 dark:text-rose-200 hover:bg-rose-50 text-[11px] font-bold cursor-pointer"
                    >
                      + ثبت در غیبت غیرمجاز
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* کنترل فشرده و تک‌خطی احراز گردش واقعی شیفت (ماده ۵۶) */}
            {shiftHasRotation && (
              <div className="px-3 py-2 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs cursor-pointer">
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
                    className="w-4 h-4 accent-[#163B6D] cursor-pointer shrink-0"
                  />
                  <span className="font-extrabold text-slate-900 dark:text-white">
                    احراز گردش واقعی شیفت (ماده ۵۶)
                  </span>
                  <span className="text-[11px] text-slate-500 hidden sm:inline">
                    — {getShiftRotationLabel(resolvedContract!.shiftRotationType)}
                  </span>
                </label>
                <span
                  className={`text-[11px] font-extrabold px-2 py-0.5 rounded-md ${
                    livePayroll.shiftAllowanceVerified
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                  }`}
                >
                  {livePayroll.shiftAllowanceVerified
                    ? `فعال (${toPersianDigits(getShiftRotationPercent(resolvedContract!.shiftRotationType))}٪)`
                    : 'غیرفعال (۰٪)'}
                </span>
              </div>
            )}
            </div>
          </section>

          {/* بخش د: اقساط و مساعده‌های قابل کسر (متصل به ماژول مساعده‌ها و وام‌ها با تأیید کارفرما) */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="bg-gradient-to-b from-[#0E284D] via-[#153D73] to-[#235898] dark:from-[#0B1E38] dark:via-[#12325D] dark:to-[#1B467C] text-white px-4 py-2.5 sm:px-5 sm:py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Wallet className="w-4 h-4 text-sky-200 shrink-0" />
                <h3 className="text-xs sm:text-sm font-extrabold text-white">
                  د) اقساط و مساعده‌های قابل کسر
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {reconciledInstallmentSelections.length > 0 && (
                  <span className="text-[11px] font-bold text-sky-100 bg-white/15 border border-white/20 px-2.5 py-0.5 rounded-md tabular-nums">
                    جمع تأییدشده:{' '}
                    <strong className="text-amber-200">
                      {formatToman(
                        reconciledInstallmentSelections
                          .filter((s) => s.enabled)
                          .reduce((acc, s) => acc + s.deductionAmount, 0)
                      )}{' '}
                      تومان
                    </strong>
                  </span>
                )}
                {onOpenLoansModule && (
                  <button
                    type="button"
                    onClick={onOpenLoansModule}
                    className="text-[11px] font-bold text-sky-200 hover:text-white underline underline-offset-2 cursor-pointer"
                  >
                    مدیریت مساعده‌ها و وام‌ها
                  </button>
                )}
              </div>
            </div>

            <div className="p-3.5 sm:p-4 space-y-3">

            {reconciledInstallmentSelections.length === 0 ? (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-dashed border-slate-200 dark:border-slate-700 text-xs text-slate-500 dark:text-slate-400">
                <p className="text-justify leading-relaxed">
                  برای «{selectedEmployee.fullName}» در دوره {getMonthName(selectedMonth)}{' '}
                  {toPersianDigits(selectedYear)} هیچ قسط سررسیدشده یا مساعده قابل کسری وجود ندارد و مبلغی از حقوق کسر نمی‌شود.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {reconciledInstallmentSelections.map((sel) => {
                  const matchedLoan = loans.find((l) => l.id === sel.loanId);
                  const normalizedLoan = matchedLoan
                    ? recomputeLoanMetrics(matchedLoan, {
                        year: selectedYear,
                        month: selectedMonth,
                      })
                    : undefined;
                  const matchedInst = normalizedLoan?.installments?.find(
                    (i) => i.id === sel.installmentId
                  );
                  const isOverdue =
                    matchedInst !== undefined &&
                    toAbsoluteMonthIndex(matchedInst.dueYear, matchedInst.dueMonth) <
                      toAbsoluteMonthIndex(selectedYear, selectedMonth);
                  const remainingAfterThisMonth = sel.enabled
                    ? Math.max(0, sel.availableBalanceBeforeDeduction - sel.deductionAmount)
                    : sel.availableBalanceBeforeDeduction;

                  return (
                    <div
                      key={`${sel.loanId}-${sel.installmentId}`}
                      className={`p-3 rounded-xl border transition-colors space-y-2.5 ${
                        sel.enabled
                          ? 'bg-blue-50/50 dark:bg-blue-950/25 border-blue-300 dark:border-blue-800'
                          : 'bg-slate-50/80 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-extrabold text-slate-900 dark:text-white">
                              {sel.loanTitle}
                            </span>
                            <span className="text-[11px] font-bold text-[#163B6D] dark:text-sky-300">
                              ({getFacilityTypeLabel(sel.facilityType)})
                            </span>
                            <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                              قسط {toPersianDigits(sel.installmentNumber)}
                              {normalizedLoan
                                ? ` از ${toPersianDigits(normalizedLoan.installmentsCount)}`
                                : ''}
                            </span>
                            {isOverdue && (
                              <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                                · مانده معوق ماه قبل
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                            <span>سررسید: {toPersianDigits(sel.dueDate)}</span>
                            <span>
                              مبلغ قسط تعیین‌شده:{' '}
                              <strong className="text-slate-800 dark:text-slate-200">
                                {formatToman(sel.scheduledAmount)} تومان
                              </strong>
                            </span>
                            <span>
                              مانده قابل کسر قسط:{' '}
                              <strong className="text-slate-900 dark:text-white">
                                {formatToman(sel.availableBalanceBeforeDeduction)} تومان
                              </strong>
                            </span>
                            {normalizedLoan && (
                              <span>
                                مانده کل بدهی:{' '}
                                <strong className="text-rose-700 dark:text-rose-300">
                                  {formatToman(normalizedLoan.remainingAmount)} تومان
                                </strong>
                              </span>
                            )}
                          </div>
                        </div>

                        <label className="inline-flex items-center gap-2 text-xs font-extrabold text-slate-900 dark:text-white cursor-pointer shrink-0 select-none">
                          <input
                            type="checkbox"
                            disabled={isLocked}
                            checked={sel.enabled}
                            onChange={(e) =>
                              handleToggleInstallmentDeduction(
                                sel.loanId,
                                sel.installmentId,
                                e.target.checked
                              )
                            }
                            className="w-4 h-4 accent-[#163B6D] cursor-pointer disabled:opacity-50"
                          />
                          <span>این ماه از حقوق کسر شود</span>
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70">
                        <div className="sm:col-span-5">
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                              مبلغ کسر از حقوق (تومان)
                            </label>
                            {sel.enabled &&
                              !isLocked &&
                              sel.deductionAmount !== sel.availableBalanceBeforeDeduction && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleChangeInstallmentDeductionAmount(
                                      sel.loanId,
                                      sel.installmentId,
                                      sel.availableBalanceBeforeDeduction
                                    )
                                  }
                                  className="text-[10px] font-bold text-[#163B6D] dark:text-sky-400 hover:underline cursor-pointer"
                                >
                                  کسر کل مانده قسط
                                </button>
                              )}
                          </div>
                          <SmartNumberInput
                            min={0}
                            max={sel.availableBalanceBeforeDeduction}
                            allowDecimal={false}
                            disabled={isLocked || !sel.enabled}
                            value={sel.enabled ? sel.deductionAmount : 0}
                            onChange={(val) =>
                              handleChangeInstallmentDeductionAmount(
                                sel.loanId,
                                sel.installmentId,
                                Math.min(sel.availableBalanceBeforeDeduction, Math.max(0, val))
                              )
                            }
                            className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-extrabold tabular-nums text-slate-900 dark:text-white disabled:bg-slate-100 dark:disabled:bg-slate-800/60 disabled:opacity-60"
                          />
                        </div>

                        <div className="sm:col-span-7 text-[11px] leading-relaxed text-justify">
                          {!sel.enabled ? (
                            <span className="text-slate-500 dark:text-slate-400">
                              تیک کسر از حقوق غیرفعال است؛ هیچ مبلغی بابت این قسط از حقوق این ماه کسر نمی‌شود و قسط پرداخت‌نشده باقی می‌ماند.
                            </span>
                          ) : remainingAfterThisMonth > 0 ? (
                            <span className="text-amber-800 dark:text-amber-300 font-semibold tabular-nums">
                              کسر جزئی: پس از کسر {formatToman(sel.deductionAmount)} تومان، مانده{' '}
                              <strong>{formatToman(remainingAfterThisMonth)} تومان</strong> از این قسط به‌عنوان بدهی پرداخت‌نشده حفظ و در ماه‌های بعدی پیگیری می‌شود.
                            </span>
                          ) : (
                            <span className="text-emerald-700 dark:text-emerald-300 font-semibold tabular-nums">
                              کل مانده قابل کسر این قسط ({formatToman(sel.deductionAmount)} تومان) به‌عنوان ردیف مستقل «
                              {sel.facilityType === 'advance' ? 'کسر مساعده' : 'قسط وام'}» از خالص پرداختی کسر می‌شود (بدون اثر بر بیمه و مالیات).
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            </div>
          </section>

          {/* بخش ه: تفکیک علل کسرکاری و کنترل عدم کسر اضافه */}
          <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden">
            <div className="bg-gradient-to-b from-[#0E284D] via-[#153D73] to-[#235898] dark:from-[#0B1E38] dark:via-[#12325D] dark:to-[#1B467C] text-white px-4 py-2.5 sm:px-5 sm:py-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-4 h-4 text-sky-200 shrink-0" />
                <h3 className="text-xs sm:text-sm font-extrabold text-white">
                  ه) تفکیک علل کسرکاری و کنترل عدم کسر اضافه
                </h3>
              </div>
              <span className="text-[11px] font-bold text-sky-100 bg-white/15 border border-white/20 px-2.5 py-0.5 rounded-md tabular-nums shrink-0">
                حضور قابل قبول: {toPersianDigits(deficitBreakdown.acceptableWorkedHours)} ساعت
              </span>
            </div>

            <div className="p-3.5 sm:p-4 space-y-3">

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-2.5 text-xs">
              <div className="px-2.5 sm:px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  ۱. کسری برنامه‌ریزی کارفرما (معاف):
                </span>
                <strong className="text-xs sm:text-sm font-extrabold text-emerald-700 dark:text-emerald-300 tabular-nums shrink-0">
                  {toPersianDigits(deficitBreakdown.employerCausedDeficitHours)} س
                </strong>
              </div>

              <div className="px-2.5 sm:px-3 py-2 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-bold text-amber-900 dark:text-amber-200">
                  ۲. کل اختلاف کارکرد با برنامه:
                </span>
                <strong className="text-xs sm:text-sm font-extrabold text-amber-800 dark:text-amber-300 tabular-nums shrink-0">
                  {toPersianDigits(deficitBreakdown.employeeCausedDeficitHours)} س
                </strong>
              </div>

              <div className="px-2.5 sm:px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  ۵. کسری تعیین‌تکلیف‌نشده:
                </span>
                <strong className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white tabular-nums shrink-0">
                  {toPersianDigits(deficitBreakdown.unapprovedDeficitHours)} س
                </strong>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-1">
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300">
                  ۳. کسری مجاز / تأییدشده (ساعت)
                </label>
                <SmartNumberInput
                  min={0}
                  allowDecimal={true}
                  disabled={isLocked}
                  value={attDraft.approvedDeficitHours ?? 0}
                  onChange={(val) =>
                    updateDraft((prev) => ({
                      ...prev,
                      approvedDeficitHours: Math.max(0, val),
                    }))
                  }
                  className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums disabled:opacity-60"
                />
              </div>

              <div className="p-2.5 rounded-xl bg-rose-50/40 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/70 space-y-1 sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-bold text-rose-800 dark:text-rose-200">
                    ۴. کسری قابل کسر از حقوق (ساعت)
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
                      تنظیم خودکار از مانده کارمند
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <SmartNumberInput
                    min={0}
                    allowDecimal={true}
                    disabled={isLocked}
                    value={
                      attDraft.deductibleDeficitHours !== undefined
                        ? attDraft.deductibleDeficitHours
                        : deficitBreakdown.deductibleDeficitHours
                    }
                    onChange={(val) =>
                      updateDraft((prev) => ({
                        ...prev,
                        deductibleDeficitHours: Math.max(0, val),
                      }))
                    }
                    className="w-28 px-2.5 py-2 sm:py-1.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 text-xs font-extrabold tabular-nums text-rose-800 dark:text-rose-200 disabled:opacity-60"
                  />
                  <div className="text-[11px] text-rose-700 dark:text-rose-300 font-bold tabular-nums">
                    مبلغ کسر کار: {formatToman(livePayroll.workDeficitDeduction)} تومان
                    <span className="text-[10px] font-normal text-slate-500 mr-1.5">
                      (نرخ ساعتی: {formatToman(livePayroll.normalHourlyRate)} ت)
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {(deficitBreakdown.consistencyWarnings.length > 0 ||
              livePayroll.warnings.length > 0) && (
              <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-[11px] space-y-1">
                {Array.from(
                  new Set([...deficitBreakdown.consistencyWarnings, ...livePayroll.warnings])
                ).map((w, idx) => (
                  <div key={idx} className="flex items-start gap-1.5 font-semibold">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            {/* توضیحات شفاف و ساختاریافته محاسبات دوره (فرم H) */}
            {livePayroll.structuredExplanations && livePayroll.structuredExplanations.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 p-3 sm:p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 pb-1.5 border-b border-slate-200/80 dark:border-slate-700/80 text-[11px] sm:text-xs font-extrabold text-[#163B6D] dark:text-sky-300">
                  <Info className="w-3.5 h-3.5 shrink-0" />
                  <span>توضیحات محاسباتی دوره</span>
                </div>
                <div className="space-y-1.5">
                  {livePayroll.structuredExplanations.map((exp) => {
                    const isWarning = exp.tone === 'warning';
                    return (
                      <div
                        key={exp.key}
                        className={`rounded-lg px-3 py-2 text-[11px] sm:text-xs leading-relaxed break-words ${
                          isWarning
                            ? 'bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 text-amber-950 dark:text-amber-200'
                            : 'bg-white dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/70 text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {exp.category === 'attendance' || exp.category === 'part_time' ? (
                          <p className="tabular-nums">{exp.text}</p>
                        ) : (
                          <p className="tabular-nums">
                            <span
                              className={
                                isWarning
                                  ? 'text-amber-900 dark:text-amber-300 font-bold'
                                  : 'text-slate-900 dark:text-slate-100 font-bold'
                              }
                            >
                              {exp.title}:
                            </span>{' '}
                            <span>{exp.text}</span>
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* علت اصلاح و توضیحات گسترده‌تر برای فیش حقوقی */}
            <div className="space-y-2.5 pt-1">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  علت اصلاح / ویرایش کارکرد{' '}
                  {(editingFinalizedUnlocked || (isSavedFinal && hasUnsavedChanges)) && (
                    <span className="text-rose-600">* (الزامی)</span>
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
                  placeholder="مثلاً: تأیید کمبود شیفت کارفرما یا اصلاح ساعات اضافه‌کاری"
                  className="w-full px-3 py-2 sm:py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1">
                  توضیحات کارکرد و درج در پاورقی فیش حقوقی
                </label>
                <textarea
                  rows={4}
                  disabled={isLocked}
                  value={attDraft.description}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      description: e.target.value,
                    }))
                  }
                  placeholder="توضیحات کارکرد (قابل ویرایش و تکمیل)..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs leading-relaxed resize-y disabled:opacity-60"
                />
              </div>
            </div>
            </div>
          </section>

          {/* تاریخچه ویرایش‌های کارکرد ذخیره‌شده */}
          {savedAttendance?.revisionHistory && savedAttendance.revisionHistory.length > 0 && (
            <section className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5">
              <button
                type="button"
                onClick={() => setShowRevisionHistory((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-extrabold text-slate-800 dark:text-slate-200 cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <History className="w-4 h-4 text-blue-600" />
                  <span>
                    تاریخچه ویرایش‌ها و بروزرسانی‌های کارکرد ({toPersianDigits(savedAttendance.revisionHistory.length)} مورد)
                  </span>
                </span>
                <span className="text-blue-600">{showRevisionHistory ? 'بستن' : 'مشاهده'}</span>
              </button>

              {showRevisionHistory && (
                <div className="space-y-1.5 pt-2 border-t border-slate-200 dark:border-slate-800 text-[11px]">
                  {savedAttendance.revisionHistory.map((rev, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/70 space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 flex-wrap">
                          <span>{rev.reason}</span>
                          {rev.actionType === 'refresh_calculations' || rev.actionType === 'batch_refresh' ? (
                            <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300 text-[10px] font-bold">
                              بروزرسانی محاسبات
                            </span>
                          ) : null}
                        </div>
                        <span className="text-[10px] text-slate-400 tabular-nums" dir="ltr">
                          {rev.editedAt.slice(0, 16).replace('T', ' ')}
                        </span>
                      </div>
                      <div className="text-slate-500 tabular-nums">
                        توسط {rev.editedBy} · حضور: {toPersianDigits(rev.previousActualWorkHours)} ←{' '}
                        {toPersianDigits(rev.newActualWorkHours)} س · کسری قابل کسر:{' '}
                        {toPersianDigits(rev.previousDeductibleDeficitHours)} ←{' '}
                        {toPersianDigits(rev.newDeductibleDeficitHours)} س
                        {rev.previousNetPayable !== undefined && rev.newNetPayable !== undefined && (
                          <span>
                            {' '}
                            · خالص پرداختی: {formatToman(rev.previousNetPayable)} ←{' '}
                            <strong className="text-emerald-700 dark:text-emerald-400">
                              {formatToman(rev.newNetPayable)} تومان
                            </strong>
                          </span>
                        )}
                      </div>
                      {rev.referenceSummary && (
                        <div className="text-[10.5px] text-blue-700 dark:text-sky-300 font-semibold">
                          مرجع محاسبه: {rev.referenceSummary}
                        </div>
                      )}
                      {rev.changedItemsSummary && rev.changedItemsSummary.length > 0 && (
                        <div className="text-[10.5px] text-slate-600 dark:text-slate-300 flex flex-wrap gap-1.5 pt-0.5">
                          {rev.changedItemsSummary.map((cStr, cIdx) => (
                            <span
                              key={cIdx}
                              className="px-1.5 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                            >
                              {cStr}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </form>

        {/* ستون چپ: پنل زنده محاسبه حقوق (هماهنگ با طراحی جدید فرم و چسبنده در دسکتاپ) */}
        <aside
          id="live-payroll-panel"
          className="xl:col-span-5 xl:sticky xl:top-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-xs overflow-hidden min-w-0"
        >
          <div className="bg-gradient-to-b from-[#0E284D] via-[#153D73] to-[#235898] dark:from-[#0B1E38] dark:via-[#12325D] dark:to-[#1B467C] text-white px-4 py-2.5 sm:px-5 sm:py-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs sm:text-sm font-extrabold text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-200 shrink-0" />
              <span>پنل زنده محاسبه حقوق</span>
            </h3>
            {isLocked ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-100 bg-white/15 border border-white/20 px-2.5 py-0.5 rounded-md">
                <Lock className="w-3 h-3" /> ثبت نهایی
              </span>
            ) : editingFinalizedUnlocked ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-100 bg-amber-500/30 border border-amber-300/40 px-2.5 py-0.5 rounded-md">
                <Unlock className="w-3 h-3" /> ویرایش نهایی‌شده
              </span>
            ) : hasUnsavedChanges ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-100 bg-amber-500/30 border border-amber-300/40 px-2.5 py-0.5 rounded-md">
                <Info className="w-3 h-3" /> ذخیره‌نشده
              </span>
            ) : isSavedDraft ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-100 bg-white/15 border border-white/20 px-2.5 py-0.5 rounded-md">
                <FileEdit className="w-3 h-3" /> ثبت موقت
              </span>
            ) : isSavedFinal ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-100 bg-emerald-500/30 border border-emerald-300/40 px-2.5 py-0.5 rounded-md">
                <CheckCircle2 className="w-3 h-3" /> ثبت نهایی
              </span>
            ) : (
              <span className="text-[11px] font-bold text-sky-100 bg-white/15 border border-white/20 px-2.5 py-0.5 rounded-md">
                پیش‌نویس دوره
              </span>
            )}
          </div>

          <div className="p-3.5 sm:p-4 space-y-3.5">

          {/* سه ضریب اصلی به صورت تک‌خطی (عنوان: مقدار) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
            <div className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-1 tabular-nums">
              <span className="text-slate-500">ضریب پاره‌وقت:</span>
              <strong className="font-extrabold text-[#163B6D] dark:text-sky-300">
                {toPersianDigits((livePayroll.partTimeCoefficient * 100).toFixed(2))}٪
              </strong>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-1 tabular-nums">
              <span className="text-slate-500">ضریب ماهانه:</span>
              <strong className="font-extrabold text-emerald-700 dark:text-emerald-300">
                {toPersianDigits((livePayroll.monthlyWorkCoefficient * 100).toFixed(2))}٪
              </strong>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80 flex items-center justify-between gap-1 tabular-nums">
              <span className="text-slate-500">ضریب نهایی:</span>
              <strong className="font-extrabold text-slate-900 dark:text-white">
                {toPersianDigits((livePayroll.finalCoefficient * 100).toFixed(2))}٪
              </strong>
            </div>
          </div>

          <InsuranceDaysPanel payroll={livePayroll} locked={isLocked}
            onChange={insuranceCompletion => updateDraft(prev => ({ ...prev, insuranceCompletion }))} />

          <div className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/80 text-[11px] grid grid-cols-2 gap-y-1 gap-x-3 tabular-nums">
            <div className="flex justify-between">
              <span className="text-slate-500">موظفی ماه:</span>
              <span className="font-bold">{toPersianDigits(livePayroll.monthlyDutyHours)} س</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">برنامه کارفرما:</span>
              <span className="font-bold">{toPersianDigits(livePayroll.scheduledWorkHours)} س</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">کسری کارفرما:</span>
              <span className="font-bold text-emerald-700 dark:text-emerald-400">
                {toPersianDigits(livePayroll.employerCausedDeficitHours)} س
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">کسری قابل کسر:</span>
              <span className="font-bold text-rose-600 dark:text-rose-400">
                {toPersianDigits(livePayroll.deductibleDeficitHours)} س
              </span>
            </div>
          </div>

          {/* خلاصه حقوق و مزایا — نمایش کامل بدون اسکرول داخلی */}
          <div className="space-y-1 text-xs">
            {livePayroll.earnings.map((e) => (
              <div
                key={e.code}
                className="py-1 border-b border-slate-100 dark:border-slate-800 space-y-0.5"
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

          {/* مشمول بیمه و مالیات + کسورات */}
          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <div className="px-2.5 py-1.5 rounded-lg bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-900 flex items-center justify-between gap-1 tabular-nums">
              <span className="text-slate-500">مشمول بیمه:</span>
              <strong className="font-extrabold text-[#163B6D] dark:text-sky-300">
                {formatToman(livePayroll.insurableSalary)} ت
              </strong>
            </div>
            <div className="px-2.5 py-1.5 rounded-lg bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-900 flex items-center justify-between gap-1 tabular-nums">
              <span className="text-slate-500">مشمول مالیات:</span>
              <strong className="font-extrabold text-indigo-800 dark:text-indigo-300">
                {formatToman(livePayroll.taxableSalary)} ت
              </strong>
            </div>
          </div>

          <div className="pt-2 space-y-1 text-xs border-t border-slate-200 dark:border-slate-800">
            <div className="flex justify-between font-bold text-slate-800 dark:text-slate-200">
              <span>جمع حقوق و مزایا (ناخالص):</span>
              <span className="tabular-nums">{formatToman(livePayroll.grossSalary)} تومان</span>
            </div>
            {livePayroll.workDeficitDeduction > 0 && (
              <div className="flex justify-between text-rose-600 font-semibold">
                <span>کسر کار ({toPersianDigits(livePayroll.deductibleDeficitHours)} ساعت):</span>
                <span className="tabular-nums">
                  {formatToman(livePayroll.workDeficitDeduction)} تومان
                </span>
              </div>
            )}
            <div className="flex justify-between text-rose-600 font-semibold">
              <span>{livePayroll.insuranceCompletion ? 'حق بیمه کارکرد عادی' : 'بیمه سهم کارگر (۷٪)'}</span>
              <span className="tabular-nums">{formatToman(livePayroll.workerInsurance)} تومان</span>
            </div>
            {!!livePayroll.insuranceCompletion?.cost && (!isLocked || !!livePayroll.insuranceCompletion.deduction) && (
              <div className="flex flex-wrap justify-between gap-1 items-center text-rose-600 font-semibold">
                {!!livePayroll.insuranceCompletion.deduction && <>
                  <span>حق بیمه تکمیل سابقه</span>
                  <span>{formatToman(livePayroll.insuranceCompletion.deduction)} تومان</span>
                </>}
                {!isLocked && (
                  <button type="button" className="text-sky-700 dark:text-sky-300 text-[11px] py-1 underline"
                    onClick={() => {
                      const result = livePayroll.insuranceCompletion;
                      if (!result) return;
                      if (!result.deduction && !window.confirm(
                        'آیا مجاز بودن کسر کل هزینه را احراز کرده‌اید و کسر ' + formatToman(result.cost) +
                        ' تومان بابت تکمیل سابقه این ماه را تأیید می‌کنید؟'
                      )) return;
                      const approval = result.deduction ? undefined : {
                        basis: result.approvalBasis, confirmedAt: new Date().toISOString(), permissionVerified: true,
                      };
                      updateDraft(prev => ({
                        ...prev,
                        insuranceCompletion: { ...prev.insuranceCompletion, approval },
                      }));
                    }}>
                    {livePayroll.insuranceCompletion.deduction ? 'لغو کسر' : 'اعمال هزینه تکمیل سابقه در فیش'}
                  </button>
                )}
              </div>
            )}
            <div className="flex justify-between text-rose-600 font-semibold">
              <span>مالیات حقوق:</span>
              <span className="tabular-nums">{formatToman(livePayroll.incomeTax)} تومان</span>
            </div>
            {attDraft.advancePayment > 0 && (
              <div className="flex justify-between text-rose-600">
                <span>مساعده ماه:</span>
                <span className="tabular-nums">{formatToman(attDraft.advancePayment)} تومان</span>
              </div>
            )}
            {(livePayroll.facilityDeductions || []).map((fac) => (
              <div
                key={`${fac.loanId}-${fac.installmentId}`}
                className="flex justify-between gap-2 text-rose-600 font-semibold"
              >
                <span className="truncate">
                  {fac.facilityType === 'advance' ? 'کسر مساعده' : 'قسط وام'} — {fac.loanTitle} (قسط{' '}
                  {toPersianDigits(fac.installmentNumber)}):
                </span>
                <span className="tabular-nums shrink-0">{formatToman(fac.amount)} تومان</span>
              </div>
            ))}
            <div className="flex justify-between text-slate-500 text-[11px]">
              <span>بیمه کارفرما و بیکاری (۲۳٪):</span>
              <span className="tabular-nums">
                {formatToman(livePayroll.employerInsurance + livePayroll.unemploymentInsurance)} تومان
              </span>
            </div>
            <div className="flex justify-between text-rose-700 dark:text-rose-400 font-extrabold pt-1 border-t border-slate-100 dark:border-slate-800">
              <span>مجموع کل کسورات:</span>
              <span className="tabular-nums">{formatToman(livePayroll.totalDeductions)} تومان</span>
            </div>
          </div>

          {/* خالص پرداختی نهایی */}
          <div className="p-3.5 rounded-xl bg-[#133863] text-white space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs opacity-90">خالص پرداختی نهایی:</span>
              <span className="text-base font-extrabold tabular-nums">
                {formatToman(livePayroll.netPayable)} تومان
              </span>
            </div>
            <div className="text-[11px] opacity-85 pt-1 border-t border-white/15 leading-relaxed">
              به حروف: {livePayroll.netPayableInWords}
            </div>
          </div>

          {/* دکمه‌های اقدام: ثبت موقت، ثبت نهایی، بروزرسانی محاسبات، حذف کارکرد و پیش‌نمایش کامل فیش */}
          <div className="space-y-2 pt-1">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isLocked || hasFinalizedRecord}
                onClick={() => handleSaveRecord('draft')}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl border border-sky-500 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/40 disabled:opacity-45 text-xs font-extrabold cursor-pointer"
              >
                <FileEdit className="w-3.5 h-3.5" />
                <span>ثبت موقت</span>
              </button>

              <button
                type="button"
                disabled={isLocked}
                onClick={() => handleSaveRecord('final')}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl bg-[#163B6D] hover:bg-[#102C54] disabled:opacity-45 text-white text-xs font-extrabold shadow-xs cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{editingFinalizedUnlocked || useRefreshedReferenceContext ? 'ثبت نهایی اصلاحات' : 'ثبت نهایی'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleOpenSingleRefreshModal}
                className="w-full inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl border border-sky-500 bg-sky-50/70 dark:bg-sky-950/40 text-sky-800 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/50 text-xs font-extrabold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>بروزرسانی محاسبات</span>
              </button>

              {savedAttendance && canDelete?.(savedAttendance) && onDeleteAttendance ? (
                <button
                  type="button"
                  onClick={() =>
                    handleRequestDeleteAttendance({
                      employee: selectedEmployee,
                      workshop: employeeWorkshop,
                      year: selectedYear,
                      month: selectedMonth,
                      attRec: savedAttendance,
                      finRec: finalizedRecord,
                    })
                  }
                  className="w-full inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 text-xs font-extrabold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>حذف کارکرد</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowPayslipPreview(true)}
                  className="w-full inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl border border-[#163B6D] dark:border-sky-500 text-[#163B6D] dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-xs font-extrabold cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>پیش‌نمایش فیش حقوقی</span>
                </button>
              )}
            </div>

            {savedAttendance && canDelete?.(savedAttendance) && onDeleteAttendance && (
              <button
                type="button"
                onClick={() => setShowPayslipPreview(true)}
                className="w-full inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-xl border border-[#163B6D] dark:border-sky-500 text-[#163B6D] dark:text-sky-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 text-xs font-extrabold cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>پیش‌نمایش کامل فیش حقوقی (بدون اسکرول داخلی)</span>
              </button>
            )}

            {hasUnsavedChanges && !isLocked && (
              <button
                type="button"
                onClick={handleResetToSaved}
                className="w-full inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] font-bold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>لغو تغییرات و بازگشت به نسخه ذخیره‌شده</span>
              </button>
            )}
          </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
