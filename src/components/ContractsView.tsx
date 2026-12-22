import { ArchiveButton, ArchiveTrigger } from './ArchiveButton';
import React, { useState } from 'react';
import {
  FileSignature,
  Plus,
  Search,
  Edit3,
  Eye,
  Printer,
  Power,
  Trash2,
  CheckCircle2,
  ShieldAlert,
  RefreshCw,
  ArrowRight,
  Users,
  ExternalLink,
  Building2,
  AlertTriangle,
  CalendarDays,
  ChevronDown,
  Clock,
  RotateCcw,
} from 'lucide-react';
import {
  AnnualLaw,
  ContractItemRule,
  ContractPayBasis,
  ContractTemplateMethod,
  ContractType,
  Employee,
  EmploymentContractTemplate,
  FiscalYearRecord,
  SalaryItemConfig,
  ShiftPatternType,
  ShiftRotationType,
  Workshop,
} from '../types/payroll';
import { generateOfficialContractBodyText } from '../utils/db';
import {
  calculateContractPartTimeCoefficient,
  calculateContractWeeklyHours,
  formatPartTimeCoefficientPercent,
  getDefaultRotationForPattern,
  getDefaultWorkingDaysList,
  getShiftPatternLabel,
  getShiftRotationLabel,
  getShiftRotationPercent,
  LEGAL_WEEKLY_HOURS,
  PERSIAN_WEEK_DAYS,
} from '../utils/payrollEngine';
import { formatToman, toPersianDigits } from '../utils/numberToPersianWords';
import { SmartNumberInput } from './SmartNumberInput';

interface ContractsViewProps {
  contracts: EmploymentContractTemplate[];
  employees: Employee[];
  workshops?: Workshop[];
  annualLaws: Record<number, AnnualLaw>;
  fiscalYears?: FiscalYearRecord[];
  selectedYear: number;
  salaryItemConfigs: SalaryItemConfig[];
  onSaveContract: (contract: EmploymentContractTemplate) => void;
  onToggleContractActive: (contractId: string) => void;
  onDeleteContract: (contractId: string) => boolean;
  onOpenEmployeeDossier?: (employeeId: string) => void;
}

export const ContractsView: React.FC<ContractsViewProps> = ({
  contracts,
  employees,
  workshops = [],
  annualLaws,
  fiscalYears = [],
  selectedYear,
  salaryItemConfigs,
  onSaveContract,
  onToggleContractActive,
  onDeleteContract,
  onOpenEmployeeDossier,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [showFormModal, setShowFormModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [previewContract, setPreviewContract] = useState<EmploymentContractTemplate | null>(null);
  const [connectedContract, setConnectedContract] = useState<EmploymentContractTemplate | null>(null);
  const [useCustomItemRules, setUseCustomItemRules] = useState(false);
  const [daysDropdownOpen, setDaysDropdownOpen] = useState(false);
  const [pendingWeeklyRecalc, setPendingWeeklyRecalc] = useState<{
    calculatedWeekly: number;
    reason: string;
  } | null>(null);

  const defaultLaw = annualLaws[selectedYear] || annualLaws[1404];

  const buildEmptyContract = (method: ContractTemplateMethod = 'labor_law'): EmploymentContractTemplate => {
    const codeNum = contracts.length + 1;
    const yearLaw = annualLaws[selectedYear] || defaultLaw;
    const isLawMethod = method === 'labor_law';
    const title = isLawMethod
      ? `الگوی قرارداد مطابق قانون کار`
      : `الگوی قرارداد اختصاصی کارفرما #${toPersianDigits(codeNum)}`;
    const validFrom = '';
    const validTo = '';
    const createdDate = `${selectedYear}/01/01`;
    const defaultDaysList = getDefaultWorkingDaysList(6);
    const defaultDailyHours = 7.3333;
    const defaultWeeklyHours = calculateContractWeeklyHours(defaultDailyHours, defaultDaysList.length);

    return {
      id: `cnt-${Date.now()}`,
      code: `${isLawMethod ? 'CNT-LAW' : 'CNT-CUS'}-${selectedYear}-${String(codeNum).padStart(2, '0')}`,
      title,
      method,
      payBasis: 'monthly',
      contractType: 'full_time',
      referenceYear: selectedYear,
      validFrom,
      validTo,
      isActive: true,
      weeklyWorkHours: defaultWeeklyHours,
      dailyWorkHours: defaultDailyHours,
      workingDaysPerWeek: defaultDaysList.length,
      workingDaysList: defaultDaysList,
      isWeeklyWorkHoursManual: false,
      partTimeCoefficient: Number(calculateContractPartTimeCoefficient(defaultWeeklyHours).toFixed(4)),
      shiftPattern: 'fixed_morning',
      shiftRotationType: 'fixed',
      requiresVerifiedShiftRotation: true,
      hourlyRate: null,
      baseMonthlySalary: isLawMethod ? null : yearLaw.minMonthlyWage,
      seniorityMonthlySalary: isLawMethod ? null : yearLaw.monthlySeveranceBase,
      housingOverride: isLawMethod ? null : yearLaw.housingAllowance,
      groceryOverride: isLawMethod ? null : yearLaw.groceryAllowance,
      marriageOverride: isLawMethod ? null : yearLaw.marriageAllowance,
      itemRules: undefined,
      specialConditions: '',
      contractBodyText: generateOfficialContractBodyText({
        title,
        method,
        year: selectedYear,
        weeklyWorkHours: defaultWeeklyHours,
        dailyWorkHours: defaultDailyHours,
        workingDaysList: defaultDaysList,
        shiftRotationType: 'fixed',
        baseMonthly: yearLaw.minMonthlyWage,
        housing: yearLaw.housingAllowance,
        grocery: yearLaw.groceryAllowance,
        marriage: yearLaw.marriageAllowance,
        seniority: yearLaw.monthlySeveranceBase,
        validFrom,
        validTo,
      }),
      description: '',
      createdAt: createdDate,
      updatedAt: createdDate,
    };
  };

  const [form, setForm] = useState<EmploymentContractTemplate>(() => buildEmptyContract('labor_law'));

  const openCreateModal = (method: ContractTemplateMethod = 'labor_law') => {
    setEditingId(null);
    setUseCustomItemRules(false);
    setDaysDropdownOpen(false);
    setPendingWeeklyRecalc(null);
    setForm(buildEmptyContract(method));
    setShowFormModal(true);
  };

  const openEditModal = (cnt: EmploymentContractTemplate) => {
    const resolvedDaysList =
      cnt.workingDaysList && cnt.workingDaysList.length > 0
        ? [...cnt.workingDaysList]
        : getDefaultWorkingDaysList(cnt.workingDaysPerWeek || 6);
    const resolvedDaily =
      cnt.dailyWorkHours && cnt.dailyWorkHours > 0
        ? cnt.dailyWorkHours
        : Number((cnt.weeklyWorkHours / Math.max(1, resolvedDaysList.length)).toFixed(2));
    const expectedWeekly = calculateContractWeeklyHours(resolvedDaily, resolvedDaysList.length);
    const isManual =
      typeof cnt.isWeeklyWorkHoursManual === 'boolean'
        ? cnt.isWeeklyWorkHoursManual
        : Math.abs(cnt.weeklyWorkHours - expectedWeekly) > 0.25;

    setEditingId(cnt.id);
    setUseCustomItemRules(Boolean(cnt.itemRules && cnt.itemRules.length > 0));
    setDaysDropdownOpen(false);
    setPendingWeeklyRecalc(null);
    setForm({
      ...cnt,
      workingDaysList: resolvedDaysList,
      workingDaysPerWeek: resolvedDaysList.length,
      dailyWorkHours: resolvedDaily,
      isWeeklyWorkHoursManual: isManual,
      partTimeCoefficient: Number(
        calculateContractPartTimeCoefficient(cnt.weeklyWorkHours).toFixed(4)
      ),
      itemRules: cnt.itemRules ? cnt.itemRules.map((r) => ({ ...r })) : undefined,
    });
    setShowFormModal(true);
  };

  const currentWorkingDaysList =
    form.workingDaysList && form.workingDaysList.length > 0
      ? form.workingDaysList
      : getDefaultWorkingDaysList(form.workingDaysPerWeek || 6);

  const currentDailyHours =
    form.dailyWorkHours && form.dailyWorkHours > 0
      ? form.dailyWorkHours
      : Number((form.weeklyWorkHours / Math.max(1, currentWorkingDaysList.length)).toFixed(2));

  const autoCalculatedWeeklyHours = calculateContractWeeklyHours(
    currentDailyHours,
    currentWorkingDaysList.length
  );

  const livePartTimeCoefficient = calculateContractPartTimeCoefficient(form.weeklyWorkHours);
  const livePartTimePercent = formatPartTimeCoefficientPercent(form.weeklyWorkHours);

  const applyScheduleChange = (
    nextDaily: number,
    nextDaysList: string[],
    reason: string
  ) => {
    const safeDaily = Number.isFinite(nextDaily) && nextDaily > 0 ? nextDaily : 0;
    const calculatedWeekly = calculateContractWeeklyHours(safeDaily, nextDaysList.length);

    if (form.isWeeklyWorkHoursManual) {
      setForm((prev) => ({
        ...prev,
        dailyWorkHours: safeDaily,
        workingDaysList: nextDaysList,
        workingDaysPerWeek: nextDaysList.length,
      }));
      if (calculatedWeekly > 0 && Math.abs(calculatedWeekly - form.weeklyWorkHours) > 0.01) {
        setPendingWeeklyRecalc({ calculatedWeekly, reason });
      } else {
        setPendingWeeklyRecalc(null);
      }
      return;
    }

    setPendingWeeklyRecalc(null);
    setForm((prev) => ({
      ...prev,
      dailyWorkHours: safeDaily,
      workingDaysList: nextDaysList,
      workingDaysPerWeek: nextDaysList.length,
      weeklyWorkHours: calculatedWeekly,
      partTimeCoefficient: Number(
        calculateContractPartTimeCoefficient(calculatedWeekly).toFixed(4)
      ),
    }));
  };

  const handleToggleWorkingDay = (dayName: string) => {
    const exists = currentWorkingDaysList.includes(dayName);
    if (exists && currentWorkingDaysList.length <= 1) {
      setNotice({ type: 'error', text: 'حداقل یک روز کاری در هفته باید انتخاب شود.' });
      setTimeout(() => setNotice(null), 3500);
      return;
    }
    const nextList = exists
      ? currentWorkingDaysList.filter((d) => d !== dayName)
      : PERSIAN_WEEK_DAYS.filter((d) => d === dayName || currentWorkingDaysList.includes(d));
    applyScheduleChange(currentDailyHours, nextList, 'تغییر روزهای کاری هفته');
  };

  const handleManualWeeklyHoursChange = (nextWeekly: number) => {
    const safeWeekly = Number.isFinite(nextWeekly) ? nextWeekly : 0;
    const isDifferentFromAuto = Math.abs(safeWeekly - autoCalculatedWeeklyHours) > 0.01;
    setPendingWeeklyRecalc(null);
    setForm((prev) => ({
      ...prev,
      weeklyWorkHours: safeWeekly,
      isWeeklyWorkHoursManual: isDifferentFromAuto,
      partTimeCoefficient: Number(
        calculateContractPartTimeCoefficient(safeWeekly).toFixed(4)
      ),
    }));
  };

  const handleResetWeeklyHoursToAuto = () => {
    setPendingWeeklyRecalc(null);
    setForm((prev) => ({
      ...prev,
      weeklyWorkHours: autoCalculatedWeeklyHours,
      isWeeklyWorkHoursManual: false,
      partTimeCoefficient: Number(
        calculateContractPartTimeCoefficient(autoCalculatedWeeklyHours).toFixed(4)
      ),
    }));
  };

  const handleRegenerateContractText = (nextForm: EmploymentContractTemplate) => {
    const yearLaw = annualLaws[nextForm.referenceYear] || defaultLaw;
    const baseMonthly =
      nextForm.method === 'labor_law'
        ? yearLaw.minMonthlyWage
        : nextForm.baseMonthlySalary ?? yearLaw.minMonthlyWage;
    const housing =
      nextForm.method === 'labor_law'
        ? yearLaw.housingAllowance
        : nextForm.housingOverride ?? yearLaw.housingAllowance;
    const grocery =
      nextForm.method === 'labor_law'
        ? yearLaw.groceryAllowance
        : nextForm.groceryOverride ?? yearLaw.groceryAllowance;
    const marriage =
      nextForm.method === 'labor_law'
        ? yearLaw.marriageAllowance
        : nextForm.marriageOverride ?? yearLaw.marriageAllowance;
    const seniority =
      nextForm.method === 'labor_law'
        ? yearLaw.monthlySeveranceBase
        : nextForm.seniorityMonthlySalary ?? yearLaw.monthlySeveranceBase;

    const generated = generateOfficialContractBodyText({
      title: nextForm.title,
      method: nextForm.method,
      year: nextForm.referenceYear,
      weeklyWorkHours: nextForm.weeklyWorkHours,
      dailyWorkHours: nextForm.dailyWorkHours,
      workingDaysList: nextForm.workingDaysList,
      shiftRotationType: nextForm.shiftRotationType,
      baseMonthly,
      housing,
      grocery,
      marriage,
      seniority,
      validFrom: nextForm.validFrom,
      validTo: nextForm.validTo,
      itemRules: nextForm.itemRules,
      specialConditions: nextForm.specialConditions,
    });
    setForm({ ...nextForm, contractBodyText: generated });
  };

  const handleSwitchMethod = (method: ContractTemplateMethod) => {
    const yearLaw = annualLaws[form.referenceYear] || defaultLaw;
    const updated: EmploymentContractTemplate = {
      ...form,
      method,
      baseMonthlySalary: method === 'labor_law' ? null : form.baseMonthlySalary ?? yearLaw.minMonthlyWage,
      seniorityMonthlySalary:
        method === 'labor_law' ? null : form.seniorityMonthlySalary ?? yearLaw.monthlySeveranceBase,
      housingOverride: method === 'labor_law' ? null : form.housingOverride ?? yearLaw.housingAllowance,
      groceryOverride: method === 'labor_law' ? null : form.groceryOverride ?? yearLaw.groceryAllowance,
      marriageOverride: method === 'labor_law' ? null : form.marriageOverride ?? yearLaw.marriageAllowance,
      itemRules: method === 'labor_law' ? undefined : form.itemRules,
    };
    if (method === 'labor_law') {
      setUseCustomItemRules(false);
    }
    handleRegenerateContractText(updated);
  };

  const handleToggleCustomRules = (checked: boolean) => {
    setUseCustomItemRules(checked);
    if (checked) {
      const initialRules: ContractItemRule[] = salaryItemConfigs.map((cfg) => ({
        code: cfg.code,
        title: cfg.title,
        isActive: cfg.isActive,
        isInsurable: cfg.isInsurable,
        isTaxable: cfg.isTaxable,
        applyPartTimeCoefficient: cfg.applyPartTimeCoefficient,
        applyMonthlyWorkCoefficient: cfg.applyMonthlyWorkCoefficient,
      }));
      setForm((prev) => ({ ...prev, itemRules: initialRules }));
    } else {
      setForm((prev) => ({ ...prev, itemRules: undefined }));
    }
  };

  const handleUpdateCustomRule = (
    code: SalaryItemConfig['code'],
    field: keyof Pick<
      ContractItemRule,
      'isActive' | 'isInsurable' | 'isTaxable' | 'applyPartTimeCoefficient' | 'applyMonthlyWorkCoefficient'
    >
  ) => {
    setForm((prev) => ({
      ...prev,
      itemRules: (prev.itemRules || []).map((r) =>
        r.code === code ? { ...r, [field]: !r[field] } : r
      ),
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || !form.code.trim()) {
      setNotice({ type: 'error', text: 'لطفاً عنوان و کد قرارداد را وارد نمایید.' });
      return;
    }
    if (currentWorkingDaysList.length < 1) {
      setNotice({ type: 'error', text: 'لطفاً حداقل یک روز کاری هفته را انتخاب نمایید.' });
      return;
    }
    if (form.weeklyWorkHours <= 0 || form.weeklyWorkHours > 60) {
      setNotice({ type: 'error', text: 'ساعات کار هفتگی باید بین ۱ تا ۶۰ ساعت باشد.' });
      return;
    }
    const finalWeekly = Number(form.weeklyWorkHours);
    const finalPartTime = Number(calculateContractPartTimeCoefficient(finalWeekly).toFixed(4));
    const payload: EmploymentContractTemplate = {
      ...form,
      payBasis: form.payBasis || (form.contractType === 'hourly' ? 'hourly' : 'monthly'),
      workingDaysList: [...currentWorkingDaysList],
      workingDaysPerWeek: currentWorkingDaysList.length,
      dailyWorkHours:
        form.dailyWorkHours && form.dailyWorkHours > 0
          ? form.dailyWorkHours
          : Number((finalWeekly / Math.max(1, currentWorkingDaysList.length)).toFixed(2)),
      weeklyWorkHours: finalWeekly,
      isWeeklyWorkHoursManual: Boolean(form.isWeeklyWorkHoursManual),
      partTimeCoefficient: finalPartTime,
      shiftPattern: form.shiftPattern || 'fixed_morning',
      requiresVerifiedShiftRotation: form.requiresVerifiedShiftRotation !== false,
      itemRules: useCustomItemRules ? form.itemRules : undefined,
      updatedAt: `${selectedYear}/08/30`,
      isSeedData: false,
    };
    onSaveContract(payload);
    setShowFormModal(false);
    setDaysDropdownOpen(false);
    setPendingWeeklyRecalc(null);
    setNotice({
      type: 'success',
      text: editingId
        ? `قرارداد «${payload.title}» با موفقیت ویرایش شد (فیش‌های قطعی ماه‌های گذشته محفوظ ماندند).`
        : `قرارداد جدید «${payload.title}» ثبت شد و اکنون در فرم تعریف پرسنل قابل انتخاب است.`,
    });
    setTimeout(() => setNotice(null), 5000);
  };

  const handleAttemptDelete = (cnt: EmploymentContractTemplate) => {
    const assignedCount = employees.filter(
      (e) =>
        e.currentContractId === cnt.id ||
        (e.contractHistory || []).some((h) => h.contractId === cnt.id)
    ).length;

    if (assignedCount > 0) {
      setNotice({
        type: 'error',
        text: `حذف قرارداد «${cnt.title}» مجاز نیست؛ زیرا در پرونده یا تاریخچه ${toPersianDigits(assignedCount)} کارمند ثبت شده است. می‌توانید آن را آرشیو کنید.`,
      });
      setTimeout(() => setNotice(null), 6000);
      return;
    }

    if (!window.confirm('حذف دائمی قرارداد «' + cnt.title + '»؟')) return;
    if (!onDeleteContract(cnt.id)) {
      setNotice({ type: 'error', text: 'این قرارداد در فیش قطعی ثبت شده است. از انتقال به آرشیو استفاده کنید.' });
      return;
    }
    setNotice({ type: 'success', text: `قرارداد «${cnt.title}» حذف شد.` });
    setTimeout(() => setNotice(null), 4000);
  };

  const filteredContracts = contracts.filter((c) => {
    if (c.archivedAt) return false;
    const q = searchQuery.trim();
    if (!q) return true;
    return (
      c.title.includes(q) ||
      c.code.toLowerCase().includes(q.toLowerCase()) ||
      c.description.includes(q)
    );
  });

  const activeYearLaw = annualLaws[form.referenceYear] || defaultLaw;

  return (
    <div className="space-y-4">
      {/* کارت عنوان متمایز و ریسپانسیو مدیریت قراردادهای کاری (هماهنگ با کارت عنوان صفحه اصلی) */}
      <div className="bg-gradient-to-l from-[#12335D] to-[#1D4E89] dark:from-[#0F294A] dark:to-[#183C6E] text-white rounded-2xl border border-[#1E4F8A]/40 shadow-sm px-4 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-3 no-print">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 text-sky-200 flex items-center justify-center shrink-0">
            <FileSignature className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-extrabold text-white whitespace-nowrap truncate">
              مدیریت قراردادهای کاری
            </h2>
          </div>
        </div>

        {!showFormModal && !previewContract && !connectedContract && (
          <div className="flex items-center justify-end w-full md:w-auto shrink-0">
            <button
              type="button"
              onClick={() => openCreateModal('labor_law')}
              className="inline-flex items-center justify-center gap-1.5 px-4 h-9 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white border border-emerald-400/30 text-xs font-extrabold shadow-xs transition-colors cursor-pointer whitespace-nowrap w-full md:w-auto"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>تعریف قرارداد جدید</span>
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div
          className={`p-4 rounded-xl border text-xs font-bold flex items-center gap-2.5 no-print ${
            notice.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
              : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
          }`}
        >
          {notice.type === 'error' ? (
            <ShieldAlert className="w-5 h-5 shrink-0" />
          ) : (
            <CheckCircle2 className="w-5 h-5 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* جستجو و جدول مدیریت قراردادها (نمایش در حالت لیست) */}
      {!showFormModal && !previewContract && !connectedContract && (
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 @container/list p-6 space-y-5 no-print">
        <div className="flex items-center gap-2 min-w-0 flex-1 w-full">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجو بر اساس عنوان، کد یا توضیحات قرارداد..."
              className="w-full pr-10 pl-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
          <ArchiveTrigger/>
        </div>

        {/* جدول دسکتاپ قراردادها */}
        <div className="hidden @min-[55rem]/list:block overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                <th className="py-3 px-3 text-right">کد یا عنوان قرارداد</th>
                <th className="py-3 px-3 text-center">روش و نوع قرارداد</th>
                <th className="py-3 px-3 text-center">ساعات هفتگی / ضریب پاره‌وقت</th>
                <th className="py-3 px-3 text-center">وضعیت نوبت‌کاری</th>
                <th className="py-3 px-3 text-center">حق مبنا و پایه مبنا</th>
                <th className="py-3 px-3 text-center">تاریخ و انطباق سالانه</th>
                <th className="py-3 px-3 text-center">پرسنل متصل</th>
                <th className="py-3 px-3 text-center">وضعیت</th>
                <th className="py-3 px-3 text-center">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredContracts.map((cnt) => {
                const yearLaw = annualLaws[cnt.referenceYear] || defaultLaw;
                const effectiveBase =
                  cnt.method === 'labor_law'
                    ? yearLaw.minMonthlyWage
                    : cnt.baseMonthlySalary ?? yearLaw.minMonthlyWage;
                const effectiveSeniority =
                  cnt.method === 'labor_law'
                    ? yearLaw.monthlySeveranceBase
                    : cnt.seniorityMonthlySalary ?? yearLaw.monthlySeveranceBase;
                const ptPercent = formatPartTimeCoefficientPercent(cnt.weeklyWorkHours);
                const linkedCount = employees.filter((e) => e.currentContractId === cnt.id).length;

                return (
                  <tr key={cnt.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-3">
                      <div className="font-bold text-slate-900 dark:text-white">{cnt.title}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        کد: <span className="font-mono font-semibold">{cnt.code}</span>
                        {cnt.itemRules && cnt.itemRules.length > 0 && ' · دارای تنظیمات ضریب اختصاصی'}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center">
                      <div className="font-bold text-slate-800 dark:text-slate-200">
                        {cnt.method === 'labor_law' ? 'مطابق قانون کار' : 'اختصاصی کارفرما'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {cnt.contractType === 'full_time'
                          ? 'تمام‌وقت'
                          : cnt.contractType === 'part_time'
                          ? 'پاره‌وقت'
                          : cnt.contractType === 'hourly'
                          ? 'ساعتی'
                          : 'روزمزد'}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center tabular-nums">
                      <div className="font-bold">{toPersianDigits(cnt.weeklyWorkHours)} ساعت</div>
                      <div className="text-[11px] text-blue-600 dark:text-blue-400 font-semibold">
                        ضریب: {toPersianDigits(ptPercent)}٪
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center text-[11px] font-semibold">
                      {getShiftRotationPercent(cnt.shiftRotationType) > 0
                        ? `${toPersianDigits(getShiftRotationPercent(cnt.shiftRotationType))}٪ نوبت‌کاری`
                        : 'ثابت (۰٪)'}
                    </td>
                    <td className="py-3 px-3 text-center tabular-nums">
                      <div className="font-bold text-slate-900 dark:text-white">
                        حق مبنا: {formatToman(effectiveBase)} تومان
                      </div>
                      <div className="text-[11px] text-slate-500">
                        پایه مبنا: {formatToman(effectiveSeniority)} تومان
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center text-[11px]">
                      <div className="font-bold text-slate-700 dark:text-slate-200">
                        اختصاصی برای هر پرسنل
                      </div>
                      <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-semibold mt-0.5">
                        انطباق خودکار قوانین سال هر ماه
                      </div>
                    </td>
                    <td className="py-3 px-3 text-center font-bold tabular-nums">
                      <button
                        type="button"
                        onClick={() => setConnectedContract(cnt)}
                        title="مشاهده فهرست پرسنل متصل به این قرارداد و ورود به پرونده پرسنلی"
                        className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-900/70 border border-blue-200 dark:border-blue-800/70 text-blue-700 dark:text-blue-300 font-extrabold text-[11px] cursor-pointer transition-colors"
                      >
                        <Users className="w-3.5 h-3.5 shrink-0" />
                        <span>{toPersianDigits(linkedCount)} نفر</span>
                      </button>
                    </td>
                    <td className="py-3 px-3 text-center">
                      {cnt.isActive ? (
                        <span className="text-emerald-700 dark:text-emerald-400 font-bold">فعال</span>
                      ) : (
                        <span className="text-amber-600 font-bold">غیرفعال</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-center">
                      <div className="flex flex-wrap items-center justify-center gap-1 sm:min-w-[135px] sm:max-w-[170px]">
                        <button
                          onClick={() => setPreviewContract(cnt)}
                          title="پیش‌نمایش و چاپ قرارداد"
                          className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/50 cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => openEditModal(cnt)}
                          title="ویرایش قرارداد"
                          className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => onToggleContractActive(cnt.id)}
                          title={cnt.isActive ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
                          className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 cursor-pointer"
                        >
                          <Power className="w-4 h-4" />
                        </button>
                        <ArchiveButton collection="contracts" id={cnt.id} label={cnt.title}/>
                        <button
                          onClick={() => handleAttemptDelete(cnt)}
                          title="حذف قرارداد (فقط در صورت عدم اتصال به پرسنل)"
                          className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredContracts.length === 0 && (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500 font-medium">
                    هیچ قراردادی ثبت نشده یا مطابق جستجو یافت نشد. از دکمه «تعریف قرارداد جدید» در بالا استفاده کنید.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* نمای کارت موبایل قراردادها */}
        <div className="@min-[55rem]/list:hidden space-y-3">
          {filteredContracts.map((cnt) => {
            const yearLaw = annualLaws[cnt.referenceYear] || defaultLaw;
            const effectiveBase =
              cnt.method === 'labor_law'
                ? yearLaw.minMonthlyWage
                : cnt.baseMonthlySalary ?? yearLaw.minMonthlyWage;
            const ptPercent = formatPartTimeCoefficientPercent(cnt.weeklyWorkHours);
            const linkedCount = employees.filter((e) => e.currentContractId === cnt.id).length;
            return (
              <div
                key={cnt.id}
                className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-2.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-extrabold text-slate-900 dark:text-white">{cnt.title}</div>
                    <div className="text-[11px] text-slate-500 font-mono">{cnt.code}</div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                      cnt.isActive
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {cnt.isActive ? 'فعال' : 'غیرفعال'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px] pt-2 border-t border-slate-200 dark:border-slate-700">
                  <div>
                    <span className="text-slate-400">روش:</span>{' '}
                    <strong>{cnt.method === 'labor_law' ? 'قانون کار' : 'سفارشی'}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400">ساعت هفتگی:</span>{' '}
                    <strong>
                      {toPersianDigits(cnt.weeklyWorkHours)} ساعت ({toPersianDigits(ptPercent)}٪)
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-400">حق مبنا:</span>{' '}
                    <strong>{formatToman(effectiveBase)} تومان</strong>
                  </div>
                  <div className="flex items-center justify-end">
                    <button
                      type="button"
                      onClick={() => setConnectedContract(cnt)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 font-extrabold text-[11px] cursor-pointer"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>پرسنل متصل: {toPersianDigits(linkedCount)} نفر</span>
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-1.5 [&>button]:min-h-10 [&>button]:min-w-10 pt-2 border-t border-slate-200 dark:border-slate-700">
                  <button
                    onClick={() => setPreviewContract(cnt)}
                    className="px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>پیش‌نمایش و چاپ</span>
                  </button>
                  <button
                    onClick={() => openEditModal(cnt)}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>ویرایش</span>
                  </button>
                  <button
                    onClick={() => onToggleContractActive(cnt.id)}
                    aria-label={cnt.isActive ? "غیرفعال کردن قرارداد" : "فعال کردن قرارداد"}
                    className="p-1.5 rounded-lg text-amber-600 bg-amber-50 cursor-pointer"
                  >
                    <Power className="w-4 h-4" />
                  </button>
                  <ArchiveButton collection="contracts" id={cnt.id} label={cnt.title}/>
                  <button
                    onClick={() => handleAttemptDelete(cnt)}
                    aria-label="حذف قرارداد"
                    className="p-1.5 rounded-lg text-rose-600 bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      )}

      {/* نمای فهرست پرسنل متصل به قرارداد انتخاب‌شده */}
      {connectedContract && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-4 shadow-sm no-print">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-3 border-b border-slate-200 dark:border-slate-800 gap-3">
            <div className="flex items-start gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  فهرست پرسنل متصل به قرارداد: {connectedContract.title}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  کد قرارداد: <span className="font-mono font-bold">{connectedContract.code}</span> · اطلاعات از پایگاه داده واقعی سامانه استخراج شده است
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setConnectedContract(null)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-xs transition-colors cursor-pointer shrink-0"
            >
              <ArrowRight className="w-4 h-4 shrink-0" />
              <span>بازگشت به لیست قراردادها</span>
            </button>
          </div>

          {(() => {
            const connectedList = employees.filter(
              (e) => e.currentContractId === connectedContract.id
            );
            if (connectedList.length === 0) {
              return (
                <div className="py-10 text-center rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30 text-xs text-slate-500 font-semibold">
                  در حال حاضر هیچ پرسنلی با قرارداد فعال به «{connectedContract.title}» متصل نیست.
                </div>
              );
            }
            return (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                      <th className="py-3 px-3 text-right w-28">کد پرسنلی</th>
                      <th className="py-3 px-3 text-right">نام و نام خانوادگی</th>
                      <th className="py-3 px-3 text-right">کارگاه</th>
                      <th className="py-3 px-3 text-right">سمت شغلی</th>
                      <th className="py-3 px-3 text-center">بازه قرارداد اختصاصی</th>
                      <th className="py-3 px-3 text-center">وضعیت</th>
                      <th className="py-3 px-3 text-center">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {connectedList.map((emp) => {
                      const ws = workshops.find((w) => w.id === emp.workshopId);
                      return (
                        <tr key={emp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-3 px-3">
                            <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200/70 dark:border-blue-800/60 font-extrabold text-blue-700 dark:text-blue-300 tabular-nums">
                              {toPersianDigits(emp.personnelCode)}
                            </span>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-extrabold text-slate-900 dark:text-white">
                              {emp.fullName}
                            </div>
                            <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                              کد ملی: {toPersianDigits(emp.nationalCode)}
                            </div>
                          </td>
                          <td className="py-3 px-3 font-semibold text-slate-800 dark:text-slate-200">
                            <div className="flex items-center gap-1.5">
                              <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                              <span>{ws?.name || 'تعیین نشده'}</span>
                            </div>
                          </td>
                          <td className="py-3 px-3 text-slate-700 dark:text-slate-300 font-semibold">
                            {emp.jobTitle}
                          </td>
                          <td className="py-3 px-3 text-center text-[11px] font-bold tabular-nums text-slate-700 dark:text-slate-200">
                            {emp.contractStartDate
                              ? `${toPersianDigits(emp.contractStartDate)} تا ${toPersianDigits(emp.contractEndDate || '—')}`
                              : '—'}
                          </td>
                          <td className="py-3 px-3 text-center">
                            {emp.isActive ? (
                              <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 font-bold">
                                فعال
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-md bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 font-bold">
                                غیرفعال
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-3 text-center">
                            {onOpenEmployeeDossier && (
                              <button
                                type="button"
                                onClick={() => onOpenEmployeeDossier(emp.id)}
                                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#163B6D] hover:bg-[#1E4F8A] text-white font-bold text-[11px] shadow-xs cursor-pointer transition-colors"
                              >
                                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                <span>ورود به پرونده پرسنلی</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            );
          })()}
        </div>
      )}

      {/* صفحه مستقل داخلی تعریف / ویرایش قرارداد */}
      {showFormModal && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 w-full p-4 sm:p-6 space-y-5 shadow-sm no-print">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-3 border-b border-slate-200 dark:border-slate-800 gap-3">
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              {editingId ? `ویرایش قرارداد: ${form.title}` : 'تعریف قرارداد کاری جدید'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setShowFormModal(false);
                setDaysDropdownOpen(false);
                setPendingWeeklyRecalc(null);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-xs transition-colors cursor-pointer shrink-0"
            >
              <ArrowRight className="w-4 h-4 shrink-0" />
              <span>بازگشت به لیست قراردادها</span>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
              {/* چیدمان ۵ ستونه استاندارد در دسکتاپ و ریسپانسیو در موبایل و تبلت */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
                {/* ردیف اول: کد قرارداد | روش قرارداد | سال مبنای قرارداد | عنوان قرارداد | نوع پرداخت */}
                <div>
                  <label className="block text-xs font-bold mb-1">کد قرارداد *</label>
                  <input
                    type="text"
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                    dir="ltr"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">روش قرارداد</label>
                  <select
                    value={form.method}
                    onChange={(e) =>
                      handleSwitchMethod(e.target.value as ContractTemplateMethod)
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                  >
                    <option value="labor_law">قرارداد مطابق قانون کار سال جاری</option>
                    <option value="custom_employer">قرارداد اختصاصی کارفرما</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">سال مبنای قرارداد</label>
                  <select
                    value={form.referenceYear}
                    onChange={(e) => {
                      const yr = Number(e.target.value);
                      const next = { ...form, referenceYear: yr };
                      handleRegenerateContractText(next);
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                  >
                    {Array.from(
                      new Set([
                        ...Object.keys(annualLaws).map(Number),
                        ...fiscalYears.map((fy) => fy.year),
                      ])
                    )
                      .sort((a, b) => a - b)
                      .map((yr) => (
                        <option key={yr} value={yr}>
                          سال مالی {toPersianDigits(yr)}
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">عنوان قرارداد *</label>
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    placeholder="مثلاً: قرارداد پاره‌وقت صبح یا تمام‌وقت"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">نوع پرداخت</label>
                  <select
                    value={form.payBasis || 'monthly'}
                    onChange={(e) => {
                      const nextBasis = e.target.value as ContractPayBasis;
                      setForm({
                        ...form,
                        payBasis: nextBasis,
                        contractType:
                          nextBasis === 'hourly'
                            ? 'hourly'
                            : form.contractType === 'hourly'
                            ? 'part_time'
                            : form.contractType,
                        hourlyRate:
                          nextBasis === 'hourly' && !form.hourlyRate
                            ? Math.round(activeYearLaw.hourlyWage * 2)
                            : form.hourlyRate,
                      });
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                  >
                    <option value="monthly">قرارداد ماهانه</option>
                    <option value="hourly">قرارداد ساعتی</option>
                  </select>
                </div>

                {/* ردیف دوم: وضعیت قرارداد | شیفت کاری | ساعت کار روزانه قرارداد | روزهای کاری هفته | ساعت کار هفتگی */}
                <div>
                  <label className="block text-xs font-bold mb-1">وضعیت قرارداد</label>
                  <select
                    value={form.contractType}
                    onChange={(e) => {
                      const nextType = e.target.value as ContractType;
                      setForm({
                        ...form,
                        contractType: nextType,
                        payBasis: nextType === 'hourly' ? 'hourly' : 'monthly',
                      });
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                  >
                    <option value="full_time">تمام‌وقت</option>
                    <option value="part_time">پاره‌وقت</option>
                    <option value="hourly">ساعتی</option>
                    <option value="daily">روزمزد</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">شیفت کاری</label>
                  <select
                    value={form.shiftPattern || 'fixed_morning'}
                    onChange={(e) => {
                      const nextPattern = e.target.value as ShiftPatternType;
                      setForm({
                        ...form,
                        shiftPattern: nextPattern,
                        shiftRotationType: getDefaultRotationForPattern(nextPattern),
                      });
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  >
                    <option value="fixed_morning">{getShiftPatternLabel('fixed_morning')}</option>
                    <option value="fixed_evening">{getShiftPatternLabel('fixed_evening')}</option>
                    <option value="fixed_night">{getShiftPatternLabel('fixed_night')}</option>
                    <option value="rotating_morning_evening">{getShiftPatternLabel('rotating_morning_evening')}</option>
                    <option value="rotating_morning_night">{getShiftPatternLabel('rotating_morning_night')}</option>
                    <option value="rotating_three_shifts">{getShiftPatternLabel('rotating_three_shifts')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">ساعت کار روزانه قرارداد</label>
                  <SmartNumberInput
                    min={0.5}
                    max={24}
                    allowDecimal={true}
                    value={currentDailyHours}
                    onChange={(val) =>
                      applyScheduleChange(
                        val,
                        currentWorkingDaysList,
                        'تغییر ساعت کار روزانه'
                      )
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums"
                  />
                </div>

                <div className="relative">
                  <label className="block text-xs font-bold mb-1">روزهای کاری هفته</label>
                  <button
                    type="button"
                    onClick={() => setDaysDropdownOpen((prev) => !prev)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold flex items-center justify-between gap-2 cursor-pointer text-right"
                  >
                    <span className="truncate">
                      {toPersianDigits(currentWorkingDaysList.length)} روز کاری در هفته
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                        daysDropdownOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {daysDropdownOpen && (
                    <div className="absolute z-30 top-full mt-1.5 right-0 left-0 min-w-[220px] p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-lg space-y-2">
                      <div className="flex items-center justify-between pb-1.5 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        <span>انتخاب روزهای کاری:</span>
                        <button
                          type="button"
                          onClick={() => setDaysDropdownOpen(false)}
                          className="text-blue-600 dark:text-sky-400 hover:underline cursor-pointer"
                        >
                          بستن
                        </button>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {PERSIAN_WEEK_DAYS.map((day) => {
                          const checked = currentWorkingDaysList.includes(day);
                          return (
                            <label
                              key={day}
                              className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-[#163B6D]/10 dark:bg-sky-900/40 border-[#163B6D]/40 dark:border-sky-600 text-[#163B6D] dark:text-sky-200'
                                  : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => handleToggleWorkingDay(day)}
                                className="w-3.5 h-3.5 accent-[#163B6D]"
                              />
                              <span>{day}</span>
                            </label>
                          );
                        })}
                      </div>
                      <div className="flex items-center gap-1.5 pt-1.5 border-t border-slate-200 dark:border-slate-800">
                        <button
                          type="button"
                          onClick={() =>
                            applyScheduleChange(
                              currentDailyHours,
                              getDefaultWorkingDaysList(6),
                              'انتخاب پیش‌فرض ۶ روزه'
                            )
                          }
                          className="flex-1 py-1 px-2 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-[10px] font-bold cursor-pointer"
                        >
                          شنبه تا پنجشنبه (۶ روز)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            applyScheduleChange(
                              currentDailyHours,
                              getDefaultWorkingDaysList(5),
                              'انتخاب پیش‌فرض ۵ روزه'
                            )
                          }
                          className="flex-1 py-1 px-2 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 text-[10px] font-bold cursor-pointer"
                        >
                          شنبه تا چهارشنبه (۵ روز)
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="text-xs font-bold">ساعت کار هفتگی</label>
                    {form.isWeeklyWorkHoursManual ? (
                      <button
                        type="button"
                        onClick={handleResetWeeklyHoursToAuto}
                        title="بازگردانی به محاسبه خودکار (ساعت روزانه × روزهای کاری)"
                        className="inline-flex items-center gap-0.5 text-[10px] font-extrabold text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>دستی (بازنشانی)</span>
                      </button>
                    ) : (
                      <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                        محاسبه خودکار
                      </span>
                    )}
                  </div>
                  <SmartNumberInput
                    min={1}
                    max={60}
                    allowDecimal={true}
                    value={form.weeklyWorkHours}
                    onChange={(val) => handleManualWeeklyHoursChange(val)}
                    className={`w-full px-3 py-2 rounded-lg border text-xs font-bold tabular-nums ${
                      form.isWeeklyWorkHoursManual
                        ? 'border-amber-400 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-950/20'
                        : 'border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800'
                    }`}
                  />
                </div>
              </div>

              {/* نوار انتخاب سریع روزهای کاری هفته و نمایش زنده فرمول ساعت هفتگی و ضریب پاره‌وقت */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-extrabold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                      <CalendarDays className="w-3.5 h-3.5 text-[#163B6D] dark:text-sky-400 shrink-0" />
                      <span>
                        روزهای کاری انتخاب‌شده ({toPersianDigits(currentWorkingDaysList.length)} روز از ۷ روز هفته):
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {PERSIAN_WEEK_DAYS.map((day) => {
                        const active = currentWorkingDaysList.includes(day);
                        return (
                          <button
                            key={day}
                            type="button"
                            onClick={() => handleToggleWorkingDay(day)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                              active
                                ? 'bg-[#163B6D] text-white border-[#163B6D] shadow-xs'
                                : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-300 dark:border-slate-700 hover:border-slate-400'
                            }`}
                          >
                            {day}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 text-xs tabular-nums">
                    <div className="px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                      <span className="text-[10px] text-slate-500 block">محاسبه ساعت هفتگی</span>
                      <strong className="text-slate-900 dark:text-white font-extrabold">
                        {toPersianDigits(Number(currentDailyHours.toFixed(2)))} ×{' '}
                        {toPersianDigits(currentWorkingDaysList.length)} ={' '}
                        {toPersianDigits(form.weeklyWorkHours)} ساعت
                      </strong>
                    </div>

                    <div className="px-3 py-2 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800">
                      <span className="text-[10px] text-blue-700 dark:text-sky-300 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        <span>ضریب پاره‌وقت (مبنای {toPersianDigits(LEGAL_WEEKLY_HOURS)} ساعت)</span>
                      </span>
                      <strong className="text-[#163B6D] dark:text-sky-200 font-extrabold">
                        {toPersianDigits(livePartTimePercent)}٪ (
                        {toPersianDigits(livePartTimeCoefficient.toFixed(4))})
                      </strong>
                    </div>
                  </div>
                </div>

                {pendingWeeklyRecalc && (
                  <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-xs">
                    <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200 font-bold">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                      <span>
                        ساعت کار هفتگی قبلاً به‌صورت دستی روی{' '}
                        <strong>{toPersianDigits(form.weeklyWorkHours)} ساعت</strong> تنظیم شده است. با{' '}
                        {pendingWeeklyRecalc.reason}، مقدار محاسبه‌شده جدید{' '}
                        <strong>{toPersianDigits(pendingWeeklyRecalc.calculatedWeekly)} ساعت</strong> است.
                        آیا مقدار دستی با مقدار جدید جایگزین شود؟
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setForm((prev) => ({
                            ...prev,
                            weeklyWorkHours: pendingWeeklyRecalc.calculatedWeekly,
                            isWeeklyWorkHoursManual: false,
                            partTimeCoefficient: Number(
                              calculateContractPartTimeCoefficient(
                                pendingWeeklyRecalc.calculatedWeekly
                              ).toFixed(4)
                            ),
                          }));
                          setPendingWeeklyRecalc(null);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer whitespace-nowrap"
                      >
                        جایگزینی با {toPersianDigits(pendingWeeklyRecalc.calculatedWeekly)} ساعت
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingWeeklyRecalc(null)}
                        className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200 text-[11px] font-bold cursor-pointer whitespace-nowrap"
                      >
                        حفظ مقدار دستی
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* ردیف سوم به بعد: نوبت‌کاری | راهنمای تفکیک تاریخ پرسنلی و چندساله | الزام احراز گردش واقعی شیفت (+ نرخ ساعتی) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                <div>
                  <label className="block text-xs font-bold mb-1">نوبت‌کاری (موضوع ماده ۵۶ قانون کار)</label>
                  <select
                    value={form.shiftRotationType}
                    onChange={(e) =>
                      setForm({ ...form, shiftRotationType: e.target.value as ShiftRotationType })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  >
                    <option value="fixed">شیفت ثابت بدون گردش (۰٪)</option>
                    <option value="morning_evening">گردش صبح و عصر (۱۰٪)</option>
                    <option value="three_shifts">گردش صبح، عصر و شب (۱۵٪)</option>
                    <option value="night_combo">گردش صبح و شب یا عصر و شب (۲۲.۵٪)</option>
                  </select>
                </div>

                <div className="sm:col-span-2 flex items-center gap-2.5 p-2.5 rounded-lg bg-sky-50/80 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800/70 text-[11px] text-sky-900 dark:text-sky-200 leading-relaxed">
                  <CalendarDays className="w-4 h-4 text-[#163B6D] dark:text-sky-300 shrink-0" />
                  <span>
                    <strong>تاریخ شروع و پایان قرارداد</strong> به‌صورت اختصاصی برای هر پرسنل در منوی «پرسنل ← قراردادهای پرسنل» ثبت می‌شود؛ این الگو برای چند پرسنل با بازه‌های متفاوت و قراردادهای چندساله (با تطبیق خودکار قوانین سال هر ماه) قابل استفاده است.
                  </span>
                </div>

                <div className="flex items-end">
                  <label className="flex items-center gap-2 p-2.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-[11px] font-bold text-amber-900 dark:text-amber-200 cursor-pointer w-full">
                    <input
                      type="checkbox"
                      checked={form.requiresVerifiedShiftRotation !== false}
                      onChange={(e) =>
                        setForm({ ...form, requiresVerifiedShiftRotation: e.target.checked })
                      }
                      className="w-4 h-4 accent-amber-600 shrink-0"
                    />
                    <span>الزام احراز گردش واقعی شیفت در کارکرد ماهانه</span>
                  </label>
                </div>

                {(form.payBasis === 'hourly' || form.contractType === 'hourly') && (
                  <div>
                    <label className="block text-xs font-bold mb-1 text-blue-700 dark:text-sky-300">
                      نرخ ساعتی قرارداد (تومان) *
                    </label>
                    <SmartNumberInput
                      min={0}
                      allowDecimal={false}
                      value={form.hourlyRate ?? 0}
                      onChange={(val) => setForm({ ...form, hourlyRate: Math.round(val) })}
                      className="w-full px-3 py-2 rounded-lg border border-blue-300 dark:border-blue-700 bg-blue-50/40 dark:bg-slate-800 text-xs font-bold tabular-nums"
                    />
                  </div>
                )}
              </div>

              {/* مبالغ قرارداد: خواندن خودکار در روش قانون کار یا ورودی دستی در روش اختصاصی */}
              {form.method === 'labor_law' ? (
                <div className="p-4 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 space-y-2">
                  <div className="text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
                    مقادیر خودکار خوانده‌شده از تنظیمات قانونی سال {toPersianDigits(form.referenceYear)} (بخشنامه {activeYearLaw.circularNumber}):
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs tabular-nums">
                    <div>
                      <span className="text-slate-500 block">حقوق پایه:</span>
                      <strong>{formatToman(activeYearLaw.minMonthlyWage)}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">بن کارگری:</span>
                      <strong>{formatToman(activeYearLaw.groceryAllowance)}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">حق مسکن:</span>
                      <strong>{formatToman(activeYearLaw.housingAllowance)}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">حق تأهل:</span>
                      <strong>{formatToman(activeYearLaw.marriageAllowance)}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">پایه سنوات:</span>
                      <strong>{formatToman(activeYearLaw.monthlySeveranceBase)}</strong>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 space-y-4">
                  <div className="text-xs font-extrabold text-blue-950 dark:text-blue-200">
                    مبالغ مبنای ماهانه قرارداد اختصاصی کارفرما (تومان):
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold mb-1">حقوق پایه ماهانه</label>
                      <SmartNumberInput
                        min={0}
                        allowDecimal={false}
                        value={form.baseMonthlySalary ?? 0}
                        onChange={(val) =>
                          setForm({ ...form, baseMonthlySalary: Math.round(val) })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold mb-1">پایه سنوات ماهانه</label>
                      <SmartNumberInput
                        min={0}
                        allowDecimal={false}
                        value={form.seniorityMonthlySalary ?? 0}
                        onChange={(val) =>
                          setForm({ ...form, seniorityMonthlySalary: Math.round(val) })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold mb-1">بن کارگری</label>
                      <SmartNumberInput
                        min={0}
                        allowDecimal={false}
                        value={form.groceryOverride ?? 0}
                        onChange={(val) =>
                          setForm({ ...form, groceryOverride: Math.round(val) })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold mb-1">حق مسکن</label>
                      <SmartNumberInput
                        min={0}
                        allowDecimal={false}
                        value={form.housingOverride ?? 0}
                        onChange={(val) =>
                          setForm({ ...form, housingOverride: Math.round(val) })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold mb-1">حق تأهل</label>
                      <SmartNumberInput
                        min={0}
                        allowDecimal={false}
                        value={form.marriageOverride ?? 0}
                        onChange={(val) =>
                          setForm({ ...form, marriageOverride: Math.round(val) })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold tabular-nums"
                      />
                    </div>
                  </div>

                  {/* تنظیمات اختصاصی ضرایب، بیمه و مالیات در سطح قرارداد */}
                  <div className="pt-2 border-t border-blue-200 dark:border-blue-800 space-y-2">
                    <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={useCustomItemRules}
                        onChange={(e) => handleToggleCustomRules(e.target.checked)}
                        className="w-4 h-4 accent-blue-600"
                      />
                      <span>
                        تعیین قوانین اختصاصی بیمه، مالیات و ضرایب پاره‌وقت/کارکرد ماهانه برای این قرارداد (در غیر این صورت از تنظیمات منوی «حقوق و مزایا» پیروی می‌کند)
                      </span>
                    </label>

                    {useCustomItemRules && form.itemRules && (
                      <div className="overflow-x-auto bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-2">
                        <table className="w-full text-[11px] border-collapse">
                          <thead>
                            <tr className="bg-slate-100 dark:bg-slate-800">
                              <th className="py-2 px-2 text-right">آیتم</th>
                              <th className="py-2 px-2 text-center">فعال</th>
                              <th className="py-2 px-2 text-center">ضریب پاره‌وقت</th>
                              <th className="py-2 px-2 text-center">ضریب کارکرد ماهانه</th>
                              <th className="py-2 px-2 text-center">بیمه</th>
                              <th className="py-2 px-2 text-center">مالیات</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                            {form.itemRules.map((rule) => (
                              <tr key={rule.code}>
                                <td className="py-1.5 px-2 font-bold">{rule.title}</td>
                                <td className="py-1.5 px-2 text-center">
                                  <input
                                    type="checkbox"
                                    checked={rule.isActive}
                                    onChange={() => handleUpdateCustomRule(rule.code, 'isActive')}
                                  />
                                </td>
                                <td className="py-1.5 px-2 text-center">
                                  <input
                                    type="checkbox"
                                    checked={rule.applyPartTimeCoefficient}
                                    onChange={() =>
                                      handleUpdateCustomRule(rule.code, 'applyPartTimeCoefficient')
                                    }
                                  />
                                </td>
                                <td className="py-1.5 px-2 text-center">
                                  <input
                                    type="checkbox"
                                    checked={rule.applyMonthlyWorkCoefficient}
                                    onChange={() =>
                                      handleUpdateCustomRule(
                                        rule.code,
                                        'applyMonthlyWorkCoefficient'
                                      )
                                    }
                                  />
                                </td>
                                <td className="py-1.5 px-2 text-center">
                                  <input
                                    type="checkbox"
                                    checked={rule.isInsurable}
                                    onChange={() =>
                                      handleUpdateCustomRule(rule.code, 'isInsurable')
                                    }
                                  />
                                </td>
                                <td className="py-1.5 px-2 text-center">
                                  <input
                                    type="checkbox"
                                    checked={rule.isTaxable}
                                    onChange={() => handleUpdateCustomRule(rule.code, 'isTaxable')}
                                  />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold mb-1">شرایط اختصاصی و توضیحات قرارداد</label>
                <input
                  type="text"
                  value={form.specialConditions}
                  onChange={(e) => setForm({ ...form, specialConditions: e.target.value })}
                  placeholder="مثلاً: شیفت چرخشی یک‌روزدرمیان، محرمانگی، پاداش بهره‌وری..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold">متن رسمی قرارداد (قابل ویرایش و چاپ A4)</label>
                  <button
                    type="button"
                    onClick={() => handleRegenerateContractText(form)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>تولید مجدد متن استاندارد از مقادیر بالا</span>
                  </button>
                </div>
                <textarea
                  rows={8}
                  value={form.contractBodyText}
                  onChange={(e) => setForm({ ...form, contractBodyText: e.target.value })}
                  className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs leading-relaxed"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>بازگشت به لیست قراردادها</span>
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold cursor-pointer"
                >
                  ذخیره قرارداد
                </button>
              </div>
            </form>
        </div>
      )}

      {/* صفحه مستقل داخلی پیش‌نمایش و چاپ رسمی قرارداد (A4 / PDF) */}
      {previewContract && (
        <div className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 rounded-2xl border border-slate-200 dark:border-slate-800 w-full p-5 sm:p-6 space-y-5 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800 no-print">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-[#102C54] dark:text-white">
                پیش‌نمایش رسمی و چاپ قرارداد — {previewContract.code}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                صفحه مستقل مشاهده و چاپ نسخه کامل قرارداد کاری (A4 / PDF)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 h-9 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-4 h-4" />
                <span>چاپ / PDF</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewContract(null)}
                className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <ArrowRight className="w-4 h-4 shrink-0" />
                <span>بازگشت به لیست قراردادها</span>
              </button>
            </div>
          </div>

          <div id="printable-payslip-area" className="space-y-4 bg-white text-slate-900 p-4 sm:p-6 rounded-xl border border-slate-200">
            <div className="text-center border-b-2 border-[#133863] pb-3">
              <div className="text-lg font-extrabold text-[#102C54]">{previewContract.title}</div>
              <div className="text-xs text-slate-600 mt-1">
                کد قرارداد: {previewContract.code} · بازه زمانی:{' '}
                {previewContract.validFrom && previewContract.validTo
                  ? `${toPersianDigits(previewContract.validFrom)} الی ${toPersianDigits(previewContract.validTo)}`
                  : 'اختصاصی برای هر پرسنل در پرونده پرسنلی'}{' '}
                · ساعات کار هفتگی: {toPersianDigits(previewContract.weeklyWorkHours)} ساعت
              </div>
            </div>

            <pre className="whitespace-pre-wrap font-sans text-xs leading-7 text-slate-800 bg-slate-50 p-5 rounded-xl border border-slate-200">
              {previewContract.contractBodyText}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
};
