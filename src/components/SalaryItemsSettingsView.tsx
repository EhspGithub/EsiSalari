import React, { useMemo, useState } from 'react';
import {
  Sliders,
  Plus,
  Edit3,
  Trash2,
  RotateCcw,
  Users,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  History,
  X,
  Search,
  ShieldAlert,
  Sparkles,
  CheckSquare,
  Square,
} from 'lucide-react';
import {
  AnnualLaw,
  Employee,
  EmployeeSalaryItemOverride,
  FiscalYearRecord,
  SalaryItemCalcType,
  SalaryItemCategory,
  SalaryItemConfig,
  SalaryOverrideScopeType,
  SalarySettingsAuditLog,
} from '../types/payroll';
import { resolveEffectiveEmployeeItemOverride } from '../utils/payrollEngine';
import {
  formatToman,
  getMonthName,
  PERSIAN_MONTHS,
  toPersianDigits,
} from '../utils/numberToPersianWords';

interface SalaryItemsSettingsViewProps {
  employees: Employee[];
  salaryItemConfigs: SalaryItemConfig[];
  salaryItemOverrides: EmployeeSalaryItemOverride[];
  auditLogs: SalarySettingsAuditLog[];
  currentLaw: AnnualLaw;
  fiscalYears: FiscalYearRecord[];
  selectedYear: number;
  selectedMonth: number;
  onSaveSalaryItemConfig: (
    item: SalaryItemConfig,
    auditLog: SalarySettingsAuditLog
  ) => void;
  onDeleteCustomSalaryItem: (
    itemId: string,
    auditLog: SalarySettingsAuditLog
  ) => void;
  onUpdateGlobalSalaryItemConfigs: (
    configs: SalaryItemConfig[],
    auditLog: SalarySettingsAuditLog
  ) => void;
  onApplyEmployeeOverrides: (
    nextOverrides: EmployeeSalaryItemOverride[],
    auditLog: SalarySettingsAuditLog
  ) => void;
}

const CALC_TYPE_LABELS: Record<SalaryItemCalcType, string> = {
  monthly: 'مبلغ ثابت ماهانه',
  fixed: 'مبلغ ثابت',
  daily: 'مبلغ روزانه',
  hourly: 'مبلغ ساعتی',
  percentage: 'درصدی از حقوق پایه',
  percent_of_item: 'درصدی از یک آیتم دیگر',
  formula: 'محاسبه بر اساس فرمول',
  agreed: 'مبلغ توافقی',
};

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

function getStatutoryLegalAmount(code: string, law: AnnualLaw): number | null {
  switch (code) {
    case 'base_salary':
      return law.minMonthlyWage;
    case 'seniority_base':
      return law.monthlySeveranceBase;
    case 'housing':
      return law.housingAllowance;
    case 'grocery':
      return law.groceryAllowance;
    case 'marriage':
      return law.marriageAllowance;
    case 'children':
      return law.childAllowancePerChild;
    case 'mission':
      return law.missionDailyMin;
    default:
      return null;
  }
}

interface PendingConfirmAction {
  title: string;
  summary: string;
  targetScopeLabel: string;
  affectedEmployeeCount: number;
  affectedEmployeeNames: string[];
  timeScopeLabel: string;
  onConfirm: () => void;
}

export const SalaryItemsSettingsView: React.FC<SalaryItemsSettingsViewProps> = ({
  employees,
  salaryItemConfigs,
  salaryItemOverrides,
  auditLogs,
  currentLaw,
  fiscalYears,
  selectedYear,
  selectedMonth,
  onSaveSalaryItemConfig,
  onDeleteCustomSalaryItem,
  onUpdateGlobalSalaryItemConfigs,
  onApplyEmployeeOverrides,
}) => {
  // دامنه اعمال مخاطب: همه کارکنان یا کارکنان مشخص
  const [audienceMode, setAudienceMode] = useState<'all' | 'specific'>('all');
  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>(() =>
    employees[0] ? [employees[0].id] : []
  );
  const [empSearch, setEmpSearch] = useState('');

  // دامنه اعمال زمانی
  const [timeScope, setTimeScope] = useState<SalaryOverrideScopeType>('month');
  const [scopeYear, setScopeYear] = useState<number>(selectedYear);
  const [scopeMonth, setScopeMonth] = useState<number>(selectedMonth);
  const [scopeFromMonth, setScopeFromMonth] = useState<number>(selectedMonth);
  const [scopeToMonth, setScopeToMonth] = useState<number>(12);

  // فیلتر نمایش آیتم‌ها
  const [categoryFilter, setCategoryFilter] = useState<'all' | SalaryItemCategory>('all');
  const [showAuditLog, setShowAuditLog] = useState(false);
  const [showMatrixView, setShowMatrixView] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // مودال تعریف / ویرایش آیتم حقوقی
  const [showItemModal, setShowItemModal] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemForm, setItemForm] = useState<SalaryItemConfig>({
    id: '',
    code: '',
    title: '',
    category: 'earning',
    calcType: 'monthly',
    defaultAmount: 0,
    ratePercent: 0,
    referenceItemCode: 'base_salary',
    unit: 'تومان',
    formulaExpression: '',
    isInsurable: true,
    isTaxable: true,
    applyPartTimeCoefficient: false,
    applyMonthlyWorkCoefficient: true,
    applyWorkCoefficient: true,
    isActive: true,
    isEditable: true,
    isStatutory: false,
    useCustomAmountOverride: false,
    legalReference: 'آیتم سفارشی کارفرما',
    description: '',
    isSeedData: false,
  });

  // مودال ویرایش مقدار/نرخ اختصاصی برای کارمند(ان) انتخاب‌شده
  const [overrideEditItem, setOverrideEditItem] = useState<SalaryItemConfig | null>(null);
  const [overrideAmountInput, setOverrideAmountInput] = useState<string>('');
  const [overrideRateInput, setOverrideRateInput] = useState<string>('');

  // مودال تأیید تغییرات گروهی / اختصاصی
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmAction | null>(null);

  React.useEffect(() => {
    setScopeYear(selectedYear);
  }, [selectedYear]);

  React.useEffect(() => {
    setScopeMonth(selectedMonth);
  }, [selectedMonth]);

  // پاک‌سازی شناسه‌های نامعتبر پس از پاک‌سازی داده‌های نمونه
  React.useEffect(() => {
    const validIds = new Set(employees.map((e) => e.id));
    setSelectedEmpIds((prev) => {
      const next = prev.filter((id) => validIds.has(id));
      if (next.length === 0 && employees[0]) {
        return [employees[0].id];
      }
      return next;
    });
  }, [employees]);

  const sortedFiscalYears = useMemo(() => {
    const years = Array.from(
      new Set([
        ...fiscalYears.map((fy) => fy.year),
        selectedYear,
      ])
    ).sort((a, b) => a - b);
    return years;
  }, [fiscalYears, selectedYear]);

  const filteredEmployeesForPicker = useMemo(() => {
    const q = empSearch.trim();
    if (!q) return employees;
    return employees.filter(
      (e) =>
        e.fullName.includes(q) ||
        e.personnelCode.includes(q) ||
        e.jobTitle.includes(q)
    );
  }, [employees, empSearch]);

  const activeReferenceMonth = timeScope === 'month' ? scopeMonth : scopeFromMonth;

  const getTimeScopeLabel = (): string => {
    if (timeScope === 'month') {
      return `${getMonthName(scopeMonth)} ${toPersianDigits(scopeYear)}`;
    }
    if (timeScope === 'year') {
      return `تمام ماه‌های سال مالی ${toPersianDigits(scopeYear)}`;
    }
    const fromM = Math.min(scopeFromMonth, scopeToMonth);
    const toM = Math.max(scopeFromMonth, scopeToMonth);
    return `از ${getMonthName(fromM)} تا ${getMonthName(toM)} ${toPersianDigits(scopeYear)}`;
  };

  const showSuccess = (msg: string) => {
    setStatusNotice(msg);
    setTimeout(() => setStatusNotice(null), 5000);
  };

  const makeAuditLog = (params: {
    targetScopeLabel: string;
    affectedEmployeeCount: number;
    timeScopeLabel: string;
    summary: string;
  }): SalarySettingsAuditLog => ({
    id: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toLocaleString('fa-IR'),
    actor: 'مدیر سیستم',
    targetScopeLabel: params.targetScopeLabel,
    affectedEmployeeCount: params.affectedEmployeeCount,
    timeScopeLabel: params.timeScopeLabel,
    summary: params.summary,
  });

  const toggleEmployeeSelection = (empId: string) => {
    setSelectedEmpIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    );
  };

  const filteredItems = useMemo(() => {
    if (categoryFilter === 'all') return salaryItemConfigs;
    return salaryItemConfigs.filter(
      (item) => (item.category || 'earning') === categoryFilter
    );
  }, [salaryItemConfigs, categoryFilter]);

  const openCreateItemModal = () => {
    const nextIdx = salaryItemConfigs.length + 1;
    setEditingItemId(null);
    setItemForm({
      id: `item-custom-${Date.now()}`,
      code: `custom_item_${nextIdx}`,
      title: '',
      category: 'earning',
      calcType: 'monthly',
      defaultAmount: 2000000,
      ratePercent: 10,
      referenceItemCode: 'base_salary',
      unit: 'تومان',
      formulaExpression: 'base * 0.1',
      isInsurable: true,
      isTaxable: true,
      applyPartTimeCoefficient: false,
      applyMonthlyWorkCoefficient: true,
      applyWorkCoefficient: true,
      isActive: true,
      isEditable: true,
      isStatutory: false,
      useCustomAmountOverride: false,
      legalReference: 'آیتم سفارشی تعریف‌شده توسط کارفرما',
      description: '',
      isSeedData: false,
    });
    setShowItemModal(true);
  };

  const openEditItemModal = (item: SalaryItemConfig) => {
    setEditingItemId(item.id);
    setItemForm({
      ...item,
      category: item.category || 'earning',
      unit: item.unit || 'تومان',
      ratePercent: item.ratePercent ?? 0,
      referenceItemCode: item.referenceItemCode || 'base_salary',
      formulaExpression: item.formulaExpression || '',
      description: item.description || '',
    });
    setShowItemModal(true);
  };

  const handleSubmitItemForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!itemForm.title.trim() || !itemForm.code.trim()) return;

    const normalizedCode = itemForm.code
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_');

    const payload: SalaryItemConfig = {
      ...itemForm,
      code: editingItemId ? itemForm.code : normalizedCode || `custom_${Date.now()}`,
      applyWorkCoefficient: itemForm.applyMonthlyWorkCoefficient,
      isSeedData: false,
    };

    const actionText = editingItemId
      ? `ویرایش آیتم حقوقی «${payload.title}» (${CALC_TYPE_LABELS[payload.calcType]})${
          payload.isStatutory && payload.useCustomAmountOverride
            ? ' [با اعمال مقدار دستی به جای بخشنامه قانونی]'
            : ''
        }`
      : `افزودن آیتم حقوقی جدید «${payload.title}» (${
          payload.category === 'deduction' ? 'کسورات' : 'مزایا'
        } · ${CALC_TYPE_LABELS[payload.calcType]})`;

    onSaveSalaryItemConfig(
      payload,
      makeAuditLog({
        targetScopeLabel: 'تنظیمات عمومی سامانه (همه کارکنان)',
        affectedEmployeeCount: employees.length,
        timeScopeLabel: `از سال مالی ${toPersianDigits(scopeYear)} به بعد`,
        summary: actionText,
      })
    );
    setShowItemModal(false);
    showSuccess(
      editingItemId
        ? `آیتم «${payload.title}» با موفقیت ویرایش و در موتور محاسباتی اعمال شد.`
        : `آیتم جدید «${payload.title}» با موفقیت ایجاد شد و از این پس در محاسبه فیش حقوقی لحاظ می‌شود.`
    );
  };

  const handleDeleteItem = (item: SalaryItemConfig) => {
    if (BUILTIN_CODES.has(item.code)) return;
    setPendingConfirm({
      title: `حذف آیتم سفارشی «${item.title}»`,
      summary: `آیتم سفارشی «${item.title}» از تنظیمات حقوق و مزایا حذف خواهد شد. فیش‌های قطعی‌شده قبلی بدون تغییر باقی می‌مانند.`,
      targetScopeLabel: 'همه کارکنان',
      affectedEmployeeCount: employees.length,
      affectedEmployeeNames: employees.map((e) => e.fullName),
      timeScopeLabel: 'فیش‌های آتی و غیرقطعی',
      onConfirm: () => {
        onDeleteCustomSalaryItem(
          item.id,
          makeAuditLog({
            targetScopeLabel: 'همه کارکنان',
            affectedEmployeeCount: employees.length,
            timeScopeLabel: 'فیش‌های آتی',
            summary: `حذف آیتم سفارشی «${item.title}» (${item.code})`,
          })
        );
        showSuccess(`آیتم سفارشی «${item.title}» حذف شد.`);
      },
    });
  };

  // تولید کلید یکتا برای Override بر اساس کارمند، آیتم، سال و دامنه زمانی
  const buildOverrideMatchPredicate = (
    ov: EmployeeSalaryItemOverride,
    empId: string,
    itemCode: string
  ) => {
    if (ov.employeeId !== empId || ov.itemCode !== itemCode || ov.year !== scopeYear) {
      return false;
    }
    if (ov.scopeType !== timeScope) return false;
    if (timeScope === 'month') return ov.month === scopeMonth;
    if (timeScope === 'year') return true;
    const fromM = Math.min(scopeFromMonth, scopeToMonth);
    const toM = Math.max(scopeFromMonth, scopeToMonth);
    return ov.fromMonth === fromM && ov.toMonth === toM;
  };

  // اعمال تغییر روی یک ویژگی (به‌صورت عمومی برای همه یا اختصاصی برای کارکنان مشخص)
  const applyPropertyChange = (
    cfg: SalaryItemConfig,
    prop:
      | 'isActive'
      | 'isInsurable'
      | 'isTaxable'
      | 'applyPartTimeCoefficient'
      | 'applyMonthlyWorkCoefficient',
    nextBoolValue: boolean,
    explicitEmpIds?: string[]
  ) => {
    const propLabels: Record<typeof prop, string> = {
      isActive: 'وضعیت فعال/غیرفعال',
      isInsurable: 'مشمول بیمه',
      isTaxable: 'مشمول مالیات',
      applyPartTimeCoefficient: 'ضریب پاره‌وقت',
      applyMonthlyWorkCoefficient: 'ضریب کارکرد ماهانه',
    };

    const targetIds =
      explicitEmpIds || (audienceMode === 'specific' ? selectedEmpIds : []);

    if (audienceMode === 'all' && !explicitEmpIds) {
      // تغییر عمومی برای همه کارکنان ← با مودال تأیید
      const timeLabel = getTimeScopeLabel();
      setPendingConfirm({
        title: `تأیید تغییر عمومی برای همه کارکنان`,
        summary: `ویژگی «${propLabels[prop]}» برای آیتم «${cfg.title}» به حالت «${
          nextBoolValue ? 'فعال' : 'غیرفعال'
        }» تغییر می‌یابد.`,
        targetScopeLabel: 'همه کارکنان',
        affectedEmployeeCount: employees.length,
        affectedEmployeeNames: employees.map((e) => e.fullName),
        timeScopeLabel: timeLabel,
        onConfirm: () => {
          const nextConfigs = salaryItemConfigs.map((item) => {
            if (item.id !== cfg.id) return item;
            const updated = { ...item, [prop]: nextBoolValue };
            if (prop === 'applyMonthlyWorkCoefficient') {
              updated.applyWorkCoefficient = nextBoolValue;
            }
            return updated;
          });
          onUpdateGlobalSalaryItemConfigs(
            nextConfigs,
            makeAuditLog({
              targetScopeLabel: 'همه کارکنان (تنظیم عمومی)',
              affectedEmployeeCount: employees.length,
              timeScopeLabel: timeLabel,
              summary: `تغییر ${propLabels[prop]} آیتم «${cfg.title}» به «${
                nextBoolValue ? 'فعال' : 'غیرفعال'
              }» برای همه کارکنان`,
            })
          );
          showSuccess(
            `تنظیم «${propLabels[prop]}» برای آیتم «${cfg.title}» به‌صورت عمومی اعمال شد.`
          );
        },
      });
      return;
    }

    // تغییر اختصاصی برای ۱ یا چند کارمند مشخص در دامنه زمانی انتخاب‌شده
    if (targetIds.length === 0) {
      showSuccess('لطفاً حداقل یک کارمند را از لیست کارکنان مشخص انتخاب کنید.');
      return;
    }

    const affectedEmployees = employees.filter((e) => targetIds.includes(e.id));
    const timeLabel = getTimeScopeLabel();
    const fromM = Math.min(scopeFromMonth, scopeToMonth);
    const toM = Math.max(scopeFromMonth, scopeToMonth);

    const executeOverride = () => {
      let nextOverrides = [...salaryItemOverrides];
      for (const empId of targetIds) {
        const idx = nextOverrides.findIndex((ov) =>
          buildOverrideMatchPredicate(ov, empId, cfg.code)
        );
        if (idx >= 0) {
          nextOverrides[idx] = {
            ...nextOverrides[idx],
            [prop]: nextBoolValue,
            updatedAt: new Date().toISOString(),
            updatedBy: 'مدیر سیستم',
          };
        } else {
          nextOverrides.push({
            id: `ov-${empId}-${cfg.code}-${scopeYear}-${timeScope}-${
              timeScope === 'month' ? scopeMonth : timeScope === 'range' ? `${fromM}_${toM}` : 'all'
            }-${Date.now()}`,
            employeeId: empId,
            itemCode: cfg.code,
            scopeType: timeScope,
            year: scopeYear,
            month: timeScope === 'month' ? scopeMonth : undefined,
            fromMonth: timeScope === 'range' ? fromM : undefined,
            toMonth: timeScope === 'range' ? toM : undefined,
            [prop]: nextBoolValue,
            updatedAt: new Date().toISOString(),
            updatedBy: 'مدیر سیستم',
          });
        }
      }

      onApplyEmployeeOverrides(
        nextOverrides,
        makeAuditLog({
          targetScopeLabel:
            affectedEmployees.length === 1
              ? `کارمند مشخص: ${affectedEmployees[0].fullName}`
              : `${toPersianDigits(affectedEmployees.length)} کارمند مشخص`,
          affectedEmployeeCount: affectedEmployees.length,
          timeScopeLabel: timeLabel,
          summary: `تنظیم اختصاصی «${propLabels[prop]}» آیتم «${cfg.title}» به «${
            nextBoolValue ? 'فعال' : 'غیرفعال'
          }» بدون تغییر در سایر کارکنان`,
        })
      );
      showSuccess(
        `تغییر اختصاصی برای ${toPersianDigits(affectedEmployees.length)} کارمند در بازه «${timeLabel}» ثبت شد (سایر کارکنان و ماه‌ها بدون تغییر ماندند).`
      );
    };

    // اگر بیش از ۱ کارمند انتخاب شده یا تغییر گروهی است، مودال تأیید نمایش داده شود
    if (affectedEmployees.length > 1) {
      setPendingConfirm({
        title: 'تأیید اعمال تغییر اختصاصی گروهی',
        summary: `ویژگی «${propLabels[prop]}» برای آیتم «${cfg.title}» به «${
          nextBoolValue ? 'فعال' : 'غیرفعال'
        }» تغییر خواهد یافت و سایر کارکنان بدون تغییر می‌مانند.`,
        targetScopeLabel: `${toPersianDigits(affectedEmployees.length)} کارمند انتخاب‌شده`,
        affectedEmployeeCount: affectedEmployees.length,
        affectedEmployeeNames: affectedEmployees.map((e) => e.fullName),
        timeScopeLabel: timeLabel,
        onConfirm: executeOverride,
      });
    } else {
      executeOverride();
    }
  };

  // ذخیره مبلغ یا نرخ اختصاصی برای کارکنان انتخاب‌شده
  const handleSaveSpecificAmountOverride = (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideEditItem || selectedEmpIds.length === 0) return;

    const parsedAmount =
      overrideAmountInput.trim() === '' ? null : Number(overrideAmountInput);
    const parsedRate =
      overrideRateInput.trim() === '' ? null : Number(overrideRateInput);

    const affectedEmployees = employees.filter((emp) =>
      selectedEmpIds.includes(emp.id)
    );
    const timeLabel = getTimeScopeLabel();
    const fromM = Math.min(scopeFromMonth, scopeToMonth);
    const toM = Math.max(scopeFromMonth, scopeToMonth);

    const commit = () => {
      let nextOverrides = [...salaryItemOverrides];
      for (const empId of selectedEmpIds) {
        const idx = nextOverrides.findIndex((ov) =>
          buildOverrideMatchPredicate(ov, empId, overrideEditItem.code)
        );
        if (idx >= 0) {
          nextOverrides[idx] = {
            ...nextOverrides[idx],
            customAmount: parsedAmount,
            ratePercent: parsedRate,
            updatedAt: new Date().toISOString(),
            updatedBy: 'مدیر سیستم',
          };
        } else {
          nextOverrides.push({
            id: `ov-${empId}-${overrideEditItem.code}-${scopeYear}-${timeScope}-${Date.now()}`,
            employeeId: empId,
            itemCode: overrideEditItem.code,
            scopeType: timeScope,
            year: scopeYear,
            month: timeScope === 'month' ? scopeMonth : undefined,
            fromMonth: timeScope === 'range' ? fromM : undefined,
            toMonth: timeScope === 'range' ? toM : undefined,
            customAmount: parsedAmount,
            ratePercent: parsedRate,
            updatedAt: new Date().toISOString(),
            updatedBy: 'مدیر سیستم',
          });
        }
      }

      onApplyEmployeeOverrides(
        nextOverrides,
        makeAuditLog({
          targetScopeLabel:
            affectedEmployees.length === 1
              ? `کارمند مشخص: ${affectedEmployees[0].fullName}`
              : `${toPersianDigits(affectedEmployees.length)} کارمند مشخص`,
          affectedEmployeeCount: affectedEmployees.length,
          timeScopeLabel: timeLabel,
          summary: `تنظیم مبلغ/نرخ اختصاصی برای آیتم «${overrideEditItem.title}» (${
            parsedAmount !== null ? `${formatToman(parsedAmount)} تومان` : ''
          }${parsedRate !== null ? ` نرخ ${toPersianDigits(parsedRate)}٪` : ''})`,
        })
      );
      setOverrideEditItem(null);
      showSuccess(
        `مبلغ/نرخ اختصاصی آیتم «${overrideEditItem.title}» برای ${toPersianDigits(
          affectedEmployees.length
        )} کارمند در بازه «${timeLabel}» ذخیره شد.`
      );
    };

    if (affectedEmployees.length > 1) {
      setPendingConfirm({
        title: 'تأیید ثبت مبلغ/نرخ اختصاصی گروهی',
        summary: `مبلغ/نرخ اختصاصی آیتم «${overrideEditItem.title}» برای کارکنان انتخاب‌شده اعمال خواهد شد.`,
        targetScopeLabel: `${toPersianDigits(affectedEmployees.length)} کارمند مشخص`,
        affectedEmployeeCount: affectedEmployees.length,
        affectedEmployeeNames: affectedEmployees.map((emp) => emp.fullName),
        timeScopeLabel: timeLabel,
        onConfirm: commit,
      });
    } else {
      commit();
    }
  };

  // حذف Override اختصاصی (بازگشت به تنظیمات عمومی)
  const handleClearSpecificOverride = (cfg: SalaryItemConfig) => {
    if (selectedEmpIds.length === 0) return;
    const nextOverrides = salaryItemOverrides.filter(
      (ov) =>
        !selectedEmpIds.some((empId) =>
          buildOverrideMatchPredicate(ov, empId, cfg.code)
        )
    );
    const timeLabel = getTimeScopeLabel();
    onApplyEmployeeOverrides(
      nextOverrides,
      makeAuditLog({
        targetScopeLabel: `${toPersianDigits(selectedEmpIds.length)} کارمند مشخص`,
        affectedEmployeeCount: selectedEmpIds.length,
        timeScopeLabel: timeLabel,
        summary: `حذف استثنای اختصاصی آیتم «${cfg.title}» و بازگشت به تنظیم عمومی`,
      })
    );
    showSuccess(`تنظیم اختصاصی آیتم «${cfg.title}» به حالت عمومی بازگشت.`);
  };

  const handleResetRecommendedPolicy = () => {
    setPendingConfirm({
      title: 'بازنشانی سیاست نهایی کارفرما درباره ضرایب',
      summary:
        'سیاست ضرایب تمام آیتم‌ها مطابق سیاست نهایی کارفرما بازنشانی می‌شود: ضریب پاره‌وقت و ضریب کارکرد ماهانه فقط روی حقوق پایه اعمال می‌شوند و بن کارگری، حق مسکن، حق تأهل و فوق‌العاده نوبت‌کاری تحت تأثیر این دو ضریب قرار نمی‌گیرند.',
      targetScopeLabel: 'همه کارکنان (تنظیمات عمومی)',
      affectedEmployeeCount: employees.length,
      affectedEmployeeNames: employees.map((e) => e.fullName),
      timeScopeLabel: 'فیش‌های غیرقطعی و آتی',
      onConfirm: () => {
        const resetConfigs = salaryItemConfigs.map((item) => {
          if (item.code === 'base_salary') {
            return {
              ...item,
              applyPartTimeCoefficient: true,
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
        onUpdateGlobalSalaryItemConfigs(
          resetConfigs,
          makeAuditLog({
            targetScopeLabel: 'همه کارکنان',
            affectedEmployeeCount: employees.length,
            timeScopeLabel: 'فیش‌های غیرقطعی و آتی',
            summary:
              'بازنشانی سیاست نهایی ضرایب (اعمال ضریب پاره‌وقت و کارکرد ماهانه صرفاً روی حقوق پایه)',
          })
        );
        showSuccess('سیاست نهایی ضرایب با موفقیت بازنشانی شد.');
      },
    });
  };

  // محاسبه مقدار مؤثر نمایشی یک آیتم در حالت فعلی (عمومی یا اولین کارمند انتخاب‌شده)
  const getEffectiveItemState = (cfg: SalaryItemConfig) => {
    if (audienceMode === 'all' || selectedEmpIds.length === 0) {
      return {
        isActive: cfg.isActive,
        isInsurable: cfg.isInsurable,
        isTaxable: cfg.isTaxable,
        applyPartTimeCoefficient: cfg.applyPartTimeCoefficient,
        applyMonthlyWorkCoefficient: cfg.applyMonthlyWorkCoefficient,
        customAmount: cfg.useCustomAmountOverride ? cfg.defaultAmount : null,
        ratePercent: cfg.ratePercent ?? null,
        hasOverride: false,
      };
    }

    const firstEmpId = selectedEmpIds[0];
    const ov = resolveEffectiveEmployeeItemOverride(
      salaryItemOverrides,
      firstEmpId,
      cfg.code,
      scopeYear,
      activeReferenceMonth
    );

    return {
      isActive: ov?.isActive !== undefined ? ov.isActive : cfg.isActive,
      isInsurable: ov?.isInsurable !== undefined ? ov.isInsurable : cfg.isInsurable,
      isTaxable: ov?.isTaxable !== undefined ? ov.isTaxable : cfg.isTaxable,
      applyPartTimeCoefficient:
        ov?.applyPartTimeCoefficient !== undefined
          ? ov.applyPartTimeCoefficient
          : cfg.applyPartTimeCoefficient,
      applyMonthlyWorkCoefficient:
        ov?.applyMonthlyWorkCoefficient !== undefined
          ? ov.applyMonthlyWorkCoefficient
          : cfg.applyMonthlyWorkCoefficient,
      customAmount:
        ov?.customAmount !== undefined
          ? ov.customAmount
          : cfg.useCustomAmountOverride
          ? cfg.defaultAmount
          : null,
      ratePercent:
        ov?.ratePercent !== undefined ? ov.ratePercent : cfg.ratePercent ?? null,
      hasOverride: Boolean(ov),
    };
  };

  const matrixEmployees = useMemo(() => {
    if (audienceMode === 'specific' && selectedEmpIds.length > 0) {
      return employees.filter((e) => selectedEmpIds.includes(e.id));
    }
    return employees.slice(0, 8);
  }, [audienceMode, selectedEmpIds, employees]);

  const legalAmountForModal = getStatutoryLegalAmount(itemForm.code, currentLaw);

  return (
    <div className="space-y-4">
      {/* کارت عنوان متمایز و کم‌ارتفاع تنظیمات حقوق */}
      <div className="bg-[#EEF4FC] dark:bg-slate-800/85 rounded-2xl border border-[#CFDEF2] dark:border-slate-700 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#163B6D] text-white flex items-center justify-center shrink-0">
            <Sliders className="w-4 h-4" />
          </div>
          <h2 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
            تنظیمات حقوق و مزایا (آیتم‌های سفارشی، فردی و دوره‌ای)
          </h2>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto">
          <button
            type="button"
            onClick={openCreateItemModal}
            className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] sm:text-xs font-bold shadow-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span className="truncate">افزودن آیتم حقوقی</span>
          </button>

          <button
            type="button"
            onClick={() => setShowMatrixView((v) => !v)}
            className={`inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl border text-[11px] sm:text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
              showMatrixView
                ? 'bg-blue-50 dark:bg-blue-950/50 border-blue-400 text-blue-800 dark:text-blue-200'
                : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">جدول تطبیق فردی</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAuditLog((v) => !v)}
            className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-[11px] sm:text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            <History className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="truncate">تاریخچه ({toPersianDigits(auditLogs.length)})</span>
          </button>

          <button
            type="button"
            onClick={handleResetRecommendedPolicy}
            className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white border border-rose-700 shadow-xs text-[11px] sm:text-xs font-bold cursor-pointer transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">بازنشانی ضرایب</span>
          </button>
        </div>
      </div>

      {statusNotice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{statusNotice}</span>
        </div>
      )}

      {/* نوار فشرده انتخاب دامنه مخاطب (همه / کارکنان مشخص) + دامنه زمانی (ماه / کل سال / بازه) */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3.5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* ستون ۱: دامنه مخاطب (فشرده و یک‌ردیفه) */}
          <div className="lg:col-span-5 space-y-2.5">
            <div className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-blue-600 shrink-0" />
              <span>۱. دامنه اعمال روی کارکنان:</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAudienceMode('all')}
                className={`h-9 px-2.5 sm:px-3 rounded-xl text-[11px] sm:text-xs font-bold border transition-colors cursor-pointer truncate ${
                  audienceMode === 'all'
                    ? 'bg-[#163B6D] text-white border-[#163B6D] shadow-xs'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                همه کارکنان ({toPersianDigits(employees.length)})
              </button>
              <button
                type="button"
                onClick={() => setAudienceMode('specific')}
                disabled={employees.length === 0}
                className={`h-9 px-2.5 sm:px-3 rounded-xl text-[11px] sm:text-xs font-bold border transition-colors cursor-pointer disabled:opacity-50 truncate ${
                  audienceMode === 'specific'
                    ? 'bg-[#163B6D] text-white border-[#163B6D] shadow-xs'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                انتخاب کارکنان مشخص ({toPersianDigits(selectedEmpIds.length)})
              </button>
            </div>

            {audienceMode === 'specific' && (
              <div className="p-3 rounded-xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 space-y-2">
                {employees.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    هنوز کارمندی ثبت نشده است. ابتدا در بخش «پرسنل و کارگاه» کارمند تعریف کنید.
                  </p>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="relative flex-1 min-w-[150px]">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={empSearch}
                          onChange={(e) => setEmpSearch(e.target.value)}
                          placeholder="جستجوی نام یا کد پرسنلی..."
                          className="w-full pr-8 pl-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                        />
                      </div>
                      <div className="flex items-center gap-2 text-[11px] font-bold shrink-0">
                        <button
                          type="button"
                          onClick={() => setSelectedEmpIds(employees.map((e) => e.id))}
                          className="text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                        >
                          انتخاب همه
                        </button>
                        <span className="text-slate-300">|</span>
                        <button
                          type="button"
                          onClick={() => setSelectedEmpIds([])}
                          className="text-rose-600 hover:underline cursor-pointer"
                        >
                          پاک کردن
                        </button>
                      </div>
                    </div>

                    <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {filteredEmployeesForPicker.map((emp) => {
                        const checked = selectedEmpIds.includes(emp.id);
                        return (
                          <button
                            key={emp.id}
                            type="button"
                            onClick={() => toggleEmployeeSelection(emp.id)}
                            className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-right text-xs transition-colors cursor-pointer ${
                              checked
                                ? 'bg-blue-100/80 dark:bg-blue-900/50 border-blue-400 text-slate-900 dark:text-white font-bold'
                                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {checked ? (
                              <CheckSquare className="w-4 h-4 text-blue-600 shrink-0" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-400 shrink-0" />
                            )}
                            <span className="truncate">{emp.fullName}</span>
                            <span className="text-[10px] text-slate-500 mr-auto tabular-nums">
                              {toPersianDigits(emp.personnelCode)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>

          {/* ستون ۲: دامنه زمانی اعمال (فیلترها در یک ردیف منظم کنار سال مالی) */}
          <div className="lg:col-span-7 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>۲. دامنه زمانی اعمال تغییرات:</span>
              </div>
              <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-0.5 rounded-lg border border-emerald-200/80 dark:border-emerald-800">
                بازه فعال: {getTimeScopeLabel()}
              </span>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-2 items-center">
              <div className="xl:col-span-6 grid grid-cols-3 gap-1.5">
                {[
                  { id: 'month' as const, label: 'ماه مشخص' },
                  { id: 'year' as const, label: 'کل سال مالی' },
                  { id: 'range' as const, label: 'بازه ماه‌ها' },
                ].map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => setTimeScope(sc.id)}
                    className={`h-9 px-2 rounded-xl text-[11px] font-bold border transition-colors cursor-pointer truncate ${
                      timeScope === sc.id
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    {sc.label}
                  </button>
                ))}
              </div>

              <div className="xl:col-span-6 grid grid-cols-2 sm:flex sm:flex-wrap lg:flex-nowrap items-center gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="font-bold text-slate-600 dark:text-slate-400 text-[11px] shrink-0">
                    سال:
                  </span>
                  <select
                    value={scopeYear}
                    onChange={(e) => setScopeYear(Number(e.target.value))}
                    className="w-full sm:w-auto min-w-0 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold"
                  >
                    {sortedFiscalYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {toPersianDigits(yr)}
                      </option>
                    ))}
                  </select>
                </div>

                {timeScope === 'month' && (
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-bold text-slate-600 dark:text-slate-400 text-[11px] shrink-0">
                      ماه:
                    </span>
                    <select
                      value={scopeMonth}
                      onChange={(e) => setScopeMonth(Number(e.target.value))}
                      className="w-full sm:w-auto min-w-0 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold"
                    >
                      {PERSIAN_MONTHS.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {timeScope === 'range' && (
                  <>
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="font-bold text-slate-600 dark:text-slate-400 text-[11px] shrink-0">
                        از:
                      </span>
                      <select
                        value={scopeFromMonth}
                        onChange={(e) => setScopeFromMonth(Number(e.target.value))}
                        className="w-full sm:w-auto min-w-0 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold"
                      >
                        {PERSIAN_MONTHS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex items-center gap-1 min-w-0 col-span-2 sm:col-span-1">
                      <span className="font-bold text-slate-600 dark:text-slate-400 text-[11px] shrink-0">
                        تا:
                      </span>
                      <select
                        value={scopeToMonth}
                        onChange={(e) => setScopeToMonth(Number(e.target.value))}
                        className="w-full sm:w-auto min-w-0 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-xs font-bold"
                      >
                        {PERSIAN_MONTHS.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}

                {timeScope === 'year' && (
                  <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                    تمام ۱۲ ماه سال مالی
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* نوار وضعیت خلاصه دامنه جاری */}
        <div
          className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold flex flex-wrap items-center justify-between gap-2 ${
            audienceMode === 'specific'
              ? 'bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200'
              : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
          }`}
        >
          <span className="leading-relaxed">
            {audienceMode === 'specific'
              ? `حالت تنظیم اختصاصی: تغییرات جدول زیر صرفاً روی ${toPersianDigits(
                  selectedEmpIds.length
                )} کارمند انتخاب‌شده در بازه «${getTimeScopeLabel()}» اعمال می‌شود و سایر کارکنان و ماه‌ها بدون تغییر می‌مانند.`
              : `حالت تنظیم عمومی: تغییرات جدول زیر روی سیاست پایه «همه کارکنان» اعمال می‌شود (با حفظ فیش‌های قطعی‌شده قبلی).`}
          </span>

          <div className="flex items-center gap-1.5 shrink-0">
            {(
              [
                { id: 'all', label: `همه (${toPersianDigits(salaryItemConfigs.length)})` },
                { id: 'earning', label: 'مزایا' },
                { id: 'deduction', label: 'کسورات' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                  categoryFilter === tab.id
                    ? 'bg-[#163B6D] text-white'
                    : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* جدول ماتریس تطبیق سریع وضعیت آیتم‌ها به تفکیک کارکنان */}
      {showMatrixView && employees.length > 0 && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                ماتریس کنترل سریع آیتم‌ها به تفکیک هر کارمند — {getTimeScopeLabel()}
              </h3>
              <p className="text-[11px] text-slate-500">
                روی هر خانه کلیک کنید تا آن آیتم فقط برای همان کارمند در بازه انتخاب‌شده فعال یا غیرفعال شود.
              </p>
            </div>
            <span className="text-[11px] font-bold text-slate-500">
              نمایش {toPersianDigits(matrixEmployees.length)} کارمند
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-2.5 px-3 text-right min-w-[180px]">عنوان آیتم حقوقی</th>
                  {matrixEmployees.map((emp) => (
                    <th key={emp.id} className="py-2.5 px-2.5 text-center min-w-[110px]">
                      <div className="font-extrabold text-slate-900 dark:text-white">
                        {emp.fullName}
                      </div>
                      <div className="text-[10px] font-normal text-slate-500 tabular-nums">
                        کد {toPersianDigits(emp.personnelCode)}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredItems.map((cfg) => (
                  <tr key={cfg.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2 px-3 font-bold text-slate-800 dark:text-slate-200">
                      {cfg.title}
                    </td>
                    {matrixEmployees.map((emp) => {
                      const ov = resolveEffectiveEmployeeItemOverride(
                        salaryItemOverrides,
                        emp.id,
                        cfg.code,
                        scopeYear,
                        activeReferenceMonth
                      );
                      const isOn =
                        ov?.isActive !== undefined ? ov.isActive : cfg.isActive;
                      return (
                        <td key={emp.id} className="py-2 px-2.5 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              applyPropertyChange(cfg, 'isActive', !isOn, [emp.id])
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer border transition-colors ${
                              isOn
                                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-300'
                            }`}
                          >
                            {isOn ? 'فعال' : 'غیرفعال'}
                            {ov && ov.isActive !== undefined ? ' *' : ''}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* جدول جامع آیتم‌های حقوق و مزایا و کسورات */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                <th className="py-3 px-3 text-right">عنوان و دسته‌بندی آیتم</th>
                <th className="py-3 px-3 text-center">روش محاسبه و مبلغ مبنا</th>
                <th className="py-3 px-2.5 text-center bg-blue-50/70 dark:bg-blue-950/40">
                  ضریب پاره‌وقت
                  <span className="block text-[10px] font-normal text-slate-500">
                    (ساعات ÷ ۴۴)
                  </span>
                </th>
                <th className="py-3 px-2.5 text-center bg-emerald-50/70 dark:bg-emerald-950/40">
                  ضریب ماهانه
                  <span className="block text-[10px] font-normal text-slate-500">
                    (روزها ÷ ماه)
                  </span>
                </th>
                <th className="py-3 px-2.5 text-center">بیمه</th>
                <th className="py-3 px-2.5 text-center">مالیات</th>
                <th className="py-3 px-2.5 text-center">فعال</th>
                <th className="py-3 px-3 text-center">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredItems.map((cfg) => {
                const eff = getEffectiveItemState(cfg);
                const legalVal = getStatutoryLegalAmount(cfg.code, currentLaw);
                const isCustomItem = !BUILTIN_CODES.has(cfg.code);
                const isDeduction = (cfg.category || 'earning') === 'deduction';

                return (
                  <tr key={cfg.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-slate-900 dark:text-white">
                          {cfg.title}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            isDeduction
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                              : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          }`}
                        >
                          {isDeduction ? 'کسورات' : 'مزایا'}
                        </span>
                        {isCustomItem && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300">
                            سفارشی
                          </span>
                        )}
                        {eff.hasOverride && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                            تنظیم اختصاصی
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        کد: <span className="font-mono">{cfg.code}</span> · {cfg.legalReference}
                      </div>
                    </td>

                    <td className="py-3 px-3 text-center">
                      <div className="font-semibold text-slate-700 dark:text-slate-300">
                        {CALC_TYPE_LABELS[cfg.calcType] || cfg.calcType}
                      </div>
                      <div className="text-[11px] tabular-nums mt-0.5">
                        {eff.customAmount !== null && eff.customAmount !== undefined ? (
                          <span className="font-bold text-amber-700 dark:text-amber-400">
                            دستی: {formatToman(eff.customAmount)} {cfg.unit || 'تومان'}
                          </span>
                        ) : cfg.calcType === 'percentage' || cfg.calcType === 'percent_of_item' ? (
                          <span className="font-bold text-blue-700 dark:text-blue-400">
                            {toPersianDigits(eff.ratePercent ?? cfg.ratePercent ?? 0)}٪
                          </span>
                        ) : cfg.calcType === 'formula' ? (
                          <span className="font-mono text-[10px] text-purple-700 dark:text-purple-300" dir="ltr">
                            {cfg.formulaExpression || '—'}
                          </span>
                        ) : legalVal !== null ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                            قانونی: {formatToman(legalVal)} تومان
                          </span>
                        ) : cfg.defaultAmount > 0 ? (
                          <span className="font-bold text-slate-800 dark:text-slate-200">
                            {formatToman(cfg.defaultAmount)} {cfg.unit || 'تومان'}
                          </span>
                        ) : (
                          <span className="text-slate-400">محاسبه خودکار / کارکرد</span>
                        )}
                      </div>
                    </td>

                    <td className="py-3 px-2.5 text-center bg-blue-50/30 dark:bg-blue-950/20">
                      <input
                        type="checkbox"
                        checked={eff.applyPartTimeCoefficient}
                        onChange={() =>
                          applyPropertyChange(
                            cfg,
                            'applyPartTimeCoefficient',
                            !eff.applyPartTimeCoefficient
                          )
                        }
                        className="w-4 h-4 accent-[#163B6D] cursor-pointer"
                      />
                    </td>

                    <td className="py-3 px-2.5 text-center bg-emerald-50/30 dark:bg-emerald-950/20">
                      <input
                        type="checkbox"
                        checked={eff.applyMonthlyWorkCoefficient}
                        onChange={() =>
                          applyPropertyChange(
                            cfg,
                            'applyMonthlyWorkCoefficient',
                            !eff.applyMonthlyWorkCoefficient
                          )
                        }
                        className="w-4 h-4 accent-emerald-600 cursor-pointer"
                      />
                    </td>

                    <td className="py-3 px-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={eff.isInsurable}
                        onChange={() =>
                          applyPropertyChange(cfg, 'isInsurable', !eff.isInsurable)
                        }
                        className="w-4 h-4 accent-blue-600 cursor-pointer"
                      />
                    </td>

                    <td className="py-3 px-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={eff.isTaxable}
                        onChange={() =>
                          applyPropertyChange(cfg, 'isTaxable', !eff.isTaxable)
                        }
                        className="w-4 h-4 accent-blue-600 cursor-pointer"
                      />
                    </td>

                    <td className="py-3 px-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={eff.isActive}
                        onChange={() =>
                          applyPropertyChange(cfg, 'isActive', !eff.isActive)
                        }
                        className="w-4 h-4 accent-emerald-600 cursor-pointer"
                      />
                    </td>

                    <td className="py-3 px-3 text-center">
                      <div className="flex items-center justify-center gap-1">
                        {audienceMode === 'specific' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setOverrideEditItem(cfg);
                                setOverrideAmountInput(
                                  eff.customAmount !== null && eff.customAmount !== undefined
                                    ? String(eff.customAmount)
                                    : ''
                                );
                                setOverrideRateInput(
                                  eff.ratePercent !== null && eff.ratePercent !== undefined
                                    ? String(eff.ratePercent)
                                    : ''
                                );
                              }}
                              title="تعیین مبلغ یا نرخ اختصاصی برای کارکنان انتخاب‌شده"
                              className="px-2 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100 text-[11px] font-bold cursor-pointer"
                            >
                              مبلغ اختصاصی
                            </button>
                            {eff.hasOverride && (
                              <button
                                type="button"
                                onClick={() => handleClearSpecificOverride(cfg)}
                                title="بازگشت به تنظیم عمومی"
                                className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditItemModal(cfg)}
                              title="ویرایش کامل آیتم"
                              className="p-1.5 rounded-lg text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            {isCustomItem && (
                              <button
                                type="button"
                                onClick={() => handleDeleteItem(cfg)}
                                title="حذف آیتم سفارشی"
                                className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </>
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

      {/* پنل تاریخچه تغییرات تنظیمات حقوق و مزایا */}
      {showAuditLog && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <History className="w-4 h-4 text-blue-600" />
              <span>تاریخچه تغییرات تنظیمات حقوق و مزایا (Audit Log)</span>
            </h3>
            <button
              type="button"
              onClick={() => setShowAuditLog(false)}
              className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {auditLogs.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">
              هنوز تغییری در تاریخچه ثبت نشده است. هر تغییر در آیتم‌ها یا تنظیمات فردی به‌صورت خودکار اینجا ثبت می‌شود.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
                    <th className="py-2 px-3 text-right">تاریخ و زمان</th>
                    <th className="py-2 px-3 text-right">دامنه مخاطب</th>
                    <th className="py-2 px-3 text-right">بازه زمانی</th>
                    <th className="py-2 px-3 text-right">شرح تغییر</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {auditLogs.slice(0, 30).map((log) => (
                    <tr key={log.id}>
                      <td className="py-2 px-3 tabular-nums text-slate-500 whitespace-nowrap">
                        {log.timestamp}
                      </td>
                      <td className="py-2 px-3 font-bold text-slate-800 dark:text-slate-200">
                        {log.targetScopeLabel}
                      </td>
                      <td className="py-2 px-3 text-blue-700 dark:text-blue-400 font-semibold">
                        {log.timeScopeLabel}
                      </td>
                      <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                        {log.summary}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* مودال افزودن / ویرایش کامل آیتم حقوقی */}
      {showItemModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => setShowItemModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-3xl w-full p-4 sm:p-5 space-y-4 max-h-[92vh] overflow-y-auto shadow-2xl"
          >
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-200 dark:border-slate-800 gap-2">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2 truncate">
                <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="truncate">
                  {editingItemId
                    ? `ویرایش آیتم حقوقی: ${itemForm.title}`
                    : 'افزودن آیتم حقوقی جدید'}
                </span>
              </h3>
              <button
                type="button"
                aria-label="بستن"
                onClick={() => setShowItemModal(false)}
                className="w-7 h-7 rounded-full bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitItemForm} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label className="block font-bold mb-1">عنوان آیتم *</label>
                  <input
                    type="text"
                    value={itemForm.title}
                    onChange={(e) => setItemForm({ ...itemForm, title: e.target.value })}
                    placeholder="مثلاً: حق ایاب‌وذهاب، حق غذا، حق مسئولیت، کسر صندوق رفاه..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-semibold"
                    required
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">کد سیستمی *</label>
                  <input
                    type="text"
                    value={itemForm.code}
                    onChange={(e) => setItemForm({ ...itemForm, code: e.target.value })}
                    disabled={Boolean(editingItemId)}
                    dir="ltr"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono disabled:opacity-60"
                    required
                  />
                </div>

                <div>
                  <label className="block font-bold mb-1">دسته‌بندی آیتم</label>
                  <select
                    value={itemForm.category || 'earning'}
                    onChange={(e) =>
                      setItemForm({
                        ...itemForm,
                        category: e.target.value as SalaryItemCategory,
                      })
                    }
                    disabled={Boolean(editingItemId && BUILTIN_CODES.has(itemForm.code))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                  >
                    <option value="earning">مزایا و پرداختی‌ها (افزایش حقوق)</option>
                    <option value="deduction">کسورات (کاهش از خالص پرداختی)</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold mb-1">روش محاسبه</label>
                  <select
                    value={itemForm.calcType}
                    onChange={(e) =>
                      setItemForm({
                        ...itemForm,
                        calcType: e.target.value as SalaryItemCalcType,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                  >
                    <option value="monthly">مبلغ ثابت ماهانه</option>
                    <option value="daily">مبلغ روزانه (× روزهای کارکرد مؤثر)</option>
                    <option value="hourly">مبلغ ساعتی (× ساعات حضور واقعی)</option>
                    <option value="percentage">درصدی از حقوق پایه</option>
                    <option value="percent_of_item">درصدی از یک آیتم دیگر</option>
                    <option value="formula">محاسبه بر اساس فرمول</option>
                    <option value="agreed">مبلغ توافقی</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold mb-1">واحد نمایش</label>
                  <input
                    type="text"
                    value={itemForm.unit || 'تومان'}
                    onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
              </div>

              {/* تفکیک مقدار قانونی از بخشنامه در برابر مقدار دستی/توافقی + هشدار مغایرت قانونی */}
              {legalAmountForModal !== null && (
                <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-extrabold text-amber-900 dark:text-amber-200 flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <span>
                        مقدار قانونی سال {toPersianDigits(currentLaw.year)} از بخشنامه:{' '}
                        <span className="tabular-nums">
                          {formatToman(legalAmountForModal)} تومان
                        </span>
                      </span>
                    </div>
                    <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(itemForm.useCustomAmountOverride)}
                        onChange={(e) =>
                          setItemForm({
                            ...itemForm,
                            useCustomAmountOverride: e.target.checked,
                            defaultAmount:
                              e.target.checked && itemForm.defaultAmount === 0
                                ? legalAmountForModal
                                : itemForm.defaultAmount,
                          })
                        }
                        className="w-4 h-4 accent-amber-600"
                      />
                      <span>جایگزینی با مقدار دستی/توافقی به جای بخشنامه</span>
                    </label>
                  </div>

                  {itemForm.useCustomAmountOverride && (
                    <div className="text-[11px] text-rose-700 dark:text-rose-300 font-bold flex items-start gap-1.5">
                      <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        هشدار مغایرت قانونی: این آیتم جزو اقلام مصوب قانونی است. در صورت وارد کردن مبلغ کمتر از مصوبه شورای عالی کار ({formatToman(legalAmountForModal)} تومان)، مسئولیت مغایرت قانونی بر عهده کارفرما خواهد بود.
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* فیلدهای اختصاصی بر اساس نوع محاسبه */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {(itemForm.calcType === 'monthly' ||
                  itemForm.calcType === 'fixed' ||
                  itemForm.calcType === 'daily' ||
                  itemForm.calcType === 'hourly' ||
                  itemForm.calcType === 'agreed') && (
                  <div>
                    <label className="block font-bold mb-1">
                      مبلغ پیش‌فرض ({itemForm.unit || 'تومان'})
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={itemForm.defaultAmount}
                      onChange={(e) =>
                        setItemForm({
                          ...itemForm,
                          defaultAmount: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold tabular-nums"
                    />
                  </div>
                )}

                {(itemForm.calcType === 'percentage' ||
                  itemForm.calcType === 'percent_of_item') && (
                  <div>
                    <label className="block font-bold mb-1">نرخ درصدی (٪)</label>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      value={itemForm.ratePercent ?? 0}
                      onChange={(e) =>
                        setItemForm({
                          ...itemForm,
                          ratePercent: Number(e.target.value),
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold tabular-nums"
                    />
                  </div>
                )}

                {itemForm.calcType === 'percent_of_item' && (
                  <div>
                    <label className="block font-bold mb-1">آیتم مرجع برای محاسبه درصد</label>
                    <select
                      value={itemForm.referenceItemCode || 'base_salary'}
                      onChange={(e) =>
                        setItemForm({
                          ...itemForm,
                          referenceItemCode: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold"
                    >
                      {salaryItemConfigs
                        .filter((c) => c.code !== itemForm.code)
                        .map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.title} ({c.code})
                          </option>
                        ))}
                    </select>
                  </div>
                )}

                {itemForm.calcType === 'formula' && (
                  <div className="sm:col-span-2 space-y-2">
                    <label className="block font-bold">عبارت فرمول محاسباتی</label>
                    <input
                      type="text"
                      value={itemForm.formulaExpression || ''}
                      onChange={(e) =>
                        setItemForm({
                          ...itemForm,
                          formulaExpression: e.target.value,
                        })
                      }
                      dir="ltr"
                      placeholder="مثلاً: base * 0.15 + days * 50000"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
                    />
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="text-slate-500">متغیرهای مجاز (کلیک برای درج):</span>
                      {[
                        { k: 'base', lbl: 'base (حقوق پایه)' },
                        { k: 'daily', lbl: 'daily (مزد روزانه)' },
                        { k: 'hourly', lbl: 'hourly (مزد ساعتی)' },
                        { k: 'days', lbl: 'days (روزهای مؤثر)' },
                        { k: 'hours', lbl: 'hours (ساعات کار)' },
                        { k: 'seniority', lbl: 'seniority (پایه سنوات)' },
                        { k: 'gross', lbl: 'gross (ناخالص فعلی)' },
                      ].map((v) => (
                        <button
                          key={v.k}
                          type="button"
                          onClick={() =>
                            setItemForm((prev) => ({
                              ...prev,
                              formulaExpression: `${prev.formulaExpression || ''}${
                                prev.formulaExpression ? ' + ' : ''
                              }${v.k}`,
                            }))
                          }
                          className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:border-blue-500 font-mono cursor-pointer"
                        >
                          {v.lbl}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* تیک‌های کنترل مشمولیت و ضرایب */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={itemForm.isInsurable}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, isInsurable: e.target.checked })
                    }
                    className="w-4 h-4 accent-blue-600"
                  />
                  <span>مشمول بیمه تأمین اجتماعی</span>
                </label>
                <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={itemForm.isTaxable}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, isTaxable: e.target.checked })
                    }
                    className="w-4 h-4 accent-blue-600"
                  />
                  <span>مشمول مالیات حقوق</span>
                </label>
                <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={itemForm.applyPartTimeCoefficient}
                    onChange={(e) =>
                      setItemForm({
                        ...itemForm,
                        applyPartTimeCoefficient: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-[#163B6D]"
                  />
                  <span>اعمال ضریب پاره‌وقت</span>
                </label>
                <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={itemForm.applyMonthlyWorkCoefficient}
                    onChange={(e) =>
                      setItemForm({
                        ...itemForm,
                        applyMonthlyWorkCoefficient: e.target.checked,
                        applyWorkCoefficient: e.target.checked,
                      })
                    }
                    className="w-4 h-4 accent-emerald-600"
                  />
                  <span>اعمال ضریب کارکرد ماهانه</span>
                </label>
                <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={itemForm.isEditable}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, isEditable: e.target.checked })
                    }
                    className="w-4 h-4 accent-blue-600"
                  />
                  <span>قابل ویرایش</span>
                </label>
                <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={itemForm.isActive}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, isActive: e.target.checked })
                    }
                    className="w-4 h-4 accent-emerald-600"
                  />
                  <span>فعال در محاسبات</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-bold mb-1">مستند قانونی / منبع</label>
                  <input
                    type="text"
                    value={itemForm.legalReference}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, legalReference: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block font-bold mb-1">توضیحات تکمیلی</label>
                  <input
                    type="text"
                    value={itemForm.description || ''}
                    onChange={(e) =>
                      setItemForm({ ...itemForm, description: e.target.value })
                    }
                    placeholder="توضیحات اختیاری درباره نحوه پرداخت یا کسر..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowItemModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-bold cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white font-bold cursor-pointer"
                >
                  {editingItemId ? 'ذخیره تغییرات آیتم' : 'ایجاد و فعال‌سازی آیتم جدید'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* مودال تعیین مبلغ/نرخ اختصاصی برای کارمند(ان) مشخص */}
      {overrideEditItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setOverrideEditItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-md w-full p-4 sm:p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800 gap-2">
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                تنظیم مبلغ/نرخ اختصاصی — {overrideEditItem.title}
              </h3>
              <button
                type="button"
                aria-label="بستن"
                onClick={() => setOverrideEditItem(null)}
                className="w-7 h-7 rounded-full bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 text-xs text-blue-900 dark:text-blue-200 space-y-1">
              <div>
                <strong>تعداد کارکنان انتخاب‌شده:</strong>{' '}
                {toPersianDigits(selectedEmpIds.length)} نفر
              </div>
              <div>
                <strong>بازه زمانی اعمال:</strong> {getTimeScopeLabel()}
              </div>
            </div>

            <form onSubmit={handleSaveSpecificAmountOverride} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold mb-1">
                  مبلغ اختصاصی ({overrideEditItem.unit || 'تومان'}) — خالی برای پیروی از پیش‌فرض
                </label>
                <input
                  type="number"
                  min={0}
                  value={overrideAmountInput}
                  onChange={(e) => setOverrideAmountInput(e.target.value)}
                  placeholder="مثلاً: 4500000"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold tabular-nums"
                />
              </div>

              {(overrideEditItem.calcType === 'percentage' ||
                overrideEditItem.calcType === 'percent_of_item') && (
                <div>
                  <label className="block font-bold mb-1">نرخ درصدی اختصاصی (٪)</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    value={overrideRateInput}
                    onChange={(e) => setOverrideRateInput(e.target.value)}
                    placeholder="مثلاً: 15"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-bold tabular-nums"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOverrideEditItem(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 font-bold cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white font-bold cursor-pointer"
                >
                  ثبت تنظیم اختصاصی
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* مودال تأیید شفاف پیش از اعمال تغییرات گروهی / عمومی */}
      {pendingConfirm && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPendingConfirm(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-lg w-full p-4 sm:p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    {pendingConfirm.title}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    {pendingConfirm.summary}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="بستن"
                onClick={() => setPendingConfirm(null)}
                className="w-7 h-7 rounded-full bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs space-y-1.5">
              <div>
                <strong>دامنه مخاطب:</strong> {pendingConfirm.targetScopeLabel} (
                {toPersianDigits(pendingConfirm.affectedEmployeeCount)} نفر)
              </div>
              <div>
                <strong>بازه زمانی:</strong> {pendingConfirm.timeScopeLabel}
              </div>
              {pendingConfirm.affectedEmployeeNames.length > 0 && (
                <div className="text-[11px] text-slate-500">
                  <strong>کارکنان مشمول:</strong>{' '}
                  {pendingConfirm.affectedEmployeeNames.slice(0, 6).join('، ')}
                  {pendingConfirm.affectedEmployeeNames.length > 6
                    ? ` و ${toPersianDigits(
                        pendingConfirm.affectedEmployeeNames.length - 6
                      )} نفر دیگر`
                    : ''}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setPendingConfirm(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={() => {
                  const fn = pendingConfirm.onConfirm;
                  setPendingConfirm(null);
                  fn();
                }}
                className="px-5 py-2 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold cursor-pointer"
              >
                تأیید و اعمال تغییر
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
