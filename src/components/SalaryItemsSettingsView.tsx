import { resolveSeniorityBase, seniorityYears } from '../utils/seniorityBase';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  Edit3,
  FileText,
  History,
  Layers,
  Plus,
  RotateCcw,
  Save,
  Scale,
  Search,
  Settings2,
  ShieldCheck,
  Sliders,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  AnnualLaw,
  Employee,
  EmployeeSalaryChangeHistoryEntry,
  EmployeeSalaryItemOverride,
  EmployeeWorkHoursConfig,
  EmploymentContractTemplate,
  MissionRateCalculationBasis,
  SalaryItemCalcType,
  SalaryItemCategory,
  SalaryItemConfig,
  SalarySettingsAuditLog,
  WorkHoursCalculationMode,
  Workshop,
} from '../types/payroll';
import { formatToman, toPersianDigits } from '../utils/numberToPersianWords';
import {
  buildCompactNumericChangeDescriptions,
  buildNumericOverrideChangeLines,
  createEmployeeSalaryChangeHistoryEntries,
  inheritCopiedFlags,
  resolveEffectiveEmployeeItemOverride,
  resolveSalaryItemConfigsForYear,
  salaryFlags,
  SHARED_WORK_HOURS_ITEM_CODES,
  calculateMonthlyDutyHours,
  computeEmployeeWorkHourRates,
  syncPersonOverridesFromWorkHoursConfig,
  syncSalaryItemConfigsFromAnnualLaw,
  syncWorkHoursConfigFromPersonOverride,
} from '../utils/payrollEngine';
import { NumericInput } from './NumericInput';

interface SalaryItemsSettingsViewProps {
  configs: SalaryItemConfig[];
  salaryItemConfigsByYear?: Record<number, SalaryItemConfig[]>;
  employees: Employee[];
  workshops?: Workshop[];
  contracts?: EmploymentContractTemplate[];
  annualLaws?: Record<number, AnnualLaw>;
  activeYear: number;
  overrides: EmployeeSalaryItemOverride[];
  changeHistory?: EmployeeSalaryChangeHistoryEntry[];
  auditLogs: SalarySettingsAuditLog[];
  onUpdateConfig: (updated: SalaryItemConfig) => void;
  onAddConfig: (newConfig: SalaryItemConfig) => void;
  onDeleteConfig: (id: string) => void;
  onSaveBulkOverrides: (
    newOverrides: EmployeeSalaryItemOverride[],
    updatedGlobalConfigs: SalaryItemConfig[] | null,
    logEntry: SalarySettingsAuditLog,
    historyEntries?: EmployeeSalaryChangeHistoryEntry[]
  ) => void;
  onResetOverrides: (year: number, ids: Set<string>, log: SalarySettingsAuditLog, code?: string) => void;
  onDeleteOverride: (overrideId: string) => void;
  onSyncYearConfigsFromLaw?: (year: number, syncedConfigs: SalaryItemConfig[]) => void;
  onSaveEmployeeWorkHours?: (
    employeeId: string,
    workHoursConfig: EmployeeWorkHoursConfig,
    overrideSync?: {
      upsertedOverrides: EmployeeSalaryItemOverride[];
      removedOverrideIds: string[];
      historyEntries?: EmployeeSalaryChangeHistoryEntry[];
    }
  ) => void;
}

type ActiveTabId = 'tab1_global_items' | 'tab2_work_hours' | 'tab3_person_items';

const BUILTIN_CODES = new Set([
  'base_salary',
  'seniority_base',
  'housing',
  'grocery',
  'marriage',
  'children',
  'overtime',
  'friday_work',
  'night_work',
  'shift_work',
  'mission',
  'bonus',
  'custom_benefit',
]);

const CALC_TYPE_LABELS: Record<SalaryItemCalcType, string> = {
  monthly: 'ماهانه (ثابت / ۳۰ روزه)',
  daily: 'روزانه (بر حسب روز کارکرد)',
  hourly: 'ساعتی (بر حسب ساعت کارکرد)',
  percentage: 'درصدی از حقوق پایه',
  percent_of_item: 'درصدی از آیتم دیگر',
  formula: 'فرمول محاسباتی',
  fixed: 'مبلغ مقطوع ثابت',
  agreed: 'مبلغ توافقی در کارکرد',
  statutory: 'مبلغ مصوب قانونی بخشنامه',
};

const ALL_WEEK_DAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];

export const SalaryItemsSettingsView: React.FC<SalaryItemsSettingsViewProps> = ({
  configs,
  salaryItemConfigsByYear,
  employees,
  workshops = [],
  contracts = [],
  annualLaws = {},
  activeYear,
  overrides,
  changeHistory = [],
  onUpdateConfig,
  onAddConfig,
  onDeleteConfig,
  onSaveBulkOverrides,
  onResetOverrides,
  onDeleteOverride,
  onSyncYearConfigsFromLaw,
  onSaveEmployeeWorkHours,
}) => {
  const [activeTab, setActiveTab] = useState<ActiveTabId>('tab1_global_items');
  const [selectedYear, setSelectedYear] = useState<number>(activeYear || 1405);
  const [toastMessage, setToastMessage] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (activeYear) setSelectedYear(activeYear);
  }, [activeYear]);

  const showToast = (type: 'success' | 'warning' | 'error', text: string) => {
    setToastMessage({ type, text });
    setTimeout(() => setToastMessage(null), 5000);
  };

  // لیست سال‌های قابل انتخاب در تب ۱ (شامل ۱۴۰۴، ۱۴۰۵، ۱۴۰۶ و سایر سال‌های تعریف‌شده)
  const selectableYears = useMemo(() => {
    const set = new Set<number>([1403, 1404, 1405, 1406]);
    Object.keys(annualLaws).forEach((y) => {
      const n = Number(y);
      if (Number.isFinite(n)) set.add(n);
    });
    if (activeYear) set.add(activeYear);
    return Array.from(set).sort((a, b) => b - a);
  }, [annualLaws, activeYear]);

  const currentYearLaw = annualLaws[selectedYear];

  // کانفیگ‌های سال انتخاب‌شده در تب ۱ (متصل به مرجع قوانین در صورت نبودن ویرایش دستی عمومی)
  const savedYearConfigs = useMemo(() => {
    const resolved = resolveSalaryItemConfigsForYear(
      selectedYear,
      salaryItemConfigsByYear,
      configs,
      currentYearLaw
    );
    return resolved.map((c) => ({
      ...c,
      showInPayslip: c.showInPayslip !== undefined ? c.showInPayslip : c.isActive,
    }));
  }, [salaryItemConfigsByYear, selectedYear, configs, currentYearLaw]);

  const [draftFlags, setDraftFlags] = useState<Record<string, Partial<SalaryItemConfig>>>({});
  const draftKey = (id: string) => selectedYear + ':' + id;
  const hasChanges = savedYearConfigs.some(item => draftFlags[draftKey(item.id)]);
  const currentYearConfigs = activeTab === 'tab1_global_items' && hasChanges
    ? savedYearConfigs.map(item => ({ ...item, ...draftFlags[draftKey(item.id)] }))
    : savedYearConfigs;

  const clearDraft = (items: SalaryItemConfig[]) => setDraftFlags(prev => {
    const next = { ...prev };
    for (const item of items) delete next[draftKey(item.id)];
    return next;
  });

  const saveFlags = () => {
    if (onSyncYearConfigsFromLaw) onSyncYearConfigsFromLaw(selectedYear, currentYearConfigs);
    else currentYearConfigs.filter(item => draftFlags[draftKey(item.id)]).forEach(onUpdateConfig);
    clearDraft(currentYearConfigs);
    showToast('success', 'تغییرات عمومی ذخیره شد. تنظیمات اختصاصی اشخاص حفظ شد.');
  };

  // ============================================================================
  // تب ۱: «حقوق و مزایا» — دکمه «برگزاری» از منوی شماره ۸، ویرایش آیتم و تعریف آیتم جدید
  // ============================================================================
  const [editingGlobalItem, setEditingGlobalItem] = useState<SalaryItemConfig | null>(null);
  const [showNewItemModal, setShowNewItemModal] = useState(false);
  const [newItemDraft, setNewItemDraft] = useState<SalaryItemConfig>({
    id: '',
    code: '',
    title: '',
    category: 'earning',
    calcType: 'monthly',
    defaultAmount: 0,
    ratePercent: 0,
    unit: 'تومان / ماه',
    formulaExpression: '',
    isInsurable: true,
    isTaxable: true,
    applyPartTimeCoefficient: false,
    applyMonthlyWorkCoefficient: true,
    isActive: true,
    showInPayslip: true,
    isEditable: true,
    isStatutory: false,
    useCustomAmountOverride: true,
    legalReference: 'توافق قرارداد کار و آیین‌نامه داخلی کارگاه',
    description: '',
  });

  const handleLoadFromMenu8 = () => {
    const targetLaw = annualLaws[selectedYear];
    if (!targetLaw) {
      showToast(
        'error',
        `اطلاعات قانونی سال ${toPersianDigits(
          selectedYear
        )} در منوی «مرجع قوانین و نرخ‌ها» ثبت نشده است. لطفاً ابتدا مقادیر قانونی این سال را در منوی شماره ۸ ثبت یا بروزرسانی و ذخیره نمایید (هیچ عدد حدسی یا مربوط به سال دیگر درج نشد).`
      );
      return;
    }

    const synced = syncSalaryItemConfigsFromAnnualLaw(savedYearConfigs, targetLaw);
    if (onSyncYearConfigsFromLaw) {
      onSyncYearConfigsFromLaw(selectedYear, synced);
    } else {
      synced.forEach((item) => onUpdateConfig(item));
    }

    showToast(
      'success',
      `اطلاعات حقوق و مزایای سال ${toPersianDigits(
        selectedYear
      )} با موفقیت از مرجع مرکزی «مرجع قوانین و نرخ‌ها» بارگذاری و همگام‌سازی شد.`
    );
  };

  const handleToggleGlobalField = (
    item: SalaryItemConfig,
    field:
      | 'applyPartTimeCoefficient'
      | 'applyMonthlyWorkCoefficient'
      | 'isInsurable'
      | 'isTaxable'
      | 'showInPayslip'
  ) => {
    const nextVal =
      field === 'showInPayslip'
        ? !(item.showInPayslip !== undefined ? item.showInPayslip : item.isActive)
        : !item[field];

    const key = draftKey(item.id);
    setDraftFlags(prev => {
      const next = { ...prev };
      const flags = { ...prev[key], [field]: nextVal };
      const saved = savedYearConfigs.find(c => c.id === item.id);
      if (saved?.[field] === nextVal) delete flags[field];
      if (field === 'showInPayslip') {
        if (flags.showInPayslip === undefined) delete flags.isActive;
        else flags.isActive = nextVal;
      }
      if (Object.keys(flags).length) next[key] = flags;
      else delete next[key];
      return next;
    });
  };

  const handleSaveGlobalItemModal = () => {
    if (!editingGlobalItem) return;
    if (!editingGlobalItem.title.trim()) {
      showToast('warning', 'لطفاً عنوان آیتم حقوقی را وارد کنید.');
      return;
    }
    const prevSaved = savedYearConfigs.find((c) => c.id === editingGlobalItem.id);
    const amountOrRateChanged =
      prevSaved != null &&
      (Math.round(prevSaved.defaultAmount ?? 0) !== Math.round(editingGlobalItem.defaultAmount ?? 0) ||
        Number(prevSaved.ratePercent ?? 0) !== Number(editingGlobalItem.ratePercent ?? 0));
    const showVal =
      editingGlobalItem.showInPayslip !== undefined
        ? editingGlobalItem.showInPayslip
        : editingGlobalItem.isActive;
    const normalized: SalaryItemConfig = {
      ...editingGlobalItem,
      isActive: showVal,
      showInPayslip: showVal,
      syncedLawYear: selectedYear,
      useCustomAmountOverride:
        editingGlobalItem.useCustomAmountOverride || amountOrRateChanged ? true : false,
    };

    clearDraft([normalized]);
    if (!onSyncYearConfigsFromLaw) onUpdateConfig(normalized);
    if (onSyncYearConfigsFromLaw) {
      const nextList = savedYearConfigs.map((c) =>
        c.id === normalized.id ? normalized : c
      );
      onSyncYearConfigsFromLaw(selectedYear, nextList);
    }
    setEditingGlobalItem(null);
    showToast(
      'success',
      `تغییرات عمومی آیتم «${normalized.title}» ذخیره شد (تنظیمات اختصاصی قبلی پرسنل حفظ گردید).`
    );
  };

  const handleCreateCustomItem = () => {
    const title = newItemDraft.title.trim();
    if (!title) {
      showToast('warning', 'لطفاً عنوان آیتم حقوقی جدید را وارد نمایید.');
      return;
    }
    const cleanCode =
      newItemDraft.code.trim().replace(/[^a-zA-Z0-9_]/g, '').toLowerCase() ||
      `custom_item_${Date.now().toString().slice(-5)}`;
    if (currentYearConfigs.some((c) => c.code === cleanCode)) {
      showToast('warning', 'کد سیستمی این آیتم قبلاً ثبت شده است.');
      return;
    }

    const created: SalaryItemConfig = {
      ...newItemDraft,
      id: `cfg-custom-${Date.now()}`,
      code: cleanCode,
      title,
      isActive: newItemDraft.showInPayslip ?? true,
      showInPayslip: newItemDraft.showInPayslip ?? true,
      isEditable: true,
      isStatutory: false,
      syncedLawYear: selectedYear,
    };

    onAddConfig(created);
    if (onSyncYearConfigsFromLaw) {
      onSyncYearConfigsFromLaw(selectedYear, [...savedYearConfigs, created]);
    }
    setShowNewItemModal(false);
    setNewItemDraft({
      id: '',
      code: '',
      title: '',
      category: 'earning',
      calcType: 'monthly',
      defaultAmount: 0,
      ratePercent: 0,
      unit: 'تومان / ماه',
      formulaExpression: '',
      isInsurable: true,
      isTaxable: true,
      applyPartTimeCoefficient: false,
      applyMonthlyWorkCoefficient: true,
      isActive: true,
      showInPayslip: true,
      isEditable: true,
      isStatutory: false,
      useCustomAmountOverride: true,
      legalReference: 'توافق قرارداد کار و آیین‌نامه داخلی کارگاه',
      description: '',
    });
    showToast('success', `آیتم حقوقی جدید «${created.title}» با موفقیت ایجاد شد.`);
  };

  // ============================================================================
  // تب ۲: «ساعت کار» — جدول ۱۰ ستونی پرسنل و مودال تنظیمات ساعت کار هر کارمند
  // ============================================================================
  const [tab2WorkshopFilter, setTab2WorkshopFilter] = useState<string>('ALL');
  const [tab2SearchQuery, setTab2SearchQuery] = useState<string>('');
  const [editingWorkHoursEmp, setEditingWorkHoursEmp] = useState<Employee | null>(null);
  const [workHoursDraft, setWorkHoursDraft] = useState<EmployeeWorkHoursConfig | null>(null);
  const [confirmSwitchToLaborLaw, setConfirmSwitchToLaborLaw] = useState<boolean>(false);

  const referenceLawForTab2 = useMemo(() => {
    return annualLaws[selectedYear] || annualLaws[activeYear] || annualLaws[1405] || annualLaws[1404];
  }, [annualLaws, selectedYear, activeYear]);

  const filteredTab2Employees = useMemo(() => {
    const q = tab2SearchQuery.trim();
    return employees.filter((emp) => {
      if (tab2WorkshopFilter !== 'ALL' && emp.workshopId !== tab2WorkshopFilter) {
        return false;
      }
      if (!q) return true;
      return (
        emp.fullName.includes(q) ||
        emp.personnelCode.includes(q) ||
        (emp.nationalCode && emp.nationalCode.includes(q)) ||
        (emp.jobTitle && emp.jobTitle.includes(q))
      );
    });
  }, [employees, tab2WorkshopFilter, tab2SearchQuery]);

  const openWorkHoursModal = (emp: Employee) => {
    const contract = contracts.find((c) => c.id === emp.currentContractId);
    const computed = computeEmployeeWorkHourRates({
      employee: emp,
      contract,
      law: referenceLawForTab2,
      itemConfigs: savedYearConfigs,
      salaryItemOverrides: overrides,
      year: selectedYear,
      month: 0,
    });
    const existing = emp.workHoursConfig;

    setConfirmSwitchToLaborLaw(false);
    setEditingWorkHoursEmp(emp);
    setWorkHoursDraft({
      mode: computed.mode,
      referenceYear: selectedYear,
      normalHourlyRate: computed.normalHourlyRate,
      overtimeRatePercent: computed.overtimeRatePercent,
      overtimeMultiplier: computed.overtimeMultiplier,
      overtimeRateEntryMode: computed.overtimeRateEntryMode,
      overtimeHourlyRate: computed.overtimeHourlyRate,
      undertimeHourlyRate: computed.undertimeHourlyRate,
      missionCalculationBasis: computed.missionCalculationBasis,
      missionRate: computed.missionRate,
      fridayWorkRatePercent: computed.fridayWorkRatePercent,
      fridayWorkMultiplier: computed.fridayWorkMultiplier,
      fridayWorkHourlyRate: computed.fridayWorkHourlyRate,
      officialHolidayMultiplier: computed.officialHolidayMultiplier,
      officialHolidayHourlyRate: computed.officialHolidayHourlyRate,
      annualLeaveHours: computed.annualLeaveHours,
      dailyWorkHours: computed.dailyWorkHours,
      weeklyWorkHours: computed.weeklyWorkHours,
      workingDaysPerWeek: computed.workingDaysPerWeek,
      workingDaysList: computed.workingDaysList,
      contractualRestDays: computed.contractualRestDays,
      weeklyRestDay: computed.weeklyRestDay,
      note: existing?.note || '',
    });
  };

  const applyLaborLawWorkHoursMode = () => {
    if (!editingWorkHoursEmp || !workHoursDraft) return;
    const contract = contracts.find((c) => c.id === editingWorkHoursEmp.currentContractId);
    const lawDerived = computeEmployeeWorkHourRates({
      employee: { ...editingWorkHoursEmp, workHoursConfig: { mode: 'labor_law' } },
      contract,
      law: referenceLawForTab2,
      itemConfigs: savedYearConfigs,
      salaryItemOverrides: [],
      year: selectedYear,
      month: 0,
    });
    setConfirmSwitchToLaborLaw(false);
    setWorkHoursDraft({
      ...workHoursDraft,
      mode: 'labor_law',
      normalHourlyRate: lawDerived.normalHourlyRate,
      overtimeRatePercent: lawDerived.overtimeRatePercent,
      overtimeMultiplier: lawDerived.overtimeMultiplier,
      overtimeRateEntryMode: 'percent',
      overtimeHourlyRate: lawDerived.overtimeHourlyRate,
      undertimeHourlyRate: lawDerived.undertimeHourlyRate,
      missionCalculationBasis: lawDerived.missionCalculationBasis,
      missionRate: lawDerived.missionRate,
      fridayWorkRatePercent: lawDerived.fridayWorkRatePercent,
      fridayWorkMultiplier: lawDerived.fridayWorkMultiplier,
      fridayWorkHourlyRate: lawDerived.fridayWorkHourlyRate,
      officialHolidayMultiplier: lawDerived.officialHolidayMultiplier,
      officialHolidayHourlyRate: lawDerived.officialHolidayHourlyRate,
      annualLeaveHours: lawDerived.annualLeaveHours,
      dailyWorkHours: lawDerived.dailyWorkHours,
      weeklyWorkHours: lawDerived.weeklyWorkHours,
      workingDaysPerWeek: lawDerived.workingDaysPerWeek,
      workingDaysList: lawDerived.workingDaysList,
      contractualRestDays: lawDerived.contractualRestDays,
      weeklyRestDay: lawDerived.weeklyRestDay,
    });
  };

  const handleSwitchWorkHoursMode = (mode: WorkHoursCalculationMode) => {
    if (!editingWorkHoursEmp || !workHoursDraft) return;
    if (mode === workHoursDraft.mode) return;
    if (mode === 'labor_law') {
      // اگر در حالت دستی هستیم، پیش از کنار گذاشتن تنظیمات دستی از کاربر تأیید درون‌صفحه‌ای گرفته شود
      setConfirmSwitchToLaborLaw(true);
    } else {
      setConfirmSwitchToLaborLaw(false);
      setWorkHoursDraft({
        ...workHoursDraft,
        mode: 'manual',
      });
    }
  };

  const handleSaveEmployeeWorkHoursModal = () => {
    if (!editingWorkHoursEmp || !workHoursDraft) return;
    const nowDate = new Intl.DateTimeFormat('fa-IR-u-nu-latn', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    const safePercent = Math.max(0, Number(workHoursDraft.overtimeRatePercent ?? 40));
    const safeMultiplier = Number((1 + safePercent / 100).toFixed(4));
    const entryMode: 'percent' | 'direct_rate' =
      workHoursDraft.mode === 'manual' && workHoursDraft.overtimeRateEntryMode === 'direct_rate'
        ? 'direct_rate'
        : 'percent';
    const baseNormalRate = Math.max(0, Math.round(workHoursDraft.normalHourlyRate ?? 0));
    const computedOvertimeHourly =
      entryMode === 'direct_rate'
        ? Math.max(0, Math.round(workHoursDraft.overtimeHourlyRate ?? 0))
        : Math.round(baseNormalRate * safeMultiplier);

    const safeFridayPct =
      workHoursDraft.fridayWorkRatePercent != null
        ? Math.max(0, Number(workHoursDraft.fridayWorkRatePercent))
        : workHoursDraft.fridayWorkMultiplier != null && workHoursDraft.fridayWorkMultiplier > 0
        ? Number(((workHoursDraft.fridayWorkMultiplier - 1) * 100).toFixed(2))
        : referenceLawForTab2.fridayWorkRatePercent ?? 40;
    const safeFridayMult = Number((1 + safeFridayPct / 100).toFixed(4));

    const payload: EmployeeWorkHoursConfig = {
      ...workHoursDraft,
      overtimeRatePercent: safePercent,
      overtimeMultiplier: safeMultiplier,
      overtimeRateEntryMode: entryMode,
      overtimeHourlyRate: computedOvertimeHourly,
      fridayWorkRatePercent: safeFridayPct,
      fridayWorkMultiplier: safeFridayMult,
      referenceYear: selectedYear,
      updatedAt: nowDate,
      updatedBy: 'مدیر سیستم',
    };

    const contract = contracts.find((c) => c.id === editingWorkHoursEmp.currentContractId);
    const overrideSync = syncPersonOverridesFromWorkHoursConfig({
      employee: editingWorkHoursEmp,
      contract,
      law: referenceLawForTab2,
      itemConfigs: savedYearConfigs,
      existingOverrides: overrides,
      nextWorkHoursConfig: payload,
      year: selectedYear,
      nowDate,
    });

    if (onSaveEmployeeWorkHours) {
      onSaveEmployeeWorkHours(editingWorkHoursEmp.id, payload, overrideSync);
    }
    setConfirmSwitchToLaborLaw(false);
    setEditingWorkHoursEmp(null);
    setWorkHoursDraft(null);
    showToast(
      'success',
      `تنظیمات ساعت کار و نرخ‌های ساعتی «${editingWorkHoursEmp.fullName}» (${
        payload.mode === 'labor_law'
          ? 'مطابق تنظیمات عمومی و قانون کار'
          : entryMode === 'direct_rate'
          ? 'تنظیم دستی — نرخ مستقیم اضافه‌کاری'
          : `تنظیم دستی — اضافه‌کاری ${toPersianDigits(safePercent)}٪`
      }) ذخیره و با تب حقوق و مزایای اشخاص همگام‌سازی شد.`
    );
  };

  // ============================================================================
  // تب ۳: «حقوق و مزایای اشخاص» — ارث‌بری هوشمند از تب اول + ویرایش اختصاصی هر شخص
  // ============================================================================
  const [showTab1Descriptions, setShowTab1Descriptions] = useState<boolean>(true);
  const [showTab2Descriptions, setShowTab2Descriptions] = useState<boolean>(true);
  const [tab3WorkshopFilter, setTab3WorkshopFilter] = useState<string>('ALL');
  const [tab3EmployeeSearch, setTab3EmployeeSearch] = useState<string>('');
  const [selectedPersonId, setSelectedPersonId] = useState<string>('');
  const [showPersonHistoryModal, setShowPersonHistoryModal] = useState<boolean>(false);
  const [tab3ComboOpen, setTab3ComboOpen] = useState<boolean>(false);
  const tab3ComboRef = useRef<HTMLDivElement | null>(null);
  const tab3ComboInputRef = useRef<HTMLInputElement | null>(null);
  const [editingPersonItem, setEditingPersonItem] = useState<{
    baseConfig: SalaryItemConfig;
    effectiveAmount: number;
    effectiveRatePercent: number;
    effectivePartTime: boolean;
    effectiveMonthlyWork: boolean;
    effectiveInsurable: boolean;
    effectiveTaxable: boolean;
    effectiveShowInPayslip: boolean;
    note: string;
    directRateEdited?: boolean;
  } | null>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (tab3ComboRef.current && !tab3ComboRef.current.contains(event.target as Node)) {
        setTab3ComboOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const formatItemAmountWithShortCurrency = (
    calcType: SalaryItemConfig['calcType'],
    amount: number,
    ratePercent?: number | null,
    unit?: string,
    itemCode?: string,
    isDirectOvertimeRate?: boolean
  ) => {
    const shortUnit = unit ? unit.replace(/تومان/g, 'ت').trim() : '';
    if (calcType === 'percentage' || calcType === 'percent_of_item') {
      return `${toPersianDigits(ratePercent ?? 0)}٪ (${shortUnit || 'درصد'})`;
    }
    const showRateSuffix =
      (itemCode === 'overtime' || itemCode === 'friday_work' || itemCode === 'night_work') &&
      ratePercent != null &&
      !isDirectOvertimeRate;
    if (amount > 0) {
      let baseFormatted = '';
      if (!shortUnit || shortUnit === 'ت') {
        baseFormatted = `${formatToman(amount)} ت`;
      } else if (shortUnit.includes('ت')) {
        baseFormatted = `${formatToman(amount)} ${shortUnit}`;
      } else {
        baseFormatted = `${formatToman(amount)} ت / ${shortUnit}`;
      }
      return showRateSuffix
        ? `${baseFormatted} (${toPersianDigits(ratePercent!)}٪)`
        : baseFormatted;
    }
    if (ratePercent != null && (ratePercent > 0 || showRateSuffix)) {
      return `نرخ ${toPersianDigits(ratePercent)}٪ (${shortUnit || 'ساعت'})`;
    }
    return shortUnit && shortUnit !== 'ت' ? `بر اساس کارکرد (${shortUnit})` : 'بر اساس کارکرد';
  };

  const workshopScopedTab3Employees = useMemo(() => {
    return employees.filter((emp) =>
      tab3WorkshopFilter === 'ALL' ? true : emp.workshopId === tab3WorkshopFilter
    );
  }, [employees, tab3WorkshopFilter]);

  const filteredTab3Employees = useMemo(() => {
    const normalizeQuery = (str: string) =>
      str
        .trim()
        .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
        .replace(/ي/g, 'ی')
        .replace(/ك/g, 'ک')
        .toLowerCase();

    const q = normalizeQuery(tab3EmployeeSearch);
    if (!q) return workshopScopedTab3Employees;
    return workshopScopedTab3Employees.filter((emp) => {
      const wsName = workshops.find((w) => w.id === emp.workshopId)?.name || '';
      return (
        normalizeQuery(emp.fullName).includes(q) ||
        normalizeQuery(emp.personnelCode).includes(q) ||
        (emp.nationalCode && normalizeQuery(emp.nationalCode).includes(q)) ||
        normalizeQuery(emp.jobTitle || '').includes(q) ||
        normalizeQuery(wsName).includes(q)
      );
    });
  }, [workshopScopedTab3Employees, tab3EmployeeSearch, workshops]);

  useEffect(() => {
    if (
      selectedPersonId &&
      !workshopScopedTab3Employees.some((e) => e.id === selectedPersonId)
    ) {
      setSelectedPersonId('');
      setTab3EmployeeSearch('');
    }
  }, [workshopScopedTab3Employees, selectedPersonId]);

  const selectedPerson = useMemo(
    () => employees.find((e) => e.id === selectedPersonId) || null,
    [employees, selectedPersonId]
  );

  const selectedPersonWorkshop = useMemo(
    () => workshops.find((w) => w.id === selectedPerson?.workshopId),
    [workshops, selectedPerson]
  );

  const selectedPersonContract = useMemo(
    () => contracts.find((c) => c.id === selectedPerson?.currentContractId),
    [contracts, selectedPerson]
  );

  const personalBase = selectedPerson && currentYearLaw
    ? resolveSeniorityBase(selectedPerson, currentYearLaw, selectedPersonContract) : undefined;
  const usesTable = (cfg: SalaryItemConfig) => cfg.code === 'seniority_base' && personalBase?.tableYear != null;
  const personBaseAmount = (cfg: SalaryItemConfig) => {
    if (usesTable(cfg)) return personalBase!.monthlyToman;
    if (cfg.code !== 'seniority_base' || !selectedPerson || !currentYearLaw || cfg.useCustomAmountOverride)
      return cfg.defaultAmount;
    const rule = selectedPersonContract?.itemRules?.find(item => item.code === cfg.code);
    return resolveSeniorityBase(selectedPerson, currentYearLaw, selectedPersonContract, rule?.customAmount).monthlyToman;
  };

  const selectedPersonWorkRates = useMemo(() => {
    if (!selectedPerson || !referenceLawForTab2) return null;
    return computeEmployeeWorkHourRates({
      employee: selectedPerson,
      contract: selectedPersonContract,
      law: referenceLawForTab2,
      itemConfigs: currentYearConfigs,
      salaryItemOverrides: overrides,
      year: selectedYear,
      month: 0,
    });
  }, [
    selectedPerson,
    selectedPersonContract,
    referenceLawForTab2,
    currentYearConfigs,
    overrides,
    selectedYear,
  ]);

  // یافتن override اختصاصی یک کارمند برای یک آیتم مشخص
  const getPersonOverrideForItem = (empId: string, itemCode: string) => {
    return resolveEffectiveEmployeeItemOverride(overrides, empId, itemCode, selectedYear, 0);
  };

  // تشخیص مقادیر نهایی یکپارچه هر آیتم برای کارمند انتخاب‌شده (هماهنگ با تب ۲ و موتور محاسبه)
  const getPersonUnifiedDisplayValues = (
    baseItem: SalaryItemConfig,
    personOv: EmployeeSalaryItemOverride | undefined
  ) => {
    const wr = selectedPersonWorkRates;
    let effectiveAmount =
      !usesTable(baseItem) && personOv?.customAmount !== undefined && personOv.customAmount !== null
        ? personOv.customAmount
        : personBaseAmount(baseItem);
    let effectiveRate =
      personOv?.ratePercent !== undefined && personOv.ratePercent !== null
        ? personOv.ratePercent
        : baseItem.ratePercent ?? 0;
    let isSharedPersonalCustomized = false;
    let isDirectOvertimeRate = false;

    if (wr) {
      if (baseItem.code === 'overtime') {
        effectiveRate = wr.overtimeRatePercent;
        effectiveAmount = wr.overtimeHourlyRate;
        isSharedPersonalCustomized = wr.overtimeSource === 'personal';
        isDirectOvertimeRate = wr.overtimeRateEntryMode === 'direct_rate';
      } else if (baseItem.code === 'friday_work') {
        effectiveRate = wr.fridayWorkRatePercent;
        effectiveAmount = wr.fridayWorkHourlyRate;
        isSharedPersonalCustomized = wr.fridayWorkSource === 'personal';
      } else if (baseItem.code === 'night_work') {
        effectiveRate = wr.nightWorkRatePercent;
        effectiveAmount = wr.nightWorkHourlyRate;
        isSharedPersonalCustomized = wr.nightWorkSource === 'personal';
      } else if (baseItem.code === 'shift_work') {
        effectiveRate = wr.shiftWorkRatePercent;
        isSharedPersonalCustomized = wr.shiftWorkSource === 'personal';
      } else if (baseItem.code === 'mission') {
        effectiveAmount = wr.missionRate;
        isSharedPersonalCustomized = wr.missionSource === 'personal';
      }
    }

    const isCustomized = Boolean(personOv) || isSharedPersonalCustomized;
    const lastUpdatedAt =
      personOv?.updatedAt ||
      (isSharedPersonalCustomized ? selectedPerson?.workHoursConfig?.updatedAt : undefined);

    return {
      effectiveAmount,
      effectiveRate,
      isCustomized,
      isDirectOvertimeRate,
      lastUpdatedAt,
    };
  };

  const resetPeople = (ids: Set<string>, code?: string, singlePersonName?: string) => {
    const yearLabel = 'سال مالی ' + toPersianDigits(selectedYear);
    if (
      !code &&
      !window.confirm(
        singlePersonName
          ? `تنظیمات اختصاصی حقوق و مزایا و نرخ‌های ساعتی مشترک برای «${singlePersonName}» در ${yearLabel} به آخرین مقادیر تب «تنظیمات عمومی حقوق و مزایا» برمی‌گردد. ادامه می‌دهید؟`
          : `تنظیمات اختصاصی حقوق و مزایا و نرخ‌های ساعتی مشترک، برای همه اشخاص در تمام کارگاه‌ها در ${yearLabel} به تنظیمات ذخیره‌شده تب «تنظیمات عمومی حقوق و مزایا» برمی‌گردد. پس از آن می‌توانید هر شخص را دوباره شخصی‌سازی کنید. ادامه می‌دهید؟`
      )
    )
      return;
    onResetOverrides(
      selectedYear,
      ids,
      {
        id: 'log-' + Date.now(),
        actor: 'مدیر سیستم',
        timestamp: new Date().toLocaleDateString('fa-IR'),
        affectedEmployeeCount: ids.size,
        timeScopeLabel: yearLabel,
        targetScopeLabel: code
          ? selectedPerson?.fullName ?? code
          : singlePersonName ?? 'همه اشخاص',
        summary: 'بازگشت به تنظیمات عمومی حقوق و مزایا' + (code ? ' (' + code + ')' : ''),
      },
      code
    );
    setEditingPersonItem(null);
    showToast(
      'success',
      singlePersonName
        ? `تنظیمات «${singlePersonName}» در هر دو تب مطابق آخرین تنظیمات عمومی حقوق و مزایا بازنشانی شد.`
        : 'تنظیمات عمومی حقوق و مزایا اعمال شد و هر دو تب هماهنگ شدند.'
    );
  };

  const upsertPersonOverride = (
    emp: Employee,
    baseCfg: SalaryItemConfig,
    patch: Partial<EmployeeSalaryItemOverride>,
    options?: { isDirectRate?: boolean; numericEdit?: boolean }
  ) => {
    const existing = getPersonOverrideForItem(emp.id, baseCfg.code);
    const contract = contracts.find((c) => c.id === emp.currentContractId);
    const prevRates = referenceLawForTab2
      ? computeEmployeeWorkHourRates({
          employee: emp,
          contract,
          law: referenceLawForTab2,
          itemConfigs: savedYearConfigs,
          salaryItemOverrides: overrides,
          year: selectedYear,
          month: 0,
        })
      : null;

    const nowDate = new Intl.DateTimeFormat('fa-IR-u-nu-latn', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    const annual = overrides.find(
      (ov) =>
        ov.employeeId === emp.id &&
        ov.itemCode === baseCfg.code &&
        ov.year === selectedYear &&
        ov.scopeType === 'year'
    );
    const inherited = overrides.find(
      (ov) =>
        ov.employeeId === emp.id &&
        ov.itemCode === baseCfg.code &&
        ov.scopeType === 'permanent' &&
        !ov.excludedYears?.includes(selectedYear)
    );
    const record: EmployeeSalaryItemOverride = {
      ...(annual && inheritCopiedFlags([annual], selectedYear, [baseCfg])[0]),
      id: annual?.id ?? 'ov-' + emp.id + '-' + baseCfg.code + '-' + selectedYear,
      employeeId: emp.id,
      itemCode: baseCfg.code,
      scopeType: 'year',
      year: selectedYear,
      updatedAt: nowDate,
      updatedBy: 'مدیر سیستم',
    };
    for (const key of salaryFlags) {
      if (
        patch[key] === undefined ||
        (key === 'isTaxable' && emp.taxExemptionStatus === 'employer_discretion')
      )
        continue;
      if (patch[key] === (inherited?.[key] ?? baseCfg[key])) delete record[key];
      else record[key] = patch[key];
    }

    const prevEffectiveAmount =
      baseCfg.code === 'overtime' && prevRates
        ? prevRates.overtimeHourlyRate
        : baseCfg.code === 'friday_work' && prevRates
        ? prevRates.fridayWorkHourlyRate
        : baseCfg.code === 'night_work' && prevRates
        ? prevRates.nightWorkHourlyRate
        : baseCfg.code === 'mission' && prevRates
        ? prevRates.missionRate
        : existing?.customAmount ?? personBaseAmount(baseCfg);

    const prevEffectiveRate =
      baseCfg.code === 'overtime' && prevRates
        ? prevRates.overtimeRatePercent
        : baseCfg.code === 'friday_work' && prevRates
        ? prevRates.fridayWorkRatePercent
        : baseCfg.code === 'night_work' && prevRates
        ? prevRates.nightWorkRatePercent
        : baseCfg.code === 'shift_work' && prevRates
        ? prevRates.shiftWorkRatePercent
        : existing?.ratePercent ?? baseCfg.ratePercent ?? 0;

    const isHourlyPercentItem =
      baseCfg.code === 'overtime' ||
      baseCfg.code === 'friday_work' ||
      baseCfg.code === 'night_work';

    const rateChangedInEdit =
      patch.ratePercent !== undefined &&
      patch.ratePercent !== null &&
      Math.abs(Number(patch.ratePercent) - Number(prevEffectiveRate)) > 0.001;
    const amountChangedInEdit =
      !usesTable(baseCfg) &&
      patch.customAmount !== undefined &&
      patch.customAmount !== null &&
      Math.round(Number(patch.customAmount)) !== Math.round(Number(prevEffectiveAmount));

    let numericValueUpdated = false;
    let newHistoryEntries: EmployeeSalaryChangeHistoryEntry[] = [];

    if (options?.numericEdit) {
      if (isHourlyPercentItem && !options.isDirectRate) {
        if (rateChangedInEdit) {
          delete record.customAmount;
          record.ratePercent = patch.ratePercent;
          numericValueUpdated = true;
        }
      } else {
        if (amountChangedInEdit) {
          record.customAmount = patch.customAmount;
          numericValueUpdated = true;
        }
        if (rateChangedInEdit && baseCfg.code !== 'mission') {
          record.ratePercent = patch.ratePercent;
          numericValueUpdated = true;
        }
      }

      const changeParams = {
        itemCode: baseCfg.code,
        itemTitle: baseCfg.title,
        prevRatePercent: baseCfg.code === 'mission' ? undefined : prevEffectiveRate,
        nextRatePercent:
          baseCfg.code === 'mission'
            ? undefined
            : patch.ratePercent !== undefined
            ? patch.ratePercent
            : prevEffectiveRate,
        prevAmount: usesTable(baseCfg) || baseCfg.code === 'shift_work' ? undefined : prevEffectiveAmount,
        nextAmount:
          usesTable(baseCfg) || baseCfg.code === 'shift_work'
            ? undefined
            : patch.customAmount !== undefined
            ? patch.customAmount
            : prevEffectiveAmount,
        isDirectRate: Boolean(options.isDirectRate),
      };

      const newNumericLines = buildNumericOverrideChangeLines(changeParams);
      if (newNumericLines.length > 0) {
        const prevSummary = annual?.numericChangeSummary || [];
        record.numericChangeSummary = [
          ...newNumericLines,
          ...prevSummary.filter((l) => !newNumericLines.includes(l)),
        ].slice(0, 3);
      }

      const compactDescriptions = buildCompactNumericChangeDescriptions(changeParams);
      if (compactDescriptions.length > 0) {
        newHistoryEntries = createEmployeeSalaryChangeHistoryEntries({
          employeeId: emp.id,
          year: selectedYear,
          itemCode: baseCfg.code,
          itemTitle: baseCfg.title,
          changeDate: nowDate,
          sourceTab: 'person_items',
          descriptions: compactDescriptions,
        });
      }
    } else {
      // تغییر تیک‌های چک‌باکس نباید در تاریخچه تغییرات عددی/درصدی ثبت شود
      if (amountChangedInEdit) {
        record.customAmount = patch.customAmount;
      }
      if (rateChangedInEdit) {
        record.ratePercent = patch.ratePercent;
      }
    }

    if (patch.note !== undefined) record.note = patch.note;
    if (
      !salaryFlags.some((key) => record[key] !== undefined) &&
      record.customAmount == null &&
      record.ratePercent == null &&
      !record.note
    ) {
      if (annual) onDeleteOverride(annual.id);
      return;
    }

    const logEntry: SalarySettingsAuditLog = {
      id: `log-${Date.now()}`,
      timestamp: nowDate,
      actor: 'مدیر سیستم',
      targetScopeLabel: `تنظیم اختصاصی ${emp.fullName} (${emp.personnelCode})`,
      affectedEmployeeCount: 1,
      timeScopeLabel: `سال مالی ${toPersianDigits(selectedYear)}`,
      summary: `تخصیص تنظیم اختصاصی آیتم «${baseCfg.title}» برای ${emp.fullName}`,
    };

    onSaveBulkOverrides([record], null, logEntry, newHistoryEntries);

    // همگام‌سازی خودکار با تب «ساعت کار اشخاص» برای فیلدهای مشترک (اضافه‌کاری، جمعه‌کاری، مأموریت)
    if (
      numericValueUpdated &&
      SHARED_WORK_HOURS_ITEM_CODES.has(baseCfg.code) &&
      onSaveEmployeeWorkHours &&
      referenceLawForTab2
    ) {
      const syncedWorkHours = syncWorkHoursConfigFromPersonOverride({
        employee: emp,
        contract,
        law: referenceLawForTab2,
        itemConfigs: savedYearConfigs,
        salaryItemOverrides: overrides,
        year: selectedYear,
        itemCode: baseCfg.code,
        ratePercent: record.ratePercent,
        customAmount: record.customAmount,
        isDirectRate: options?.isDirectRate,
        nowDate,
      });
      if (syncedWorkHours) {
        onSaveEmployeeWorkHours(emp.id, syncedWorkHours);
      }
    }
  };

  const handleRevertPersonOverride = (emp: Employee, baseCfg: SalaryItemConfig) => {
    const existing = getPersonOverrideForItem(emp.id, baseCfg.code);
    const hasSharedCustom =
      selectedPersonWorkRates &&
      ((baseCfg.code === 'overtime' && selectedPersonWorkRates.overtimeSource === 'personal') ||
        (baseCfg.code === 'friday_work' && selectedPersonWorkRates.fridayWorkSource === 'personal') ||
        (baseCfg.code === 'mission' && selectedPersonWorkRates.missionSource === 'personal'));
    if (!existing && !hasSharedCustom) return;
    resetPeople(new Set([emp.id]), baseCfg.code);
  };

  // شمارنده آیتم‌های اختصاصی کارمند انتخاب‌شده در تب ۳
  const selectedPersonCustomCount = useMemo(() => {
    if (!selectedPerson) return 0;
    return currentYearConfigs.filter((c) => {
      const ov = getPersonOverrideForItem(selectedPerson.id, c.code);
      return getPersonUnifiedDisplayValues(c, ov).isCustomized;
    }).length;
  }, [selectedPerson, currentYearConfigs, overrides, selectedYear, selectedPersonWorkRates]);

  // تاریخچه مستقل تغییرات عددی و درصدی پرسنل انتخاب‌شده (مرتب از جدیدترین به قدیمی‌ترین)
  const selectedPersonChangeHistory = useMemo(() => {
    if (!selectedPerson) return [];
    return changeHistory
      .filter((entry) => entry.employeeId === selectedPerson.id)
      .slice()
      .sort((a, b) => {
        const cmp = (b.createdAtIso || '').localeCompare(a.createdAtIso || '');
        if (cmp !== 0) return cmp;
        return (b.changeDate || '').localeCompare(a.changeDate || '');
      });
  }, [changeHistory, selectedPerson]);

  return (
    <div className="space-y-4">
      {/* اعلان وضعیت */}
      {toastMessage && (
        <div
          className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-xs font-bold shadow-sm ${
            toastMessage.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/60 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              : toastMessage.type === 'warning'
              ? 'bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
              : 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {toastMessage.type === 'error' || toastMessage.type === 'warning' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{toastMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="opacity-75 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* هدر منوی شماره ۷ («تنظیم حقوق و ساعات کار») و ساختار ۳ تب متمایز با پس‌زمینه آبی تیره سازمانی */}
      <div className="bg-gradient-to-l from-[#12335D] to-[#1D4E89] dark:from-[#0F294A] dark:to-[#183C6E] text-white border border-[#1E4F8A]/40 rounded-2xl p-4 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 text-amber-300 flex items-center justify-center shrink-0 shadow-xs">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-white">
                تنظیم حقوق و ساعات کار
              </h2>
            </div>
          </div>

          {/* ۳ تب اصلی با طراحی مدرن و تفکیک رنگی واضح */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 bg-white/10 p-1.5 rounded-2xl border border-white/15">
            <button
              type="button"
              onClick={() => setActiveTab('tab1_global_items')}
              className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                activeTab === 'tab1_global_items'
                  ? 'bg-white text-[#12335D] shadow-sm'
                  : 'text-sky-100 hover:bg-white/15 hover:text-white'
              }`}
            >
              <Layers className="w-4 h-4 shrink-0" />
              <span>تنظیمات عمومی حقوق و مزایا</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('tab2_work_hours')}
              className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                activeTab === 'tab2_work_hours'
                  ? 'bg-emerald-500 text-white shadow-sm'
                  : 'text-sky-100 hover:bg-white/15 hover:text-white'
              }`}
            >
              <Clock className="w-4 h-4 shrink-0" />
              <span>ساعت کار اشخاص</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('tab3_person_items')}
              className={`flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                activeTab === 'tab3_person_items'
                  ? 'bg-amber-400 text-slate-950 shadow-sm'
                  : 'text-sky-100 hover:bg-white/15 hover:text-white'
              }`}
            >
              <UserCheck className="w-4 h-4 shrink-0" />
              <span>حقوق و مزایای اشخاص</span>
            </button>
          </div>
        </div>
      </div>

      {/* ========================================================================
          تب اول: «حقوق و مزایا» (تنظیمات عمومی و مرکزی آیتم‌های حقوق و مزایا)
         ======================================================================== */}
      {activeTab === 'tab1_global_items' && (
        <div className="space-y-4">
          {/* نوار بالای تب اول: فیلتر انتخاب سال + دکمه «برگزاری» + چک‌باکس «نمایش توضیحات» + اعلام واحد پول + دکمه تعریف آیتم جدید */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-800 px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700">
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  سال مالی:
                </span>
                <select
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(Number(e.target.value))}
                  className="bg-transparent text-xs font-black text-indigo-950 dark:text-amber-300 focus:outline-none cursor-pointer"
                >
                  {selectableYears.map((yr) => (
                    <option key={yr} value={yr} className="bg-white text-slate-900">
                      سال {toPersianDigits(yr)}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleLoadFromMenu8}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>بارگذاری قوانین و نرخ‌ها از منوی مرجع قوانین</span>
              </button>

              <button type="button" onClick={saveFlags} disabled={!hasChanges}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black bg-indigo-600 text-white disabled:opacity-50">
                <Save className="w-4 h-4" /> ذخیره تغییرات
              </button>

              {/* چک‌باکس نمایش توضیحات در تب اول */}
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showTab1Descriptions}
                  onChange={(e) => setShowTab1Descriptions(e.target.checked)}
                  className="w-4 h-4 rounded accent-[#12335D] cursor-pointer"
                />
                <span>نمایش توضیحات</span>
              </label>

              {showTab1Descriptions && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {currentYearLaw
                    ? `متصل به بخشنامه سال ${toPersianDigits(selectedYear)} در منوی «مرجع قوانین و نرخ‌ها»`
                    : `اطلاعات قانونی سال ${toPersianDigits(selectedYear)} هنوز در منوی شماره ۸ ثبت نشده است`}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowNewItemModal(true)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-indigo-950 hover:bg-indigo-900 text-amber-300 shadow-sm transition-colors cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>تعریف آیتم حقوقی جدید</span>
            </button>
          </div>

          {seniorityYears.includes(selectedYear) && (
            <p className="text-xs leading-6 text-slate-600 dark:text-slate-300">
              پایه سنوات این صفحه نرخ عمومی است. برای هر شخص، مبلغ بر اساس سابقه کامل در «سنوات و تسویه حساب ← جدول پایه سنوات» تعیین می‌شود.
            </p>
          )}

          {/* نمای کارتی موبایل تب اول (ریسپانسیو بدون نیاز به اسکرول افقی) */}
          <div className="md:hidden space-y-3">
            {currentYearConfigs.map((item) => {
              const isEarning = (item.category || 'earning') === 'earning';
              const isStatutory = Boolean(item.isStatutory || BUILTIN_CODES.has(item.code));
              const showInSlip =
                item.showInPayslip !== undefined ? item.showInPayslip : item.isActive;
              return (
                <div
                  key={item.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 shadow-xs space-y-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-black text-slate-900 dark:text-white text-sm text-right">
                          {item.title}
                        </span>
                        <div className="flex flex-wrap items-center justify-end gap-1.5 mr-auto">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                              isEarning
                                ? 'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300'
                                : 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300'
                            }`}
                          >
                            {isEarning ? 'مزایا / پرداختی' : 'کسورات'}
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {CALC_TYPE_LABELS[item.calcType] || 'ماهانه'}
                          </span>
                        </div>
                      </div>
                      {showTab1Descriptions && (
                        <div className="text-[11px] text-slate-500 mt-1">
                          {item.legalReference || 'ماده ۳۵ و ۴۱ قانون کار'}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingGlobalItem({ ...item })}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-indigo-50 text-indigo-900 border border-indigo-200 shrink-0"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>ویرایش</span>
                    </button>
                  </div>

                  <div
                    className={`w-full flex flex-col justify-center px-3 py-2 rounded-xl border text-center tabular-nums ${
                      isStatutory && !item.useCustomAmountOverride
                        ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-200 text-emerald-900 dark:text-emerald-200'
                        : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    <div className="font-black">
                      {formatItemAmountWithShortCurrency(
                        item.calcType,
                        item.defaultAmount,
                        item.ratePercent,
                        item.unit,
                        item.code
                      )}
                    </div>
                    {showTab1Descriptions && (
                      <div className="text-[10px] opacity-80 mt-0.5">
                        {isStatutory && !item.useCustomAmountOverride
                          ? `مبلغ قانونی سال ${toPersianDigits(selectedYear)}`
                          : 'مبلغ سفارشی کارفرما'}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <label className="flex items-center gap-2 py-1 font-bold text-[11px]">
                      <input
                        type="checkbox"
                        checked={Boolean(item.applyPartTimeCoefficient)}
                        onChange={() => handleToggleGlobalField(item, 'applyPartTimeCoefficient')}
                        className="w-4 h-4 rounded accent-indigo-900"
                      />
                      <span>ضریب پاره‌وقت</span>
                    </label>
                    <label className="flex items-center gap-2 py-1 font-bold text-[11px]">
                      <input
                        type="checkbox"
                        checked={Boolean(item.applyMonthlyWorkCoefficient)}
                        onChange={() => handleToggleGlobalField(item, 'applyMonthlyWorkCoefficient')}
                        className="w-4 h-4 rounded accent-indigo-900"
                      />
                      <span>ضریب کارکرد</span>
                    </label>
                    <label className="flex items-center gap-2 py-1 font-bold text-[11px]">
                      <input
                        type="checkbox"
                        checked={Boolean(item.isInsurable)}
                        onChange={() => handleToggleGlobalField(item, 'isInsurable')}
                        className="w-4 h-4 rounded accent-emerald-600"
                      />
                      <span>مشمول بیمه</span>
                    </label>
                    <label className="flex items-center gap-2 py-1 font-bold text-[11px]">
                      <input
                        type="checkbox"
                        checked={Boolean(item.isTaxable)}
                        onChange={() => handleToggleGlobalField(item, 'isTaxable')}
                        className="w-4 h-4 rounded accent-amber-600"
                      />
                      <span>مشمول مالیات</span>
                    </label>
                    <label className="flex items-center gap-2 py-1 font-bold text-[11px] col-span-2">
                      <input
                        type="checkbox"
                        checked={Boolean(showInSlip)}
                        onChange={() => handleToggleGlobalField(item, 'showInPayslip')}
                        className="w-4 h-4 rounded accent-indigo-600"
                      />
                      <span>نمایش در فیش حقوقی</span>
                    </label>
                  </div>
                </div>
              );
            })}
          </div>

          {/* جدول ۸ ستونی استاندارد تب اول (دسکتاپ - بدون نمایش کدهای انگلیسی سیستمی در جدول) */}
          <div className="hidden md:block bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse min-w-[940px]">
                <thead>
                  <tr className="bg-slate-100/90 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 text-xs font-black border-b border-slate-200 dark:border-slate-700">
                    <th className="py-3 px-4">عنوان و دسته‌بندی</th>
                    <th className="py-3 px-3">مبلغ ثابت ماهانه / مبنا</th>
                    <th className="py-3 px-2.5 text-center">ضریب پاره‌وقت</th>
                    <th className="py-3 px-2.5 text-center">ضریب کارکرد ماهانه</th>
                    <th className="py-3 px-2.5 text-center">مشمول بیمه</th>
                    <th className="py-3 px-2.5 text-center">مشمول مالیات</th>
                    <th className="py-3 px-2.5 text-center">نمایش در فیش حقوقی</th>
                    <th className="py-3 px-3 text-center">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                  {currentYearConfigs.map((item) => {
                    const isEarning = (item.category || 'earning') === 'earning';
                    const isStatutory = Boolean(item.isStatutory || BUILTIN_CODES.has(item.code));
                    const showInSlip =
                      item.showInPayslip !== undefined ? item.showInPayslip : item.isActive;

                    return (
                      <tr
                        key={item.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        {/* ستون ۱: عنوان در سمت راست و کارت‌های دسته‌بندی و دوره در سمت چپ + مستند قانونی زیر عنوان */}
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <span className="font-black text-slate-900 dark:text-white text-xs sm:text-sm text-right">
                              {item.title}
                            </span>
                            <div className="flex flex-wrap items-center justify-end gap-1.5 mr-auto">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                  isEarning
                                    ? 'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800'
                                    : 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800'
                                }`}
                              >
                                {isEarning ? 'مزایا / پرداختی' : 'کسورات'}
                              </span>
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                {CALC_TYPE_LABELS[item.calcType] || 'ماهانه'}
                              </span>
                            </div>
                          </div>
                          {showTab1Descriptions && (
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1.5">
                              <Scale className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>{item.legalReference || 'ماده ۳۵ و ۴۱ قانون کار'}</span>
                            </div>
                          )}
                        </td>

                        {/* ستون ۲: مبلغ ثابت ماهانه / مبنا (کارت‌های هم‌عرض و هم‌تراز بدون کلمه تومان) */}
                        <td className="py-3 px-3">
                          <div
                            className={`w-44 flex flex-col justify-center px-3 py-1.5 rounded-xl border text-center tabular-nums ${
                              isStatutory && !item.useCustomAmountOverride
                                ? 'bg-emerald-50/90 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200'
                                : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100'
                            }`}
                          >
                            <div className="font-black text-xs">
                              {formatItemAmountWithShortCurrency(
                                item.calcType,
                                item.defaultAmount,
                                item.ratePercent,
                                item.unit,
                                item.code
                              )}
                            </div>
                            {showTab1Descriptions && (
                              <div className="text-[10px] opacity-80 mt-0.5">
                                {isStatutory && !item.useCustomAmountOverride
                                  ? `مبلغ قانونی سال ${toPersianDigits(selectedYear)}`
                                  : 'مبلغ سفارشی کارفرما'}
                              </div>
                            )}
                          </div>
                        </td>

                        {/* ستون ۳: ضریب پاره‌وقت */}
                        <td className="py-3 px-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(item.applyPartTimeCoefficient)}
                            onChange={() =>
                              handleToggleGlobalField(item, 'applyPartTimeCoefficient')
                            }
                            className="w-4 h-4 rounded accent-indigo-900 cursor-pointer"
                          />
                        </td>

                        {/* ستون ۴: ضریب کارکرد ماهانه */}
                        <td className="py-3 px-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(item.applyMonthlyWorkCoefficient)}
                            onChange={() =>
                              handleToggleGlobalField(item, 'applyMonthlyWorkCoefficient')
                            }
                            className="w-4 h-4 rounded accent-indigo-900 cursor-pointer"
                          />
                        </td>

                        {/* ستون ۵: مشمول بیمه */}
                        <td className="py-3 px-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(item.isInsurable)}
                            onChange={() => handleToggleGlobalField(item, 'isInsurable')}
                            className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
                          />
                        </td>

                        {/* ستون ۶: مشمول مالیات */}
                        <td className="py-3 px-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(item.isTaxable)}
                            onChange={() => handleToggleGlobalField(item, 'isTaxable')}
                            className="w-4 h-4 rounded accent-amber-600 cursor-pointer"
                          />
                        </td>

                        {/* ستون ۷: نمایش در فیش حقوقی */}
                        <td className="py-3 px-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(showInSlip)}
                            onChange={() => handleToggleGlobalField(item, 'showInPayslip')}
                            className="w-4 h-4 rounded accent-indigo-600 cursor-pointer"
                          />
                        </td>

                        {/* ستون ۸: عملیات */}
                        <td className="py-3 px-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingGlobalItem({ ...item })}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-800 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>ویرایش</span>
                            </button>
                            {!BUILTIN_CODES.has(item.code) && (
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteConfig(item.id);
                                  if (onSyncYearConfigsFromLaw) {
                                    onSyncYearConfigsFromLaw(
                                      selectedYear,
                                      savedYearConfigs.filter((c) => c.id !== item.id)
                                    );
                                  }
                                  showToast('success', `آیتم «${item.title}» حذف شد.`);
                                }}
                                title="حذف آیتم سفارشی"
                                className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================
          تب دوم: «ساعت کار اشخاص» (مدیریت ساعات کاری، نرخ‌های ساعتی و مرخصی استحقاقی پرسنل)
         ======================================================================== */}
      {activeTab === 'tab2_work_hours' && (
        <div className="space-y-4">
          {/* نوار بالای تب دوم: فیلتر کارگاه + جستجوی پرسنل + چک‌باکس نمایش توضیحات + راهنمای سال مبنا */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              {/* فیلتر کارگاه */}
              <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <Building2 className="w-3.5 h-3.5 text-slate-500" />
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300">
                  کارگاه:
                </span>
                <select
                  value={tab2WorkshopFilter}
                  onChange={(e) => setTab2WorkshopFilter(e.target.value)}
                  className="bg-transparent text-xs font-black text-slate-900 dark:text-white focus:outline-none cursor-pointer"
                >
                  <option value="ALL" className="bg-white text-slate-900">
                    همه کارگاه‌ها
                  </option>
                  {workshops.map((ws) => (
                    <option key={ws.id} value={ws.id} className="bg-white text-slate-900">
                      {ws.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* فیلد جستجوی پرسنل */}
              <div className="relative w-full sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={tab2SearchQuery}
                  onChange={(e) => setTab2SearchQuery(e.target.value)}
                  placeholder="جستجوی نام یا کد پرسنلی..."
                  className="w-full pr-8 pl-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* چک‌باکس نمایش توضیحات مستقل در تب دوم */}
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showTab2Descriptions}
                  onChange={(e) => setShowTab2Descriptions(e.target.checked)}
                  className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
                />
                <span>نمایش توضیحات</span>
              </label>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 px-3 py-1.5 rounded-xl">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>
                مبنای قوانین: سال{' '}
                <strong className="font-black">{toPersianDigits(referenceLawForTab2.year)}</strong>{' '}
                (مزد ساعتی پایه قانون کار: {formatToman(referenceLawForTab2.hourlyWage)} ت)
              </span>
            </div>
          </div>

          {/* نمای کارتی موبایل تب «ساعت کار اشخاص» */}
          <div className="md:hidden space-y-3">
            {filteredTab2Employees.map((emp) => {
              const ws = workshops.find((w) => w.id === emp.workshopId);
              const contract = contracts.find((c) => c.id === emp.currentContractId);
              const rates = computeEmployeeWorkHourRates({
                employee: emp,
                contract,
                law: referenceLawForTab2,
                itemConfigs: savedYearConfigs,
                salaryItemOverrides: overrides,
                year: selectedYear,
                month: 0,
              });
              const isManual = rates.mode === 'manual';
              return (
                <div
                  key={emp.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 shadow-xs space-y-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-black text-slate-900 dark:text-white text-sm">
                        {emp.fullName}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        کد: {toPersianDigits(emp.personnelCode)} · {ws?.name || '—'}
                      </div>
                      {showTab2Descriptions && (
                        <span
                          className={`inline-block mt-1 px-2 py-0.5 rounded text-[10px] font-bold border ${
                            isManual
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          }`}
                        >
                          {rates.modeLabel} ({toPersianDigits(rates.weeklyWorkHours)} ساعت/هفته)
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => openWorkHoursModal(emp)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-900 border border-emerald-200 shrink-0"
                    >
                      <Settings2 className="w-3.5 h-3.5" />
                      <span>ویرایش</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="bg-slate-50 dark:bg-slate-800/70 p-2 rounded-lg">
                      <div className="text-[10px] text-slate-400">ساعت کار</div>
                      <div className="font-black text-emerald-800 dark:text-emerald-300">
                        {formatToman(rates.normalHourlyRate)} ت
                      </div>
                    </div>
                    <div className="bg-slate-50 dark:bg-slate-800/70 p-2 rounded-lg">
                      <div className="text-[10px] text-slate-400">اضافه‌کار</div>
                      <div className="font-black">{formatToman(rates.overtimeHourlyRate)} ت</div>
                      {showTab2Descriptions && (
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          {rates.overtimeRateEntryMode === 'direct_rate'
                            ? 'نرخ مستقیم دستی'
                            : `${toPersianDigits(rates.overtimeRatePercent)}٪ (×${toPersianDigits(rates.overtimeMultiplier)})`}
                        </div>
                      )}
                    </div>
                    <div className="bg-slate-50 dark:bg-slate-800/70 p-2 rounded-lg">
                      <div className="text-[10px] text-slate-400">کسر کار</div>
                      <div className="font-black text-rose-700">
                        {formatToman(rates.undertimeHourlyRate)} ت
                      </div>
                    </div>
                    <div className="bg-slate-50 dark:bg-slate-800/70 p-2 rounded-lg">
                      <div className="text-[10px] text-slate-400">مأموریت / کار در روز تعطیل</div>
                      <div className="font-black">
                        {formatToman(rates.missionRate)}{' '}
                        {rates.missionCalculationBasis === 'hourly_custom' ? 'ت/ساعت' : 'ت/روز'}
                      </div>
                    </div>
                    <div className="bg-indigo-50/70 dark:bg-indigo-950/40 p-2 rounded-lg col-span-2 flex items-center justify-between">
                      <span className="text-[11px] font-bold text-indigo-900 dark:text-indigo-200">
                        مرخصی استحقاقی سالانه:
                      </span>
                      <span className="font-black text-indigo-900 dark:text-indigo-200 whitespace-nowrap">
                        {toPersianDigits(rates.annualLeaveHours)} ساعت
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* جدول ۱۰ ستونی تب «ساعت کار اشخاص» (دسکتاپ - عناوین ستون‌ها وسط‌چین) */}
          <div className="hidden md:block bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse min-w-[1120px]">
                <thead>
                  <tr className="bg-slate-100/90 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 text-xs font-black border-b border-slate-200 dark:border-slate-700">
                    <th className="py-3 px-3 text-center">کد پرسنلی</th>
                    <th className="py-3 px-3 text-center">نام و نام خانوادگی</th>
                    <th className="py-3 px-3 text-center">کارگاه</th>
                    <th className="py-3 px-3 text-center">ساعت کار</th>
                    <th className="py-3 px-3 text-center">اضافه‌کار</th>
                    <th className="py-3 px-3 text-center">کسر کار</th>
                    <th className="py-3 px-3 text-center">مأموریت</th>
                    <th className="py-3 px-3 text-center">کار در روز تعطیل</th>
                    <th className="py-3 px-3 text-center">مرخصی استحقاقی سالانه</th>
                    <th className="py-3 px-3 text-center">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                  {filteredTab2Employees.map((emp) => {
                    const ws = workshops.find((w) => w.id === emp.workshopId);
                    const contract = contracts.find((c) => c.id === emp.currentContractId);
                    const rates = computeEmployeeWorkHourRates({
                      employee: emp,
                      contract,
                      law: referenceLawForTab2,
                      itemConfigs: savedYearConfigs,
                      salaryItemOverrides: overrides,
                      year: selectedYear,
                      month: 0,
                    });
                    const isManual = rates.mode === 'manual';

                    return (
                      <tr
                        key={emp.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-3 text-center font-black text-slate-700 dark:text-slate-200">
                          {toPersianDigits(emp.personnelCode)}
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-black text-slate-900 dark:text-white">
                            {emp.fullName}
                          </div>
                          {showTab2Descriptions && (
                            <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                  isManual
                                    ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                                    : 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                                }`}
                              >
                                {rates.modeLabel}
                              </span>
                              <span className="text-[10px] text-slate-500">
                                {toPersianDigits(rates.weeklyWorkHours)} ساعت/هفته ({toPersianDigits(rates.workingDaysPerWeek)} روز)
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center text-slate-600 dark:text-slate-300 font-bold">
                          {ws?.name || '—'}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <div className="font-black text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                            {formatToman(rates.normalHourlyRate)} ت
                          </div>
                          {showTab2Descriptions && (
                            <div className="text-[10px] text-slate-400">
                              روزانه {toPersianDigits(rates.dailyWorkHours)} ساعت
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <div className="font-black text-slate-800 dark:text-slate-100 whitespace-nowrap">
                            {formatToman(rates.overtimeHourlyRate)} ت
                          </div>
                          {showTab2Descriptions && (
                            <div className="text-[10px] text-slate-400">
                              {rates.overtimeRateEntryMode === 'direct_rate'
                                ? 'نرخ مستقیم دستی'
                                : `${toPersianDigits(rates.overtimeRatePercent)}٪ (ضریب ×${toPersianDigits(rates.overtimeMultiplier)})`}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <div className="font-black text-rose-700 dark:text-rose-300 whitespace-nowrap">
                            {formatToman(rates.undertimeHourlyRate)} ت
                          </div>
                          {showTab2Descriptions && (
                            <div className="text-[10px] text-slate-400">در هر ساعت کسری مجاز</div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <div className="font-black text-slate-800 dark:text-slate-100 whitespace-nowrap">
                            {formatToman(rates.missionRate)}{' '}
                            {rates.missionCalculationBasis === 'hourly_custom'
                              ? 'ت/ساعت'
                              : 'ت/روز'}
                          </div>
                          {showTab2Descriptions && (
                            <div className="text-[10px] text-slate-400">{rates.missionBasisLabel}</div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <div className="font-black text-slate-800 dark:text-slate-100 whitespace-nowrap">
                            جمعه: {formatToman(rates.fridayWorkHourlyRate)} ت
                          </div>
                          {showTab2Descriptions && (
                            <div className="text-[10px] text-slate-400">
                              تعطیل رسمی: {formatToman(rates.officialHolidayHourlyRate)} ت (×
                              {toPersianDigits(rates.officialHolidayMultiplier)})
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-center">
                          <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-900 dark:text-indigo-200 font-black border border-indigo-200 dark:border-indigo-800 whitespace-nowrap">
                            <span>{toPersianDigits(rates.annualLeaveHours)}</span>
                            <span>ساعت</span>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => openWorkHoursModal(emp)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-800 cursor-pointer"
                          >
                            <Settings2 className="w-3.5 h-3.5" />
                            <span>ویرایش</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================
          تب سوم: «حقوق و مزایای اشخاص» (ارث‌بری هوشمند از تب اول + شخصی‌سازی هر کارمند)
         ======================================================================== */}
      {activeTab === 'tab3_person_items' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
            {selectedPerson ? (
              <>
                <button
                  type="button"
                  disabled={hasChanges}
                  onClick={() =>
                    resetPeople(new Set([selectedPerson.id]), undefined, selectedPerson.fullName)
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  <span>بازگشت به تنظیمات کلی ({selectedPerson.fullName})</span>
                </button>
                <button
                  type="button"
                  disabled={hasChanges || !employees.length}
                  onClick={() => resetPeople(new Set(employees.map((emp) => emp.id)))}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 disabled:opacity-50 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>بازگشت همه پرسنل به تنظیمات کلی</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowPersonHistoryModal(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-slate-50 dark:bg-slate-900 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 shadow-2xs cursor-pointer"
                >
                  <History className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span>تاریخچه تغییرات</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  disabled={hasChanges || !employees.length}
                  onClick={() => resetPeople(new Set(employees.map((emp) => emp.id)))}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50 cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" />
                  <span>بازگشت به تنظیمات کلی</span>
                </button>
                <button
                  type="button"
                  disabled
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-800 opacity-60 cursor-not-allowed"
                >
                  <History className="w-3.5 h-3.5 shrink-0" />
                  <span>تاریخچه تغییرات</span>
                </button>
              </>
            )}
            <span className="text-slate-700 dark:text-slate-200">
              سال مالی {toPersianDigits(selectedYear)}
            </span>
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              می‌توانید علاوه بر تنظیمات کلی حقوق و مزایا، برای هر یک از پرسنل تنظیمات اختصاصی تعریف کنید.
            </span>
            {hasChanges && (
              <span className="text-amber-700 dark:text-amber-300">
                ابتدا تغییرات تب «تنظیمات عمومی حقوق و مزایا» را ذخیره کنید.
              </span>
            )}
          </div>
          {/* نوار فیلتر بالای تب سوم: ۱. فیلتر انتخاب کارگاه + ۲. فیلتر انتخاب پرسنل */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
              {/* ۱. فیلتر کارگاه */}
              <div className="md:col-span-5 flex items-center gap-2 bg-slate-100 dark:bg-slate-800 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
                <Building2 className="w-4 h-4 text-slate-500 shrink-0" />
                <span className="text-xs font-bold text-slate-600 dark:text-slate-300 shrink-0">
                  کارگاه:
                </span>
                <select
                  value={tab3WorkshopFilter}
                  onChange={(e) => setTab3WorkshopFilter(e.target.value)}
                  className="w-full bg-transparent text-xs font-black text-slate-900 dark:text-white focus:outline-none cursor-pointer"
                >
                  <option value="ALL" className="bg-white text-slate-900">
                    همه کارگاه‌ها
                  </option>
                  {workshops.map((ws) => (
                    <option key={ws.id} value={ws.id} className="bg-white text-slate-900">
                      {ws.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* ۲. انتخاب پرسنل (Searchable Combobox یکپارچه با جستجوی زنده نام، کد پرسنلی و کد ملی) */}
              <div ref={tab3ComboRef} className="md:col-span-7 relative">
                <div
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border transition-colors ${
                    tab3ComboOpen
                      ? 'bg-white dark:bg-slate-900 border-amber-500 ring-2 ring-amber-500/25'
                      : 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800'
                  }`}
                >
                  <Search className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                  <span className="text-xs font-bold text-amber-900 dark:text-amber-200 shrink-0 hidden sm:inline">
                    انتخاب پرسنل:
                  </span>
                  <input
                    ref={tab3ComboInputRef}
                    type="text"
                    role="combobox"
                    aria-expanded={tab3ComboOpen}
                    aria-autocomplete="list"
                    aria-label="جستجو و انتخاب پرسنل"
                    value={tab3EmployeeSearch}
                    onFocus={() => setTab3ComboOpen(true)}
                    onClick={() => setTab3ComboOpen(true)}
                    onChange={(e) => {
                      const nextText = e.target.value;
                      setTab3EmployeeSearch(nextText);
                      setTab3ComboOpen(true);
                      if (selectedPersonId) {
                        setSelectedPersonId('');
                      }
                    }}
                    placeholder="نام پرسنل را انتخاب کنید (جستجو با نام، کد پرسنلی یا کد ملی)..."
                    className="w-full min-w-0 bg-transparent text-xs font-black text-slate-900 dark:text-white placeholder:font-semibold placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none py-0.5"
                  />
                  {(tab3EmployeeSearch || selectedPersonId) && (
                    <button
                      type="button"
                      aria-label="پاک کردن انتخاب پرسنل"
                      onClick={() => {
                        setSelectedPersonId('');
                        setTab3EmployeeSearch('');
                        setTab3ComboOpen(true);
                        tab3ComboInputRef.current?.focus();
                      }}
                      className="w-6 h-6 rounded-lg hover:bg-amber-200/60 dark:hover:bg-amber-900/50 text-slate-500 hover:text-slate-800 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    aria-label="باز یا بسته کردن لیست پرسنل"
                    onClick={() => setTab3ComboOpen((prev) => !prev)}
                    className="w-6 h-6 rounded-lg hover:bg-amber-200/60 dark:hover:bg-amber-900/50 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${
                        tab3ComboOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                </div>

                {tab3ComboOpen && (
                  <div
                    role="listbox"
                    className="absolute right-0 left-0 top-full mt-1.5 z-30 max-h-64 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg divide-y divide-slate-100 dark:divide-slate-800"
                  >
                    {filteredTab3Employees.length === 0 ? (
                      <div className="px-4 py-4 text-center text-xs font-bold text-slate-500 dark:text-slate-400">
                        پرسنلی با این مشخصات در کارگاه انتخاب‌شده یافت نشد.
                      </div>
                    ) : (
                      filteredTab3Employees.map((emp) => {
                        const empWs = workshops.find((w) => w.id === emp.workshopId);
                        const isSelected = emp.id === selectedPersonId;
                        return (
                          <button
                            key={emp.id}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => {
                              setSelectedPersonId(emp.id);
                              setTab3EmployeeSearch(emp.fullName);
                              setTab3ComboOpen(false);
                            }}
                            className={`w-full text-right px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-amber-50 dark:bg-amber-950/40'
                                : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
                            }`}
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="text-xs font-black text-slate-900 dark:text-white flex items-center gap-1.5 truncate">
                                <span>{emp.fullName}</span>
                                {!emp.isActive && (
                                  <span className="px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-[10px] font-bold">
                                    غیرفعال
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="tabular-nums font-bold text-slate-700 dark:text-slate-300">
                                  کد پرسنلی: {toPersianDigits(emp.personnelCode)}
                                </span>
                                {empWs && <span>· کارگاه: {empWs.name}</span>}
                                {emp.jobTitle && <span>· سمت: {emp.jobTitle}</span>}
                                {emp.nationalCode && (
                                  <span className="tabular-nums">
                                    · کدملی: {toPersianDigits(emp.nationalCode)}
                                  </span>
                                )}
                              </div>
                            </div>
                            {isSelected && (
                              <Check className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* کارت خلاصه اطلاعات کارمند انتخاب‌شده در بالای جدول */}
            {selectedPerson && (
              <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                <div className="bg-slate-50 dark:bg-slate-800/60 px-3 py-2 rounded-xl">
                  <div className="text-[10px] text-slate-400">نام و نام خانوادگی</div>
                  <div className="font-black text-slate-900 dark:text-white mt-0.5">
                    {selectedPerson.fullName}
                  </div>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/60 px-3 py-2 rounded-xl">
                  <div className="text-[10px] text-slate-400">شناسه / کد پرسنلی</div>
                  <div className="font-black text-slate-900 dark:text-white mt-0.5">
                    {toPersianDigits(selectedPerson.personnelCode)}
                  </div>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/60 px-3 py-2 rounded-xl">
                  <div className="text-[10px] text-slate-400">نام کارگاه</div>
                  <div className="font-bold text-slate-800 dark:text-slate-200 mt-0.5 truncate">
                    {selectedPersonWorkshop?.name || '—'}
                  </div>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/60 px-3 py-2 rounded-xl">
                  <div className="text-[10px] text-slate-400">عنوان قرارداد فعال</div>
                  <div className="font-bold text-slate-800 dark:text-slate-200 mt-0.5 truncate">
                    {selectedPersonContract?.title || '—'}
                  </div>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/60 px-3 py-2 rounded-xl">
                  <div className="text-[10px] text-slate-400">نوع قرارداد</div>
                  <div className="font-bold text-indigo-900 dark:text-amber-300 mt-0.5">
                    {selectedPersonContract?.method === 'labor_law'
                      ? 'مطابق قانون کار'
                      : 'اختصاصی کارفرما'}{' '}
                    ({toPersianDigits(selectedPersonContract?.weeklyWorkHours || 44)} ساعت)
                  </div>
                </div>
                <div className="bg-slate-50 dark:bg-slate-800/60 px-3 py-2 rounded-xl">
                  <div className="text-[10px] text-slate-400">وضعیت اشتغال و شخصی‌سازی</div>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                        selectedPerson.isActive
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {selectedPerson.isActive ? 'فعال' : 'غیرفعال'}
                    </span>
                    <span className="text-[11px] font-bold text-amber-700 dark:text-amber-300">
                      {toPersianDigits(selectedPersonCustomCount)} آیتم اختصاصی
                    </span>
                  </div>
                </div>
                {selectedPerson.taxExemptionStatus === 'employer_discretion' && (
                  <div className="col-span-2 sm:col-span-3 lg:col-span-6 bg-emerald-50/90 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-2 text-emerald-900 dark:text-emerald-200">
                    <div className="flex items-center gap-2 font-bold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>
                        وضعیت معافیت مالیاتی این شخص «معاف با صلاحدید کارفرما» است؛ تمام اقلام حقوق و مزایای وی به‌صورت خودکار از حالت مشمول مالیات خارج شده‌اند.
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* پیام راهنما قبل از انتخاب پرسنل (جایگزین جدول) */}
          {!selectedPerson && (
            <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl py-12 px-6 text-center shadow-xs">
              <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-300 flex items-center justify-center mx-auto mb-3">
                <Users className="w-6 h-6" />
              </div>
              <p className="text-sm font-black text-slate-700 dark:text-slate-200">
                از فیلتر بالا یکی از پرسنل را انتخاب کنید
              </p>
            </div>
          )}

          {/* نمای کارتی موبایل تب سوم («حقوق و مزایای اشخاص») */}
          {selectedPerson && (
            <div className="md:hidden space-y-3">
              {currentYearConfigs.map((baseItem) => {
                const personOv = getPersonOverrideForItem(selectedPerson.id, baseItem.code);
                const {
                  effectiveAmount,
                  effectiveRate,
                  isCustomized,
                  isDirectOvertimeRate,
                  lastUpdatedAt,
                } = getPersonUnifiedDisplayValues(baseItem, personOv);
                const effectivePartTime =
                  personOv?.applyPartTimeCoefficient !== undefined
                    ? personOv.applyPartTimeCoefficient
                    : baseItem.applyPartTimeCoefficient;
                const effectiveMonthlyWork =
                  personOv?.applyMonthlyWorkCoefficient !== undefined
                    ? personOv.applyMonthlyWorkCoefficient
                    : baseItem.applyMonthlyWorkCoefficient;
                const effectiveInsurable =
                  personOv?.isInsurable !== undefined
                    ? personOv.isInsurable
                    : baseItem.isInsurable;
                const effectiveTaxable =
                  selectedPerson.taxExemptionStatus === 'employer_discretion'
                    ? false
                    : personOv?.isTaxable !== undefined
                    ? personOv.isTaxable
                    : baseItem.isTaxable;
                const effectiveShowInPayslip =
                  personOv?.showInPayslip !== undefined
                    ? personOv.showInPayslip
                    : personOv?.isActive !== undefined
                    ? personOv.isActive
                    : baseItem.showInPayslip !== undefined
                    ? baseItem.showInPayslip
                    : baseItem.isActive;

                return (
                  <div
                    key={baseItem.id}
                    className={`rounded-2xl p-3.5 border shadow-xs space-y-2.5 text-xs ${
                      isCustomized
                        ? 'bg-amber-50/40 dark:bg-amber-950/20 border-amber-300 dark:border-amber-800'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex-1 min-w-0">
                        {/* خط اول: عنوان اصلی (راست‌چین) و در مقابل آن صرفاً تاریخ آخرین ویرایش اختصاصی */}
                        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                          <span className="font-black text-slate-900 dark:text-white text-sm text-right">
                            {baseItem.title}
                            {usesTable(baseItem) && <small className="block font-medium leading-5">
                              {toPersianDigits(personalBase!.years)} سال سابقه · ۳۰ روز {formatToman(effectiveAmount)} تومان
                            </small>}
                          </span>
                          {isCustomized && lastUpdatedAt && (
                            <span className="text-[10px] font-bold text-amber-800/90 dark:text-amber-300 whitespace-nowrap mr-auto">
                              آخرین ویرایش اختصاصی: {toPersianDigits(lastUpdatedAt)}
                            </span>
                          )}
                        </div>
                        {/* خط دوم: برچسب دسته‌بندی زیر عنوان */}
                        <div className="mt-1.5">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold border ${
                              isCustomized
                                ? 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-700'
                                : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                            }`}
                          >
                            {isCustomized ? 'تنظیم اختصاصی این کارمند' : 'عمومی (ارث‌بری از تنظیمات عمومی)'}
                          </span>
                        </div>
                        {/* خط سوم: توضیحات کوتاه و ریز منبع یا مبنای آیتم */}
                        {baseItem.legalReference && (
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-1.5 flex items-center gap-1 leading-relaxed">
                            <Scale className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>{baseItem.legalReference}</span>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setEditingPersonItem({
                              baseConfig: baseItem,
                              effectiveAmount,
                              effectiveRatePercent: effectiveRate,
                              effectivePartTime,
                              effectiveMonthlyWork,
                              effectiveInsurable,
                              effectiveTaxable,
                              effectiveShowInPayslip,
                              note: personOv?.note || '',
                              directRateEdited: isDirectOvertimeRate,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-amber-50 text-amber-900 border border-amber-200"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>ویرایش</span>
                        </button>
                        {isCustomized && (
                          <button
                            type="button"
                            onClick={() => handleRevertPersonOverride(selectedPerson, baseItem)}
                            className="p-1.5 rounded-lg bg-slate-100 text-rose-700 border border-slate-200"
                            title="بازگردانی به عمومی"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div
                      className={`w-full flex flex-col justify-center px-3 py-2 rounded-xl border text-center tabular-nums ${
                        isCustomized
                          ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-200'
                          : 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200'
                      }`}
                    >
                      <div className="font-black">
                        {formatItemAmountWithShortCurrency(
                          baseItem.calcType,
                          effectiveAmount,
                          effectiveRate,
                          baseItem.unit,
                          baseItem.code,
                          isDirectOvertimeRate
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <label className="flex items-center gap-2 font-bold text-[11px]">
                        <input
                          type="checkbox"
                          checked={Boolean(effectivePartTime)}
                          onChange={() =>
                            upsertPersonOverride(selectedPerson, baseItem, {
                              applyPartTimeCoefficient: !effectivePartTime,
                            })
                          }
                          className="w-4 h-4 rounded accent-amber-600"
                        />
                        <span>ضریب پاره‌وقت</span>
                      </label>
                      <label className="flex items-center gap-2 font-bold text-[11px]">
                        <input
                          type="checkbox"
                          checked={Boolean(effectiveMonthlyWork)}
                          onChange={() =>
                            upsertPersonOverride(selectedPerson, baseItem, {
                              applyMonthlyWorkCoefficient: !effectiveMonthlyWork,
                            })
                          }
                          className="w-4 h-4 rounded accent-amber-600"
                        />
                        <span>ضریب کارکرد</span>
                      </label>
                      <label className="flex items-center gap-2 font-bold text-[11px]">
                        <input
                          type="checkbox"
                          checked={Boolean(effectiveInsurable)}
                          onChange={() =>
                            upsertPersonOverride(selectedPerson, baseItem, {
                              isInsurable: !effectiveInsurable,
                            })
                          }
                          className="w-4 h-4 rounded accent-emerald-600"
                        />
                        <span>مشمول بیمه</span>
                      </label>
                      <label className="flex items-center gap-2 font-bold text-[11px]">
                        <input
                          type="checkbox"
                          checked={Boolean(effectiveTaxable)}
                          onChange={() =>
                            upsertPersonOverride(selectedPerson, baseItem, {
                              isTaxable: !effectiveTaxable,
                            })
                          }
                          className="w-4 h-4 rounded accent-amber-600"
                        />
                        <span>مشمول مالیات</span>
                      </label>
                      <label className="flex items-center gap-2 font-bold text-[11px] col-span-2">
                        <input
                          type="checkbox"
                          checked={Boolean(effectiveShowInPayslip)}
                          onChange={() =>
                            upsertPersonOverride(selectedPerson, baseItem, {
                              isActive: !effectiveShowInPayslip,
                              showInPayslip: !effectiveShowInPayslip,
                            })
                          }
                          className="w-4 h-4 rounded accent-indigo-600"
                        />
                        <span>نمایش در فیش حقوقی</span>
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* جدول ۸ ستونی تب سوم (دسکتاپ - دقیقاً هم‌ساختار با تب اول + نشانگر ارث‌بری عمومی یا تنظیم اختصاصی) */}
          {selectedPerson && (
            <div className="hidden md:block bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse min-w-[960px]">
                  <thead>
                    <tr className="bg-slate-100/90 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 text-xs font-black border-b border-slate-200 dark:border-slate-700">
                      <th className="py-3 px-4">عنوان و دسته‌بندی</th>
                      <th className="py-3 px-3">مبلغ ثابت ماهانه / مبنا</th>
                      <th className="py-3 px-2.5 text-center">ضریب پاره‌وقت</th>
                      <th className="py-3 px-2.5 text-center">ضریب کارکرد ماهانه</th>
                      <th className="py-3 px-2.5 text-center">مشمول بیمه</th>
                      <th className="py-3 px-2.5 text-center">مشمول مالیات</th>
                      <th className="py-3 px-2.5 text-center">نمایش در فیش حقوقی</th>
                      <th className="py-3 px-3 text-center">عملیات و ویرایش</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
                    {currentYearConfigs.map((baseItem) => {
                      const personOv = getPersonOverrideForItem(
                        selectedPerson.id,
                        baseItem.code
                      );
                      const {
                        effectiveAmount,
                        effectiveRate,
                        isCustomized,
                        isDirectOvertimeRate,
                        lastUpdatedAt,
                      } = getPersonUnifiedDisplayValues(baseItem, personOv);
                      const effectivePartTime =
                        personOv?.applyPartTimeCoefficient !== undefined
                          ? personOv.applyPartTimeCoefficient
                          : baseItem.applyPartTimeCoefficient;
                      const effectiveMonthlyWork =
                        personOv?.applyMonthlyWorkCoefficient !== undefined
                          ? personOv.applyMonthlyWorkCoefficient
                          : baseItem.applyMonthlyWorkCoefficient;
                      const effectiveInsurable =
                        personOv?.isInsurable !== undefined
                          ? personOv.isInsurable
                          : baseItem.isInsurable;
                      const effectiveTaxable =
                        selectedPerson.taxExemptionStatus === 'employer_discretion'
                          ? false
                          : personOv?.isTaxable !== undefined
                          ? personOv.isTaxable
                          : baseItem.isTaxable;
                      const effectiveShowInPayslip =
                        personOv?.showInPayslip !== undefined
                          ? personOv.showInPayslip
                          : personOv?.isActive !== undefined
                          ? personOv.isActive
                          : baseItem.showInPayslip !== undefined
                          ? baseItem.showInPayslip
                          : baseItem.isActive;

                      return (
                        <tr
                          key={baseItem.id}
                          className={`transition-colors ${
                            isCustomized
                              ? 'bg-amber-50/40 dark:bg-amber-950/20 hover:bg-amber-50/70'
                              : 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                          }`}
                        >
                          {/* ستون ۱: عنوان (خط اول + صرفاً تاریخ آخرین ویرایش اختصاصی)، برچسب دسته‌بندی، توضیحات منبع */}
                          <td className="py-3 px-4 align-top">
                            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                              <span className="font-black text-slate-900 dark:text-white text-xs sm:text-sm text-right">
                                {baseItem.title}
                                {usesTable(baseItem) && <small className="block font-medium leading-5">
                                  {toPersianDigits(personalBase!.years)} سال سابقه · ۳۰ روز {formatToman(effectiveAmount)} تومان
                                </small>}
                              </span>
                              {isCustomized && lastUpdatedAt && (
                                <span className="text-[10px] sm:text-[11px] font-bold text-amber-800/90 dark:text-amber-300 whitespace-nowrap mr-auto">
                                  آخرین ویرایش اختصاصی: {toPersianDigits(lastUpdatedAt)}
                                </span>
                              )}
                            </div>

                            <div className="mt-1.5">
                              {isCustomized ? (
                                <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300 dark:bg-amber-950/70 dark:text-amber-200 dark:border-amber-700">
                                  تنظیم اختصاصی این کارمند
                                </span>
                              ) : (
                                <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700">
                                  عمومی (ارث‌بری از تنظیمات عمومی)
                                </span>
                              )}
                            </div>

                            {baseItem.legalReference && (
                              <div className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 mt-1.5 flex items-center gap-1.5 leading-relaxed">
                                <Scale className="w-3 h-3 text-slate-400 shrink-0" />
                                <span>{baseItem.legalReference}</span>
                              </div>
                            )}
                          </td>

                          {/* ستون ۲: مبلغ ثابت ماهانه / مبنا (با واحد کوتاه «ت» و نمایش درصد مؤثر) */}
                          <td className="py-3 px-3">
                            <div
                              className={`w-44 flex flex-col justify-center px-3 py-2 rounded-xl border text-center tabular-nums ${
                                isCustomized
                                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-950 dark:text-amber-200'
                                  : 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200'
                              }`}
                            >
                              <div className="font-black text-xs">
                                {formatItemAmountWithShortCurrency(
                                  baseItem.calcType,
                                  effectiveAmount,
                                  effectiveRate,
                                  baseItem.unit,
                                  baseItem.code,
                                  isDirectOvertimeRate
                                )}
                              </div>
                            </div>
                          </td>

                          {/* ستون ۳: ضریب پاره‌وقت */}
                          <td className="py-3 px-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={Boolean(effectivePartTime)}
                              onChange={() =>
                                upsertPersonOverride(selectedPerson, baseItem, {
                                  applyPartTimeCoefficient: !effectivePartTime,
                                })
                              }
                              className="w-4 h-4 rounded accent-amber-600 cursor-pointer"
                            />
                          </td>

                          {/* ستون ۴: ضریب کارکرد ماهانه */}
                          <td className="py-3 px-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={Boolean(effectiveMonthlyWork)}
                              onChange={() =>
                                upsertPersonOverride(selectedPerson, baseItem, {
                                  applyMonthlyWorkCoefficient: !effectiveMonthlyWork,
                                })
                              }
                              className="w-4 h-4 rounded accent-amber-600 cursor-pointer"
                            />
                          </td>

                          {/* ستون ۵: مشمول بیمه */}
                          <td className="py-3 px-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={Boolean(effectiveInsurable)}
                              onChange={() =>
                                upsertPersonOverride(selectedPerson, baseItem, {
                                  isInsurable: !effectiveInsurable,
                                })
                              }
                              className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
                            />
                          </td>

                          {/* ستون ۶: مشمول مالیات */}
                          <td className="py-3 px-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={Boolean(effectiveTaxable)}
                              onChange={() =>
                                upsertPersonOverride(selectedPerson, baseItem, {
                                  isTaxable: !effectiveTaxable,
                                })
                              }
                              className="w-4 h-4 rounded accent-amber-600 cursor-pointer"
                            />
                          </td>

                          {/* ستون ۷: نمایش در فیش حقوقی */}
                          <td className="py-3 px-2.5 text-center">
                            <input
                              type="checkbox"
                              checked={Boolean(effectiveShowInPayslip)}
                              onChange={() =>
                                upsertPersonOverride(selectedPerson, baseItem, {
                                  isActive: !effectiveShowInPayslip,
                                  showInPayslip: !effectiveShowInPayslip,
                                })
                              }
                              className="w-4 h-4 rounded accent-indigo-600 cursor-pointer"
                            />
                          </td>

                          {/* ستون ۸: عملیات و ویرایش + بازگردانی به تنظیم عمومی */}
                          <td className="py-3 px-3 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setEditingPersonItem({
                                    baseConfig: baseItem,
                                    effectiveAmount,
                                    effectiveRatePercent: effectiveRate,
                                    effectivePartTime,
                                    effectiveMonthlyWork,
                                    effectiveInsurable,
                                    effectiveTaxable,
                                    effectiveShowInPayslip,
                                    note: personOv?.note || '',
                                    directRateEdited: isDirectOvertimeRate,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold bg-amber-50 hover:bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200 border border-amber-200 dark:border-amber-800 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>ویرایش</span>
                              </button>

                              {isCustomized && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleRevertPersonOverride(selectedPerson, baseItem)
                                  }
                                  title="بازگردانی به تنظیم عمومی تب اول"
                                  className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 hover:border-rose-200 transition-colors cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  <span>عمومی</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================
          پنجره پاپ‌آپ فشرده ویرایش آیتم حقوقی (تب ۱) — ۲ ردیف × ۳ ستون + کد سیستمی در عنوان مودال
         ======================================================================== */}
      {editingGlobalItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-2xl">
            {/* هدر مودال با نمایش کد سیستمی داخل پرانتز */}
            <div className="px-5 py-3.5 bg-indigo-950 text-white flex items-center justify-between">
              <h3 className="text-sm font-black">
                ویرایش آیتم حقوقی: {editingGlobalItem.title} (
                {editingGlobalItem.code.toUpperCase()})
              </h3>
              <button
                type="button"
                onClick={() => setEditingGlobalItem(null)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              {/* ۶ فیلد اصلی در ۲ ردیف و ۳ ستون */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* ردیف اول: ۱. عنوان آیتم | ۲. دسته‌بندی آیتم | ۳. روش محاسبه */}
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    عنوان آیتم
                  </label>
                  <input
                    type="text"
                    value={editingGlobalItem.title}
                    onChange={(e) =>
                      setEditingGlobalItem({ ...editingGlobalItem, title: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    دسته‌بندی آیتم
                  </label>
                  <select
                    value={editingGlobalItem.category || 'earning'}
                    onChange={(e) =>
                      setEditingGlobalItem({
                        ...editingGlobalItem,
                        category: e.target.value as SalaryItemCategory,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                  >
                    <option value="earning">مزایا و پرداختی‌ها</option>
                    <option value="deduction">کسورات</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    روش محاسبه
                  </label>
                  <select
                    value={editingGlobalItem.calcType}
                    onChange={(e) =>
                      setEditingGlobalItem({
                        ...editingGlobalItem,
                        calcType: e.target.value as SalaryItemCalcType,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                  >
                    {Object.entries(CALC_TYPE_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>

                {/* ردیف دوم: ۴. واحد نمایش | ۵. مبلغ پیش‌فرض | ۶. مستند قانونی */}
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    واحد نمایش (تومان، درصد، ساعت...)
                  </label>
                  <input
                    type="text"
                    value={editingGlobalItem.unit || ''}
                    onChange={(e) =>
                      setEditingGlobalItem({ ...editingGlobalItem, unit: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    مبلغ پیش‌فرض / مبنا (تومان)
                  </label>
                  <NumericInput
                    value={editingGlobalItem.defaultAmount}
                    onChange={(val) =>
                      setEditingGlobalItem({ ...editingGlobalItem, defaultAmount: val })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50/50 dark:bg-emerald-950/30 font-black text-emerald-900 dark:text-emerald-200"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    مستند قانونی
                  </label>
                  <input
                    type="text"
                    value={editingGlobalItem.legalReference || ''}
                    onChange={(e) =>
                      setEditingGlobalItem({
                        ...editingGlobalItem,
                        legalReference: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                  />
                </div>
              </div>

              {/* فیلد نرخ درصد یا فرمول در صورت انتخاب روش درصدی/فرمولی */}
              {(editingGlobalItem.calcType === 'percentage' ||
                editingGlobalItem.calcType === 'percent_of_item' ||
                editingGlobalItem.calcType === 'hourly') && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      نرخ / درصد محاسبه (٪)
                    </label>
                    <NumericInput
                      value={editingGlobalItem.ratePercent ?? 0}
                      onChange={(val) => {
                        const safePct = Math.max(0, val);
                        let nextDefault = editingGlobalItem.defaultAmount;
                        if (currentYearLaw?.hourlyWage) {
                          if (
                            editingGlobalItem.code === 'overtime' ||
                            editingGlobalItem.code === 'friday_work'
                          ) {
                            nextDefault = Math.round(
                              currentYearLaw.hourlyWage * (1 + safePct / 100)
                            );
                          } else if (editingGlobalItem.code === 'night_work') {
                            nextDefault = Math.round(
                              currentYearLaw.hourlyWage * (safePct / 100)
                            );
                          }
                        }
                        setEditingGlobalItem({
                          ...editingGlobalItem,
                          ratePercent: safePct,
                          defaultAmount: nextDefault,
                          useCustomAmountOverride: true,
                        });
                      }}
                      className="w-full px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-black"
                    />
                  </div>
                </div>
              )}

              {/* گزینه‌های تیکی در بخش پایین */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 grid grid-cols-2 sm:grid-cols-3 gap-3">
                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingGlobalItem.applyPartTimeCoefficient)}
                    onChange={(e) =>
                      setEditingGlobalItem({
                        ...editingGlobalItem,
                        applyPartTimeCoefficient: e.target.checked,
                      })
                    }
                    className="w-4 h-4 rounded accent-indigo-900"
                  />
                  <span>اعمال ضریب پاره‌وقت</span>
                </label>

                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingGlobalItem.applyMonthlyWorkCoefficient)}
                    onChange={(e) =>
                      setEditingGlobalItem({
                        ...editingGlobalItem,
                        applyMonthlyWorkCoefficient: e.target.checked,
                      })
                    }
                    className="w-4 h-4 rounded accent-indigo-900"
                  />
                  <span>اعمال ضریب کارکرد ماهانه</span>
                </label>

                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingGlobalItem.isInsurable)}
                    onChange={(e) =>
                      setEditingGlobalItem({
                        ...editingGlobalItem,
                        isInsurable: e.target.checked,
                      })
                    }
                    className="w-4 h-4 rounded accent-emerald-600"
                  />
                  <span>مشمول بیمه</span>
                </label>

                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingGlobalItem.isTaxable)}
                    onChange={(e) =>
                      setEditingGlobalItem({
                        ...editingGlobalItem,
                        isTaxable: e.target.checked,
                      })
                    }
                    className="w-4 h-4 rounded accent-amber-600"
                  />
                  <span>مشمول مالیات</span>
                </label>

                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(
                      editingGlobalItem.showInPayslip !== undefined
                        ? editingGlobalItem.showInPayslip
                        : editingGlobalItem.isActive
                    )}
                    onChange={(e) =>
                      setEditingGlobalItem({
                        ...editingGlobalItem,
                        isActive: e.target.checked,
                        showInPayslip: e.target.checked,
                      })
                    }
                    className="w-4 h-4 rounded accent-indigo-600"
                  />
                  <span>نمایش در فیش حقوقی</span>
                </label>

                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingGlobalItem.useCustomAmountOverride)}
                    onChange={(e) =>
                      setEditingGlobalItem({
                        ...editingGlobalItem,
                        useCustomAmountOverride: e.target.checked,
                      })
                    }
                    className="w-4 h-4 rounded accent-indigo-600"
                  />
                  <span>جایگزینی مبلغ دستی به‌جای بخشنامه</span>
                </label>
              </div>

              {/* توضیحات تکمیلی */}
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  توضیحات تکمیلی
                </label>
                <input
                  type="text"
                  value={editingGlobalItem.description || ''}
                  onChange={(e) =>
                    setEditingGlobalItem({
                      ...editingGlobalItem,
                      description: e.target.value,
                    })
                  }
                  placeholder="توضیحات دلخواه درباره نحوه محاسبه یا ضوابط داخلی..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingGlobalItem(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={handleSaveGlobalItemModal}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-black bg-indigo-950 hover:bg-indigo-900 text-amber-300 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>ذخیره تغییرات</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================
          پنجره تعریف آیتم حقوقی جدید (تب ۱)
         ======================================================================== */}
      {showNewItemModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="px-5 py-3.5 bg-indigo-950 text-white flex items-center justify-between">
              <h3 className="text-sm font-black">تعریف آیتم حقوقی سفارشی جدید</h3>
              <button
                type="button"
                onClick={() => setShowNewItemModal(false)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    عنوان آیتم
                  </label>
                  <input
                    type="text"
                    placeholder="مثلاً فوق‌العاده جذب یا حق ایاب و ذهاب"
                    value={newItemDraft.title}
                    onChange={(e) =>
                      setNewItemDraft({ ...newItemDraft, title: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    دسته‌بندی آیتم
                  </label>
                  <select
                    value={newItemDraft.category || 'earning'}
                    onChange={(e) =>
                      setNewItemDraft({
                        ...newItemDraft,
                        category: e.target.value as SalaryItemCategory,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                  >
                    <option value="earning">مزایا و پرداختی‌ها</option>
                    <option value="deduction">کسورات</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    روش محاسبه
                  </label>
                  <select
                    value={newItemDraft.calcType}
                    onChange={(e) =>
                      setNewItemDraft({
                        ...newItemDraft,
                        calcType: e.target.value as SalaryItemCalcType,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                  >
                    {Object.entries(CALC_TYPE_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    واحد نمایش
                  </label>
                  <input
                    type="text"
                    value={newItemDraft.unit || ''}
                    onChange={(e) =>
                      setNewItemDraft({ ...newItemDraft, unit: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    مبلغ پیش‌فرض (تومان)
                  </label>
                  <NumericInput
                    value={newItemDraft.defaultAmount}
                    onChange={(val) =>
                      setNewItemDraft({ ...newItemDraft, defaultAmount: val })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50/50 dark:bg-emerald-950/30 font-black"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    مستند قانونی
                  </label>
                  <input
                    type="text"
                    value={newItemDraft.legalReference || ''}
                    onChange={(e) =>
                      setNewItemDraft({ ...newItemDraft, legalReference: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 grid grid-cols-2 sm:grid-cols-3 gap-3">
                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(newItemDraft.applyPartTimeCoefficient)}
                    onChange={(e) =>
                      setNewItemDraft({
                        ...newItemDraft,
                        applyPartTimeCoefficient: e.target.checked,
                      })
                    }
                    className="w-4 h-4 rounded accent-indigo-900"
                  />
                  <span>اعمال ضریب پاره‌وقت</span>
                </label>

                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(newItemDraft.applyMonthlyWorkCoefficient)}
                    onChange={(e) =>
                      setNewItemDraft({
                        ...newItemDraft,
                        applyMonthlyWorkCoefficient: e.target.checked,
                      })
                    }
                    className="w-4 h-4 rounded accent-indigo-900"
                  />
                  <span>اعمال ضریب کارکرد ماهانه</span>
                </label>

                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(newItemDraft.isInsurable)}
                    onChange={(e) =>
                      setNewItemDraft({ ...newItemDraft, isInsurable: e.target.checked })
                    }
                    className="w-4 h-4 rounded accent-emerald-600"
                  />
                  <span>مشمول بیمه</span>
                </label>

                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(newItemDraft.isTaxable)}
                    onChange={(e) =>
                      setNewItemDraft({ ...newItemDraft, isTaxable: e.target.checked })
                    }
                    className="w-4 h-4 rounded accent-amber-600"
                  />
                  <span>مشمول مالیات</span>
                </label>

                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(newItemDraft.showInPayslip)}
                    onChange={(e) =>
                      setNewItemDraft({
                        ...newItemDraft,
                        isActive: e.target.checked,
                        showInPayslip: e.target.checked,
                      })
                    }
                    className="w-4 h-4 rounded accent-indigo-600"
                  />
                  <span>نمایش در فیش حقوقی</span>
                </label>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  توضیحات تکمیلی
                </label>
                <input
                  type="text"
                  value={newItemDraft.description || ''}
                  onChange={(e) =>
                    setNewItemDraft({ ...newItemDraft, description: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewItemModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={handleCreateCustomItem}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>ثبت آیتم جدید</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================
          پنجره تنظیمات ساعت کار کارمند (تب ۲) — محاسبه طبق قانون کار یا تنظیم دستی
         ======================================================================== */}
      {editingWorkHoursEmp && workHoursDraft && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl max-w-3xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            {/* هدر پنجره ساعت کار */}
            <div className="px-5 py-4 bg-emerald-900 text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black">
                  تنظیمات ساعت کار و نرخ‌های ساعتی: {editingWorkHoursEmp.fullName}
                </h3>
                <p className="text-[11px] text-emerald-200 mt-0.5">
                  کد پرسنلی: {toPersianDigits(editingWorkHoursEmp.personnelCode)} | کارگاه:{' '}
                  {workshops.find((w) => w.id === editingWorkHoursEmp.workshopId)?.name || '—'} |
                  قرارداد فعال:{' '}
                  {contracts.find((c) => c.id === editingWorkHoursEmp.currentContractId)?.title ||
                    '—'}{' '}
                  | سال مبنا: {toPersianDigits(referenceLawForTab2.year)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setEditingWorkHoursEmp(null);
                  setWorkHoursDraft(null);
                }}
                className="text-emerald-200 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              {/* انتخاب حالت محاسبه: الف) محاسبه طبق قانون کار | ب) تنظیم دستی */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleSwitchWorkHoursMode('labor_law')}
                  className={`p-3.5 rounded-xl border text-right transition-all cursor-pointer ${
                    workHoursDraft.mode === 'labor_law'
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-500 ring-2 ring-emerald-500/20'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-black text-emerald-900 dark:text-emerald-200">
                      الف) محاسبه طبق قانون کار
                    </span>
                    {workHoursDraft.mode === 'labor_law' && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                    محاسبه خودکار نرخ ساعت عادی، اضافه‌کاری (۱.۴)، کسر کار، مأموریت، تعطیل‌کاری و مرخصی از روی بخشنامه سال و قرارداد فعال
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleSwitchWorkHoursMode('manual')}
                  className={`p-3.5 rounded-xl border text-right transition-all cursor-pointer ${
                    workHoursDraft.mode === 'manual'
                      ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-500 ring-2 ring-amber-500/20'
                      : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-black text-amber-900 dark:text-amber-200">
                      ب) تنظیم دستی (توافقی کارمند)
                    </span>
                    {workHoursDraft.mode === 'manual' && (
                      <CheckCircle2 className="w-4 h-4 text-amber-600" />
                    )}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                    تنظیم دستی نرخ ساعت کار، اضافه‌کاری، مأموریت یا الگوی روزهای کاری برای این کارمند بدون تغییر قوانین مرکزی
                  </p>
                </button>
              </div>

              {/* تأییدیه درون‌صفحه‌ای هنگام تغییر روش محاسبه از دستی به قانون کار */}
              {confirmSwitchToLaborLaw && (
                <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 space-y-2.5">
                  <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="leading-relaxed">
                      <span className="font-black">تأیید بازگشت به محاسبه طبق قانون کار: </span>
                      تنظیمات دستی اختصاصی این پرسنل (از جمله نرخ ساعت عادی و درصد/نرخ اضافه‌کاری) کنار گذاشته شده و تمام مقادیر مطابق بخشنامه سال و قرارداد فعال بازمحاسبه می‌شوند. آیا مطمئن هستید؟
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmSwitchToLaborLaw(false)}
                      className="px-3 py-1.5 rounded-lg text-[11px] font-bold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      انصراف (حفظ تنظیمات دستی)
                    </button>
                    <button
                      type="button"
                      onClick={applyLaborLawWorkHoursMode}
                      className="px-3 py-1.5 rounded-lg text-[11px] font-black bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
                    >
                      بله، بازگشت به قانون کار
                    </button>
                  </div>
                </div>
              )}

              {/* بخش ۱: نرخ‌های ساعتی و مرخصی استحقاقی */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="font-black text-slate-800 dark:text-slate-100">
                  ۱. نرخ‌های ساعتی، فوق‌العاده‌ها و مرخصی استحقاقی سالانه
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      نرخ ساعت کار عادی (ت)
                    </label>
                    <NumericInput
                      value={workHoursDraft.normalHourlyRate ?? 0}
                      disabled={workHoursDraft.mode === 'labor_law'}
                      onChange={(val) => {
                        const pct = Math.max(0, Number(workHoursDraft.overtimeRatePercent ?? 40));
                        const mult = Number((1 + pct / 100).toFixed(4));
                        const friMult = workHoursDraft.fridayWorkMultiplier || 1.4;
                        const isDirectOt = workHoursDraft.overtimeRateEntryMode === 'direct_rate';
                        setWorkHoursDraft({
                          ...workHoursDraft,
                          normalHourlyRate: val,
                          overtimeMultiplier: mult,
                          overtimeHourlyRate: isDirectOt
                            ? workHoursDraft.overtimeHourlyRate
                            : Math.round(val * mult),
                          undertimeHourlyRate: val,
                          fridayWorkHourlyRate: Math.round(val * friMult),
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-black disabled:opacity-70"
                    />
                  </div>

                  {/* درصد اضافه‌کاری اختصاصی + نمایش ضریب معادل */}
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      درصد اضافه‌کاری (٪)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <NumericInput
                        value={workHoursDraft.overtimeRatePercent ?? 40}
                        disabled={
                          workHoursDraft.mode === 'labor_law' ||
                          workHoursDraft.overtimeRateEntryMode === 'direct_rate'
                        }
                        onChange={(val) => {
                          const safePct = Math.max(0, val);
                          const mult = Number((1 + safePct / 100).toFixed(4));
                          const baseNormal = Math.max(0, workHoursDraft.normalHourlyRate ?? 0);
                          setWorkHoursDraft({
                            ...workHoursDraft,
                            overtimeRatePercent: safePct,
                            overtimeMultiplier: mult,
                            overtimeRateEntryMode: 'percent',
                            overtimeHourlyRate: Math.round(baseNormal * mult),
                          });
                        }}
                        className="w-full px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 font-black disabled:opacity-60"
                      />
                      <span className="px-2.5 py-2 rounded-xl bg-slate-200 dark:bg-slate-700 font-black text-[11px] shrink-0 whitespace-nowrap">
                        ضریب ×
                        {toPersianDigits(
                          Number((1 + (workHoursDraft.overtimeRatePercent ?? 40) / 100).toFixed(2))
                        )}
                      </span>
                    </div>
                  </div>

                  {/* نرخ یک ساعت اضافه‌کاری با تفکیک شفاف حالت محاسبه خودکار یا ورود مستقیم دستی */}
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label className="font-bold text-slate-700 dark:text-slate-300">
                        نرخ یک ساعت اضافه‌کاری (ت)
                      </label>
                      {workHoursDraft.mode === 'manual' && (
                        <button
                          type="button"
                          onClick={() => {
                            const nextMode =
                              workHoursDraft.overtimeRateEntryMode === 'direct_rate'
                                ? 'percent'
                                : 'direct_rate';
                            const safePct = Math.max(
                              0,
                              Number(workHoursDraft.overtimeRatePercent ?? 40)
                            );
                            const mult = Number((1 + safePct / 100).toFixed(4));
                            const baseNormal = Math.max(0, workHoursDraft.normalHourlyRate ?? 0);
                            setWorkHoursDraft({
                              ...workHoursDraft,
                              overtimeRateEntryMode: nextMode,
                              overtimeMultiplier: mult,
                              overtimeHourlyRate:
                                nextMode === 'percent'
                                  ? Math.round(baseNormal * mult)
                                  : workHoursDraft.overtimeHourlyRate ?? Math.round(baseNormal * mult),
                            });
                          }}
                          className={`text-[10px] font-black px-1.5 py-0.5 rounded border cursor-pointer transition-colors ${
                            workHoursDraft.overtimeRateEntryMode === 'direct_rate'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:text-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100 dark:bg-amber-950/50 dark:text-amber-200'
                          }`}
                        >
                          {workHoursDraft.overtimeRateEntryMode === 'direct_rate'
                            ? 'بازگشت به محاسبه از درصد'
                            : 'ورود مستقیم نرخ'}
                        </button>
                      )}
                    </div>
                    <NumericInput
                      value={workHoursDraft.overtimeHourlyRate ?? 0}
                      disabled={
                        workHoursDraft.mode === 'labor_law' ||
                        workHoursDraft.overtimeRateEntryMode !== 'direct_rate'
                      }
                      onChange={(val) =>
                        setWorkHoursDraft({
                          ...workHoursDraft,
                          overtimeRateEntryMode: 'direct_rate',
                          overtimeHourlyRate: val,
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-black disabled:opacity-75"
                    />
                    <div className="mt-1 flex items-center justify-between gap-1 text-[10px]">
                      {workHoursDraft.mode === 'labor_law' ? (
                        <span className="text-emerald-700 dark:text-emerald-300 font-bold">
                          محاسبه خودکار طبق قانون کار ({toPersianDigits(workHoursDraft.overtimeRatePercent ?? 40)}٪)
                        </span>
                      ) : workHoursDraft.overtimeRateEntryMode === 'direct_rate' ? (
                        <span className="text-amber-700 dark:text-amber-300 font-bold">
                          ورود مستقیم دستی (مستقل از درصد)
                        </span>
                      ) : (
                        <span className="text-emerald-700 dark:text-emerald-300 font-bold">
                          محاسبه خودکار: {formatToman(workHoursDraft.normalHourlyRate ?? 0)} ×{' '}
                          {toPersianDigits(
                            Number((1 + (workHoursDraft.overtimeRatePercent ?? 40) / 100).toFixed(2))
                          )}
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      نرخ یک ساعت کسر کار (ت)
                    </label>
                    <NumericInput
                      value={workHoursDraft.undertimeHourlyRate ?? 0}
                      disabled={workHoursDraft.mode === 'labor_law'}
                      onChange={(val) =>
                        setWorkHoursDraft({ ...workHoursDraft, undertimeHourlyRate: val })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-black disabled:opacity-70"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      مبنای محاسبه مأموریت
                    </label>
                    <select
                      value={workHoursDraft.missionCalculationBasis || 'daily_salary'}
                      disabled={workHoursDraft.mode === 'labor_law'}
                      onChange={(e) =>
                        setWorkHoursDraft({
                          ...workHoursDraft,
                          missionCalculationBasis: e.target
                            .value as MissionRateCalculationBasis,
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-bold disabled:opacity-70"
                    >
                      <option value="daily_salary">مزد روزانه قرارداد (ماده ۴۶)</option>
                      <option value="daily_law_min">حداقل روزانه بخشنامه سال</option>
                      <option value="hourly_custom">نرخ ساعتی توافقی مأموریت</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      نرخ مأموریت (ت)
                    </label>
                    <NumericInput
                      value={workHoursDraft.missionRate ?? 0}
                      disabled={workHoursDraft.mode === 'labor_law'}
                      onChange={(val) =>
                        setWorkHoursDraft({ ...workHoursDraft, missionRate: val })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-black disabled:opacity-70"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      نرخ کار در روز تعطیل / جمعه (ت/ساعت)
                    </label>
                    <NumericInput
                      value={workHoursDraft.fridayWorkHourlyRate ?? 0}
                      disabled={workHoursDraft.mode === 'labor_law'}
                      onChange={(val) => {
                        const baseNormal = Math.max(0, workHoursDraft.normalHourlyRate ?? 0);
                        const derivedMult =
                          baseNormal > 0 && val > 0
                            ? Number((val / baseNormal).toFixed(4))
                            : workHoursDraft.fridayWorkMultiplier ?? 1.4;
                        const derivedPct =
                          baseNormal > 0 && val > 0
                            ? Math.max(0, Number(((derivedMult - 1) * 100).toFixed(2)))
                            : workHoursDraft.fridayWorkRatePercent ?? 40;
                        setWorkHoursDraft({
                          ...workHoursDraft,
                          fridayWorkHourlyRate: val,
                          fridayWorkMultiplier: derivedMult,
                          fridayWorkRatePercent: derivedPct,
                          officialHolidayHourlyRate: val,
                          officialHolidayMultiplier: derivedMult,
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-black disabled:opacity-70"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      مرخصی استحقاقی سالانه (ساعت)
                    </label>
                    <NumericInput
                      value={workHoursDraft.annualLeaveHours ?? 190.67}
                      disabled={workHoursDraft.mode === 'labor_law'}
                      onChange={(val) =>
                        setWorkHoursDraft({ ...workHoursDraft, annualLeaveHours: val })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-indigo-50/50 dark:bg-indigo-950/40 font-black text-indigo-900 dark:text-indigo-200 disabled:opacity-70"
                    />
                  </div>
                </div>
              </div>

              {/* بخش ۲: الگوی ساعات و روزهای کاری هفته و محاسبه ساعات موظفی ماه */}
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="font-black text-slate-800 dark:text-slate-100">
                  ۲. الگوی ساعت کار روزانه، هفتگی و روزهای کاری قرارداد
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      تعداد روزهای کاری هفته
                    </label>
                    <select
                      value={workHoursDraft.workingDaysPerWeek ?? 6}
                      disabled={workHoursDraft.mode === 'labor_law'}
                      onChange={(e) => {
                        const days = Number(e.target.value) || 6;
                        const daily = workHoursDraft.dailyWorkHours || 7.33;
                        const weekly = Number((days * daily).toFixed(2));
                        const wList =
                          days === 5
                            ? ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه']
                            : ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه'];
                        const cRest = days === 5 ? ['پنجشنبه'] : [];
                        setWorkHoursDraft({
                          ...workHoursDraft,
                          workingDaysPerWeek: days,
                          weeklyWorkHours: weekly,
                          workingDaysList: wList,
                          contractualRestDays: cRest,
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-bold disabled:opacity-70"
                    >
                      <option value={6}>۶ روز کاری در هفته (شنبه تا پنجشنبه)</option>
                      <option value={5}>
                        ۵ روز کاری در هفته (شنبه تا چهارشنبه — پنجشنبه استراحت قراردادی)
                      </option>
                      <option value={4}>۴ روز کاری در هفته (پاره‌وقت)</option>
                      <option value={3}>۳ روز کاری در هفته (پاره‌وقت)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      ساعت کار روزانه قرارداد
                    </label>
                    <NumericInput
                      value={workHoursDraft.dailyWorkHours ?? 7.33}
                      disabled={workHoursDraft.mode === 'labor_law'}
                      onChange={(val) => {
                        const days = workHoursDraft.workingDaysPerWeek || 6;
                        setWorkHoursDraft({
                          ...workHoursDraft,
                          dailyWorkHours: val,
                          weeklyWorkHours: Number((val * days).toFixed(2)),
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-black disabled:opacity-70"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                      ساعات کار هفتگی قرارداد
                    </label>
                    <NumericInput
                      value={workHoursDraft.weeklyWorkHours ?? 44}
                      disabled={workHoursDraft.mode === 'labor_law'}
                      onChange={(val) => {
                        const days = workHoursDraft.workingDaysPerWeek || 6;
                        setWorkHoursDraft({
                          ...workHoursDraft,
                          weeklyWorkHours: val,
                          dailyWorkHours: Number((val / Math.max(1, days)).toFixed(2)),
                        });
                      }}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-black disabled:opacity-70"
                    />
                  </div>
                </div>

                {/* نمایش تفکیکی روزهای کاری، استراحت قراردادی و تعطیل هفتگی + پیش‌نمایش ساعات موظفی ماه */}
                <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-600 dark:text-slate-300">
                      وضعیت روزهای هفته:
                    </span>
                    {ALL_WEEK_DAYS.map((dayName) => {
                      const isFriday = dayName === (workHoursDraft.weeklyRestDay || 'جمعه');
                      const isContractualRest = (
                        workHoursDraft.contractualRestDays || []
                      ).includes(dayName);
                      return (
                        <span
                          key={dayName}
                          className={`px-2 py-1 rounded-lg text-[11px] font-bold border ${
                            isFriday
                              ? 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-200'
                              : isContractualRest
                              ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200'
                              : 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200'
                          }`}
                        >
                          {dayName}:{' '}
                          {isFriday
                            ? 'تعطیل هفتگی قانونی'
                            : isContractualRest
                            ? 'استراحت قراردادی'
                            : `روز کاری (${toPersianDigits(workHoursDraft.dailyWorkHours ?? 7.33)} ساعت)`}
                        </span>
                      );
                    })}
                  </div>

                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      ساعات موظفی نمونه در یک ماه ۳۰ روزه (با ۴ جمعه و بدون تعطیل رسمی):
                    </span>
                    <span className="font-black text-emerald-700 dark:text-emerald-300 text-xs">
                      {toPersianDigits(
                        calculateMonthlyDutyHours({
                          calendarEmploymentDays: 30,
                          weeklyPaidFridays: 4,
                          officialHolidayDays: 0,
                          dailyWorkHours: workHoursDraft.dailyWorkHours || 7.3333,
                          workingDaysPerWeek: workHoursDraft.workingDaysPerWeek || 6,
                        })
                      )}{' '}
                      ساعت موظفی در ماه
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setConfirmSwitchToLaborLaw(false);
                  setEditingWorkHoursEmp(null);
                  setWorkHoursDraft(null);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={handleSaveEmployeeWorkHoursModal}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-black bg-emerald-700 hover:bg-emerald-800 text-white shadow-sm cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>ذخیره تنظیمات ساعت کار</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================
          پنجره پاپ‌آپ ویرایش اختصاصی یک آیتم برای کارمند انتخاب‌شده (تب ۳)
         ======================================================================== */}
      {editingPersonItem && selectedPerson && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl max-w-xl w-full max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="px-5 py-3.5 bg-amber-700 text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black">
                  ویرایش اختصاصی آیتم: {editingPersonItem.baseConfig.title} (
                  {editingPersonItem.baseConfig.code.toUpperCase()})
                </h3>
                <p className="text-[11px] text-amber-100 mt-0.5">
                  کارمند: {selectedPerson.fullName} (کد پرسنلی:{' '}
                  {toPersianDigits(selectedPerson.personnelCode)}) — سال مالی{' '}
                  {toPersianDigits(selectedYear)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPersonItem(null)}
                className="text-amber-100 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    مبلغ اختصاصی برای این کارمند (ت)
                  </label>
                  <NumericInput
                    disabled={usesTable(editingPersonItem.baseConfig)}
                    value={editingPersonItem.effectiveAmount}
                    onChange={(val) =>
                      setEditingPersonItem({
                        ...editingPersonItem,
                        effectiveAmount: val,
                        directRateEdited: true,
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-950/30 font-black"
                  />
                  <div className="text-[10px] text-slate-400 mt-1">
                    {usesTable(editingPersonItem.baseConfig) ? 'مبلغ از جدول پایه سنوات و سابقه فرد محاسبه می‌شود.' : <>مبلغ عمومی: {formatToman(editingPersonItem.baseConfig.defaultAmount)} ت</>}
                  </div>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    نرخ / درصد اختصاصی (در صورت درصدی بودن)
                  </label>
                  <NumericInput
                    value={editingPersonItem.effectiveRatePercent}
                    onChange={(val) => {
                      const safePct = Math.max(0, val);
                      const baseHourly =
                        selectedPersonWorkRates?.normalHourlyRate ??
                        currentYearLaw?.hourlyWage ??
                        0;
                      let nextAmount = editingPersonItem.effectiveAmount;
                      if (baseHourly > 0) {
                        if (
                          editingPersonItem.baseConfig.code === 'overtime' ||
                          editingPersonItem.baseConfig.code === 'friday_work'
                        ) {
                          nextAmount = Math.round(baseHourly * (1 + safePct / 100));
                        } else if (editingPersonItem.baseConfig.code === 'night_work') {
                          nextAmount = Math.round(baseHourly * (safePct / 100));
                        }
                      }
                      setEditingPersonItem({
                        ...editingPersonItem,
                        effectiveRatePercent: safePct,
                        effectiveAmount: nextAmount,
                        directRateEdited: false,
                      });
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-black"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 grid grid-cols-2 sm:grid-cols-3 gap-3">
                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingPersonItem.effectivePartTime)}
                    onChange={(e) =>
                      setEditingPersonItem({
                        ...editingPersonItem,
                        effectivePartTime: e.target.checked,
                      })
                    }
                    className="w-4 h-4 rounded accent-amber-600"
                  />
                  <span>اعمال ضریب پاره‌وقت</span>
                </label>

                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingPersonItem.effectiveMonthlyWork)}
                    onChange={(e) =>
                      setEditingPersonItem({
                        ...editingPersonItem,
                        effectiveMonthlyWork: e.target.checked,
                      })
                    }
                    className="w-4 h-4 rounded accent-amber-600"
                  />
                  <span>اعمال ضریب کارکرد ماهانه</span>
                </label>

                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingPersonItem.effectiveInsurable)}
                    onChange={(e) =>
                      setEditingPersonItem({
                        ...editingPersonItem,
                        effectiveInsurable: e.target.checked,
                      })
                    }
                    className="w-4 h-4 rounded accent-emerald-600"
                  />
                  <span>مشمول بیمه</span>
                </label>

                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingPersonItem.effectiveTaxable)}
                    onChange={(e) =>
                      setEditingPersonItem({
                        ...editingPersonItem,
                        effectiveTaxable: e.target.checked,
                      })
                    }
                    className="w-4 h-4 rounded accent-amber-600"
                  />
                  <span>مشمول مالیات</span>
                </label>

                <label className="flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingPersonItem.effectiveShowInPayslip)}
                    onChange={(e) =>
                      setEditingPersonItem({
                        ...editingPersonItem,
                        effectiveShowInPayslip: e.target.checked,
                      })
                    }
                    className="w-4 h-4 rounded accent-indigo-600"
                  />
                  <span>نمایش در فیش حقوقی</span>
                </label>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  توضیحات اختصاصی
                </label>
                <input
                  type="text"
                  value={editingPersonItem.note}
                  onChange={(e) =>
                    setEditingPersonItem({ ...editingPersonItem, note: e.target.value })
                  }
                  placeholder="علت یا توضیح تنظیم اختصاصی برای این کارمند..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingPersonItem(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={() => {
                  upsertPersonOverride(
                    selectedPerson,
                    editingPersonItem.baseConfig,
                    {
                      customAmount: editingPersonItem.effectiveAmount,
                      ratePercent: editingPersonItem.effectiveRatePercent,
                      applyPartTimeCoefficient: editingPersonItem.effectivePartTime,
                      applyMonthlyWorkCoefficient: editingPersonItem.effectiveMonthlyWork,
                      isInsurable: editingPersonItem.effectiveInsurable,
                      isTaxable: editingPersonItem.effectiveTaxable,
                      isActive: editingPersonItem.effectiveShowInPayslip,
                      showInPayslip: editingPersonItem.effectiveShowInPayslip,
                      note: editingPersonItem.note,
                    },
                    {
                      numericEdit: true,
                      isDirectRate: Boolean(editingPersonItem.directRateEdited),
                    }
                  );
                  setEditingPersonItem(null);
                  showToast(
                    'success',
                    `تنظیم اختصاصی آیتم «${editingPersonItem.baseConfig.title}» برای «${selectedPerson.fullName}» ذخیره و با تب ساعت کار همگام‌سازی شد.`
                  );
                }}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-xs font-black bg-amber-600 hover:bg-amber-700 text-white cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>ذخیره تنظیم اختصاصی</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* پنجره Pop-up تاریخچه تغییرات اختصاصی پرسنل */}
      {showPersonHistoryModal && selectedPerson && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowPersonHistoryModal(false)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-2xl w-full shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-indigo-100 dark:bg-indigo-950/70 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <History className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-black text-slate-900 dark:text-white truncate">
                    تاریخچه تغییرات — {selectedPerson.fullName}
                  </h3>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPersonHistoryModal(false)}
                aria-label="بستن"
                className="p-1.5 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-500 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1">
              {selectedPersonChangeHistory.length === 0 ? (
                <div className="py-10 text-center text-xs sm:text-sm font-bold text-slate-500 dark:text-slate-400">
                  تاریخچه‌ای برای این پرسنل ثبت نشده است
                </div>
              ) : (
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
                  <table className="w-full text-right border-collapse text-xs">
                    <thead>
                      <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                        <th className="py-2.5 px-3 font-black text-center w-14">ردیف</th>
                        <th className="py-2.5 px-3 font-black whitespace-nowrap w-28">تاریخ تغییر</th>
                        <th className="py-2.5 px-3 font-black">نوع تغییر و مقدار آن</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {selectedPersonChangeHistory.map((entry, idx) => (
                        <tr
                          key={entry.id}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-2.5 px-3 text-center font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                            {toPersianDigits(idx + 1)}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-slate-700 dark:text-slate-300 whitespace-nowrap tabular-nums">
                            {toPersianDigits(entry.changeDate)}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-slate-900 dark:text-slate-100">
                            {entry.changeDescription}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-700 flex items-center justify-end">
              <button
                type="button"
                onClick={() => setShowPersonHistoryModal(false)}
                className="px-4 py-1.5 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                بستن
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
