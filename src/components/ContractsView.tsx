import React, { useState } from 'react';
import {
  FileSignature,
  FileCheck2,
  Plus,
  Search,
  Edit3,
  Eye,
  Printer,
  Power,
  Trash2,
  CheckCircle2,
  ShieldAlert,
  Briefcase,
  X,
  RefreshCw,
  ArrowRight,
  Users,
  ExternalLink,
  Building2,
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
  getDefaultRotationForPattern,
  getShiftPatternLabel,
  getShiftRotationLabel,
  getShiftRotationPercent,
  LEGAL_WEEKLY_HOURS,
} from '../utils/payrollEngine';
import { formatToman, toPersianDigits } from '../utils/numberToPersianWords';
import { PersianDatePicker } from './PersianDatePicker';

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
  onDeleteContract: (contractId: string) => void;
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

  const defaultLaw = annualLaws[selectedYear] || annualLaws[1404];

  const buildEmptyContract = (method: ContractTemplateMethod): EmploymentContractTemplate => {
    const codeNum = contracts.length + 1;
    const yearLaw = annualLaws[selectedYear] || defaultLaw;
    const isLawMethod = method === 'labor_law';
    const title = isLawMethod
      ? `قرارداد کار مطابق قانون کار سال ${toPersianDigits(selectedYear)}`
      : `قرارداد اختصاصی کارفرما #${toPersianDigits(codeNum)}`;
    const validFrom = `${selectedYear}/01/01`;
    const validTo = `${selectedYear}/12/29`;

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
      weeklyWorkHours: 44,
      dailyWorkHours: 7.3333,
      workingDaysPerWeek: 6,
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
        weeklyWorkHours: 44,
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
      createdAt: validFrom,
      updatedAt: validFrom,
    };
  };

  const [form, setForm] = useState<EmploymentContractTemplate>(() => buildEmptyContract('labor_law'));

  const openCreateModal = (method: ContractTemplateMethod) => {
    setEditingId(null);
    setUseCustomItemRules(false);
    setForm(buildEmptyContract(method));
    setShowFormModal(true);
  };

  const openEditModal = (cnt: EmploymentContractTemplate) => {
    setEditingId(cnt.id);
    setUseCustomItemRules(Boolean(cnt.itemRules && cnt.itemRules.length > 0));
    setForm({ ...cnt, itemRules: cnt.itemRules ? cnt.itemRules.map((r) => ({ ...r })) : undefined });
    setShowFormModal(true);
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
      shiftRotationType: nextForm.shiftRotationType,
      baseMonthly,
      housing,
      grocery,
      marriage,
      seniority,
      validFrom: nextForm.validFrom,
      validTo: nextForm.validTo,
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
    if (form.weeklyWorkHours <= 0 || form.weeklyWorkHours > 60) {
      setNotice({ type: 'error', text: 'ساعات کار هفتگی باید بین ۱ تا ۶۰ ساعت باشد.' });
      return;
    }
    const payload: EmploymentContractTemplate = {
      ...form,
      payBasis: form.payBasis || (form.contractType === 'hourly' ? 'hourly' : 'monthly'),
      workingDaysPerWeek: form.workingDaysPerWeek || 6,
      dailyWorkHours:
        form.dailyWorkHours && form.dailyWorkHours > 0
          ? form.dailyWorkHours
          : Number((form.weeklyWorkHours / (form.workingDaysPerWeek || 6)).toFixed(2)),
      shiftPattern: form.shiftPattern || 'fixed_morning',
      requiresVerifiedShiftRotation: form.requiresVerifiedShiftRotation !== false,
      itemRules: useCustomItemRules ? form.itemRules : undefined,
      updatedAt: `${selectedYear}/08/30`,
      isSeedData: false,
    };
    onSaveContract(payload);
    setShowFormModal(false);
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
        text: `حذف قرارداد «${cnt.title}» مجاز نیست؛ زیرا در پرونده یا تاریخچه ${toPersianDigits(assignedCount)} کارمند ثبت شده است. می‌توانید آن را غیرفعال کنید.`,
      });
      setTimeout(() => setNotice(null), 6000);
      return;
    }

    onDeleteContract(cnt.id);
    setNotice({ type: 'success', text: `قرارداد «${cnt.title}» حذف شد.` });
    setTimeout(() => setNotice(null), 4000);
  };

  const filteredContracts = contracts.filter((c) => {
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
            <p className="hidden md:block text-xs text-sky-100/85 mt-0.5">
              انواع قراردادهای تمام‌وقت، پاره‌وقت و نوبت‌کاری را یک‌بار تعریف کنید و هنگام تعریف یا ویرایش پرسنل به آن‌ها اختصاص دهید.
            </p>
          </div>
        </div>

        {!showFormModal && !previewContract && !connectedContract ? (
          <div className="grid grid-cols-2 gap-2 w-full md:w-auto md:flex md:items-center md:gap-2.5 shrink-0">
            <button
              onClick={() => openCreateModal('labor_law')}
              className="inline-flex items-center justify-center gap-1.5 px-2 sm:px-3.5 h-9 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white border border-emerald-400/30 text-[11px] sm:text-xs font-bold shadow-xs transition-colors cursor-pointer whitespace-nowrap min-w-0"
            >
              <FileCheck2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="truncate">قرارداد مطابق قانون کار</span>
            </button>
            <button
              onClick={() => openCreateModal('custom_employer')}
              className="inline-flex items-center justify-center gap-1.5 px-2 sm:px-3.5 h-9 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 text-[11px] sm:text-xs font-bold shadow-xs transition-colors cursor-pointer whitespace-nowrap min-w-0"
            >
              <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
              <span className="truncate">قرارداد اختصاصی کارفرما</span>
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-end w-full md:w-auto shrink-0">
            <button
              type="button"
              onClick={() => {
                setShowFormModal(false);
                setPreviewContract(null);
                setConnectedContract(null);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 h-9 rounded-xl bg-rose-600 hover:bg-rose-700 text-white border border-rose-500 text-xs font-extrabold shadow-sm transition-colors cursor-pointer whitespace-nowrap w-full md:w-auto"
            >
              <ArrowRight className="w-4 h-4 shrink-0" />
              <span>بازگشت به لیست قراردادها</span>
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
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-5 no-print">
        <div className="relative w-full max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="جستجو بر اساس عنوان، کد یا توضیحات قرارداد..."
            className="w-full pr-10 pl-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        {/* جدول دسکتاپ قراردادها */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                <th className="py-3 px-3 text-right">کد یا عنوان قرارداد</th>
                <th className="py-3 px-3 text-center">روش و نوع قرارداد</th>
                <th className="py-3 px-3 text-center">ساعات هفتگی / ضریب پاره‌وقت</th>
                <th className="py-3 px-3 text-center">وضعیت نوبت‌کاری</th>
                <th className="py-3 px-3 text-center">حق مبنا و پایه مبنا</th>
                <th className="py-3 px-3 text-center">اعتبار قرارداد</th>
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
                const ptPercent =
                  cnt.weeklyWorkHours >= LEGAL_WEEKLY_HOURS
                    ? 100
                    : Number(((cnt.weeklyWorkHours / LEGAL_WEEKLY_HOURS) * 100).toFixed(2));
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
                    <td className="py-3 px-3 text-center tabular-nums text-[11px]">
                      <div>{toPersianDigits(cnt.validFrom)}</div>
                      <div className="text-slate-500">تا {toPersianDigits(cnt.validTo)}</div>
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
                      <div className="flex items-center justify-center gap-1">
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
                    هیچ قراردادی ثبت نشده یا مطابق جستجو یافت نشد. از دکمه‌های بالا قرارداد جدید تعریف کنید.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* نمای کارت موبایل قراردادها */}
        <div className="md:hidden space-y-3">
          {filteredContracts.map((cnt) => {
            const yearLaw = annualLaws[cnt.referenceYear] || defaultLaw;
            const effectiveBase =
              cnt.method === 'labor_law'
                ? yearLaw.minMonthlyWage
                : cnt.baseMonthlySalary ?? yearLaw.minMonthlyWage;
            const ptPercent =
              cnt.weeklyWorkHours >= LEGAL_WEEKLY_HOURS
                ? 100
                : Number(((cnt.weeklyWorkHours / LEGAL_WEEKLY_HOURS) * 100).toFixed(2));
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
                <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-slate-200 dark:border-slate-700">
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
                    className="p-1.5 rounded-lg text-amber-600 bg-amber-50 cursor-pointer"
                  >
                    <Power className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleAttemptDelete(cnt)}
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
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                {editingId ? `ویرایش قرارداد: ${form.title}` : 'تعریف قرارداد کاری جدید'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                صفحه مستقل مدیریت و ویرایش مفاد قرارداد کاری بدون محدودیت پاپ‌آپ
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowFormModal(false)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-xs transition-colors cursor-pointer shrink-0"
            >
              <ArrowRight className="w-4 h-4 shrink-0" />
              <span>بازگشت به لیست قراردادها</span>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
              {/* چیدمان ۴ ستونه استاندارد در دسکتاپ و ریسپانسیو در موبایل/تبلت */}
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3.5">
                {/* ردیف اول: کد قرارداد (۱ ستون) | سال مبنای قوانین (۱ ستون) | عنوان قرارداد (۲ ستون) */}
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
                  <label className="block text-xs font-bold mb-1">سال مبنای قوانین</label>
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

                <div className="sm:col-span-2 md:col-span-2">
                  <label className="block text-xs font-bold mb-1">عنوان قرارداد *</label>
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    required
                  />
                </div>

                {/* ردیف دوم: روش قرارداد (۱ ستون) | نوع پرداخت (۱ ستون) | وضعیت قرارداد (۱ ستون) | شیفت کاری (۱ ستون) */}
                <div>
                  <label className="block text-xs font-bold mb-1">روش قرارداد</label>
                  <select
                    value={form.method}
                    onChange={(e) =>
                      handleSwitchMethod(e.target.value as ContractTemplateMethod)
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                  >
                    <option value="labor_law">قرارداد مطابق قانون کار</option>
                    <option value="custom_employer">قرارداد اختصاصی کارفرما</option>
                  </select>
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

                <div>
                  <label className="block text-xs font-bold mb-1">وضعیت قرارداد</label>
                  <select
                    value={form.contractType}
                    onChange={(e) => {
                      const nextType = e.target.value as ContractType;
                      const nextWeekly =
                        nextType === 'part_time' && form.weeklyWorkHours === 44
                          ? 36
                          : nextType === 'full_time'
                          ? 44
                          : form.weeklyWorkHours;
                      const days = form.workingDaysPerWeek || 6;
                      setForm({
                        ...form,
                        contractType: nextType,
                        payBasis: nextType === 'hourly' ? 'hourly' : 'monthly',
                        weeklyWorkHours: nextWeekly,
                        dailyWorkHours:
                          nextWeekly === 44 && days === 6
                            ? 7.3333
                            : Number((nextWeekly / days).toFixed(2)),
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

                {/* ردیف سوم: ساعت کار هفتگی (۱ ستون) | ساعت کار روزانه قرارداد (۱ ستون) | روزهای کاری هفته (۱ ستون) | نوبت کاری (ماده ۵۶) (۱ ستون) */}
                <div>
                  <label className="block text-xs font-bold mb-1">ساعت کار هفتگی</label>
                  <input
                    type="number"
                    min={1}
                    max={60}
                    step="0.5"
                    value={form.weeklyWorkHours}
                    onChange={(e) => {
                      const w = Number(e.target.value);
                      const days = form.workingDaysPerWeek || 6;
                      setForm({
                        ...form,
                        weeklyWorkHours: w,
                        dailyWorkHours:
                          w === 44 && days === 6 ? 7.3333 : Number((w / days).toFixed(2)),
                      });
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">ساعت کار روزانه قرارداد</label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    step="0.25"
                    value={
                      form.dailyWorkHours ??
                      Number((form.weeklyWorkHours / (form.workingDaysPerWeek || 6)).toFixed(2))
                    }
                    onChange={(e) =>
                      setForm({ ...form, dailyWorkHours: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">روزهای کاری هفته</label>
                  <select
                    value={form.workingDaysPerWeek ?? 6}
                    onChange={(e) => {
                      const days = Number(e.target.value);
                      setForm({
                        ...form,
                        workingDaysPerWeek: days,
                        dailyWorkHours:
                          form.weeklyWorkHours === 44 && days === 6
                            ? 7.3333
                            : Number((form.weeklyWorkHours / days).toFixed(2)),
                      });
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                  >
                    <option value={6}>۶ روز کاری در هفته (شنبه تا پنجشنبه)</option>
                    <option value={5}>۵ روز کاری در هفته (شنبه تا چهارشنبه)</option>
                    <option value={4}>۴ روز کاری در هفته</option>
                    <option value={3}>۳ روز کاری در هفته</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">نوبت کاری (ماده ۵۶)</label>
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

                {/* ردیف چهارم: تاریخ شروع (۱ ستون) | تاریخ پایان (۱ ستون) | الزام احراز گردش واقعی شیفت در کارکرد ماهانه (۲ ستون) */}
                <div>
                  <label className="block text-xs font-bold mb-1">تاریخ شروع</label>
                  <PersianDatePicker
                    value={form.validFrom}
                    onChange={(val) => setForm({ ...form, validFrom: val })}
                    ariaLabel="تاریخ شروع قرارداد"
                    inputClassName="py-2 bg-slate-50 dark:bg-slate-800"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">تاریخ پایان</label>
                  <PersianDatePicker
                    value={form.validTo}
                    onChange={(val) => setForm({ ...form, validTo: val })}
                    ariaLabel="تاریخ پایان قرارداد"
                    inputClassName="py-2 bg-slate-50 dark:bg-slate-800"
                    required
                  />
                </div>

                <div className="sm:col-span-2 md:col-span-2 flex items-end">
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
                  <div className="sm:col-span-2 md:col-span-2">
                    <label className="block text-xs font-bold mb-1 text-blue-700 dark:text-sky-300">
                      نرخ ساعتی قرارداد (تومان) *
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={form.hourlyRate ?? 0}
                      onChange={(e) => setForm({ ...form, hourlyRate: Number(e.target.value) })}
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
                      <input
                        type="number"
                        value={form.baseMonthlySalary ?? 0}
                        onChange={(e) =>
                          setForm({ ...form, baseMonthlySalary: Number(e.target.value) })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold mb-1">پایه سنوات ماهانه</label>
                      <input
                        type="number"
                        value={form.seniorityMonthlySalary ?? 0}
                        onChange={(e) =>
                          setForm({ ...form, seniorityMonthlySalary: Number(e.target.value) })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold mb-1">بن کارگری</label>
                      <input
                        type="number"
                        value={form.groceryOverride ?? 0}
                        onChange={(e) =>
                          setForm({ ...form, groceryOverride: Number(e.target.value) })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold mb-1">حق مسکن</label>
                      <input
                        type="number"
                        value={form.housingOverride ?? 0}
                        onChange={(e) =>
                          setForm({ ...form, housingOverride: Number(e.target.value) })
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold mb-1">حق تأهل</label>
                      <input
                        type="number"
                        value={form.marriageOverride ?? 0}
                        onChange={(e) =>
                          setForm({ ...form, marriageOverride: Number(e.target.value) })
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
                کد قرارداد: {previewContract.code} · اعتبار: {toPersianDigits(previewContract.validFrom)} الی{' '}
                {toPersianDigits(previewContract.validTo)} · ساعات کار هفتگی:{' '}
                {toPersianDigits(previewContract.weeklyWorkHours)} ساعت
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
