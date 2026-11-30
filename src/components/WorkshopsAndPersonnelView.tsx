import React, { useMemo, useState } from 'react';
import {
  Users,
  Building2,
  UserPlus,
  Search,
  ShieldAlert,
  CheckCircle2,
  Edit3,
  Power,
  Trash2,
  Plus,
  Eye,
  FileSignature,
  History,
  X,
  RefreshCw,
  Upload,
  Image as ImageIcon,
} from 'lucide-react';
import { validateAndReadImageFile } from '../utils/imageUpload';
import {
  AnnualLaw,
  Employee,
  EmployeeContractAssignment,
  EmploymentContractTemplate,
  FinalizedPayslipRecord,
  Workshop,
} from '../types/payroll';
import {
  getContractDailyWorkHours,
  getContractWorkingDaysPerWeek,
  getShiftPatternLabel,
  getShiftRotationLabel,
  LEGAL_WEEKLY_HOURS,
} from '../utils/payrollEngine';
import { formatToman, toPersianDigits } from '../utils/numberToPersianWords';

interface WorkshopsAndPersonnelViewProps {
  workshops: Workshop[];
  employees: Employee[];
  contracts: EmploymentContractTemplate[];
  finalizedPayslips: FinalizedPayslipRecord[];
  currentLaw: AnnualLaw;
  selectedWorkshopId: string;
  onSelectWorkshop: (id: string) => void;
  onAddWorkshop: (ws: Workshop) => void;
  onUpdateWorkshop: (ws: Workshop) => void;
  onToggleWorkshopActive: (wsId: string) => void;
  onDeleteWorkshop: (wsId: string) => void;
  onSaveEmployee: (emp: Employee) => void;
  onChangeEmployeeContract: (
    empId: string,
    newContractId: string,
    startDate: string,
    endDate: string,
    note: string
  ) => void;
  onToggleEmployeeActive: (empId: string) => void;
  onDeleteEmployeeWithoutHistory: (empId: string) => void;
  onViewPayslipForEmployee: (empId: string) => void;
}

export const WorkshopsAndPersonnelView: React.FC<WorkshopsAndPersonnelViewProps> = ({
  workshops,
  employees,
  contracts,
  finalizedPayslips,
  currentLaw,
  selectedWorkshopId,
  onSelectWorkshop,
  onAddWorkshop,
  onUpdateWorkshop,
  onToggleWorkshopActive,
  onDeleteWorkshop,
  onSaveEmployee,
  onChangeEmployeeContract,
  onToggleEmployeeActive,
  onDeleteEmployeeWithoutHistory,
  onViewPayslipForEmployee,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'personnel' | 'workshops'>('personnel');

  // فیلترهای پرسنل
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [workshopFilter, setWorkshopFilter] = useState<string>('all');

  // فیلترهای کارگاه
  const [wsSearchQuery, setWsSearchQuery] = useState('');
  const [wsStatusFilter, setWsStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // اعلان‌ها
  const [alertBanner, setAlertBanner] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  // مودال‌های پرسنل
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [detailEmployeeId, setDetailEmployeeId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // فرم تغییر / تمدید قرارداد در مودال جزئیات کارمند
  const [renewContractId, setRenewContractId] = useState<string>('');
  const [renewStartDate, setRenewStartDate] = useState<string>('1405/01/01');
  const [renewEndDate, setRenewEndDate] = useState<string>('1405/12/29');
  const [renewNote, setRenewNote] = useState<string>('تمدید یا تغییر شرایط قرارداد کاری');

  // مودال‌های کارگاه
  const [editingWorkshop, setEditingWorkshop] = useState<Workshop | null>(null);
  const [detailWorkshop, setDetailWorkshop] = useState<Workshop | null>(null);

  // فرم تعریف کارگاه جدید
  const [wsName, setWsName] = useState('');
  const [wsSubtitle, setWsSubtitle] = useState('مدیریت منابع انسانی و امور کارکنان');
  const [wsEmployer, setWsEmployer] = useState('');
  const [wsNationalId, setWsNationalId] = useState('');
  const [wsSscCode, setWsSscCode] = useState('');
  const [wsEconomicCode, setWsEconomicCode] = useState('');
  const [wsPhone, setWsPhone] = useState('');
  const [wsAddress, setWsAddress] = useState('');
  const [wsDescription, setWsDescription] = useState('');
  const [wsLogoDataUrl, setWsLogoDataUrl] = useState<string>('');
  const [wsLogoFileName, setWsLogoFileName] = useState<string>('');
  const [wsLogoError, setWsLogoError] = useState<string | null>(null);
  const [editWsLogoError, setEditWsLogoError] = useState<string | null>(null);

  const handleNewWorkshopLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setWsLogoError(null);
    const res = await validateAndReadImageFile(file);
    if (!res.ok) {
      setWsLogoError(res.error);
      return;
    }
    setWsLogoDataUrl(res.dataUrl);
    setWsLogoFileName(res.fileName);
  };

  const handleEditWorkshopLogoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !editingWorkshop) return;
    setEditWsLogoError(null);
    const res = await validateAndReadImageFile(file);
    if (!res.ok) {
      setEditWsLogoError(res.error);
      return;
    }
    setEditingWorkshop({
      ...editingWorkshop,
      logoDataUrl: res.dataUrl,
      logoFileName: res.fileName,
    });
  };

  const showNotice = (type: 'success' | 'warning' | 'error', text: string) => {
    setAlertBanner({ type, text });
    setTimeout(() => setAlertBanner(null), 6000);
  };

  const activeWorkshops = useMemo(() => workshops.filter((w) => w.isActive), [workshops]);
  const activeContracts = useMemo(() => contracts.filter((c) => c.isActive), [contracts]);

  const nextPersonnelCode = String(
    Math.max(1023, ...employees.map((e) => Number(e.personnelCode) || 1000)) + 1
  ).padStart(4, '0');

  const resolveContractBaseDisplay = (contract?: EmploymentContractTemplate): string => {
    if (!contract) return 'قرارداد تعریف نشده';
    if (contract.method === 'labor_law') {
      return `${formatToman(currentLaw.minMonthlyWage)} تومان (پویا از قانون کار)`;
    }
    return `${formatToman(contract.baseMonthlySalary ?? currentLaw.minMonthlyWage)} تومان`;
  };

  const buildEmptyEmployee = (): Employee => {
    const defaultWsId = activeWorkshops[0]?.id || workshops[0]?.id || 'ws-parsian-1';
    const defaultContract = activeContracts[0] || contracts[0];
    return {
      id: `emp-${Date.now()}`,
      workshopId: selectedWorkshopId && workshops.some((w) => w.id === selectedWorkshopId && w.isActive)
        ? selectedWorkshopId
        : defaultWsId,
      currentContractId: defaultContract?.id || '',
      contractStartDate: defaultContract?.validFrom || `${currentLaw.year}/01/01`,
      contractEndDate: defaultContract?.validTo || `${currentLaw.year}/12/29`,
      contractHistory: [],
      personnelCode: nextPersonnelCode,
      fullName: '',
      fatherName: '',
      nationalCode: '',
      idNumber: '',
      birthDate: '1374/05/12',
      maritalStatus: 'single',
      childrenCount: 0,
      mobile: '09120000000',
      address: 'تهران',
      educationDegree: 'کارشناسی',
      studyField: 'مهندسی',
      jobTitle: 'کارشناس فنی',
      department: 'فنی و اجرایی',
      hireDate: `${currentLaw.year}/01/01`,
      startDate: `${currentLaw.year}/01/01`,
      employmentType: 'contractual',
      contractType: defaultContract?.contractType || 'full_time',
      insuranceNumber: '',
      bankCard: '',
      bankAccount: '',
      shebaNumber: 'IR',
      taxExemptionStatus: 'normal',
      insuranceStatus: 'insured',
      previousYearsExperience: 0,
      lastSeveranceBaseDate: `${currentLaw.year}/01/01`,
      hasPayrollHistory: false,
      isActive: true,
      description: '',
    };
  };

  const [empForm, setEmpForm] = useState<Employee>(buildEmptyEmployee);

  const openNewEmployeeForm = () => {
    setFormError(null);
    setEditingEmployee(null);
    setEmpForm(buildEmptyEmployee());
    setShowAddModal(true);
  };

  const openEditEmployeeForm = (emp: Employee) => {
    setFormError(null);
    setEditingEmployee(emp);
    setEmpForm({ ...emp });
    setShowAddModal(true);
  };

  const openEmployeeDetails = (emp: Employee) => {
    setDetailEmployeeId(emp.id);
    const defaultNextContract =
      activeContracts.find((c) => c.id !== emp.currentContractId) ||
      activeContracts[0] ||
      contracts[0];
    setRenewContractId(defaultNextContract?.id || emp.currentContractId);
    setRenewStartDate(defaultNextContract?.validFrom || `${currentLaw.year}/09/01`);
    setRenewEndDate(defaultNextContract?.validTo || `${currentLaw.year}/12/29`);
    setRenewNote('تغییر یا تمدید قرارداد کاری با حفظ سوابق قبلی');
  };

  const handleEmployeeFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!empForm.fullName.trim() || !empForm.fatherName.trim() || !empForm.nationalCode.trim()) {
      setFormError('لطفاً نام و نام خانوادگی، نام پدر و کد ملی را تکمیل نمایید.');
      return;
    }
    if (!empForm.workshopId) {
      setFormError('انتخاب کارگاه محل اشتغال الزامی است.');
      return;
    }
    if (!empForm.currentContractId) {
      setFormError('انتخاب قرارداد کاری فعال از بخش مدیریت قراردادها الزامی است.');
      return;
    }
    if (!empForm.contractStartDate.trim()) {
      setFormError('تاریخ شروع قرارداد کاری الزامی است.');
      return;
    }

    const chosenWorkshop = workshops.find((w) => w.id === empForm.workshopId);
    const chosenContract = contracts.find((c) => c.id === empForm.currentContractId);

    let nextHistory: EmployeeContractAssignment[] = [...(empForm.contractHistory || [])];

    if (!editingEmployee) {
      // کارمند جدید: ثبت اولین رکورد تاریخچه قرارداد
      if (chosenContract && chosenWorkshop) {
        nextHistory = [
          {
            id: `his-${empForm.id}-${Date.now()}`,
            contractId: chosenContract.id,
            contractTitle: chosenContract.title,
            contractCode: chosenContract.code,
            workshopId: chosenWorkshop.id,
            workshopName: chosenWorkshop.name,
            startDate: empForm.contractStartDate,
            endDate: empForm.contractEndDate || chosenContract.validTo,
            status: 'active',
            baseMonthlySnapshot: chosenContract.baseMonthlySalary,
            weeklyWorkHoursSnapshot: chosenContract.weeklyWorkHours,
            dailyWorkHoursSnapshot: getContractDailyWorkHours(chosenContract, currentLaw),
            payBasisSnapshot: chosenContract.payBasis || (chosenContract.contractType === 'hourly' ? 'hourly' : 'monthly'),
            shiftPatternSnapshot: chosenContract.shiftPattern || 'fixed_morning',
            shiftRotationSnapshot: chosenContract.shiftRotationType,
            note: 'قرارداد اولیه بدو استخدام',
            assignedAt: empForm.contractStartDate,
          },
        ];
      }
    } else {
      // در صورت تغییر قرارداد یا کارگاه در فرم ویرایش، سابقه قبلی حفظ و رکورد جدید به تاریخچه اضافه می‌شود
      const contractChanged = editingEmployee.currentContractId !== empForm.currentContractId;
      const workshopChanged = editingEmployee.workshopId !== empForm.workshopId;
      if ((contractChanged || workshopChanged) && chosenContract && chosenWorkshop) {
        nextHistory = nextHistory.map((h) =>
          h.status === 'active' ? { ...h, status: 'replaced' as const } : h
        );
        nextHistory.push({
          id: `his-${empForm.id}-${Date.now()}`,
          contractId: chosenContract.id,
          contractTitle: chosenContract.title,
          contractCode: chosenContract.code,
          workshopId: chosenWorkshop.id,
          workshopName: chosenWorkshop.name,
          startDate: empForm.contractStartDate,
          endDate: empForm.contractEndDate || chosenContract.validTo,
          status: 'active',
          baseMonthlySnapshot: chosenContract.baseMonthlySalary,
          weeklyWorkHoursSnapshot: chosenContract.weeklyWorkHours,
          dailyWorkHoursSnapshot: getContractDailyWorkHours(chosenContract, currentLaw),
          payBasisSnapshot: chosenContract.payBasis || (chosenContract.contractType === 'hourly' ? 'hourly' : 'monthly'),
          shiftPatternSnapshot: chosenContract.shiftPattern || 'fixed_morning',
          shiftRotationSnapshot: chosenContract.shiftRotationType,
          note: workshopChanged && !contractChanged
            ? `انتقال کارگاه به «${chosenWorkshop.name}» با حفظ سوابق قبلی`
            : 'تغییر قرارداد کاری در پرونده پرسنلی',
          assignedAt: empForm.contractStartDate,
        });
      }
    }

    const sanitizedEmployee: Employee = {
      ...empForm,
      contractType: chosenContract?.contractType || empForm.contractType,
      contractHistory: nextHistory,
      // حقوق پایه و پایه سنوات از قرارداد خوانده می‌شوند؛ فیلدهای قدیمی حذف/به‌روز می‌شوند
      agreedBaseMonthly: undefined,
      agreedSeniorityMonthly: undefined,
      isSeedData: false,
    };

    onSaveEmployee(sanitizedEmployee);
    setShowAddModal(false);
    showNotice(
      'success',
      editingEmployee
        ? `اطلاعات پرسنلی «${sanitizedEmployee.fullName}» (کارگاه: ${chosenWorkshop?.name || '—'} · قرارداد: ${chosenContract?.title || '—'}) با موفقیت به‌روزرسانی شد.`
        : `کارمند جدید «${sanitizedEmployee.fullName}» با کد پرسنلی ${toPersianDigits(sanitizedEmployee.personnelCode)} ثبت و به قرارداد «${chosenContract?.title || '—'}» متصل شد.`
    );
  };

  const handleRenewContractSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailEmployeeId || !renewContractId || !renewStartDate.trim()) return;
    onChangeEmployeeContract(
      detailEmployeeId,
      renewContractId,
      renewStartDate.trim(),
      renewEndDate.trim(),
      renewNote.trim()
    );
    showNotice(
      'success',
      'قرارداد جدید با موفقیت به کارمند اختصاص یافت و قراردادهای قبلی بدون حذف در تاریخچه حفظ شدند.'
    );
  };

  const handleAttemptDeleteEmployee = (emp: Employee) => {
    const hasFinalized = finalizedPayslips.some((fp) => fp.employeeId === emp.id);
    if (emp.hasPayrollHistory || hasFinalized) {
      if (emp.isActive) {
        onToggleEmployeeActive(emp.id);
      }
      showNotice(
        'warning',
        `منع قانونی حذف فیزیکی: کارمند «${emp.fullName}» دارای سابقه حقوقی/بیمه‌ای است. وضعیت وی به «غیرفعال» تغییر یافت تا گزارش‌های تاریخی حفظ شوند.`
      );
    } else {
      onDeleteEmployeeWithoutHistory(emp.id);
      showNotice('success', `کارمند «${emp.fullName}» (فاقد سابقه فیش حقوقی) حذف شد.`);
    }
  };

  const handleCreateWorkshop = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wsName.trim() || !wsEmployer.trim() || !wsSscCode.trim()) {
      showNotice('error', 'نام کارگاه، نام کارفرما و کد کارگاهی تأمین اجتماعی الزامی هستند.');
      return;
    }
    const newWs: Workshop = {
      id: `ws-${Date.now()}`,
      name: wsName.trim(),
      departmentSubtitle: wsSubtitle.trim() || 'مدیریت منابع انسانی و امور کارکنان',
      employerName: wsEmployer.trim(),
      nationalId: wsNationalId.trim() || '10100000000',
      socialSecurityCode: wsSscCode.trim(),
      economicCode: wsEconomicCode.trim() || '411000000000',
      phone: wsPhone.trim(),
      address: wsAddress.trim(),
      description: wsDescription.trim() || 'کارگاه ثبت‌شده در سامانه',
      logoDataUrl: wsLogoDataUrl || undefined,
      logoFileName: wsLogoFileName || undefined,
      isActive: true,
      isSeedData: false,
    };
    onAddWorkshop(newWs);
    setWsName('');
    setWsEmployer('');
    setWsNationalId('');
    setWsSscCode('');
    setWsEconomicCode('');
    setWsPhone('');
    setWsAddress('');
    setWsDescription('');
    setWsLogoDataUrl('');
    setWsLogoFileName('');
    setWsLogoError(null);
    showNotice(
      'success',
      `کارگاه جدید «${newWs.name}» با کد کارگاهی ${toPersianDigits(newWs.socialSecurityCode)} ثبت شد.`
    );
  };

  const handleSaveWorkshopEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingWorkshop || !editingWorkshop.name.trim()) return;
    onUpdateWorkshop({ ...editingWorkshop, isSeedData: false });
    setEditingWorkshop(null);
    showNotice(
      'success',
      `مشخصات کارگاه «${editingWorkshop.name}» به‌روزرسانی شد. فیش‌های قطعی‌شده قبلی بدون تغییر حفظ شده‌اند.`
    );
  };

  const handleAttemptDeleteWorkshop = (ws: Workshop) => {
    const linkedEmployeesCount = employees.filter((e) => e.workshopId === ws.id).length;
    const linkedPayslipsCount = finalizedPayslips.filter((fp) => fp.workshopId === ws.id).length;

    if (linkedEmployeesCount > 0 || linkedPayslipsCount > 0) {
      showNotice(
        'warning',
        `حذف کارگاه «${ws.name}» مجاز نیست: ${toPersianDigits(linkedEmployeesCount)} کارمند و ${toPersianDigits(linkedPayslipsCount)} فیش قطعی به این کارگاه متصل هستند. می‌توانید کارگاه را غیرفعال کنید.`
      );
      return;
    }

    if (workshops.length <= 1) {
      showNotice('error', 'حداقل یک کارگاه باید در سامانه باقی بماند.');
      return;
    }

    onDeleteWorkshop(ws.id);
    showNotice('success', `کارگاه «${ws.name}» (فاقد کارمند و سابقه حقوقی) حذف شد.`);
  };

  const filteredEmployees = employees.filter((e) => {
    const empWs = workshops.find((w) => w.id === e.workshopId);
    const empContract = contracts.find((c) => c.id === e.currentContractId);
    const q = searchQuery.trim();
    const matchesSearch =
      !q ||
      e.fullName.includes(q) ||
      e.nationalCode.includes(q) ||
      e.personnelCode.includes(q) ||
      e.jobTitle.includes(q) ||
      e.department.includes(q) ||
      (empWs?.name || '').includes(q) ||
      (empContract?.title || '').includes(q);
    const matchesStatus =
      statusFilter === 'all' ? true : statusFilter === 'active' ? e.isActive : !e.isActive;
    const matchesWorkshop = workshopFilter === 'all' ? true : e.workshopId === workshopFilter;
    return matchesSearch && matchesStatus && matchesWorkshop;
  });

  const filteredWorkshops = workshops.filter((ws) => {
    const q = wsSearchQuery.trim();
    const matchesSearch =
      !q ||
      ws.name.includes(q) ||
      ws.employerName.includes(q) ||
      ws.socialSecurityCode.includes(q) ||
      ws.nationalId.includes(q) ||
      ws.address.includes(q);
    const matchesStatus =
      wsStatusFilter === 'all' ? true : wsStatusFilter === 'active' ? ws.isActive : !ws.isActive;
    return matchesSearch && matchesStatus;
  });

  const detailEmployee = detailEmployeeId
    ? employees.find((e) => e.id === detailEmployeeId) || null
    : null;
  const selectedFormContract = contracts.find((c) => c.id === empForm.currentContractId);

  return (
    <div className="space-y-6">
      {/* نوار تغییر تب پرسنل / کارگاه‌ها */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl">
          <button
            onClick={() => setActiveSubTab('personnel')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeSubTab === 'personnel'
                ? 'bg-[#163B6D] text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>پرونده پرسنل و تاریخچه قراردادها ({toPersianDigits(employees.length)} نفر)</span>
          </button>
          <button
            onClick={() => setActiveSubTab('workshops')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              activeSubTab === 'workshops'
                ? 'bg-[#163B6D] text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>مدیریت کارگاه‌ها و شرکت‌ها ({toPersianDigits(workshops.length)} کارگاه)</span>
          </button>
        </div>

        {activeSubTab === 'personnel' && (
          <button
            onClick={openNewEmployeeForm}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>ثبت کارمند جدید</span>
          </button>
        )}
      </div>

      {alertBanner && (
        <div
          className={`p-4 rounded-xl border text-xs font-bold flex items-center gap-2.5 ${
            alertBanner.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
              : alertBanner.type === 'error'
              ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200'
              : 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
          }`}
        >
          {alertBanner.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
          ) : (
            <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />
          )}
          <span>{alertBanner.text}</span>
        </div>
      )}

      {activeSubTab === 'personnel' ? (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          {/* فیلتر کارگاه، وضعیت و جستجو */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="جستجوی نام، کد ملی، شماره پرسنلی، کارگاه یا قرارداد..."
                  className="w-full pr-10 pl-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <select
                value={workshopFilter}
                onChange={(e) => setWorkshopFilter(e.target.value)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
              >
                <option value="all">همه کارگاه‌ها ({toPersianDigits(workshops.length)})</option>
                {workshops.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name} {!ws.isActive ? '(غیرفعال)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs">
              {[
                { id: 'all', label: 'همه پرسنل' },
                { id: 'active', label: 'فعال' },
                { id: 'inactive', label: 'غیرفعال' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setStatusFilter(tab.id as 'all' | 'active' | 'inactive')}
                  className={`px-3 py-1.5 rounded-lg font-bold transition-colors cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* جدول پرسنل */}
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-3 px-3 text-right">کد پرسنلی</th>
                  <th className="py-3 px-3 text-right">نام و نام خانوادگی</th>
                  <th className="py-3 px-3 text-right">کارگاه محل اشتغال</th>
                  <th className="py-3 px-3 text-right">قرارداد کاری فعال (مبنای حقوق)</th>
                  <th className="py-3 px-3 text-center">تأهل / فرزندان</th>
                  <th className="py-3 px-3 text-center">وضعیت</th>
                  <th className="py-3 px-3 text-center">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredEmployees.map((emp) => {
                  const ws = workshops.find((w) => w.id === emp.workshopId);
                  const cnt = contracts.find((c) => c.id === emp.currentContractId);
                  return (
                    <tr key={emp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-3 font-bold tabular-nums text-blue-700 dark:text-blue-400">
                        {toPersianDigits(emp.personnelCode)}
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-slate-900 dark:text-white">{emp.fullName}</div>
                        <div className="text-[11px] text-slate-500">
                          {emp.jobTitle} · کد ملی: {toPersianDigits(emp.nationalCode)}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {ws?.name || 'تعیین نشده'}
                        </div>
                        <div className="text-[11px] text-slate-500">{emp.department}</div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-[#163B6D] dark:text-sky-300 flex items-center gap-1.5">
                          <FileSignature className="w-3.5 h-3.5 shrink-0" />
                          <span>{cnt?.title || 'بدون قرارداد'}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                          {resolveContractBaseDisplay(cnt)} ·{' '}
                          {toPersianDigits(cnt?.weeklyWorkHours ?? LEGAL_WEEKLY_HOURS)} ساعت/هفته
                          {cnt && cnt.shiftRotationType !== 'fixed'
                            ? ` · ${getShiftRotationLabel(cnt.shiftRotationType)}`
                            : ''}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center">
                        {emp.maritalStatus === 'married' ? 'متأهل' : 'مجرد'} ·{' '}
                        {toPersianDigits(emp.childrenCount)} فرزند
                      </td>
                      <td className="py-3 px-3 text-center">
                        {emp.isActive ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-bold">فعال</span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400 font-bold">غیرفعال</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => onViewPayslipForEmployee(emp.id)}
                            className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 hover:bg-blue-100 font-bold text-[11px] cursor-pointer"
                          >
                            فیش حقوقی
                          </button>
                          <button
                            onClick={() => openEmployeeDetails(emp)}
                            title="جزئیات و تاریخچه قراردادها"
                            className="p-1.5 rounded-lg text-[#163B6D] dark:text-sky-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <History className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => openEditEmployeeForm(emp)}
                            title="ویرایش پرونده"
                            className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => onToggleEmployeeActive(emp.id)}
                            title={emp.isActive ? 'غیرفعال‌سازی کارمند' : 'فعال‌سازی مجدد'}
                            className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                          >
                            <Power className="w-4 h-4" />
                          </button>
                          <button
                            onClick={() => handleAttemptDeleteEmployee(emp)}
                            title="حذف (برای پرسنل دارای سابقه حقوقی به غیرفعال‌سازی تبدیل می‌شود)"
                            className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredEmployees.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500 font-medium">
                      هیچ کارمندی مطابق فیلترهای انتخاب‌شده یافت نشد.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* مدیریت کارگاه‌ها (بخش چهارم پرامپت: مشاهده، جستجو، فیلتر، ویرایش، فعال/غیرفعال و حذف کنترل‌شده) */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            {/* نوار جستجو و فیلتر کارگاه‌ها */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={wsSearchQuery}
                  onChange={(e) => setWsSearchQuery(e.target.value)}
                  placeholder="جستجوی نام کارگاه، کارفرما، کد کارگاهی یا شناسه ملی..."
                  className="w-full pr-9 pl-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs">
                {[
                  { id: 'all', label: 'همه' },
                  { id: 'active', label: 'فعال' },
                  { id: 'inactive', label: 'غیرفعال' },
                ].map((st) => (
                  <button
                    key={st.id}
                    onClick={() => setWsStatusFilter(st.id as 'all' | 'active' | 'inactive')}
                    className={`px-3 py-1 rounded-lg font-bold cursor-pointer ${
                      wsStatusFilter === st.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredWorkshops.map((ws) => {
              const linkedEmployees = employees.filter((e) => e.workshopId === ws.id);
              const linkedPayslips = finalizedPayslips.filter((fp) => fp.workshopId === ws.id);
              const canDelete = linkedEmployees.length === 0 && linkedPayslips.length === 0;
              return (
                <div
                  key={ws.id}
                  onClick={() => onSelectWorkshop(ws.id)}
                  className={`p-5 rounded-2xl border transition-all cursor-pointer ${
                    selectedWorkshopId === ws.id
                      ? 'bg-blue-50/40 dark:bg-blue-950/20 border-blue-600'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                  } ${!ws.isActive ? 'opacity-75' : ''}`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex items-start gap-3">
                      {ws.logoDataUrl && (
                        <div className="w-12 h-12 rounded-xl border border-slate-200 dark:border-slate-700 bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden">
                          <img
                            src={ws.logoDataUrl}
                            alt={`لوگوی ${ws.name}`}
                            className="max-w-full max-h-full object-contain"
                          />
                        </div>
                      )}
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                            {ws.name}
                          </h3>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                              ws.isActive
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                            }`}
                          >
                            {ws.isActive ? 'فعال' : 'غیرفعال'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">{ws.departmentSubtitle}</p>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => setDetailWorkshop(ws)}
                        title="مشاهده جزئیات کارگاه"
                        className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditWsLogoError(null);
                          setEditingWorkshop({ ...ws });
                        }}
                        title="ویرایش مشخصات و لوگوی کارگاه"
                        className="p-1.5 rounded-lg text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40 cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onToggleWorkshopActive(ws.id);
                          showNotice(
                            'success',
                            `وضعیت کارگاه «${ws.name}» به «${ws.isActive ? 'غیرفعال' : 'فعال'}» تغییر یافت.`
                          );
                        }}
                        title={ws.isActive ? 'غیرفعال کردن کارگاه' : 'فعال کردن کارگاه'}
                        className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                      >
                        <Power className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAttemptDeleteWorkshop(ws)}
                        title={
                          canDelete
                            ? 'حذف کارگاه فاقد پرسنل و سابقه'
                            : 'دارای پرسنل یا سابقه حقوقی (حذف محافظت‌شده)'
                        }
                        className={`p-1.5 rounded-lg cursor-pointer ${
                          canDelete
                            ? 'text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                            : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs text-slate-700 dark:text-slate-300">
                    <div>
                      <span className="text-slate-500">کارفرما:</span>{' '}
                      <strong className="font-bold">{ws.employerName}</strong>
                    </div>
                    <div>
                      <span className="text-slate-500">کد کارگاهی بیمه:</span>{' '}
                      <strong className="font-bold tabular-nums">
                        {toPersianDigits(ws.socialSecurityCode)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500">شناسه ملی:</span>{' '}
                      <strong className="font-bold tabular-nums">
                        {toPersianDigits(ws.nationalId)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500">پرسنل متصل:</span>{' '}
                      <strong className="font-bold text-blue-700 dark:text-blue-400 tabular-nums">
                        {toPersianDigits(linkedEmployees.length)} نفر
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500">فیش‌های قطعی:</span>{' '}
                      <strong className="font-bold tabular-nums">
                        {toPersianDigits(linkedPayslips.length)} فقره
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500">تلفن:</span>{' '}
                      <span className="tabular-nums">{toPersianDigits(ws.phone || '—')}</span>
                    </div>
                    <div className="col-span-2 sm:col-span-3">
                      <span className="text-slate-500">آدرس:</span> {ws.address || '—'}
                    </div>
                  </div>
                </div>
              );
            })}
            {filteredWorkshops.length === 0 && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-8 text-center text-xs text-slate-500 space-y-2">
                <div className="font-extrabold text-slate-800 dark:text-slate-200">
                  هیچ کارگاهی در لیست موجود نیست
                </div>
                <p>
                  از فرم «تعریف کارگاه یا شرکت جدید» در همین صفحه، اولین کارگاه واقعی خود را ثبت نمایید.
                </p>
              </div>
            )}
          </div>

          <form
            onSubmit={handleCreateWorkshop}
            className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 space-y-4 h-fit"
          >
            <h3 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Plus className="w-4 h-4 text-blue-600" />
              <span>تعریف کارگاه یا شرکت جدید</span>
            </h3>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                نام شرکت یا کارگاه *
              </label>
              <input
                type="text"
                value={wsName}
                onChange={(e) => setWsName(e.target.value)}
                placeholder="مثلاً: کلینیک تخصصی سلامت پارسیان"
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                زیرعنوان واحد سازمانی (چاپ در فیش)
              </label>
              <input
                type="text"
                value={wsSubtitle}
                onChange={(e) => setWsSubtitle(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  نام و نام خانوادگی کارفرما *
                </label>
                <input
                  type="text"
                  value={wsEmployer}
                  onChange={(e) => setWsEmployer(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  کد کارگاهی تأمین اجتماعی *
                </label>
                <input
                  type="text"
                  value={wsSscCode}
                  onChange={(e) => setWsSscCode(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  شناسه ملی / کد ملی
                </label>
                <input
                  type="text"
                  value={wsNationalId}
                  onChange={(e) => setWsNationalId(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  کد اقتصادی
                </label>
                <input
                  type="text"
                  value={wsEconomicCode}
                  onChange={(e) => setWsEconomicCode(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  تلفن کارگاه
                </label>
                <input
                  type="text"
                  value={wsPhone}
                  onChange={(e) => setWsPhone(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                  توضیحات
                </label>
                <input
                  type="text"
                  value={wsDescription}
                  onChange={(e) => setWsDescription(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                آدرس کارگاه
              </label>
              <input
                type="text"
                value={wsAddress}
                onChange={(e) => setWsAddress(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
              />
            </div>

            {/* آپلود لوگوی کارگاه برای درج در فیش حقوقی */}
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <ImageIcon className="w-4 h-4 text-[#163B6D] dark:text-sky-400" />
                  <span>لوگوی کارگاه (چاپ در سربرگ فیش حقوقی)</span>
                </label>
                <span className="text-[10px] text-slate-500">PNG / JPG / WEBP (حداکثر ۲MB)</span>
              </div>

              {wsLogoDataUrl ? (
                <div className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-14 h-14 rounded-lg border border-slate-200 bg-white p-1 flex items-center justify-center shrink-0">
                      <img
                        src={wsLogoDataUrl}
                        alt="پیش‌نمایش لوگوی کارگاه"
                        className="max-w-full max-h-full object-contain"
                      />
                    </div>
                    <div className="text-[11px] truncate text-slate-600 dark:text-slate-300">
                      {wsLogoFileName || 'لوگوی انتخاب‌شده'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <label className="px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 hover:bg-blue-100 text-[11px] font-bold cursor-pointer">
                      جایگزینی
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleNewWorkshopLogoChange}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setWsLogoDataUrl('');
                        setWsLogoFileName('');
                        setWsLogoError(null);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 hover:bg-rose-100 text-[11px] font-bold cursor-pointer"
                    >
                      حذف
                    </button>
                  </div>
                </div>
              ) : (
                <label className="flex items-center justify-center gap-2 py-3 px-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:border-blue-500 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer transition-colors">
                  <Upload className="w-4 h-4 text-[#163B6D] dark:text-sky-400" />
                  <span>انتخاب و بارگذاری تصویر لوگو</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleNewWorkshopLogoChange}
                    className="hidden"
                  />
                </label>
              )}

              {wsLogoError && (
                <p className="text-[11px] font-bold text-rose-600">{wsLogoError}</p>
              )}
            </div>

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold cursor-pointer"
            >
              ثبت کارگاه جدید
            </button>
          </form>
        </div>
      )}

      {/* مودال ثبت / ویرایش کارمند — بدون فیلدهای دستی حقوق پایه و پایه سنوات؛ متصل به کارگاه و قرارداد */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-3xl w-full p-6 space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                {editingEmployee
                  ? `ویرایش پرونده پرسنلی: ${editingEmployee.fullName}`
                  : `ثبت کارمند جدید (کد پرسنلی خودکار: ${toPersianDigits(empForm.personnelCode)})`}
              </h3>
              <button
                onClick={() => setShowAddModal(false)}
                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 text-rose-800 dark:text-rose-200 text-xs font-bold">
                {formError}
              </div>
            )}

            <form onSubmit={handleEmployeeFormSubmit} className="space-y-4">
              {/* بخش الزامی انتخاب کارگاه و قرارداد کاری */}
              <div className="p-4 rounded-xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 space-y-3">
                <div className="text-xs font-extrabold text-[#163B6D] dark:text-sky-300 flex items-center gap-2">
                  <FileSignature className="w-4 h-4" />
                  <span>اتصال کارمند به کارگاه محل اشتغال و قرارداد کاری (مبنای خودکار حقوق و سنوات)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold mb-1">کارگاه محل اشتغال *</label>
                    <select
                      value={empForm.workshopId}
                      onChange={(e) => setEmpForm({ ...empForm, workshopId: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-blue-300 dark:border-blue-800 bg-white dark:bg-slate-900 text-xs font-bold"
                      required
                    >
                      {workshops
                        .filter((w) => w.isActive || w.id === empForm.workshopId)
                        .map((ws) => (
                          <option key={ws.id} value={ws.id}>
                            {ws.name} {!ws.isActive ? '(غیرفعال)' : ''}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold mb-1">قرارداد کاری *</label>
                    <select
                      value={empForm.currentContractId}
                      onChange={(e) => {
                        const nextCntId = e.target.value;
                        const cnt = contracts.find((c) => c.id === nextCntId);
                        setEmpForm({
                          ...empForm,
                          currentContractId: nextCntId,
                          contractType: cnt?.contractType || empForm.contractType,
                          contractStartDate: cnt?.validFrom || empForm.contractStartDate,
                          contractEndDate: cnt?.validTo || empForm.contractEndDate,
                        });
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-blue-300 dark:border-blue-800 bg-white dark:bg-slate-900 text-xs font-bold"
                      required
                    >
                      <option value="">— انتخاب قرارداد از مدیریت قراردادها —</option>
                      {contracts
                        .filter((c) => c.isActive || c.id === empForm.currentContractId)
                        .map((cnt) => (
                          <option key={cnt.id} value={cnt.id}>
                            {cnt.title} ({cnt.code}) — {toPersianDigits(cnt.weeklyWorkHours)} ساعت/هفته
                          </option>
                        ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold mb-1">تاریخ شروع قرارداد (شمسی) *</label>
                    <input
                      type="text"
                      value={empForm.contractStartDate}
                      onChange={(e) =>
                        setEmpForm({ ...empForm, contractStartDate: e.target.value })
                      }
                      placeholder="1404/01/01"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">تاریخ پایان قرارداد (شمسی)</label>
                    <input
                      type="text"
                      value={empForm.contractEndDate}
                      onChange={(e) =>
                        setEmpForm({ ...empForm, contractEndDate: e.target.value })
                      }
                      placeholder="1404/12/29"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                    />
                  </div>
                </div>

                {selectedFormContract && (
                  <div className="p-3 rounded-xl bg-white/90 dark:bg-slate-900/90 border border-blue-200 dark:border-blue-800 text-[11px] space-y-2 text-slate-700 dark:text-slate-300">
                    <div className="font-extrabold text-[#163B6D] dark:text-sky-300 flex items-center justify-between flex-wrap gap-2">
                      <span>اطلاعات خوانده‌شده خودکار از قرارداد انتخابی (نیازی به ورود مجدد در کارکرد ماهانه نیست):</span>
                      <span className="px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-950 text-[#163B6D] dark:text-sky-300 font-bold">
                        {selectedFormContract.payBasis === 'hourly' || selectedFormContract.contractType === 'hourly'
                          ? 'قرارداد ساعتی'
                          : selectedFormContract.contractType === 'part_time'
                          ? 'قرارداد ماهانه (پاره‌وقت)'
                          : 'قرارداد ماهانه (تمام‌وقت)'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                      <div>
                        <span className="text-slate-500 block">ساعات هفتگی / روزانه:</span>
                        <strong className="tabular-nums">
                          {toPersianDigits(selectedFormContract.weeklyWorkHours)} ساعت/هفته (
                          {toPersianDigits(getContractDailyWorkHours(selectedFormContract, currentLaw).toFixed(2))} ساعت/روز)
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">روزهای کاری هفته و ضریب:</span>
                        <strong className="tabular-nums">
                          {toPersianDigits(getContractWorkingDaysPerWeek(selectedFormContract))} روز | ضریب{' '}
                          {toPersianDigits(
                            (Math.min(1, selectedFormContract.weeklyWorkHours / LEGAL_WEEKLY_HOURS) * 100).toFixed(2)
                          )}
                          ٪
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">الگوی شیفت و نوبت‌کاری:</span>
                        <strong>
                          {getShiftPatternLabel(selectedFormContract.shiftPattern)} —{' '}
                          {getShiftRotationLabel(selectedFormContract.shiftRotationType)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block">مبنای حقوق پایه / ساعتی:</span>
                        <strong>
                          {selectedFormContract.payBasis === 'hourly' && selectedFormContract.hourlyRate
                            ? `${formatToman(selectedFormContract.hourlyRate)} تومان/ساعت`
                            : resolveContractBaseDisplay(selectedFormContract)}
                        </strong>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-bold mb-1">نام و نام خانوادگی *</label>
                  <input
                    type="text"
                    value={empForm.fullName}
                    onChange={(e) => setEmpForm({ ...empForm, fullName: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">نام پدر *</label>
                  <input
                    type="text"
                    value={empForm.fatherName}
                    onChange={(e) => setEmpForm({ ...empForm, fatherName: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">کد ملی *</label>
                  <input
                    type="text"
                    value={empForm.nationalCode}
                    onChange={(e) => setEmpForm({ ...empForm, nationalCode: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">سمت شغلی *</label>
                  <input
                    type="text"
                    value={empForm.jobTitle}
                    onChange={(e) => setEmpForm({ ...empForm, jobTitle: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">واحد سازمانی *</label>
                  <input
                    type="text"
                    value={empForm.department}
                    onChange={(e) => setEmpForm({ ...empForm, department: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">شماره بیمه تأمین اجتماعی</label>
                  <input
                    type="text"
                    value={empForm.insuranceNumber}
                    onChange={(e) => setEmpForm({ ...empForm, insuranceNumber: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">وضعیت تأهل</label>
                  <select
                    value={empForm.maritalStatus}
                    onChange={(e) =>
                      setEmpForm({
                        ...empForm,
                        maritalStatus: e.target.value as Employee['maritalStatus'],
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  >
                    <option value="married">متأهل</option>
                    <option value="single">مجرد</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">تعداد فرزندان</label>
                  <input
                    type="number"
                    min={0}
                    value={empForm.childrenCount}
                    onChange={(e) =>
                      setEmpForm({ ...empForm, childrenCount: Math.max(0, Number(e.target.value)) })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">نوع استخدام</label>
                  <select
                    value={empForm.employmentType}
                    onChange={(e) =>
                      setEmpForm({
                        ...empForm,
                        employmentType: e.target.value as Employee['employmentType'],
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  >
                    <option value="contractual">قراردادی</option>
                    <option value="official">رسمی</option>
                    <option value="project">پیمانی</option>
                    <option value="hourly">ساعتی</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">تاریخ استخدام (شمسی)</label>
                  <input
                    type="text"
                    value={empForm.hireDate}
                    onChange={(e) =>
                      setEmpForm({ ...empForm, hireDate: e.target.value, startDate: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">سابقه کار قبلی (سال)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={empForm.previousYearsExperience}
                    onChange={(e) =>
                      setEmpForm({
                        ...empForm,
                        previousYearsExperience: Math.max(0, Number(e.target.value)),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">وضعیت معافیت مالیاتی</label>
                  <select
                    value={empForm.taxExemptionStatus}
                    onChange={(e) =>
                      setEmpForm({
                        ...empForm,
                        taxExemptionStatus: e.target.value as Employee['taxExemptionStatus'],
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  >
                    <option value="normal">عادی (پلکانی با سقف معافیت)</option>
                    <option value="free_zone">معاف مناطق آزاد / ویژه</option>
                    <option value="veteran_exempt">معاف ایثارگری (ماده ۵۶)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold mb-1">شماره شبا (IBAN)</label>
                  <input
                    type="text"
                    value={empForm.shebaNumber}
                    onChange={(e) => setEmpForm({ ...empForm, shebaNumber: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">شماره کارت بانکی</label>
                  <input
                    type="text"
                    value={empForm.bankCard}
                    onChange={(e) => setEmpForm({ ...empForm, bankCard: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">شماره موبایل</label>
                  <input
                    type="text"
                    value={empForm.mobile}
                    onChange={(e) => setEmpForm({ ...empForm, mobile: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold cursor-pointer"
                >
                  ذخیره پرونده پرسنلی
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* مودال جزئیات کارمند و «تاریخچه قراردادها» با امکان تمدید / تغییر قرارداد بدون حذف سوابق */}
      {detailEmployee && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-4xl w-full p-6 space-y-5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <History className="w-5 h-5 text-blue-600" />
                  <span>جزئیات پرونده و تاریخچه قراردادهای «{detailEmployee.fullName}»</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  کد پرسنلی: {toPersianDigits(detailEmployee.personnelCode)} · سمت:{' '}
                  {detailEmployee.jobTitle} · کارگاه فعلی:{' '}
                  {workshops.find((w) => w.id === detailEmployee.workshopId)?.name || '—'}
                </p>
              </div>
              <button
                onClick={() => setDetailEmployeeId(null)}
                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* جدول تاریخچه قراردادها */}
            <div className="space-y-2.5">
              <h4 className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                تاریخچه کامل قراردادهای کاری ({toPersianDigits(detailEmployee.contractHistory.length)} سابقه)
              </h4>
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                      <th className="py-2.5 px-3 text-right">عنوان و کد قرارداد</th>
                      <th className="py-2.5 px-3 text-right">کارگاه</th>
                      <th className="py-2.5 px-3 text-center">بازه اعتبار</th>
                      <th className="py-2.5 px-3 text-center">ساعات هفتگی / شیفت</th>
                      <th className="py-2.5 px-3 text-center">وضعیت</th>
                      <th className="py-2.5 px-3 text-right">توضیحات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {detailEmployee.contractHistory.map((his) => (
                      <tr key={his.id}>
                        <td className="py-2.5 px-3">
                          <div className="font-bold text-slate-900 dark:text-white">
                            {his.contractTitle}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {his.contractCode}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">{his.workshopName}</td>
                        <td className="py-2.5 px-3 text-center tabular-nums">
                          {toPersianDigits(his.startDate)} تا {toPersianDigits(his.endDate || '—')}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <div className="font-bold tabular-nums">
                            {toPersianDigits(his.weeklyWorkHoursSnapshot)} ساعت/هفته
                          </div>
                          <div className="text-[10px] text-slate-500">
                            {getShiftRotationLabel(his.shiftRotationSnapshot)}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                              his.status === 'active'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {his.status === 'active'
                              ? 'فعال'
                              : his.status === 'replaced'
                              ? 'جایگزین‌شده (محفوظ)'
                              : his.status === 'expired'
                              ? 'منقضی'
                              : 'خاتمه‌یافته'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-slate-500">{his.note || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* فرم تغییر / تمدید قرارداد بدون حذف قرارداد قبلی */}
            <form
              onSubmit={handleRenewContractSubmit}
              className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3"
            >
              <h4 className="text-xs font-extrabold text-[#163B6D] dark:text-sky-300 flex items-center gap-1.5">
                <RefreshCw className="w-4 h-4" />
                <span>تغییر یا تمدید قرارداد کارمند (قراردادهای قبلی در تاریخچه محفوظ می‌مانند)</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold mb-1">قرارداد جدید</label>
                  <select
                    value={renewContractId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setRenewContractId(id);
                      const found = contracts.find((c) => c.id === id);
                      if (found) {
                        setRenewStartDate(found.validFrom);
                        setRenewEndDate(found.validTo);
                      }
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                    required
                  >
                    {activeContracts.map((cnt) => (
                      <option key={cnt.id} value={cnt.id}>
                        {cnt.title} ({cnt.code}) — {toPersianDigits(cnt.weeklyWorkHours)} ساعت
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold mb-1">تاریخ شروع جدید</label>
                  <input
                    type="text"
                    value={renewStartDate}
                    onChange={(e) => setRenewStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold mb-1">تاریخ پایان جدید</label>
                  <input
                    type="text"
                    value={renewEndDate}
                    onChange={(e) => setRenewEndDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs tabular-nums"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-bold mb-1">علت تغییر / توضیح ثبت در تاریخچه</label>
                  <input
                    type="text"
                    value={renewNote}
                    onChange={(e) => setRenewNote(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="submit"
                    className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    ثبت قرارداد جدید
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* مودال ویرایش مشخصات کارگاه */}
      {editingWorkshop && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                ویرایش مشخصات کارگاه: {editingWorkshop.name}
              </h3>
              <button
                onClick={() => setEditingWorkshop(null)}
                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveWorkshopEdit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold mb-1">نام کارگاه / شرکت *</label>
                  <input
                    type="text"
                    value={editingWorkshop.name}
                    onChange={(e) =>
                      setEditingWorkshop({ ...editingWorkshop, name: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">زیرعنوان واحد سازمانی</label>
                  <input
                    type="text"
                    value={editingWorkshop.departmentSubtitle}
                    onChange={(e) =>
                      setEditingWorkshop({
                        ...editingWorkshop,
                        departmentSubtitle: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">نام کارفرما *</label>
                  <input
                    type="text"
                    value={editingWorkshop.employerName}
                    onChange={(e) =>
                      setEditingWorkshop({ ...editingWorkshop, employerName: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">کد کارگاهی بیمه *</label>
                  <input
                    type="text"
                    value={editingWorkshop.socialSecurityCode}
                    onChange={(e) =>
                      setEditingWorkshop({
                        ...editingWorkshop,
                        socialSecurityCode: e.target.value,
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">شناسه ملی</label>
                  <input
                    type="text"
                    value={editingWorkshop.nationalId}
                    onChange={(e) =>
                      setEditingWorkshop({ ...editingWorkshop, nationalId: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">کد اقتصادی</label>
                  <input
                    type="text"
                    value={editingWorkshop.economicCode}
                    onChange={(e) =>
                      setEditingWorkshop({ ...editingWorkshop, economicCode: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">تلفن تماس</label>
                  <input
                    type="text"
                    value={editingWorkshop.phone}
                    onChange={(e) =>
                      setEditingWorkshop({ ...editingWorkshop, phone: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">توضیحات</label>
                  <input
                    type="text"
                    value={editingWorkshop.description}
                    onChange={(e) =>
                      setEditingWorkshop({ ...editingWorkshop, description: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold mb-1">نشانی کامل</label>
                  <input
                    type="text"
                    value={editingWorkshop.address}
                    onChange={(e) =>
                      setEditingWorkshop({ ...editingWorkshop, address: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>

                {/* ویرایش / جایگزینی / حذف لوگوی کارگاه */}
                <div className="sm:col-span-2 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4 text-[#163B6D] dark:text-sky-400" />
                      <span>لوگوی کارگاه (چاپ در فیش حقوقی)</span>
                    </label>
                    <span className="text-[10px] text-slate-500">PNG / JPG / WEBP (حداکثر ۲MB)</span>
                  </div>

                  {editingWorkshop.logoDataUrl ? (
                    <div className="flex flex-wrap items-center justify-between gap-3 p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-16 h-16 rounded-lg border border-slate-200 bg-white p-1 flex items-center justify-center shrink-0">
                          <img
                            src={editingWorkshop.logoDataUrl}
                            alt="لوگوی کارگاه"
                            className="max-w-full max-h-full object-contain"
                          />
                        </div>
                        <div className="text-[11px] truncate text-slate-600 dark:text-slate-300">
                          {editingWorkshop.logoFileName || 'لوگوی ثبت‌شده'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <label className="px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 hover:bg-blue-100 text-[11px] font-bold cursor-pointer">
                          جایگزینی لوگو
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            onChange={handleEditWorkshopLogoChange}
                            className="hidden"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setEditWsLogoError(null);
                            setEditingWorkshop({
                              ...editingWorkshop,
                              logoDataUrl: undefined,
                              logoFileName: undefined,
                            });
                          }}
                          className="px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 hover:bg-rose-100 text-[11px] font-bold cursor-pointer"
                        >
                          حذف لوگو
                        </button>
                      </div>
                    </div>
                  ) : (
                    <label className="flex items-center justify-center gap-2 py-3 px-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:border-blue-500 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer transition-colors">
                      <Upload className="w-4 h-4 text-[#163B6D] dark:text-sky-400" />
                      <span>بارگذاری لوگوی کارگاه (در صورت نبود لوگو، فضای لوگو در فیش تمیز و خالی نمایش داده می‌شود)</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleEditWorkshopLogoChange}
                        className="hidden"
                      />
                    </label>
                  )}

                  {editWsLogoError && (
                    <p className="text-[11px] font-bold text-rose-600">{editWsLogoError}</p>
                  )}
                </div>
              </div>

              <p className="text-[11px] text-slate-500">
                توجه: ویرایش اطلاعات یا لوگوی کارگاه صرفاً روی فیش‌های جاری و آینده اعمال می‌شود و سوابق فیش‌های قطعی‌شده قبلی را تغییر نمی‌دهد.
              </p>

              <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingWorkshop(null)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold cursor-pointer"
                >
                  ذخیره تغییرات کارگاه
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* مودال مشاهده جزئیات کارگاه */}
      {detailWorkshop && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-3">
                {detailWorkshop.logoDataUrl && (
                  <div className="w-12 h-12 rounded-xl border border-slate-200 bg-white p-1 flex items-center justify-center shrink-0">
                    <img
                      src={detailWorkshop.logoDataUrl}
                      alt={`لوگوی ${detailWorkshop.name}`}
                      className="max-w-full max-h-full object-contain"
                    />
                  </div>
                )}
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    جزئیات کارگاه: {detailWorkshop.name}
                  </h3>
                  <p className="text-xs text-slate-500">{detailWorkshop.departmentSubtitle}</p>
                </div>
              </div>
              <button
                onClick={() => setDetailWorkshop(null)}
                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50 dark:bg-slate-800/50 p-4 rounded-xl">
              <div>
                <span className="text-slate-500">کارفرما:</span>{' '}
                <strong>{detailWorkshop.employerName}</strong>
              </div>
              <div>
                <span className="text-slate-500">کد کارگاهی بیمه:</span>{' '}
                <strong className="tabular-nums">
                  {toPersianDigits(detailWorkshop.socialSecurityCode)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">شناسه ملی:</span>{' '}
                <strong className="tabular-nums">{toPersianDigits(detailWorkshop.nationalId)}</strong>
              </div>
              <div>
                <span className="text-slate-500">کد اقتصادی:</span>{' '}
                <strong className="tabular-nums">
                  {toPersianDigits(detailWorkshop.economicCode)}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">تلفن:</span>{' '}
                <strong className="tabular-nums">{toPersianDigits(detailWorkshop.phone || '—')}</strong>
              </div>
              <div>
                <span className="text-slate-500">وضعیت:</span>{' '}
                <strong>{detailWorkshop.isActive ? 'فعال' : 'غیرفعال'}</strong>
              </div>
              <div className="col-span-2">
                <span className="text-slate-500">آدرس:</span> {detailWorkshop.address || '—'}
              </div>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                پرسنل شاغل در این کارگاه (
                {toPersianDigits(employees.filter((e) => e.workshopId === detailWorkshop.id).length)}{' '}
                نفر)
              </h4>
              <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                {employees
                  .filter((e) => e.workshopId === detailWorkshop.id)
                  .map((e) => (
                    <div
                      key={e.id}
                      className="px-3.5 py-2.5 flex items-center justify-between text-xs"
                    >
                      <div>
                        <span className="font-bold">{e.fullName}</span>
                        <span className="text-slate-500 mr-2">({e.jobTitle})</span>
                      </div>
                      <span className="tabular-nums text-slate-500">
                        کد: {toPersianDigits(e.personnelCode)}
                      </span>
                    </div>
                  ))}
                {employees.filter((e) => e.workshopId === detailWorkshop.id).length === 0 && (
                  <div className="p-4 text-center text-xs text-slate-500">
                    هنوز هیچ کارمندی به این کارگاه تخصیص نیافته است.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
