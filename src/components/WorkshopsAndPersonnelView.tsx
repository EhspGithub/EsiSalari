import { resolveSeniorityBase } from '../utils/seniorityBase';
import { InsuranceCompletionToggle } from './InsuranceCompletionToggle';
import { ArchiveButton, ArchiveTrigger } from './ArchiveButton';
import React, { useEffect, useMemo, useState } from 'react';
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
  Printer,
  ArrowRight,
  Save,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
} from 'lucide-react';
import { validateAndReadImageFile } from '../utils/imageUpload';
import {
  AnnualLaw,
  AttendanceRecord,
  ContractAssignmentDependencyCheck,
  ContractAssignmentStatus,
  ContractInsuranceOptions,
  Employee,
  EmployeeContractAssignment,
  EmployeeGroup,
  EmploymentContractTemplate,
  FinalizedPayslipRecord,
  PerContractInsuranceBasis,
  Workshop,
} from '../types/payroll';
import {
  calculateContractPartTimeCoefficient,
  checkContractAssignmentDependencies,
  compareJalaliDates,
  computeSuggestedRenewalDates,
  formatPartTimeCoefficientPercent,
  getContractDailyWorkHours,
  getContractWorkingDaysPerWeek,
  getDefaultWorkingDaysList,
  getPerContractInsuranceBasisLabel,
  getShiftPatternLabel,
  getShiftRotationLabel,
  splitPersianFullName,
} from '../utils/payrollEngine';
import { generatePopulatedHistoricalContractDocument } from '../utils/db';
import { formatToman, toPersianDigits } from '../utils/numberToPersianWords';
import { PersianDatePicker } from './PersianDatePicker';
import { SmartNumberInput } from './SmartNumberInput';

interface WorkshopsAndPersonnelViewProps {
  mode?: 'personnel' | 'workshops';
  workshops: Workshop[];
  employees: Employee[];
  employeeGroups?: EmployeeGroup[];
  contracts: EmploymentContractTemplate[];
  finalizedPayslips: FinalizedPayslipRecord[];
  attendanceRecords?: AttendanceRecord[];
  currentLaw: AnnualLaw;
  selectedYear?: number;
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
    note: string,
    insuranceOptions?: ContractInsuranceOptions
  ) => void;
  onUpdateEmployeeContractAssignment?: (
    empId: string,
    assignmentId: string,
    updates: {
      startDate: string;
      endDate: string;
      status: ContractAssignmentStatus;
      note?: string;
      insuranceApplied?: boolean;
      completeInsuranceMonth?: boolean;
      insuranceBasis?: PerContractInsuranceBasis;
      insuranceReason?: string;
    }
  ) => void;
  onDeleteOrCancelEmployeeContractAssignment?: (
    empId: string,
    assignmentId: string,
    mode: 'delete' | 'cancel',
    cancellationReason?: string
  ) => void;
  onToggleEmployeeActive: (empId: string) => void;
  onDeleteEmployeeWithoutHistory: (
    empId: string
  ) => { deleted: boolean; deactivated: boolean; reason?: string } | void;
  onViewPayslipForEmployee?: (empId: string) => void;
  onNavigateToContracts?: () => void;
  onNavigateToGroupSettings?: () => void;
  externalOpenEmployeeId?: { employeeId: string; signal: number } | null;
}

export const WorkshopsAndPersonnelView: React.FC<WorkshopsAndPersonnelViewProps> = ({
  mode = 'personnel',
  workshops,
  employees,
  employeeGroups = [],
  contracts,
  finalizedPayslips,
  attendanceRecords = [],
  currentLaw,
  selectedYear,
  selectedWorkshopId,
  onSelectWorkshop,
  onAddWorkshop,
  onUpdateWorkshop,
  onToggleWorkshopActive,
  onDeleteWorkshop,
  onSaveEmployee,
  onChangeEmployeeContract,
  onUpdateEmployeeContractAssignment,
  onDeleteOrCancelEmployeeContractAssignment,
  onToggleEmployeeActive,
  onDeleteEmployeeWithoutHistory,
  onNavigateToContracts,
  onNavigateToGroupSettings,
  externalOpenEmployeeId,
}) => {
  const activeSubTab = mode;
  const effectiveYear = selectedYear ?? currentLaw.year;

  // فیلترهای اختصاصی پرسنل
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
  const [empModalTab, setEmpModalTab] = useState<'info' | 'contracts'>('info');
  const [showAddModal, setShowAddModal] = useState(false);
  const [detailEmployeeId, setDetailEmployeeId] = useState<string | null>(null);
  const [printingHistoryItem, setPrintingHistoryItem] = useState<{
    assignment: EmployeeContractAssignment;
    employee: Employee;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // فرم تغییر / تمدید قرارداد و وضعیت بیمه اختصاصی همان قرارداد در تب قراردادهای پرسنل
  const [renewContractId, setRenewContractId] = useState<string>('');
  const [renewStartDate, setRenewStartDate] = useState<string>('');
  const [renewEndDate, setRenewEndDate] = useState<string>('');
  const [renewNote, setRenewNote] = useState<string>('تمدید یا تغییر شرایط قرارداد کاری');
  const [renewCompletionOverride, setRenewCompletion] = useState<boolean>();
  const [editCompletion, setEditCompletion] = useState(false);
  const [renewInsuranceApplied, setRenewInsuranceApplied] = useState<boolean>(true);
  const [renewInsuranceBasis, setRenewInsuranceBasis] =
    useState<PerContractInsuranceBasis>('retired_exempt');
  const [renewInsuranceReason, setRenewInsuranceReason] = useState<string>('');
  const [renewInsuranceError, setRenewInsuranceError] = useState<string | null>(null);

  // ویرایش مستقیم تاریخ شروع/پایان/وضعیت و وضعیت بیمه یک سابقه در تاریخچه قراردادهای پرسنل
  const [editingHistoryItem, setEditingHistoryItem] = useState<{
    employeeId: string;
    assignment: EmployeeContractAssignment;
    dependency: ContractAssignmentDependencyCheck;
  } | null>(null);
  const [editHisStartDate, setEditHisStartDate] = useState<string>('');
  const [editHisEndDate, setEditHisEndDate] = useState<string>('');
  const [editHisStatus, setEditHisStatus] = useState<ContractAssignmentStatus>('active');
  const [editHisInsuranceApplied, setEditHisInsuranceApplied] = useState<boolean>(true);
  const [editHisInsuranceBasis, setEditHisInsuranceBasis] =
    useState<PerContractInsuranceBasis>('retired_exempt');
  const [editHisInsuranceReason, setEditHisInsuranceReason] = useState<string>('');
  const [editHisNote, setEditHisNote] = useState<string>('');
  const [editHisError, setEditHisError] = useState<string | null>(null);

  // مودال تأیید حذف ایمن یا ابطال کنترل‌شده یک سابقه در تاریخچه قراردادهای پرسنل
  const [deletingHistoryItem, setDeletingHistoryItem] = useState<{
    employeeId: string;
    employeeName: string;
    assignment: EmployeeContractAssignment;
    dependency: ContractAssignmentDependencyCheck;
  } | null>(null);
  const [cancelReasonInput, setCancelReasonInput] = useState<string>('');
  const [cancelReasonError, setCancelReasonError] = useState<string | null>(null);

  // مشاهده و ویرایش مستقیم متن کامل قرارداد اختصاصی همین پرسنل در تب قراردادهای پرسنل (آکاردئون بسته به‌صورت پیش‌فرض)
  const [selectedInlineHistoryId, setSelectedInlineHistoryId] = useState<string | null>(null);
  const [isEditingInlineContract, setIsEditingInlineContract] = useState(false);
  const [inlineContractDraftText, setInlineContractDraftText] = useState('');
  const [isContractAccordionOpen, setIsContractAccordionOpen] = useState(false);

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

  const activeWorkshops = useMemo(() => workshops.filter((w) => w.isActive && !w.archivedAt), [workshops]);
  const activeContracts = useMemo(() => contracts.filter((c) => c.isActive && !c.archivedAt), [contracts]);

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
    return {
      id: `emp-${Date.now()}`,
      workshopId: '',
      groupId: undefined,
      currentContractId: '',
      contractStartDate: '',
      contractEndDate: '',
      contractHistory: [],
      personnelCode: nextPersonnelCode,
      firstName: '',
      lastName: '',
      fullName: '',
      fatherName: '',
      nationalCode: '',
      idNumber: '',
      birthDate: '1374/05/12',
      maritalStatus: 'single',
      childrenCount: 0,
      mobile: '',
      address: 'تهران',
      educationDegree: 'کارشناسی',
      studyField: 'مهندسی',
      jobTitle: 'کارشناس فنی',
      department: 'فنی و اجرایی',
      hireDate: `${currentLaw.year}/01/01`,
      startDate: `${currentLaw.year}/01/01`,
      employmentType: 'contractual',
      contractType: 'full_time',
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
    setPrintingHistoryItem(null);
    setEmpModalTab('info');
    setEmpForm(buildEmptyEmployee());
    setShowAddModal(true);
  };

  const initContractRenewalFields = (emp: Employee) => {
    const activeHis = emp.contractHistory.find((h) => h.status === 'active');
    const actualCurrentContractId = emp.currentContractId || activeHis?.contractId || '';
    const currentAvailable = activeContracts.some(c => c.id === actualCurrentContractId);
    setRenewContractId(currentAvailable ? actualCurrentContractId : '');
    const suggested = computeSuggestedRenewalDates(
      activeHis?.endDate || emp.contractEndDate,
      effectiveYear
    );
    setRenewStartDate(suggested.startDate);
    setRenewEndDate(suggested.endDate);
    setRenewNote('تمدید یا تغییر شرایط قرارداد کاری با حفظ سوابق قبلی');
    setRenewInsuranceApplied(true);
    setRenewCompletion(undefined);
    setRenewInsuranceBasis('retired_exempt');
    setRenewInsuranceReason('');
    setRenewInsuranceError(null);
  };

  const openEditEmployeeForm = (emp: Employee, initialTab: 'info' | 'contracts' = 'info') => {
    setFormError(null);
    setEditingEmployee(emp);
    setPrintingHistoryItem(null);
    const activeHis =
      emp.contractHistory.find((h) => h.status === 'active') || emp.contractHistory[0] || null;
    setSelectedInlineHistoryId(activeHis ? activeHis.id : null);
    setIsEditingInlineContract(false);
    setInlineContractDraftText('');
    setIsContractAccordionOpen(false);
    setEmpModalTab(initialTab);
    const split = splitPersianFullName(emp);
    setEmpForm({
      ...emp,
      firstName: split.firstName,
      lastName: split.lastName,
    });
    initContractRenewalFields(emp);
    setShowAddModal(true);
  };

  const openEmployeeDetails = (emp: Employee) => {
    openEditEmployeeForm(emp, 'contracts');
  };

  useEffect(() => {
    if (!externalOpenEmployeeId?.employeeId) return;
    const foundEmp = employees.find((e) => e.id === externalOpenEmployeeId.employeeId);
    if (foundEmp) {
      openEditEmployeeForm(foundEmp, 'contracts');
    }
  }, [externalOpenEmployeeId?.signal, externalOpenEmployeeId?.employeeId]);

  const liveEditingEmployee = editingEmployee
    ? employees.find(e => e.id === editingEmployee.id) || editingEmployee
    : null;
  const renewalSource = liveEditingEmployee?.contractHistory.find(
    h => h.status === 'active' && h.contractId === renewContractId
  );
  const renewCompletion = renewCompletionOverride ??
    (renewalSource?.insuranceApplied !== false && !!renewalSource?.completeInsuranceMonth);

  const handleEmployeeFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const fName = (empForm.firstName || '').trim();
    const lName = (empForm.lastName || '').trim();
    const combinedFullName = fName && lName ? `${fName} ${lName}` : (empForm.fullName || `${fName} ${lName}`).trim();

    if (!combinedFullName || !empForm.fatherName.trim() || !empForm.nationalCode.trim()) {
      setFormError('لطفاً نام، نام خانوادگی، نام پدر و کد ملی را تکمیل نمایید.');
      return;
    }

    const chosenWorkshop = empForm.workshopId
      ? workshops.find((w) => w.id === empForm.workshopId)
      : undefined;
    const chosenContract = empForm.currentContractId
      ? contracts.find((c) => c.id === empForm.currentContractId)
      : undefined;

    // تاریخ شروع و پایان قرارداد اختصاصی این پرسنل (کاملاً مستقل از الگوی قرارداد و سایر پرسنل)
    const defaultRange = computeSuggestedRenewalDates(undefined, effectiveYear);
    const derivedContractStart = chosenContract
      ? (empForm.contractStartDate || chosenContract.validFrom || defaultRange.startDate).trim()
      : '';
    const derivedContractEnd = chosenContract
      ? (empForm.contractEndDate || chosenContract.validTo || defaultRange.endDate).trim()
      : '';

    if (chosenContract) {
      if (!derivedContractStart || !derivedContractEnd) {
        setFormError('لطفاً تاریخ شروع و تاریخ پایان قرارداد اختصاصی این پرسنل را وارد نمایید.');
        return;
      }
      if (compareJalaliDates(derivedContractStart, derivedContractEnd) > 0) {
        setFormError('تاریخ پایان قرارداد نمی‌تواند قبل از تاریخ شروع قرارداد باشد.');
        return;
      }
    }

    const buildHistoricalSnapshot = (
      cnt: EmploymentContractTemplate,
      ws: Workshop | undefined,
      noteText: string,
      startDt: string,
      endDt: string
    ): EmployeeContractAssignment => {
      const daysList =
        cnt.workingDaysList && cnt.workingDaysList.length > 0
          ? [...cnt.workingDaysList]
          : getDefaultWorkingDaysList(cnt.workingDaysPerWeek || 6);
      return {
        id: `his-${empForm.id}-${Date.now()}`,
        contractId: cnt.id,
        contractTitle: cnt.title,
        contractCode: cnt.code,
        workshopId: ws?.id || '',
        workshopName: ws?.name || 'تعیین نشده',
        startDate: startDt,
        endDate: endDt,
        status: 'active',
        baseMonthlySnapshot: cnt.baseMonthlySalary,
        weeklyWorkHoursSnapshot: cnt.weeklyWorkHours,
        dailyWorkHoursSnapshot: getContractDailyWorkHours(cnt, currentLaw),
        workingDaysPerWeekSnapshot: daysList.length,
        workingDaysListSnapshot: daysList,
        partTimeCoefficientSnapshot: Number(
          calculateContractPartTimeCoefficient(cnt.weeklyWorkHours).toFixed(4)
        ),
        payBasisSnapshot: cnt.payBasis || (cnt.contractType === 'hourly' ? 'hourly' : 'monthly'),
        shiftPatternSnapshot: cnt.shiftPattern || 'fixed_morning',
        shiftRotationSnapshot: cnt.shiftRotationType,
        methodSnapshot: cnt.method,
        contractTypeSnapshot: cnt.contractType,
        referenceYearSnapshot: cnt.referenceYear,
        hourlyRateSnapshot: cnt.hourlyRate,
        seniorityMonthlySnapshot: cnt.seniorityMonthlySalary,
        housingSnapshot: cnt.housingOverride,
        grocerySnapshot: cnt.groceryOverride,
        marriageSnapshot: cnt.marriageOverride,
        specialConditionsSnapshot: cnt.specialConditions,
        contractBodyTextSnapshot: cnt.contractBodyText,
        employeeFullNameSnapshot: combinedFullName,
        fatherNameSnapshot: empForm.fatherName.trim(),
        nationalCodeSnapshot: empForm.nationalCode.trim(),
        idNumberSnapshot: empForm.idNumber.trim(),
        birthDateSnapshot: empForm.birthDate.trim(),
        personnelCodeSnapshot: empForm.personnelCode.trim(),
        jobTitleSnapshot: empForm.jobTitle.trim(),
        departmentSnapshot: empForm.department.trim(),
        maritalStatusSnapshot: empForm.maritalStatus,
        childrenCountSnapshot: empForm.childrenCount,
        employerNameSnapshot: ws?.employerName || '',
        workshopSocialSecurityCodeSnapshot: ws?.socialSecurityCode || '',
        workshopNationalIdSnapshot: ws?.nationalId || '',
        workshopAddressSnapshot: ws?.address || '',
        workshopPhoneSnapshot: ws?.phone || '',
        insuranceApplied: true,
        insuranceBasis: 'statutory',
        note: noteText,
        assignedAt: startDt,
      };
    };

    let nextHistory: EmployeeContractAssignment[] = [...(liveEditingEmployee?.contractHistory || empForm.contractHistory || [])];

    if (!liveEditingEmployee) {
      if (chosenContract) {
        nextHistory = [
          buildHistoricalSnapshot(
            chosenContract,
            chosenWorkshop,
            'قرارداد اولیه بدو ثبت پرونده',
            derivedContractStart,
            derivedContractEnd
          ),
        ];
      }
    } else {
      const contractChanged = (liveEditingEmployee.currentContractId || '') !== (empForm.currentContractId || '');
      const workshopChanged = (liveEditingEmployee.workshopId || '') !== (empForm.workshopId || '');
      const datesChanged =
        (liveEditingEmployee.contractStartDate || '') !== derivedContractStart ||
        (liveEditingEmployee.contractEndDate || '') !== derivedContractEnd;
      const hasActiveEntry = nextHistory.some((h) => h.status === 'active');

      if (chosenContract) {
        if (contractChanged || workshopChanged || !hasActiveEntry) {
          nextHistory = nextHistory.map((h) =>
            h.status === 'active' ? { ...h, status: 'replaced' as const } : h
          );
          nextHistory.push(
            buildHistoricalSnapshot(
              chosenContract,
              chosenWorkshop,
              workshopChanged && !contractChanged && chosenWorkshop
                ? `انتقال کارگاه به «${chosenWorkshop.name}» با حفظ سوابق قبلی`
                : 'تغییر یا اتصال قرارداد کاری در پرونده پرسنلی',
              derivedContractStart,
              derivedContractEnd
            )
          );
        } else if (datesChanged) {
          // تغییر تاریخ فقط برای قرارداد فعال این پرسنل است.
          nextHistory = nextHistory.map((h) =>
            h.status === 'active'
              ? {
                  ...h,
                  startDate: derivedContractStart,
                  endDate: derivedContractEnd,
                  updatedAt: new Date().toISOString(),
                }
              : h
          );
        }
      } else if (contractChanged && hasActiveEntry) {
        // در صورت قطع اتصال قرارداد فعال، سابقه قبلی بدون حذف حفظ می‌شود
        nextHistory = nextHistory.map((h) =>
          h.status === 'active' ? { ...h, status: 'terminated' as const } : h
        );
      }
    }

    const splitResolved = splitPersianFullName({
      fullName: combinedFullName,
      firstName: fName,
      lastName: lName,
    });

    const sanitizedEmployee: Employee = {
      ...empForm,
      firstName: splitResolved.firstName,
      lastName: splitResolved.lastName,
      fullName: combinedFullName,
      workshopId: chosenWorkshop?.id || '',
      groupId: empForm.groupId?.trim() || undefined,
      currentContractId: chosenContract?.id || '',
      contractStartDate: derivedContractStart,
      contractEndDate: derivedContractEnd,
      contractType: chosenContract?.contractType || empForm.contractType,
      contractHistory: nextHistory,
      agreedBaseMonthly: undefined,
      agreedSeniorityMonthly: undefined,
      isSeedData: false,
    };

    onSaveEmployee(sanitizedEmployee);
    setShowAddModal(false);
    showNotice(
      'success',
      editingEmployee
        ? `اطلاعات پرسنلی «${sanitizedEmployee.fullName}» (کارگاه: ${chosenWorkshop?.name || 'تعیین نشده'} · قرارداد: ${chosenContract?.title || 'بدون قرارداد'}) با موفقیت به‌روزرسانی شد.`
        : `کارمند جدید «${sanitizedEmployee.fullName}» با کد پرسنلی ${toPersianDigits(sanitizedEmployee.personnelCode)} ثبت شد${chosenContract ? ` و به قرارداد «${chosenContract.title}» متصل گردید` : ' (بدون قرارداد متصل؛ قابل اتصال در هر زمان)'}.`
    );
  };

  const handleRenewContractSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setRenewInsuranceError(null);
    const targetEmpId = editingEmployee?.id || detailEmployeeId;
    const chosenCnt = contracts.find((c) => c.id === renewContractId && !c.archivedAt);
    if (!targetEmpId || !chosenCnt) {
      setRenewInsuranceError('لطفاً یک قرارداد معتبر از لیست قراردادها انتخاب نمایید.');
      return;
    }

    const trimmedStart = renewStartDate.trim();
    const trimmedEnd = renewEndDate.trim();
    if (!trimmedStart || !trimmedEnd) {
      setRenewInsuranceError('لطفاً تاریخ شروع و تاریخ پایان دوره جدید قرارداد را وارد نمایید.');
      return;
    }
    if (compareJalaliDates(trimmedStart, trimmedEnd) > 0) {
      setRenewInsuranceError('تاریخ پایان دوره جدید نمی‌تواند قبل از تاریخ شروع آن باشد.');
      return;
    }

    if (!renewInsuranceApplied && !renewInsuranceReason.trim()) {
      setRenewInsuranceError(
        'در صورت انتخاب «اعمال نشود» برای بیمه این قرارداد، درج دلیل و مستندات الزامی است.'
      );
      return;
    }

    const insuranceOptions: ContractInsuranceOptions = renewInsuranceApplied
      ? {
          completeInsuranceMonth: renewCompletion,
          insuranceApplied: true,
          insuranceBasis: 'statutory',
          insuranceReason: undefined,
        }
      : {
          insuranceApplied: false,
          insuranceBasis: renewInsuranceBasis,
          insuranceReason: renewInsuranceReason.trim(),
        };

    onChangeEmployeeContract(
      targetEmpId,
      chosenCnt.id,
      trimmedStart,
      trimmedEnd,
      renewNote.trim(),
      insuranceOptions
    );
    setEmpForm((prev) => ({
      ...prev,
      currentContractId: chosenCnt.id,
      contractType: chosenCnt.contractType,
      contractStartDate: trimmedStart,
      contractEndDate: trimmedEnd,
    }));
    const nextSuggested = computeSuggestedRenewalDates(trimmedEnd, effectiveYear);
    setRenewStartDate(nextSuggested.startDate);
    setRenewEndDate(nextSuggested.endDate);
    setSelectedInlineHistoryId(null);
    setIsEditingInlineContract(false);
    setRenewInsuranceApplied(true);
    setRenewCompletion(undefined);
    setRenewInsuranceBasis('retired_exempt');
    setRenewInsuranceReason('');
    setRenewInsuranceError(null);
    showNotice(
      'success',
      `قرارداد «${chosenCnt.title}» برای بازه ${toPersianDigits(trimmedStart)} تا ${toPersianDigits(trimmedEnd)} با وضعیت بیمه «${
        renewInsuranceApplied
          ? 'اعمال بیمه (مشمول)'
          : `عدم اعمال بیمه — ${getPerContractInsuranceBasisLabel(renewInsuranceBasis)}`
      }» ثبت شد و سوابق قبلی بدون هیچ تغییری محفوظ ماندند.`
    );
  };

  const openEditHistoryModal = (emp: Employee, assignment: EmployeeContractAssignment) => {
    const dep = checkContractAssignmentDependencies({
      employeeId: emp.id,
      assignment,
      finalizedPayslips,
      attendanceRecords,
    });
    setEditingHistoryItem({ employeeId: emp.id, assignment, dependency: dep });
    setEditHisStartDate(assignment.startDate || '');
    setEditHisEndDate(assignment.endDate || '');
    setEditHisStatus(assignment.status);
    const currentInsApplied = assignment.insuranceApplied !== false;
    setEditHisInsuranceApplied(currentInsApplied);
    setEditCompletion(currentInsApplied && !!assignment.completeInsuranceMonth);
    setEditHisInsuranceBasis(
      !currentInsApplied && assignment.insuranceBasis && assignment.insuranceBasis !== 'statutory'
        ? assignment.insuranceBasis
        : 'retired_exempt'
    );
    setEditHisInsuranceReason(!currentInsApplied ? assignment.insuranceReason || '' : '');
    setEditHisNote(assignment.note || '');
    setEditHisError(null);
  };

  const handleSaveEditedHistoryItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHistoryItem || !onUpdateEmployeeContractAssignment) return;
    setEditHisError(null);

    const trimmedStart = editHisStartDate.trim();
    const trimmedEnd = editHisEndDate.trim();
    if (!trimmedStart || !trimmedEnd) {
      setEditHisError('لطفاً تاریخ شروع و تاریخ پایان این قرارداد را مشخص نمایید.');
      return;
    }
    if (compareJalaliDates(trimmedStart, trimmedEnd) > 0) {
      setEditHisError('تاریخ پایان قرارداد نمی‌تواند قبل از تاریخ شروع باشد.');
      return;
    }
    if (!editHisInsuranceApplied && !editHisInsuranceReason.trim()) {
      setEditHisError('در صورت انتخاب «عدم اعمال بیمه»، درج دلیل یا مستند الزامی است.');
      return;
    }

    onUpdateEmployeeContractAssignment(
      editingHistoryItem.employeeId,
      editingHistoryItem.assignment.id,
      {
        startDate: trimmedStart,
        endDate: trimmedEnd,
        status: editHisStatus,
        note: editHisNote.trim(),
        insuranceApplied: editHisInsuranceApplied,
        completeInsuranceMonth: editHisInsuranceApplied && editCompletion,
        insuranceBasis: editHisInsuranceApplied ? 'statutory' : editHisInsuranceBasis,
        insuranceReason: editHisInsuranceApplied ? undefined : editHisInsuranceReason.trim(),
      }
    );

    if (editHisStatus === 'active') {
      setRenewCompletion(undefined);
      setRenewContractId(editingHistoryItem.assignment.contractId);
      setEmpForm((prev) => ({
        ...prev,
        currentContractId: editingHistoryItem.assignment.contractId,
        contractStartDate: trimmedStart,
        contractEndDate: trimmedEnd,
      }));
    }

    const updatedTitle = editingHistoryItem.assignment.contractTitle;
    const insuranceLabel = editHisInsuranceApplied
      ? 'اعمال بیمه'
      : `عدم اعمال بیمه (${getPerContractInsuranceBasisLabel(editHisInsuranceBasis)})`;
    setEditingHistoryItem(null);
    showNotice(
      'success',
      `سابقه قرارداد «${updatedTitle}» (با وضعیت ${insuranceLabel}) صرفاً برای همین پرسنل به‌روزرسانی شد.`
    );
  };

  const openDeleteOrCancelHistoryModal = (emp: Employee, assignment: EmployeeContractAssignment) => {
    const dep = checkContractAssignmentDependencies({
      employeeId: emp.id,
      assignment,
      finalizedPayslips,
      attendanceRecords,
    });
    setDeletingHistoryItem({
      employeeId: emp.id,
      employeeName: emp.fullName,
      assignment,
      dependency: dep,
    });
    setCancelReasonInput('');
    setCancelReasonError(null);
  };

  const handleConfirmDeleteOrCancelHistory = (mode: 'delete' | 'cancel') => {
    if (!deletingHistoryItem || !onDeleteOrCancelEmployeeContractAssignment) return;
    if (mode === 'cancel' && !cancelReasonInput.trim()) {
      setCancelReasonError('لطفاً علت ابطال/غیرفعال‌سازی سابقه قرارداد را وارد نمایید.');
      return;
    }
    onDeleteOrCancelEmployeeContractAssignment(
      deletingHistoryItem.employeeId,
      deletingHistoryItem.assignment.id,
      mode,
      cancelReasonInput.trim()
    );
    const title = deletingHistoryItem.assignment.contractTitle;
    setDeletingHistoryItem(null);
    showNotice(
      'success',
      mode === 'delete'
        ? `سابقه اشتباه قرارداد «${title}» از تاریخچه این پرسنل حذف شد (بدون اثر بر الگوی قرارداد یا سایر پرسنل).`
        : `سابقه قرارداد «${title}» به حالت «ابطال‌شده با حفظ سوابق مالی» تغییر یافت و از محاسبات آینده خارج شد.`
    );
  };

  const handleAttemptDeleteEmployee = (emp: Employee) => {
    if (!window.confirm('حذف دائمی پرونده «' + emp.fullName + '» در صورت نداشتن سابقه؟')) return;
    const result = onDeleteEmployeeWithoutHistory(emp.id);
    if (!result?.deleted) {
      showNotice('warning', 'به دلیل وجود سابقه (' + (result?.reason || 'وابستگی') + ') حذف ممکن نیست. از انتقال به آرشیو استفاده کنید.');
      return;
    }
    showNotice('success', `کارمند «${emp.fullName}» (فاقد سابقه مالی و کارکرد) با موفقیت حذف شد.`);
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
        `حذف کارگاه «${ws.name}» مجاز نیست: ${toPersianDigits(linkedEmployeesCount)} کارمند و ${toPersianDigits(linkedPayslipsCount)} فیش قطعی به این کارگاه متصل هستند. برای حفظ سوابق، از «انتقال به آرشیو» استفاده کنید.`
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
    if (e.archivedAt) return false;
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
    if (ws.archivedAt) return false;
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
  const seniorityPreview = resolveSeniorityBase(empForm, currentLaw, selectedFormContract, null, effectiveYear);

  const activeInlineHistoryEntry: EmployeeContractAssignment | null = useMemo(() => {
    if (!liveEditingEmployee) return null;
    if (liveEditingEmployee.contractHistory.length > 0) {
      const explicit = selectedInlineHistoryId
        ? liveEditingEmployee.contractHistory.find((h) => h.id === selectedInlineHistoryId)
        : undefined;
      if (explicit) return explicit;
      return (
        liveEditingEmployee.contractHistory.find((h) => h.status === 'active') ||
        liveEditingEmployee.contractHistory[0]
      );
    }
    const fallbackCnt = contracts.find((c) => c.id === liveEditingEmployee.currentContractId);
    if (!fallbackCnt) return null;
    const empWs = workshops.find((w) => w.id === liveEditingEmployee.workshopId);
    return {
      id: `inline-virtual-${liveEditingEmployee.id}-${fallbackCnt.id}`,
      contractId: fallbackCnt.id,
      contractTitle: fallbackCnt.title,
      contractCode: fallbackCnt.code,
      workshopId: empWs?.id || '',
      workshopName: empWs?.name || 'تعیین نشده',
      startDate: liveEditingEmployee.contractStartDate || fallbackCnt.validFrom,
      endDate: liveEditingEmployee.contractEndDate || fallbackCnt.validTo,
      status: 'active',
      baseMonthlySnapshot: fallbackCnt.baseMonthlySalary,
      weeklyWorkHoursSnapshot: fallbackCnt.weeklyWorkHours,
      dailyWorkHoursSnapshot: getContractDailyWorkHours(fallbackCnt, currentLaw),
      workingDaysPerWeekSnapshot: getContractWorkingDaysPerWeek(fallbackCnt),
      partTimeCoefficientSnapshot: Number(
        calculateContractPartTimeCoefficient(fallbackCnt.weeklyWorkHours).toFixed(4)
      ),
      payBasisSnapshot: fallbackCnt.payBasis,
      shiftPatternSnapshot: fallbackCnt.shiftPattern,
      shiftRotationSnapshot: fallbackCnt.shiftRotationType,
      methodSnapshot: fallbackCnt.method,
      contractTypeSnapshot: fallbackCnt.contractType,
      referenceYearSnapshot: fallbackCnt.referenceYear,
      contractBodyTextSnapshot: fallbackCnt.contractBodyText,
      assignedAt: liveEditingEmployee.contractStartDate || fallbackCnt.validFrom,
    };
  }, [liveEditingEmployee, selectedInlineHistoryId, contracts, workshops, currentLaw]);

  const inlinePopulatedContract = useMemo(() => {
    if (!liveEditingEmployee || !activeInlineHistoryEntry) return null;
    return generatePopulatedHistoricalContractDocument({
      historyEntry: activeInlineHistoryEntry,
      employee: liveEditingEmployee,
      contractTemplate: contracts.find((c) => c.id === activeInlineHistoryEntry.contractId),
      workshop: workshops.find(
        (w) => w.id === (activeInlineHistoryEntry.workshopId || liveEditingEmployee.workshopId)
      ),
      law: currentLaw,
    });
  }, [liveEditingEmployee, activeInlineHistoryEntry, contracts, workshops, currentLaw]);

  const handleStartEditInlineContract = () => {
    if (!inlinePopulatedContract) return;
    setIsContractAccordionOpen(true);
    setInlineContractDraftText(inlinePopulatedContract.bodyText);
    setIsEditingInlineContract(true);
  };

  const handleSaveInlineContractText = () => {
    if (!liveEditingEmployee || !activeInlineHistoryEntry) return;
    const trimmed = inlineContractDraftText.trim();
    if (!trimmed) {
      showNotice('error', 'متن قرارداد نمی‌تواند خالی باشد.');
      return;
    }

    const existsInHistory = liveEditingEmployee.contractHistory.some(
      (h) => h.id === activeInlineHistoryEntry.id
    );
    const updatedAt = new Date().toISOString();
    const updatedHistory: EmployeeContractAssignment[] = existsInHistory
      ? liveEditingEmployee.contractHistory.map((h) =>
          h.id === activeInlineHistoryEntry.id
            ? {
                ...h,
                customFullContractText: trimmed,
                customContractTextUpdatedAt: updatedAt,
              }
            : h
        )
      : [
          {
            ...activeInlineHistoryEntry,
            id: `his-${liveEditingEmployee.id}-${Date.now()}`,
            customFullContractText: trimmed,
            customContractTextUpdatedAt: updatedAt,
          },
          ...liveEditingEmployee.contractHistory,
        ];

    const updatedEmployee: Employee = {
      ...liveEditingEmployee,
      contractHistory: updatedHistory,
      isSeedData: false,
    };
    onSaveEmployee(updatedEmployee);
    setEditingEmployee(updatedEmployee);
    if (!existsInHistory && updatedHistory[0]) {
      setSelectedInlineHistoryId(updatedHistory[0].id);
    }
    setIsEditingInlineContract(false);
    showNotice(
      'success',
      `متن اختصاصی قرارداد «${activeInlineHistoryEntry.contractTitle}» صرفاً برای «${liveEditingEmployee.fullName}» ذخیره و تأیید شد (بدون تغییر در قالب‌ها یا سایر پرسنل).`
    );
  };

  const handleResetInlineContractText = () => {
    if (!liveEditingEmployee || !activeInlineHistoryEntry) return;
    const updatedHistory = liveEditingEmployee.contractHistory.map((h) =>
      h.id === activeInlineHistoryEntry.id
        ? {
            ...h,
            customFullContractText: undefined,
            customContractTextUpdatedAt: undefined,
          }
        : h
    );
    const updatedEmployee: Employee = {
      ...liveEditingEmployee,
      contractHistory: updatedHistory,
      isSeedData: false,
    };
    onSaveEmployee(updatedEmployee);
    setEditingEmployee(updatedEmployee);
    setIsEditingInlineContract(false);
    showNotice(
      'success',
      `متن قرارداد «${liveEditingEmployee.fullName}» به نسخه خودکار هماهنگ با مشخصات پرونده بازنشانی شد.`
    );
  };

  const handlePrintHistoricalContract = (
    assignment: EmployeeContractAssignment,
    employee: Employee
  ) => {
    const fallbackContract = contracts.find((c) => c.id === assignment.contractId);
    const fallbackWorkshop = workshops.find((w) => w.id === assignment.workshopId);
    const populatedDoc = generatePopulatedHistoricalContractDocument({
      historyEntry: assignment,
      employee,
      contractTemplate: fallbackContract,
      workshop: fallbackWorkshop,
      law: currentLaw,
    });

    const prevIframe = document.getElementById('nasim-contract-print-iframe');
    if (prevIframe && prevIframe.parentNode) {
      prevIframe.parentNode.removeChild(prevIframe);
    }

    const iframe = document.createElement('iframe');
    iframe.id = 'nasim-contract-print-iframe';
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '960px';
    iframe.style.height = '760px';
    iframe.style.opacity = '0';
    iframe.style.pointerEvents = 'none';
    iframe.style.border = '0';
    iframe.style.zIndex = '-9999';
    document.body.appendChild(iframe);

    const removeContractIframe = () => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    };

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      removeContractIframe();
      return;
    }

    const escapedText = populatedDoc.bodyText
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    doc.open();
    doc.write(`<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>قرارداد کار - ${assignment.employeeFullNameSnapshot || employee.fullName} - ${assignment.contractCode}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm; }
    body {
      font-family: 'Vazirmatn', 'Tahoma', sans-serif;
      direction: rtl;
      color: #0f172a;
      line-height: 1.85;
      font-size: 12.5px;
      margin: 0;
      padding: 0;
    }
    .doc-box {
      border: 2px solid #163B6D;
      border-radius: 10px;
      padding: 18px 22px;
      white-space: pre-wrap;
    }
  </style>
</head>
<body>
  <div class="doc-box">${escapedText}</div>
</body>
</html>`);
    doc.close();

    setTimeout(() => {
      const win = iframe.contentWindow;
      if (!win) {
        removeContractIframe();
        return;
      }
      win.addEventListener(
        'afterprint',
        () => {
          setTimeout(removeContractIframe, 1200);
        },
        { once: true }
      );
      win.focus();
      win.print();
      setTimeout(removeContractIframe, 60000);
    }, 300);
  };

  return (
    <div className="space-y-4">
      {/* کارت عنوان متمایز و کم‌ارتفاع منوی پرسنل یا کارگاه‌ها */}
      <div className="bg-gradient-to-l from-[#12335D] to-[#1D4E89] dark:from-[#0F294A] dark:to-[#183C6E] text-white rounded-2xl border border-[#1E4F8A]/40 shadow-sm px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        {activeSubTab === 'personnel' ? (
          showAddModal ? (
            <>
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 text-sky-200 flex items-center justify-center shrink-0">
                  <Edit3 className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-xs sm:text-base font-extrabold text-white truncate">
                    {liveEditingEmployee
                      ? `پرونده پرسنلی: ${liveEditingEmployee.fullName}`
                      : `ثبت کارمند جدید (کد پرسنلی: ${toPersianDigits(empForm.personnelCode)})`}
                  </h2>
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 text-sky-200 flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4" />
                </div>
                <h2 className="text-xs sm:text-base font-extrabold text-white truncate">
                  پرسنل و اشخاص ({toPersianDigits(employees.filter(e => !e.archivedAt).length)} نفر)
                </h2>
              </div>
              <button
                onClick={openNewEmployeeForm}
                className="inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 h-9 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white border border-emerald-400/30 text-xs font-bold shadow-xs transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                <UserPlus className="w-4 h-4" />
                <span>ثبت کارمند جدید</span>
              </button>
            </>
          )
        ) : (
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 text-sky-200 flex items-center justify-center shrink-0">
              <Building2 className="w-4 h-4" />
            </div>
            <h2 className="text-xs sm:text-base font-extrabold text-white truncate">
              مدیریت کارگاه‌ها و شرکت‌ها ({toPersianDigits(workshops.filter(w => !w.archivedAt).length)} کارگاه)
            </h2>
          </div>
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
        showAddModal ? (
          /* صفحه مستقل داخلی ویرایش / ثبت پرونده پرسنلی با دو تب «اطلاعات» و «قراردادها» */
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-6 space-y-5 shadow-xs">
            {/* نوار عنوان صفحه مستقل و دکمه قرمز بازگشت به لیست پرسنل */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-3.5 border-b border-slate-200 dark:border-slate-800 gap-3">
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  {liveEditingEmployee
                    ? `ویرایش پرونده پرسنلی: ${liveEditingEmployee.fullName}`
                    : `ثبت کارمند جدید (کد پرسنلی خودکار: ${toPersianDigits(empForm.personnelCode)})`}
                </h3>
                <p className="text-xs text-slate-500 mt-1">
                  {liveEditingEmployee
                    ? `کد پرسنلی: ${toPersianDigits(liveEditingEmployee.personnelCode)} · کد ملی: ${toPersianDigits(liveEditingEmployee.nationalCode)} · کارگاه فعلی: ${
                        workshops.find((w) => w.id === liveEditingEmployee.workshopId)?.name || '—'
                      }`
                    : 'مشخصات فردی، شغلی، بانکی و قرارداد اولیه کارمند را در فرم زیر تکمیل و ذخیره کنید.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowAddModal(false);
                  setPrintingHistoryItem(null);
                }}
                className="inline-flex items-center justify-center gap-2 px-4 h-9 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-xs transition-colors cursor-pointer shrink-0 self-start sm:self-auto"
              >
                <ArrowRight className="w-4 h-4" />
                <span>بازگشت به لیست پرسنل</span>
              </button>
            </div>

            {/* دو تب صفحه مستقل پرونده پرسنلی: ۱. اطلاعات ۲. قراردادها */}
            <div className="grid grid-cols-2 gap-2 p-1.5 bg-slate-100 dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => {
                  setEmpModalTab('info');
                  setPrintingHistoryItem(null);
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                  empModalTab === 'info'
                    ? 'bg-[#163B6D] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5 shrink-0" />
                <span>اطلاعات پرسنل</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEmpModalTab('contracts');
                  setPrintingHistoryItem(null);
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-extrabold transition-all cursor-pointer ${
                  empModalTab === 'contracts'
                    ? 'bg-[#163B6D] text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/60'
                }`}
              >
                <History className="w-3.5 h-3.5 shrink-0" />
                <span>
                  قراردادهای پرسنل
                  {liveEditingEmployee
                    ? ` (${toPersianDigits(liveEditingEmployee.contractHistory.length)})`
                    : ''}
                </span>
              </button>
            </div>

            {formError && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 text-rose-800 dark:text-rose-200 text-xs font-bold">
                {formError}
              </div>
            )}

            {empModalTab === 'info' ? (
              <form onSubmit={handleEmployeeFormSubmit} className="space-y-4">
                {/* بخش اختیاری اتصال کارمند به کارگاه و الگوی قرارداد کاری با تاریخ شروع و پایان اختصاصی همین پرسنل */}
                <div className="p-3.5 sm:p-4 rounded-xl bg-blue-50/60 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-extrabold text-[#163B6D] dark:text-sky-300 flex items-center gap-1.5">
                      <FileSignature className="w-4 h-4 shrink-0" />
                      <span>اتصال کارمند به کارگاه و قرارداد کاری (اختیاری)</span>
                    </div>
                    <span className="text-[11px] text-slate-600 dark:text-slate-400">
                      تاریخ شروع و پایان قرارداد اختصاصی همین پرسنل است و حتی می‌تواند چندساله باشد
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-xs font-bold mb-1">کارگاه محل اشتغال</label>
                      <select
                        value={empForm.workshopId}
                        onChange={(e) => setEmpForm({ ...empForm, workshopId: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-blue-300 dark:border-blue-800 bg-white dark:bg-slate-900 text-xs font-bold"
                      >
                        <option value="">— انتخاب کارگاه (اختیاری) —</option>
                        {workshops
                          .filter((w) => (w.isActive && !w.archivedAt) || w.id === empForm.workshopId)
                          .map((ws) => (
                            <option key={ws.id} value={ws.id}>
                              {ws.name} {!ws.isActive ? '(غیرفعال)' : ''}
                            </option>
                          ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold mb-1">الگوی قرارداد کاری</label>
                      <select
                        value={empForm.currentContractId}
                        onChange={(e) => {
                          const nextCntId = e.target.value;
                          const cnt = contracts.find((c) => c.id === nextCntId);
                          const fallbackRange = computeSuggestedRenewalDates(undefined, effectiveYear);
                          setEmpForm({
                            ...empForm,
                            currentContractId: nextCntId,
                            contractType: cnt?.contractType || empForm.contractType,
                            contractStartDate: cnt
                              ? empForm.contractStartDate || cnt.validFrom || fallbackRange.startDate
                              : '',
                            contractEndDate: cnt
                              ? empForm.contractEndDate || cnt.validTo || fallbackRange.endDate
                              : '',
                          });
                        }}
                        className="w-full px-3 py-2 rounded-lg border border-blue-300 dark:border-blue-800 bg-white dark:bg-slate-900 text-xs font-bold"
                      >
                        <option value="">انتخاب قرارداد</option>
                        {contracts
                          .filter((c) => (c.isActive && !c.archivedAt) || c.id === empForm.currentContractId)
                          .map((cnt) => (
                            <option key={cnt.id} value={cnt.id}>
                              {cnt.title} ({cnt.code})
                            </option>
                          ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold mb-1 text-slate-700 dark:text-slate-200">
                        تاریخ شروع قرارداد (اختصاصی پرسنل)
                      </label>
                      {empForm.currentContractId ? (
                        <PersianDatePicker
                          value={empForm.contractStartDate}
                          onChange={(val) => setEmpForm({ ...empForm, contractStartDate: val })}
                          ariaLabel="تاریخ شروع قرارداد پرسنل"
                          inputClassName="py-2 bg-white dark:bg-slate-900 border-blue-300 dark:border-blue-800"
                        />
                      ) : (
                        <div className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/80 text-xs font-bold tabular-nums text-slate-500">
                          — (بدون قرارداد)
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-bold mb-1 text-slate-700 dark:text-slate-200">
                        تاریخ پایان قرارداد (اختصاصی پرسنل)
                      </label>
                      {empForm.currentContractId ? (
                        <PersianDatePicker
                          value={empForm.contractEndDate}
                          onChange={(val) => setEmpForm({ ...empForm, contractEndDate: val })}
                          ariaLabel="تاریخ پایان قرارداد پرسنل"
                          inputClassName="py-2 bg-white dark:bg-slate-900 border-blue-300 dark:border-blue-800"
                        />
                      ) : (
                        <div className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-800/80 text-xs font-bold tabular-nums text-slate-500">
                          — (بدون قرارداد)
                        </div>
                      )}
                    </div>
                  </div>

                  {selectedFormContract ? (
                    <div className="p-3 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-blue-200 dark:border-blue-800 text-xs text-slate-700 dark:text-slate-300">
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                        <div>
                          <span className="text-slate-500 block text-[11px]">ساعات هفتگی / روزانه:</span>
                          <strong className="tabular-nums">
                            {toPersianDigits(selectedFormContract.weeklyWorkHours)} ساعت (
                            {toPersianDigits(
                              getContractDailyWorkHours(selectedFormContract, currentLaw).toFixed(2)
                            )}{' '}
                            روزانه)
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[11px]">روزهای هفته و ضریب پاره‌وقت:</span>
                          <strong className="tabular-nums">
                            {toPersianDigits(getContractWorkingDaysPerWeek(selectedFormContract))} روز |{' '}
                            {toPersianDigits(
                              formatPartTimeCoefficientPercent(selectedFormContract.weeklyWorkHours)
                            )}
                            ٪
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[11px]">الگوی شیفت:</span>
                          <strong className="truncate block">
                            {getShiftPatternLabel(selectedFormContract.shiftPattern)}
                          </strong>
                        </div>
                        <div>
                          <span className="text-slate-500 block text-[11px]">مبنای پایه / ساعتی:</span>
                          <strong className="truncate block">
                            {selectedFormContract.payBasis === 'hourly' &&
                            selectedFormContract.hourlyRate
                              ? `${formatToman(selectedFormContract.hourlyRate)} ت/ساعت`
                              : resolveContractBaseDisplay(selectedFormContract)}
                          </strong>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-600 dark:text-slate-400">
                      می‌توانید پرونده پرسنلی را بدون اتصال فوری به کارگاه یا قرارداد ذخیره کنید و بعداً در هر زمان قرارداد را به آن متصل نمایید.
                    </div>
                  )}
                </div>

                {/* ۱۶ فیلد پرسنلی با چیدمان استاندارد و کاملاً ریسپانسیو در موبایل و دسکتاپ */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3.5">
                  <div>
                    <label className="block text-xs font-bold mb-1">نام *</label>
                    <input
                      type="text"
                      value={empForm.firstName ?? splitPersianFullName(empForm).firstName}
                      onChange={(e) => {
                        const nextFirst = e.target.value;
                        const currentLast = empForm.lastName ?? splitPersianFullName(empForm).lastName;
                        setEmpForm({
                          ...empForm,
                          firstName: nextFirst,
                          lastName: currentLast,
                          fullName: `${nextFirst} ${currentLast}`.trim(),
                        });
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">نام خانوادگی *</label>
                    <input
                      type="text"
                      value={empForm.lastName ?? splitPersianFullName(empForm).lastName}
                      onChange={(e) => {
                        const nextLast = e.target.value;
                        const currentFirst = empForm.firstName ?? splitPersianFullName(empForm).firstName;
                        setEmpForm({
                          ...empForm,
                          firstName: currentFirst,
                          lastName: nextLast,
                          fullName: `${currentFirst} ${nextLast}`.trim(),
                        });
                      }}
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
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="block text-xs font-bold">گروه</label>
                      {onNavigateToGroupSettings && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowAddModal(false);
                            onNavigateToGroupSettings();
                          }}
                          className="text-[10.5px] font-bold text-[#163B6D] dark:text-sky-400 hover:underline cursor-pointer"
                        >
                          ثبت گروه در تنظیمات
                        </button>
                      )}
                    </div>
                    <select
                      value={empForm.groupId || ''}
                      onChange={(e) =>
                        setEmpForm({
                          ...empForm,
                          groupId: e.target.value || undefined,
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    >
                      {employeeGroups.length === 0 ? (
                        <option value="">بدون گروه (هنوز گروهی در تنظیمات ثبت نشده است)</option>
                      ) : (
                        <>
                          <option value="">— بدون گروه / انتخاب گروه —</option>
                          {employeeGroups.map((grp) => (
                            <option key={grp.id} value={grp.id}>
                              {grp.name}
                            </option>
                          ))}
                        </>
                      )}
                    </select>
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
                    <SmartNumberInput
                      allowDecimal={false}
                      min={0}
                      max={20}
                      value={empForm.childrenCount}
                      onChange={(val) =>
                        setEmpForm({
                          ...empForm,
                          childrenCount: Math.max(0, Math.round(val)),
                        })
                      }
                      ariaLabel="تعداد فرزندان"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">تاریخ استخدام</label>
                    <PersianDatePicker
                      value={empForm.hireDate}
                      onChange={(val) => setEmpForm({ ...empForm, hireDate: val, startDate: val })}
                      placeholder="1404/01/01"
                      ariaLabel="تاریخ استخدام"
                      inputClassName="py-2 bg-slate-50 dark:bg-slate-800"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">سابقه در همین کارگاه (سال)</label>
                    <SmartNumberInput
                      allowDecimal={true}
                      min={0}
                      max={60}
                      value={empForm.previousYearsExperience}
                      onChange={(val) =>
                        setEmpForm({
                          ...empForm,
                          previousYearsExperience: Math.max(0, val),
                        })
                      }
                      ariaLabel="سابقه در همین کارگاه (سال)"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs tabular-nums"
                    />
                    {(seniorityPreview.tableYear != null || seniorityPreview.warning) && (
                      <div className="mt-1 text-[11px] leading-5 text-slate-600 dark:text-slate-300" aria-live="polite">
                        {seniorityPreview.warning ? <span className="text-amber-700">{seniorityPreview.warning}</span> : <>
                          {seniorityPreview.dailyRial != null
                            ? 'پایه سنوات تجمیعی روزانه ' + formatToman(seniorityPreview.dailyRial / 10) + ' تومان (' + formatToman(seniorityPreview.dailyRial) + ' ریال)'
                            : 'پایه سنوات مبنا'}
                          {' · ۳۰ روز ' + formatToman(seniorityPreview.monthlyToman) + ' تومان'}
                        </>}
                      </div>
                    )}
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
                      <option value="normal">عادی (پلکانی)</option>
                      <option value="free_zone">معاف مناطق آزاد / ویژه</option>
                      <option value="veteran_exempt">معاف ایثارگری (ماده ۵۶)</option>
                      <option value="employer_discretion">معاف با صلاحدید کارفرما</option>
                    </select>
                    {empForm.taxExemptionStatus === 'employer_discretion' && (
                      <p className="text-[10.5px] font-bold text-emerald-700 dark:text-emerald-300 mt-1 leading-relaxed">
                        با انتخاب این گزینه، تمام اقلام حقوق و مزایای این شخص در تب «حقوق و مزایای اشخاص» به‌صورت خودکار از حالت مشمول مالیات خارج می‌شوند.
                      </p>
                    )}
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

                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-4 border-t border-slate-200 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAddModal(false);
                      setPrintingHistoryItem(null);
                    }}
                    className="px-4 h-10 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <ArrowRight className="w-4 h-4" />
                    <span>بازگشت به لیست پرسنل</span>
                  </button>
                  <button
                    type="submit"
                    className="px-5 h-10 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-extrabold cursor-pointer"
                  >
                    ذخیره پرونده پرسنلی
                  </button>
                </div>
              </form>
            ) : liveEditingEmployee ? (
              /* تب دوم در صفحه مستقل ویرایش کارمند: «قراردادهای پرسنل» */
              printingHistoryItem ? (
                /* نمای مستقل داخلی مشاهده و چاپ قرارداد انتخاب‌شده از تاریخچه */
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                        <FileSignature className="w-4 h-4 text-[#163B6D] dark:text-sky-400 shrink-0" />
                        <span>
                          مشاهده و چاپ قرارداد: {printingHistoryItem.assignment.contractTitle} (
                          {printingHistoryItem.assignment.contractCode})
                        </span>
                      </h4>
                      <p className="text-xs text-slate-500 mt-1">
                        کارمند:{' '}
                        {printingHistoryItem.assignment.employeeFullNameSnapshot ||
                          printingHistoryItem.employee.fullName}{' '}
                        · بازه قرارداد: {toPersianDigits(printingHistoryItem.assignment.startDate)} تا{' '}
                        {toPersianDigits(printingHistoryItem.assignment.endDate || '—')}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          handlePrintHistoricalContract(
                            printingHistoryItem.assignment,
                            printingHistoryItem.employee
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold cursor-pointer"
                      >
                        <Printer className="w-4 h-4" />
                        <span>چاپ مستقیم (A4)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPrintingHistoryItem(null)}
                        className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer"
                      >
                        <ArrowRight className="w-4 h-4" />
                        <span>بازگشت به تاریخچه قراردادها</span>
                      </button>
                    </div>
                  </div>

                  <div className="p-4 sm:p-5 rounded-xl bg-slate-50 dark:bg-slate-950 border-2 border-[#163B6D]/30 text-xs leading-7 text-slate-800 dark:text-slate-200 whitespace-pre-wrap font-medium">
                    {
                      generatePopulatedHistoricalContractDocument({
                        historyEntry: printingHistoryItem.assignment,
                        employee: printingHistoryItem.employee,
                        contractTemplate: contracts.find(
                          (c) => c.id === printingHistoryItem.assignment.contractId
                        ),
                        workshop: workshops.find(
                          (w) => w.id === printingHistoryItem.assignment.workshopId
                        ),
                        law: currentLaw,
                      }).bodyText
                    }
                  </div>
                </div>
              ) : liveEditingEmployee.contractHistory.length === 0 &&
                !liveEditingEmployee.currentContractId ? (
                <div className="p-6 sm:p-8 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-4">
                  <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-[#163B6D] dark:text-sky-300 flex items-center justify-center mx-auto">
                    <FileSignature className="w-5 h-5" />
                  </div>
                  <div className="space-y-1 max-w-md mx-auto">
                    <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                      هنوز قراردادی برای «{liveEditingEmployee.fullName}» ثبت یا متصل نشده است
                    </h4>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      می‌توانید در تب «اطلاعات پرسنل» یکی از قراردادهای موجود را به این کارمند متصل کنید یا ابتدا به منوی «تعریف قراردادها» بروید.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setEmpModalTab('info')}
                      className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-extrabold cursor-pointer shadow-xs"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>رفتن به تب اطلاعات پرسنل</span>
                    </button>
                    {onNavigateToContracts && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowAddModal(false);
                          onNavigateToContracts();
                        }}
                        className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>بریم برای تعریف قرارداد</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* ۱. خلاصه جزئیات پرونده پرسنلی و قرارداد فعال */}
                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-extrabold text-[#163B6D] dark:text-sky-300">
                        جزئیات پرونده پرسنلی «{liveEditingEmployee.fullName}»
                      </h4>
                      <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                        تاریخ استخدام: {toPersianDigits(liveEditingEmployee.hireDate || '—')}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 text-xs">
                      <div>
                        <span className="text-slate-500 block text-[11px]">کد پرسنلی:</span>
                        <strong className="tabular-nums">
                          {toPersianDigits(liveEditingEmployee.personnelCode)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[11px]">کد ملی:</span>
                        <strong className="tabular-nums">
                          {toPersianDigits(liveEditingEmployee.nationalCode)}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[11px]">کارگاه محل اشتغال:</span>
                        <strong>
                          {workshops.find((w) => w.id === liveEditingEmployee.workshopId)?.name || 'تعیین نشده'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[11px]">سمت و واحد:</span>
                        <strong>
                          {liveEditingEmployee.jobTitle} ({liveEditingEmployee.department})
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 block text-[11px]">قرارداد فعال فعلی:</span>
                        <strong className="text-emerald-700 dark:text-emerald-400">
                          {contracts.find((c) => c.id === liveEditingEmployee.currentContractId)
                            ?.title || 'بدون قرارداد فعال'}
                        </strong>
                      </div>
                    </div>
                  </div>

                  {/* ۲. تاریخچه کامل قراردادهای کاری (جدول دسکتاپ + کارت موبایل با نمایش وضعیت بیمه اختصاصی هر قرارداد) */}
                  <div className="space-y-2.5">
                    <h4 className="text-xs font-extrabold text-slate-800 dark:text-slate-200">
                      تاریخچه کامل قراردادهای کاری ({toPersianDigits(liveEditingEmployee.contractHistory.length)} سابقه)
                    </h4>

                    {/* جدول دسکتاپ تاریخچه قراردادها */}
                    <div className="hidden md:block overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                      <table className="w-full text-xs border-collapse">
                        <thead>
                          <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                            <th className="py-2.5 px-3 text-right">عنوان و شناسه قرارداد</th>
                            <th className="py-2.5 px-3 text-center">تاریخ شروع</th>
                            <th className="py-2.5 px-3 text-center">تاریخ پایان</th>
                            <th className="py-2.5 px-3 text-center">نوع و روش قرارداد</th>
                            <th className="py-2.5 px-3 text-center">وضعیت قرارداد و بیمه</th>
                            <th className="py-2.5 px-3 text-right">سایر اطلاعات مهم و علت</th>
                            <th className="py-2.5 px-3 text-center">عملیات</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                          {liveEditingEmployee.contractHistory.map((his) => {
                            const cntTemplate = contracts.find((c) => c.id === his.contractId);
                            const methodVal = his.methodSnapshot || cntTemplate?.method || 'labor_law';
                            const typeVal =
                              his.contractTypeSnapshot || cntTemplate?.contractType || 'full_time';
                            const typeLabel =
                              typeVal === 'hourly' || his.payBasisSnapshot === 'hourly'
                                ? 'ساعتی'
                                : typeVal === 'part_time'
                                ? 'پاره‌وقت'
                                : typeVal === 'daily'
                                ? 'روزمزد'
                                : 'تمام‌وقت';
                            const methodLabel = methodVal === 'labor_law' ? 'قانون کار' : 'سفارشی';
                            const isActiveEntry = his.status === 'active';
                            const isInsuranceExempt = his.insuranceApplied === false;
                            const statusLabel = isActiveEntry
                              ? 'فعال'
                              : his.status === 'replaced'
                              ? 'جایگزین‌شده (محفوظ)'
                              : his.status === 'expired'
                              ? 'منقضی'
                              : his.status === 'cancelled'
                              ? 'ابطال‌شده (سوابق محفوظ)'
                              : 'خاتمه‌یافته';
                            return (
                              <tr
                                key={his.id}
                                className={
                                  isActiveEntry
                                    ? 'bg-emerald-50/75 dark:bg-emerald-950/25 hover:bg-emerald-50 dark:hover:bg-emerald-950/35'
                                    : 'bg-rose-50/60 dark:bg-rose-950/20 hover:bg-rose-50/90 dark:hover:bg-rose-950/30'
                                }
                              >
                                <td className="py-2.5 px-3">
                                  <div className="font-bold text-slate-900 dark:text-white">
                                    {his.contractTitle}
                                  </div>
                                  <div className="text-[11px] text-slate-500 font-mono">
                                    {his.contractCode}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-center tabular-nums font-bold">
                                  {toPersianDigits(his.startDate)}
                                </td>
                                <td className="py-2.5 px-3 text-center tabular-nums font-bold">
                                  {toPersianDigits(his.endDate || '—')}
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  <div className="font-bold text-[#163B6D] dark:text-sky-300">
                                    {typeLabel} ({methodLabel})
                                  </div>
                                  <div className="text-[10px] text-slate-500 tabular-nums">
                                    {toPersianDigits(his.weeklyWorkHoursSnapshot)} ساعت/هفته · ضریب{' '}
                                    {toPersianDigits(
                                      formatPartTimeCoefficientPercent(his.weeklyWorkHoursSnapshot)
                                    )}
                                    ٪
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  <div className="flex flex-col items-center gap-1">
                                    <span
                                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                                        isActiveEntry
                                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                          : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                      }`}
                                    >
                                      {statusLabel}
                                    </span>
                                    {isInsuranceExempt ? (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300 text-[10px] font-extrabold">
                                        <ShieldAlert className="w-3 h-3 shrink-0" />
                                        <span>عدم اعمال بیمه ({getPerContractInsuranceBasisLabel(his.insuranceBasis)})</span>
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-300 text-[10px] font-bold">
                                        <ShieldCheck className="w-3 h-3 shrink-0" />
                                        <span>اعمال بیمه</span>
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                                  <div>
                                    <strong>کارگاه:</strong> {his.workshopName || 'تعیین نشده'}
                                  </div>
                                  <div>
                                    <strong>نوبت‌کاری:</strong>{' '}
                                    {getShiftRotationLabel(his.shiftRotationSnapshot)}
                                    {his.baseMonthlySnapshot
                                      ? ` · حق مبنا: ${formatToman(his.baseMonthlySnapshot)} تومان`
                                      : ''}
                                  </div>
                                  {isInsuranceExempt && his.insuranceReason && (
                                    <div className="text-amber-800 dark:text-amber-300 font-semibold">
                                      <strong>مستند عدم بیمه:</strong> {his.insuranceReason}
                                    </div>
                                  )}
                                  {his.status === 'cancelled' && his.cancellationReason && (
                                    <div className="text-rose-700 dark:text-rose-300 font-semibold">
                                      <strong>علت ابطال:</strong> {his.cancellationReason}
                                    </div>
                                  )}
                                  {his.note && <div className="text-slate-500">{his.note}</div>}
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  <div className="flex items-center justify-center gap-1 flex-wrap">
                                    <button
                                      type="button"
                                      onClick={() => openEditHistoryModal(liveEditingEmployee, his)}
                                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-900/50 border border-amber-300/80 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-[11px] font-bold cursor-pointer"
                                      title="ویرایش تاریخ شروع، تاریخ پایان و وضعیت این قرارداد"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                      <span>ویرایش</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setPrintingHistoryItem({
                                          assignment: his,
                                          employee: liveEditingEmployee,
                                        })
                                      }
                                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#163B6D] hover:bg-[#102C54] text-white text-[11px] font-bold cursor-pointer shadow-xs"
                                      title="مشاهده و چاپ متن کامل این قرارداد"
                                    >
                                      <Printer className="w-3.5 h-3.5" />
                                      <span>چاپ</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openDeleteOrCancelHistoryModal(liveEditingEmployee, his)}
                                      className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-900/50 border border-rose-300/80 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] font-bold cursor-pointer"
                                      title="حذف رکورد اشتباه یا ابطال کنترل‌شده (با بررسی وابستگی مالی)"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                      <span>حذف</span>
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* نمای کارت موبایل تاریخچه قراردادها (بدون اسکرول افقی) */}
                    <div className="md:hidden space-y-2.5">
                      {liveEditingEmployee.contractHistory.map((his) => {
                        const cntTemplate = contracts.find((c) => c.id === his.contractId);
                        const methodVal = his.methodSnapshot || cntTemplate?.method || 'labor_law';
                        const typeVal =
                          his.contractTypeSnapshot || cntTemplate?.contractType || 'full_time';
                        const typeLabel =
                          typeVal === 'hourly' || his.payBasisSnapshot === 'hourly'
                            ? 'ساعتی'
                            : typeVal === 'part_time'
                            ? 'پاره‌وقت'
                            : typeVal === 'daily'
                            ? 'روزمزد'
                            : 'تمام‌وقت';
                        const methodLabel = methodVal === 'labor_law' ? 'قانون کار' : 'سفارشی';
                        const isActiveEntry = his.status === 'active';
                        const isInsuranceExempt = his.insuranceApplied === false;
                        const mobileStatusLabel = isActiveEntry
                          ? 'فعال'
                          : his.status === 'replaced'
                          ? 'جایگزین‌شده'
                          : his.status === 'expired'
                          ? 'منقضی'
                          : his.status === 'cancelled'
                          ? 'ابطال‌شده'
                          : 'خاتمه‌یافته';
                        return (
                          <div
                            key={his.id}
                            className={`p-3.5 rounded-xl border space-y-2 text-xs ${
                              isActiveEntry
                                ? 'border-emerald-300 dark:border-emerald-700 bg-emerald-50/75 dark:bg-emerald-950/25'
                                : 'border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/20'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <div className="font-extrabold text-slate-900 dark:text-white">
                                  {his.contractTitle}
                                </div>
                                <div className="text-[11px] text-slate-500 font-mono">
                                  {his.contractCode}
                                </div>
                              </div>
                              <div className="flex flex-col items-end gap-1 shrink-0">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                    isActiveEntry
                                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                      : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                                  }`}
                                >
                                  {mobileStatusLabel}
                                </span>
                                {isInsuranceExempt ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300 text-[10px] font-extrabold">
                                    <ShieldAlert className="w-3 h-3 shrink-0" />
                                    <span>عدم اعمال بیمه</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-100 text-sky-900 dark:bg-sky-950/60 dark:text-sky-300 text-[10px] font-bold">
                                    <ShieldCheck className="w-3 h-3 shrink-0" />
                                    <span>اعمال بیمه</span>
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-1.5 text-[11px] pt-1.5 border-t border-slate-200 dark:border-slate-700">
                              <div>
                                <span className="text-slate-400">شروع:</span>{' '}
                                <strong className="tabular-nums">{toPersianDigits(his.startDate)}</strong>
                              </div>
                              <div>
                                <span className="text-slate-400">پایان:</span>{' '}
                                <strong className="tabular-nums">
                                  {toPersianDigits(his.endDate || '—')}
                                </strong>
                              </div>
                              <div className="col-span-2">
                                <span className="text-slate-400">نوع:</span>{' '}
                                <strong>
                                  {typeLabel} ({methodLabel}) ·{' '}
                                  {toPersianDigits(his.weeklyWorkHoursSnapshot)} ساعت/هفته (
                                  {toPersianDigits(
                                    formatPartTimeCoefficientPercent(his.weeklyWorkHoursSnapshot)
                                  )}
                                  ٪)
                                </strong>
                              </div>
                              <div className="col-span-2">
                                <span className="text-slate-400">کارگاه:</span>{' '}
                                <strong>{his.workshopName || 'تعیین نشده'}</strong>
                              </div>
                              {isInsuranceExempt && (
                                <div className="col-span-2 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/35 px-2.5 py-1.5 rounded-lg border border-amber-200 dark:border-amber-800">
                                  <div>
                                    <strong>مبنای عدم بیمه:</strong>{' '}
                                    {getPerContractInsuranceBasisLabel(his.insuranceBasis)}
                                  </div>
                                  {his.insuranceReason && (
                                    <div>
                                      <strong>مستندات:</strong> {his.insuranceReason}
                                    </div>
                                  )}
                                </div>
                              )}
                              {his.status === 'cancelled' && his.cancellationReason && (
                                <div className="col-span-2 text-rose-700 dark:text-rose-300 font-semibold">
                                  <strong>علت ابطال:</strong> {his.cancellationReason}
                                </div>
                              )}
                              {his.note && (
                                <div className="col-span-2 text-slate-500">
                                  <span className="text-slate-400">علت/توضیح:</span> {his.note}
                                </div>
                              )}
                            </div>
                            <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditHistoryModal(liveEditingEmployee, his)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300/80 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-[11px] font-bold cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>ویرایش</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setPrintingHistoryItem({
                                    assignment: his,
                                    employee: liveEditingEmployee,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#163B6D] hover:bg-[#102C54] text-white text-[11px] font-bold cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>چاپ</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openDeleteOrCancelHistoryModal(liveEditingEmployee, his)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-300/80 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-[11px] font-bold cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>حذف</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* ۳. فرم تغییر یا تمدید قرارداد همراه با انتخاب تاریخ اختصاصی دوره جدید و وضعیت بیمه اختصاصی همان قرارداد */}
                  <form
                    onSubmit={handleRenewContractSubmit}
                    className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-extrabold text-[#163B6D] dark:text-sky-300 flex items-center gap-1.5">
                        <RefreshCw className="w-4 h-4 shrink-0" />
                        <span>
                          تغییر یا تمدید قرارداد کاری (قراردادهای قبلی و سوابق تاریخی بدون تغییر محفوظ می‌مانند)
                        </span>
                      </h4>
                      {onNavigateToContracts && (
                        <button
                          type="button"
                          onClick={() => {
                            setShowAddModal(false);
                            onNavigateToContracts();
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>بریم برای تعریف قرارداد</span>
                        </button>
                      )}
                    </div>
                    {(() => {
                      const selectedRenewContract = contracts.find((c) => c.id === renewContractId);
                      return (
                        <div className="space-y-3.5">
                          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                            <div className="sm:col-span-2 min-w-0">
                              <label className="block text-xs font-bold mb-1">
                                الگوی قرارداد دوره جدید
                              </label>
                              <select
                                value={renewContractId}
                                onChange={(e) => {
                                  setRenewContractId(e.target.value);
                                  setRenewCompletion(undefined);
                                  setRenewInsuranceError(null);
                                }}
                                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                                required
                              >
                                <option value="">انتخاب قرارداد</option>
                                {contracts
                                  .filter((c) => c.isActive && !c.archivedAt)
                                  .map((cnt) => (
                                    <option key={cnt.id} value={cnt.id}>
                                      {cnt.title} ({cnt.code}) — {toPersianDigits(cnt.weeklyWorkHours)} ساعت
                                      {cnt.id === liveEditingEmployee.currentContractId ? ' ★ قرارداد فعلی' : ''}
                                    </option>
                                  ))}
                              </select>
                            </div>
                            <div className="min-w-0">
                              <label className="block text-xs font-bold mb-1 text-slate-700 dark:text-slate-200">
                                تاریخ شروع دوره جدید *
                              </label>
                              <PersianDatePicker
                                value={renewStartDate}
                                onChange={(val) => {
                                  setRenewStartDate(val);
                                  if (renewInsuranceError) setRenewInsuranceError(null);
                                }}
                                ariaLabel="تاریخ شروع دوره جدید قرارداد"
                                inputClassName="py-2 bg-white dark:bg-slate-900"
                                required
                              />
                            </div>
                            <div className="min-w-0">
                              <label className="block text-xs font-bold mb-1 text-slate-700 dark:text-slate-200">
                                تاریخ پایان دوره جدید *
                              </label>
                              <PersianDatePicker
                                value={renewEndDate}
                                onChange={(val) => {
                                  setRenewEndDate(val);
                                  if (renewInsuranceError) setRenewInsuranceError(null);
                                }}
                                ariaLabel="تاریخ پایان دوره جدید قرارداد"
                                inputClassName="py-2 bg-white dark:bg-slate-900"
                                required
                              />
                            </div>
                          </div>

                          {/* وضعیت بیمه اختصاصی همین قرارداد (پس از انتخاب قرارداد نمایش داده می‌شود) */}
                          {selectedRenewContract && (
                            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 space-y-3">
                              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                                <div className="flex items-center gap-1.5">
                                  <ShieldCheck className="w-4 h-4 text-[#163B6D] dark:text-sky-300 shrink-0" />
                                  <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                                    وضعیت بیمه این قرارداد
                                  </span>
                                </div>
                                <div className="grid grid-cols-2 gap-1.5 sm:w-72">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRenewInsuranceApplied(true);
                                      setRenewInsuranceError(null);
                                    }}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border transition-colors cursor-pointer ${
                                      renewInsuranceApplied
                                        ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                                        : 'bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                                    }`}
                                  >
                                    اعمال شود (پیش‌فرض)
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRenewInsuranceApplied(false);
                                      setRenewInsuranceError(null);
                                    }}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-extrabold border transition-colors cursor-pointer ${
                                      !renewInsuranceApplied
                                        ? 'bg-amber-600 border-amber-600 text-white shadow-xs'
                                        : 'bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                                    }`}
                                  >
                                    اعمال نشود
                                  </button>
                                </div>
                              </div>

                              {renewInsuranceApplied && <InsuranceCompletionToggle checked={renewCompletion} onChange={setRenewCompletion} />}
                              {!renewInsuranceApplied ? (
                                <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <div>
                                      <label className="block text-xs font-bold mb-1 text-slate-700 dark:text-slate-200">
                                        مبنای عدم اعمال بیمه در این قرارداد *
                                      </label>
                                      <select
                                        value={renewInsuranceBasis}
                                        onChange={(e) => {
                                          setRenewInsuranceBasis(
                                            e.target.value as PerContractInsuranceBasis
                                          );
                                          setRenewInsuranceError(null);
                                        }}
                                        className="w-full px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50/40 dark:bg-slate-800 text-xs font-bold"
                                      >
                                        <option value="retired_exempt">
                                          بازنشسته / مستمری‌بگیر
                                        </option>
                                        <option value="statutory_exemption">
                                          دارای مستند قانونی معافیت / بیمه‌پردازی هم‌زمان
                                        </option>
                                        <option value="by_agreement">
                                          بنا به توافق (عدم کسر بیمه در این قرارداد)
                                        </option>
                                      </select>
                                    </div>
                                    <div>
                                      <label className="block text-xs font-bold mb-1 text-slate-700 dark:text-slate-200">
                                        دلیل و مستندات (الزامی برای ثبت در پرونده و فیش) *
                                      </label>
                                      <input
                                        type="text"
                                        value={renewInsuranceReason}
                                        onChange={(e) => {
                                          setRenewInsuranceReason(e.target.value);
                                          if (renewInsuranceError) setRenewInsuranceError(null);
                                        }}
                                        placeholder="مثلاً: حکم بازنشستگی شماره ... / گواهی بیمه‌پردازی هم‌زمان کارگاه دیگر / توافق‌نامه ..."
                                        className="w-full px-3 py-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs"
                                      />
                                    </div>
                                  </div>

                                  {renewInsuranceBasis === 'by_agreement' && (
                                    <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] font-bold text-rose-800 dark:text-rose-200 flex items-start gap-2 leading-relaxed">
                                      <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                                      <span>
                                        تذکر قانونی: صرف توافق طرفین رافع تکلیف قانونی ماده ۱۴۸ قانون کار و قانون تأمین اجتماعی نیست و مسئولیت حقوقی و بیمه‌ای بر عهده کارفرما خواهد بود.
                                      </span>
                                    </div>
                                  )}

                                  {renewInsuranceError && (
                                    <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-300 text-rose-800 dark:text-rose-200 text-xs font-bold">
                                      {renewInsuranceError}
                                    </div>
                                  )}
                                </div>
                              ) : null}
                            </div>
                          )}

                          {renewInsuranceError && renewInsuranceApplied && (
                            <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-300 text-rose-800 dark:text-rose-200 text-xs font-bold">
                              {renewInsuranceError}
                            </div>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                            <div className="sm:col-span-2 md:col-span-3">
                              <label className="block text-xs font-bold mb-1">
                                علت تغییر / تمدید قرارداد (ثبت در تاریخچه)
                              </label>
                              <input
                                type="text"
                                value={renewNote}
                                onChange={(e) => setRenewNote(e.target.value)}
                                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                                required
                              />
                            </div>
                            <div className="flex items-end">
                              <button
                                type="submit"
                                disabled={!selectedRenewContract}
                                className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                              >
                                ثبت و تمدید قرارداد
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </form>

                  {/* ۴. متن قرارداد (آکاردئون در پایین صفحه — بسته به‌صورت پیش‌فرض و با دکمه‌های ویرایش و چاپ همیشه در دسترس در هدر) */}
                  {activeInlineHistoryEntry && inlinePopulatedContract && (
                    <div className="rounded-xl border border-[#163B6D]/25 dark:border-sky-900/60 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
                      <div
                        role="button"
                        tabIndex={0}
                        aria-expanded={isContractAccordionOpen}
                        onClick={() => setIsContractAccordionOpen((prev) => !prev)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setIsContractAccordionOpen((prev) => !prev);
                          }
                        }}
                        className="bg-slate-100/90 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 px-3.5 sm:px-4 py-3 flex flex-col gap-2.5 cursor-pointer select-none transition-colors"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2.5">
                          <div className="min-w-0 flex items-start gap-2.5 flex-1">
                            <div className="w-7 h-7 rounded-lg bg-[#163B6D]/10 dark:bg-sky-900/50 text-[#163B6D] dark:text-sky-300 flex items-center justify-center shrink-0 mt-0.5">
                              {isContractAccordionOpen ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </div>
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <FileSignature className="w-4 h-4 text-[#163B6D] dark:text-sky-300 shrink-0" />
                                <h4 className="text-xs sm:text-sm font-extrabold text-[#163B6D] dark:text-sky-300">
                                  متن قرارداد اختصاصی «{liveEditingEmployee.fullName}»
                                </h4>
                                <span className="px-2 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-200 text-[10px] font-bold">
                                  {isContractAccordionOpen ? 'بستن متن' : 'مشاهده متن'}
                                </span>
                                {inlinePopulatedContract.isCustomized ? (
                                  <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300 text-[10px] font-extrabold">
                                    ویرایش اختصاصی ذخیره‌شده
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 text-[10px] font-bold">
                                    هماهنگ با اطلاعات واقعی پرسنل
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-slate-600 dark:text-slate-400 tabular-nums break-words">
                                {activeInlineHistoryEntry.contractTitle} ({activeInlineHistoryEntry.contractCode}) · بازه:{' '}
                                {toPersianDigits(activeInlineHistoryEntry.startDate)} تا{' '}
                                {toPersianDigits(activeInlineHistoryEntry.endDate || '—')} ·{' '}
                                {toPersianDigits(inlinePopulatedContract.weeklyWorkHours)} ساعت/هفته (ضریب{' '}
                                {inlinePopulatedContract.partTimePercentLabel})
                              </p>
                            </div>
                          </div>

                          <div
                            className="flex flex-wrap items-center gap-2 w-full sm:w-auto"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {!isEditingInlineContract ? (
                              <>
                                <button
                                  type="button"
                                  onClick={handleStartEditInlineContract}
                                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 h-9 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
                                >
                                  <Edit3 className="w-3.5 h-3.5 shrink-0" />
                                  <span>ویرایش متن قرارداد</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handlePrintHistoricalContract(
                                      activeInlineHistoryEntry,
                                      liveEditingEmployee
                                    )
                                  }
                                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 h-9 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-extrabold cursor-pointer shadow-xs"
                                >
                                  <Printer className="w-3.5 h-3.5 shrink-0" />
                                  <span>چاپ قرارداد (A4)</span>
                                </button>
                                {inlinePopulatedContract.isCustomized && isContractAccordionOpen && (
                                  <button
                                    type="button"
                                    onClick={handleResetInlineContractText}
                                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3 h-9 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                                    title="بازگشت به متن تولیدشده خودکار از روی مشخصات پرونده"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                    <span>بازنشانی به متن خودکار</span>
                                  </button>
                                )}
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={handleSaveInlineContractText}
                                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
                                >
                                  <Save className="w-3.5 h-3.5 shrink-0" />
                                  <span>ذخیره و تأیید تغییرات</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setIsEditingInlineContract(false)}
                                  className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 h-9 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5 shrink-0" />
                                  <span>انصراف</span>
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {isContractAccordionOpen && (
                        <div className="border-t border-slate-200 dark:border-slate-700">
                          {liveEditingEmployee.contractHistory.length > 1 && (
                            <div className="px-3.5 sm:px-4 py-2.5 bg-slate-50/70 dark:bg-slate-800/40 border-b border-slate-200/80 dark:border-slate-700/80 flex flex-wrap items-center gap-2 text-[11px]">
                              <span className="font-bold text-slate-600 dark:text-slate-300 shrink-0">
                                انتخاب قرارداد برای مشاهده/ویرایش:
                              </span>
                              <select
                                value={activeInlineHistoryEntry.id}
                                onChange={(e) => {
                                  setSelectedInlineHistoryId(e.target.value);
                                  setIsEditingInlineContract(false);
                                }}
                                className="flex-1 min-w-[200px] sm:max-w-md px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-800 dark:text-slate-100"
                              >
                                {liveEditingEmployee.contractHistory.map((his) => (
                                  <option key={his.id} value={his.id}>
                                    {his.contractTitle} ({toPersianDigits(his.startDate)} تا{' '}
                                    {toPersianDigits(his.endDate || '—')})
                                    {his.status === 'active' ? ' — قرارداد فعال' : ''}
                                    {his.customFullContractText ? ' ★ ویرایش‌شده' : ''}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}

                          <div className="p-3.5 sm:p-4 space-y-2.5">
                            {isEditingInlineContract ? (
                              <>
                                <div className="px-3 py-2 rounded-lg bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 text-[11px] font-semibold text-amber-900 dark:text-amber-200 leading-relaxed">
                                  تغییرات شما صرفاً روی قرارداد اختصاصی «{liveEditingEmployee.fullName}» ذخیره می‌شود و هیچ اثری بر قالب‌های پایه یا قرارداد سایر پرسنل نخواهد داشت.
                                </div>
                                <textarea
                                  rows={18}
                                  value={inlineContractDraftText}
                                  onChange={(e) => setInlineContractDraftText(e.target.value)}
                                  className="w-full min-h-[320px] sm:min-h-[400px] px-3.5 py-3 rounded-xl border-2 border-[#163B6D]/40 dark:border-sky-700 bg-white dark:bg-slate-950 text-xs sm:text-[13px] leading-7 text-slate-900 dark:text-slate-100 font-medium resize-y focus:outline-none focus:border-[#163B6D]"
                                />
                                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => setIsEditingInlineContract(false)}
                                    className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-4 h-10 sm:h-9 rounded-xl border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                                  >
                                    انصراف
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleSaveInlineContractText}
                                    className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-5 h-10 sm:h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
                                  >
                                    <Save className="w-4 h-4 shrink-0" />
                                    <span>ذخیره و تأیید نسخه نهایی قرارداد</span>
                                  </button>
                                </div>
                              </>
                            ) : (
                              <>
                                <div className="p-3.5 sm:p-5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-800 text-xs sm:text-[13px] leading-7 text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words font-medium overflow-x-hidden">
                                  {inlinePopulatedContract.bodyText}
                                </div>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                                  این متن نسخه نهایی قرارداد اختصاصی «{liveEditingEmployee.fullName}» است و دقیقاً همین متن هنگام چاپ (A4) تولید می‌شود. برای اصلاح هر ماده، روی «ویرایش متن قرارداد» کلیک کنید.
                                </p>
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* مودال ویرایش مستقیم تاریخ شروع، تاریخ پایان، وضعیت و وضعیت بیمه یک سابقه قرارداد پرسنلی */}
                  {editingHistoryItem && (
                    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-2.5 sm:p-4">
                      <form
                        onSubmit={handleSaveEditedHistoryItem}
                        className="w-full max-w-lg max-h-[90dvh] overflow-y-auto overflow-x-hidden rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-4 sm:p-5 space-y-3.5"
                      >
                        <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                          <div className="min-w-0">
                            <h4 className="text-sm font-extrabold text-[#163B6D] dark:text-sky-300 flex items-center gap-1.5">
                              <Edit3 className="w-4 h-4 shrink-0" />
                              <span>ویرایش سابقه قرارداد پرسنل</span>
                            </h4>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                              {editingHistoryItem.assignment.contractTitle} ({editingHistoryItem.assignment.contractCode})
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setEditingHistoryItem(null)}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        {(editingHistoryItem.dependency.finalizedPayslipCount > 0 ||
                          editingHistoryItem.dependency.attendanceRecordCount > 0) && (
                          <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-200 dark:border-amber-800 text-[11px] text-amber-900 dark:text-amber-200 font-semibold leading-relaxed">
                            {editingHistoryItem.dependency.finalizedPayslipCount > 0 ? (
                              <>
                                توجه: برای این بازه{' '}
                                {toPersianDigits(editingHistoryItem.dependency.finalizedPayslipCount)} فیش
                                حقوقی نهایی‌شده ثبت شده است. تغییر تاریخ، وضعیت یا بیمه در اینجا فیش‌های
                                نهایی گذشته را تغییر نخواهد داد و فقط روی دوره‌های نهایی‌نشده اعمال می‌شود.
                              </>
                            ) : (
                              <>
                                توجه: برای این بازه{' '}
                                {toPersianDigits(editingHistoryItem.dependency.attendanceRecordCount)} رکورد
                                کارکرد ثبت شده است؛ تغییر وضعیت بیمه صرفاً بر محاسبات نهایی‌نشده همین پرسنل
                                اعمال می‌شود.
                              </>
                            )}
                          </div>
                        )}

                        {editHisError && (
                          <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-300 text-rose-800 dark:text-rose-200 text-xs font-bold">
                            {editHisError}
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="min-w-0">
                            <label className="block text-xs font-bold mb-1">تاریخ شروع قرارداد *</label>
                            <PersianDatePicker
                              value={editHisStartDate}
                              onChange={(val) => {
                                setEditHisStartDate(val);
                                if (editHisError) setEditHisError(null);
                              }}
                              ariaLabel="ویرایش تاریخ شروع سابقه قرارداد"
                              inputClassName="py-2 bg-slate-50 dark:bg-slate-800"
                              required
                            />
                          </div>
                          <div className="min-w-0">
                            <label className="block text-xs font-bold mb-1">تاریخ پایان قرارداد *</label>
                            <PersianDatePicker
                              value={editHisEndDate}
                              onChange={(val) => {
                                setEditHisEndDate(val);
                                if (editHisError) setEditHisError(null);
                              }}
                              ariaLabel="ویرایش تاریخ پایان سابقه قرارداد"
                              inputClassName="py-2 bg-slate-50 dark:bg-slate-800"
                              required
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold mb-1">وضعیت این سابقه قرارداد *</label>
                          <select
                            value={editHisStatus}
                            onChange={(e) => setEditHisStatus(e.target.value as ContractAssignmentStatus)}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                          >
                            <option value="active">فعال (قرارداد جاری پرسنل)</option>
                            <option value="replaced">جایگزین‌شده (محفوظ)</option>
                            <option value="expired">منقضی‌شده</option>
                            <option value="terminated">خاتمه‌یافته</option>
                            <option value="cancelled">ابطال‌شده (خارج از محاسبات زنده با حفظ سوابق)</option>
                          </select>
                        </div>

                        {/* وضعیت بیمه قرارداد اختصاصی همین رکورد */}
                        <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2.5">
                          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <ShieldCheck className="w-4 h-4 text-[#163B6D] dark:text-sky-300 shrink-0" />
                              <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                                وضعیت بیمه قرارداد
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-1.5 w-full sm:w-64">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditHisInsuranceApplied(true);
                                  if (editHisError) setEditHisError(null);
                                }}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-extrabold border transition-colors cursor-pointer ${
                                  editHisInsuranceApplied
                                    ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                                    : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                                }`}
                              >
                                اعمال بیمه
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditHisInsuranceApplied(false);
                                  if (editHisError) setEditHisError(null);
                                }}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-extrabold border transition-colors cursor-pointer ${
                                  !editHisInsuranceApplied
                                    ? 'bg-amber-600 border-amber-600 text-white shadow-xs'
                                    : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100'
                                }`}
                              >
                                عدم اعمال بیمه
                              </button>
                            </div>
                          </div>

                          {editHisInsuranceApplied && <InsuranceCompletionToggle checked={editCompletion} onChange={setEditCompletion} />}
                          {!editHisInsuranceApplied && (
                            <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-700">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                <div className="min-w-0">
                                  <label className="block text-[11px] font-bold mb-1 text-slate-700 dark:text-slate-200">
                                    مبنای عدم اعمال بیمه *
                                  </label>
                                  <select
                                    value={editHisInsuranceBasis}
                                    onChange={(e) => {
                                      setEditHisInsuranceBasis(
                                        e.target.value as PerContractInsuranceBasis
                                      );
                                      if (editHisError) setEditHisError(null);
                                    }}
                                    className="w-full px-2.5 py-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs font-bold"
                                  >
                                    <option value="retired_exempt">بازنشسته / مستمری‌بگیر</option>
                                    <option value="statutory_exemption">
                                      مستند قانونی معافیت / بیمه‌پردازی هم‌زمان
                                    </option>
                                    <option value="by_agreement">
                                      بنا به توافق (عدم کسر بیمه در این قرارداد)
                                    </option>
                                  </select>
                                </div>
                                <div className="min-w-0">
                                  <label className="block text-[11px] font-bold mb-1 text-slate-700 dark:text-slate-200">
                                    دلیل و مستندات *
                                  </label>
                                  <input
                                    type="text"
                                    value={editHisInsuranceReason}
                                    onChange={(e) => {
                                      setEditHisInsuranceReason(e.target.value);
                                      if (editHisError) setEditHisError(null);
                                    }}
                                    placeholder="حکم بازنشستگی / گواهی بیمه‌پردازی / توافق..."
                                    className="w-full px-2.5 py-2 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-xs"
                                  />
                                </div>
                              </div>

                              {editHisInsuranceBasis === 'by_agreement' && (
                                <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-[11px] font-bold text-rose-800 dark:text-rose-200 flex items-start gap-2 leading-relaxed">
                                  <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                                  <span>
                                    تذکر قانونی: صرف توافق طرفین رافع تکلیف قانونی ماده ۱۴۸ قانون کار و قانون تأمین اجتماعی نیست و مسئولیت بیمه‌ای بر عهده کارفرما خواهد بود.
                                  </span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        <div>
                          <label className="block text-xs font-bold mb-1">توضیح / علت اصلاح (اختیاری)</label>
                          <input
                            type="text"
                            value={editHisNote}
                            onChange={(e) => setEditHisNote(e.target.value)}
                            placeholder="مثلاً: اصلاح تاریخ شروع یا تغییر وضعیت بیمه..."
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => setEditingHistoryItem(null)}
                            className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                          >
                            انصراف
                          </button>
                          <button
                            type="submit"
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
                          >
                            <Save className="w-3.5 h-3.5" />
                            <span>ذخیره تغییرات</span>
                          </button>
                        </div>
                      </form>
                    </div>
                  )}

                  {/* مودال تأیید حذف ایمن یا ابطال کنترل‌شده سابقه قرارداد پرسنلی */}
                  {deletingHistoryItem && (
                    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-2.5 sm:p-4">
                      <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto overflow-x-hidden rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-4 sm:p-5 space-y-4">
                        <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                          <div>
                            <h4 className="text-sm font-extrabold text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
                              <Trash2 className="w-4 h-4 shrink-0" />
                              <span>
                                {deletingHistoryItem.dependency.hasDependencies
                                  ? 'منع حذف فیزیکی — ابطال کنترل‌شده سابقه قرارداد'
                                  : 'تأیید حذف رکورد اشتباه از تاریخچه قراردادها'}
                              </span>
                            </h4>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              پرسنل: {deletingHistoryItem.employeeName}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setDeletingHistoryItem(null)}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
                          <div>
                            <span className="text-slate-500">عنوان قرارداد:</span>{' '}
                            <strong>{deletingHistoryItem.assignment.contractTitle}</strong> (
                            <span className="font-mono">{deletingHistoryItem.assignment.contractCode}</span>)
                          </div>
                          <div className="tabular-nums">
                            <span className="text-slate-500">بازه زمانی:</span>{' '}
                            <strong>
                              {toPersianDigits(deletingHistoryItem.assignment.startDate)} تا{' '}
                              {toPersianDigits(deletingHistoryItem.assignment.endDate || '—')}
                            </strong>
                          </div>
                        </div>

                        {!deletingHistoryItem.dependency.hasDependencies ? (
                          <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-900 dark:text-emerald-200 leading-relaxed">
                            هیچ فیش حقوقی نهایی‌شده یا کارکرد ثبت‌شده‌ای به این سابقه قرارداد وابسته نیست. می‌توانید این رکورد اشتباه را با اطمینان کامل صرفاً از تاریخچه این پرسنل حذف کنید؛ الگوی قرارداد و سایر پرسنل هیچ تغییری نخواهند کرد.
                          </div>
                        ) : (
                          <div className="space-y-3">
                            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-900 dark:text-rose-200 space-y-1.5 leading-relaxed">
                              <div className="font-extrabold flex items-center gap-1.5">
                                <ShieldAlert className="w-4 h-4 shrink-0" />
                                <span>حذف فیزیکی این رکورد برای حفظ یکپارچگی مالی مجاز نیست</span>
                              </div>
                              <div className="text-[11px] tabular-nums">
                                فیش‌های نهایی وابسته:{' '}
                                <strong>{toPersianDigits(deletingHistoryItem.dependency.finalizedPayslipCount)}</strong> · کارکردهای ثبت‌شده در این بازه:{' '}
                                <strong>{toPersianDigits(deletingHistoryItem.dependency.attendanceRecordCount)}</strong>
                                {deletingHistoryItem.dependency.dependentPeriods.length > 0 && (
                                  <span>
                                    {' '}
                                    ({deletingHistoryItem.dependency.dependentPeriods.slice(0, 4).join('، ')})
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px]">
                                به‌جای حذف، می‌توانید این قرارداد را به حالت <strong>«ابطال‌شده با حفظ سوابق»</strong> تغییر دهید تا در محاسبات جدید استفاده نشود ولی تمام فیش‌ها و گزارش‌های گذشته کاملاً محفوظ بمانند.
                              </div>
                            </div>

                            <div>
                              <label className="block text-xs font-bold mb-1">
                                علت ابطال / غیرفعال‌سازی (الزامی) *
                              </label>
                              <input
                                type="text"
                                value={cancelReasonInput}
                                onChange={(e) => {
                                  setCancelReasonInput(e.target.value);
                                  if (cancelReasonError) setCancelReasonError(null);
                                }}
                                placeholder="مثلاً: ثبت اشتباه بازه زمانی و جایگزینی با قرارداد اصلاح‌شده..."
                                className="w-full px-3 py-2 rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-xs"
                              />
                              {cancelReasonError && (
                                <p className="text-[11px] font-bold text-rose-600 mt-1">{cancelReasonError}</p>
                              )}
                            </div>
                          </div>
                        )}

                        <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                          <button
                            type="button"
                            onClick={() => setDeletingHistoryItem(null)}
                            className="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold cursor-pointer"
                          >
                            انصراف
                          </button>
                          {!deletingHistoryItem.dependency.hasDependencies ? (
                            <button
                              type="button"
                              onClick={() => handleConfirmDeleteOrCancelHistory('delete')}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>تأیید و حذف رکورد</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleConfirmDeleteOrCancelHistory('cancel')}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
                            >
                              <ShieldAlert className="w-3.5 h-3.5" />
                              <span>ابطال با حفظ سوابق مالی</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )
            ) : (
              <div className="p-6 sm:p-8 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-4">
                <div className="w-11 h-11 rounded-2xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 text-[#163B6D] dark:text-sky-300 flex items-center justify-center mx-auto">
                  <FileSignature className="w-5 h-5" />
                </div>
                <div className="space-y-1 max-w-md mx-auto">
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    هنوز قراردادی برای این پرسنل ثبت نشده است
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    ابتدا مشخصات پرسنل را در تب «اطلاعات پرسنل» تکمیل و ذخیره کنید، یا برای تعریف قرارداد جدید به بخش قراردادها بروید.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setEmpModalTab('info')}
                    className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-extrabold cursor-pointer shadow-xs"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>رفتن به تب اطلاعات پرسنل</span>
                  </button>
                  {onNavigateToContracts && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowAddModal(false);
                        onNavigateToContracts();
                      }}
                      className="inline-flex items-center gap-1.5 px-4 h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>بریم برای تعریف قرارداد</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 @container/list p-3.5 sm:p-5 space-y-4">
          {/* فیلتر جستجو (ردیف مستقل در موبایل) + کارگاه و وضعیت پرسنل (در یک ردیف کنار هم در موبایل) */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 min-w-0 flex-[1_1_20rem] w-full">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="جستجوی نام، کد ملی، شماره پرسنلی، کارگاه یا قرارداد..."
                  className="w-full pr-9 pl-3 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <ArchiveTrigger/>
            </div>

            <div className="grid grid-cols-2 gap-2 w-full md:w-auto max-w-full md:flex md:items-center md:gap-2.5">
              <select
                aria-label="فیلتر کارگاه"
                value={workshopFilter}
                onChange={(e) => setWorkshopFilter(e.target.value)}
                className="w-full md:w-auto min-w-0 px-2.5 sm:px-3 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold truncate"
              >
                <option value="all">همه کارگاه‌ها ({toPersianDigits(workshops.length)})</option>
                {workshops.map((ws) => (
                  <option key={ws.id} value={ws.id}>
                    {ws.name} {!ws.isActive ? '(غیرفعال)' : ''}
                  </option>
                ))}
              </select>

              {/* فیلتر وضعیت در موبایل هم‌تراز و هم‌ارتفاع با کارگاه در یک ردیف */}
              <select
                aria-label="فیلتر وضعیت پرسنل"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
                className="md:hidden w-full min-w-0 px-2.5 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
              >
                <option value="all">همه پرسنل</option>
                <option value="active">فعال</option>
                <option value="inactive">غیرفعال</option>
              </select>

              {/* فیلتر وضعیت در دسکتاپ */}
              <div className="hidden md:flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs h-9 shrink-0">
                {[
                  { id: 'all', label: 'همه پرسنل' },
                  { id: 'active', label: 'فعال' },
                  { id: 'inactive', label: 'غیرفعال' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    onClick={() => setStatusFilter(tab.id as 'all' | 'active' | 'inactive')}
                    className={`px-3 py-1 rounded-lg font-bold transition-colors cursor-pointer ${
                      statusFilter === tab.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* جدول دسکتاپ پرسنل با ستون اول کد پرسنلی و ستون دوم نام و نام خانوادگی یکپارچه (همراه با سمت و کد ملی در زیر نام) */}
          <div className="hidden @min-[54rem]/list:block overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                  <th className="py-3 px-3 text-right w-28">کد پرسنلی</th>
                  <th className="py-3 px-3 text-right">نام و نام خانوادگی</th>
                  <th className="py-3 px-3 text-right">کارگاه محل اشتغال</th>
                  <th className="py-3 px-3 text-right">قرارداد کاری فعال</th>
                  <th className="py-3 px-3 text-center">تأهل</th>
                  <th className="py-3 px-3 text-center">تعداد فرزندان</th>
                  <th className="py-3 px-3 text-center">وضعیت</th>
                  <th className="py-3 px-3 text-center">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filteredEmployees.map((emp) => {
                  const ws = workshops.find((w) => w.id === emp.workshopId);
                  const cnt = contracts.find((c) => c.id === emp.currentContractId);
                  const empGroup = emp.groupId
                    ? employeeGroups.find((g) => g.id === emp.groupId)
                    : undefined;
                  const split = splitPersianFullName(emp);
                  const unifiedFullName =
                    emp.fullName?.trim() || `${split.firstName} ${split.lastName}`.trim();
                  return (
                    <tr key={emp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-3 px-3 align-middle">
                        <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200/70 dark:border-blue-800/60 font-extrabold text-blue-700 dark:text-blue-300 tabular-nums">
                          {toPersianDigits(emp.personnelCode)}
                        </span>
                      </td>
                      <td className="py-3 px-3 align-middle">
                        <div className="font-extrabold text-slate-900 dark:text-white text-[13px] flex flex-wrap items-center gap-1.5">
                          <span>{unifiedFullName}</span>
                          {empGroup && (
                            <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                              گروه: {empGroup.name}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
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
                          {cnt ? (
                            <>
                              {resolveContractBaseDisplay(cnt)} ·{' '}
                              {toPersianDigits(cnt.weeklyWorkHours)} ساعت/هفته (
                              {toPersianDigits(formatPartTimeCoefficientPercent(cnt.weeklyWorkHours))}٪)
                              {cnt.shiftRotationType !== 'fixed'
                                ? ` · ${getShiftRotationLabel(cnt.shiftRotationType)}`
                                : ''}
                            </>
                          ) : (
                            'قرارداد کاری هنوز متصل نشده است'
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center font-semibold">
                        {emp.maritalStatus === 'married' ? 'متأهل' : 'مجرد'}
                      </td>
                      <td className="py-3 px-3 text-center tabular-nums font-bold">
                        {toPersianDigits(emp.childrenCount)}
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
                        <div className="grid grid-cols-2 gap-1.5 [&>button]:justify-center sm:min-w-[220px]">
                          <button
                            type="button"
                            onClick={() => openEditEmployeeForm(emp)}
                            title="ویرایش اطلاعات و مدیریت قراردادهای کارمند"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[11px] cursor-pointer transition-colors"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>ویرایش</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleEmployeeActive(emp.id)}
                            title={emp.isActive ? 'غیرفعال‌سازی کارمند' : 'فعال‌سازی مجدد'}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/40 dark:hover:bg-amber-950/70 text-amber-700 dark:text-amber-300 font-bold text-[11px] cursor-pointer transition-colors"
                          >
                            <Power className="w-3.5 h-3.5" />
                            <span>{emp.isActive ? 'غیرفعال‌سازی' : 'فعال‌سازی'}</span>
                          </button>
                          <ArchiveButton collection="employees" id={emp.id} label={emp.fullName}/>
                          <button
                            type="button"
                            onClick={() => handleAttemptDeleteEmployee(emp)}
                            title="حذف فقط برای پرونده بدون سابقه"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 dark:hover:bg-rose-950/70 text-rose-600 dark:text-rose-400 font-bold text-[11px] cursor-pointer transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>حذف</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filteredEmployees.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500 font-medium">
                      هیچ کارمندی مطابق فیلترهای انتخاب‌شده یافت نشد.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* نمای کارت موبایل برای پرسنل (بدون اسکرول افقی) */}
          <div className="@min-[54rem]/list:hidden space-y-3">
            {filteredEmployees.map((emp) => {
              const ws = workshops.find((w) => w.id === emp.workshopId);
              const cnt = contracts.find((c) => c.id === emp.currentContractId);
              const empGroup = emp.groupId
                ? employeeGroups.find((g) => g.id === emp.groupId)
                : undefined;
              const split = splitPersianFullName(emp);
              const unifiedFullName =
                emp.fullName?.trim() || `${split.firstName} ${split.lastName}`.trim();
              return (
                <div
                  key={emp.id}
                  className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/50 border border-blue-200/70 dark:border-blue-800/60 font-extrabold text-blue-700 dark:text-blue-300 text-[11px] tabular-nums">
                          کد: {toPersianDigits(emp.personnelCode)}
                        </span>
                        <span className="font-extrabold text-slate-900 dark:text-white text-sm">
                          {unifiedFullName}
                        </span>
                        {empGroup && (
                          <span className="px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-[10px] font-bold text-indigo-700 dark:text-indigo-300">
                            گروه: {empGroup.name}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                        {emp.jobTitle} · کد ملی: {toPersianDigits(emp.nationalCode)}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                        emp.isActive
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                      }`}
                    >
                      {emp.isActive ? 'فعال' : 'غیرفعال'}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-600 dark:text-slate-300 pt-2 border-t border-slate-200 dark:border-slate-700">
                    <div className="col-span-2">
                      <span className="text-slate-400">کارگاه:</span>{' '}
                      <strong>{ws?.name || 'تعیین نشده'}</strong>
                    </div>
                    <div className="col-span-2">
                      <span className="text-slate-400">قرارداد فعال:</span>{' '}
                      <strong className="text-[#163B6D] dark:text-sky-300">
                        {cnt?.title || 'بدون قرارداد'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-400">تأهل:</span>{' '}
                      <strong>{emp.maritalStatus === 'married' ? 'متأهل' : 'مجرد'}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400">تعداد فرزندان:</span>{' '}
                      <strong>{toPersianDigits(emp.childrenCount)}</strong>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 [&>button]:justify-center [&>button]:min-h-10 sm:min-w-[220px] pt-2 border-t border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => openEditEmployeeForm(emp)}
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>ویرایش</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleEmployeeActive(emp.id)}
                      className="px-2.5 py-1.5 rounded-lg text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      title={emp.isActive ? 'غیرفعال‌سازی' : 'فعال‌سازی'}
                    >
                      <Power className="w-3.5 h-3.5" />
                      <span>{emp.isActive ? 'غیرفعال‌سازی' : 'فعال‌سازی'}</span>
                    </button>
                    <ArchiveButton collection="employees" id={emp.id} label={emp.fullName}/>
                    <button
                      type="button"
                      onClick={() => handleAttemptDeleteEmployee(emp)}
                      className="px-2.5 py-1.5 rounded-lg text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                      title="حذف کنترل‌شده"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف</span>
                    </button>
                  </div>
                </div>
              );
            })}
            {filteredEmployees.length === 0 && (
              <div className="py-8 text-center text-slate-500 text-xs font-medium">
                هیچ کارمندی مطابق فیلترهای انتخاب‌شده یافت نشد.
              </div>
            )}
          </div>
        </div>
        )
      ) : (
        /* مدیریت کارگاه‌ها (بخش چهارم پرامپت: مشاهده، جستجو، فیلتر، ویرایش، فعال/غیرفعال و حذف کنترل‌شده) */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
          <div className="lg:col-span-7 space-y-3.5 min-w-0">
            {/* نوار جستجو و فیلتر کارگاه‌ها */}
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 min-w-0 flex-[1_1_19rem] w-full">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={wsSearchQuery}
                    onChange={(e) => setWsSearchQuery(e.target.value)}
                    placeholder="جستجوی نام کارگاه، کارفرما، کد کارگاهی یا شناسه ملی..."
                    className="w-full pr-9 pl-3 h-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                </div>
                <ArchiveTrigger/>
              </div>
              <div className="flex items-center justify-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs h-9 shrink-0">
                {[
                  { id: 'all', label: 'همه' },
                  { id: 'active', label: 'فعال' },
                  { id: 'inactive', label: 'غیرفعال' },
                ].map((st) => (
                  <button
                    key={st.id}
                    onClick={() => setWsStatusFilter(st.id as 'all' | 'active' | 'inactive')}
                    className={`flex-1 sm:flex-initial px-3 py-1 rounded-lg font-bold cursor-pointer ${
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
                  className={`p-4 rounded-2xl border transition-all cursor-pointer ${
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
                      className="flex flex-wrap items-center justify-end gap-1"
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
                      <ArchiveButton collection="workshops" id={ws.id} label={ws.name}/>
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

      {/* مودال ویرایش مشخصات کارگاه */}
      {editingWorkshop && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => setEditingWorkshop(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full p-4 sm:p-5 space-y-4 max-h-[92vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 gap-2">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                ویرایش مشخصات کارگاه: {editingWorkshop.name}
              </h3>
              <button
                type="button"
                aria-label="بستن"
                onClick={() => setEditingWorkshop(null)}
                className="w-7 h-7 rounded-full bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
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
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => setDetailWorkshop(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 max-w-2xl w-full p-4 sm:p-5 space-y-4 max-h-[92vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800 gap-2">
              <div className="flex items-center gap-3 min-w-0">
                {detailWorkshop.logoDataUrl && (
                  <div className="w-11 h-11 rounded-xl border border-slate-200 bg-white p-1 flex items-center justify-center shrink-0">
                    <img
                      src={detailWorkshop.logoDataUrl}
                      alt={`لوگوی ${detailWorkshop.name}`}
                      className="max-w-full max-h-full object-contain"
                    />
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                    جزئیات کارگاه: {detailWorkshop.name}
                  </h3>
                  <p className="text-xs text-slate-500 truncate">{detailWorkshop.departmentSubtitle}</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="بستن"
                onClick={() => setDetailWorkshop(null)}
                className="w-7 h-7 rounded-full bg-rose-100 hover:bg-rose-200 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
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
