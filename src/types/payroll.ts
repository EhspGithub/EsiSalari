export interface Workshop {
  id: string;
  name: string;
  departmentSubtitle: string;
  employerName: string;
  nationalId: string;
  socialSecurityCode: string;
  economicCode: string;
  phone: string;
  address: string;
  description: string;
  isActive: boolean;
  isSeedData?: boolean;
}

export interface FiscalYearRecord {
  year: number;
  title: string;
  startDate: string;
  endDate: string;
  /** سال مبنای قوانین و بخشنامه‌های مرتبط (کاملاً قابل تفکیک از سال مالی) */
  lawReferenceYear: number;
  isActive: boolean;
  isDefault: boolean;
  isClosed?: boolean;
  createdAt: string;
}

export type MaritalStatus = 'single' | 'married';
export type EmploymentType = 'official' | 'contractual' | 'project' | 'hourly';
export type ContractType = 'full_time' | 'part_time' | 'hourly' | 'daily';

export type ShiftRotationType =
  | 'fixed' // شیفت ثابت (بدون فوق‌العاده نوبت‌کاری - ۰٪)
  | 'morning_evening' // گردش صبح و عصر (۱۰٪ ماده ۵۶ قانون کار)
  | 'three_shifts' // گردش صبح، عصر و شب (۱۵٪ ماده ۵۶ قانون کار)
  | 'night_combo'; // گردش صبح و شب یا عصر و شب (۲۲.۵٪ ماده ۵۶ قانون کار)

export interface ContractItemRule {
  code: string;
  title: string;
  isActive: boolean;
  customAmount?: number | null; // null/undefined means read from AnnualLaw
  isInsurable: boolean;
  isTaxable: boolean;
  applyPartTimeCoefficient: boolean;
  applyMonthlyWorkCoefficient: boolean;
}

export type ContractTemplateMethod = 'labor_law' | 'custom_employer';

export interface EmploymentContractTemplate {
  id: string;
  code: string;
  title: string;
  method: ContractTemplateMethod; // روش اول: مطابق قانون کار | روش دوم: اختصاصی کارفرما
  contractType: ContractType;
  referenceYear: number; // سال مبنای قوانین برای قرارداد قانون کار
  validFrom: string; // تاریخ شروع اعتبار (شمسی)
  validTo: string; // تاریخ پایان اعتبار (شمسی)
  isActive: boolean;
  weeklyWorkHours: number; // مثلاً ۴۴ (تمام‌وقت) یا ۳۶ (پاره‌وقت)
  shiftRotationType: ShiftRotationType;
  baseMonthlySalary: number | null; // null برای قرارداد مطابق قانون کار (از تنظیمات سال خوانده می‌شود)
  seniorityMonthlySalary: number | null; // null = خواندن از بخشنامه سال
  housingOverride: number | null;
  groceryOverride: number | null;
  marriageOverride: number | null;
  itemRules?: ContractItemRule[];
  specialConditions: string;
  contractBodyText: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  isSeedData?: boolean;
}

export interface EmployeeContractAssignment {
  id: string;
  contractId: string;
  contractTitle: string;
  contractCode: string;
  workshopId: string;
  workshopName: string;
  startDate: string; // تاریخ شروع قرارداد (شمسی)
  endDate: string; // تاریخ پایان قرارداد (شمسی)
  status: 'active' | 'expired' | 'replaced' | 'terminated';
  baseMonthlySnapshot: number | null;
  weeklyWorkHoursSnapshot: number;
  shiftRotationSnapshot: ShiftRotationType;
  note?: string;
  assignedAt: string;
}

export interface Employee {
  id: string;
  workshopId: string;
  currentContractId: string;
  contractStartDate: string;
  contractEndDate: string;
  contractHistory: EmployeeContractAssignment[];
  personnelCode: string;
  fullName: string;
  fatherName: string;
  nationalCode: string;
  idNumber: string;
  birthDate: string;
  maritalStatus: MaritalStatus;
  childrenCount: number;
  mobile: string;
  address: string;
  educationDegree: string;
  studyField: string;
  jobTitle: string;
  department: string;
  hireDate: string;
  startDate: string;
  endDate?: string;
  employmentType: EmploymentType;
  contractType: ContractType;
  insuranceNumber: string;
  bankCard: string;
  bankAccount: string;
  shebaNumber: string;
  taxExemptionStatus: 'normal' | 'free_zone' | 'veteran_exempt';
  insuranceStatus: 'insured' | 'retired_exempt' | 'employer_exempt';
  /** @deprecated Kept optional solely for backward-compatible migration; authoritative salary comes from assigned contract */
  agreedBaseMonthly?: number;
  /** @deprecated Kept optional solely for backward-compatible migration; authoritative seniority comes from contract/law */
  agreedSeniorityMonthly?: number;
  previousYearsExperience: number;
  lastSeveranceBaseDate: string;
  hasPayrollHistory: boolean;
  isActive: boolean;
  description: string;
  isSeedData?: boolean;
}

export interface TaxBracket {
  upToMonthly: number | null; // null means infinity
  ratePercent: number;
}

export interface AnnualLaw {
  year: number;
  minDailyWage: number; // تومان
  minMonthlyWage: number; // ۳۰ روزه (تومان)
  hourlyWage: number; // تومان
  housingAllowance: number; // حق مسکن
  groceryAllowance: number; // بن خواروبار
  marriageAllowance: number; // حق تأهل
  childAllowancePerChild: number; // حق اولاد به ازای هر فرزند
  dailySeveranceBase: number; // پایه سنوات روزانه
  monthlySeveranceBase: number; // پایه سنوات ماهانه ۳۰ روزه
  overtimeRatePercent: number; // ۴۰٪
  nightShiftRatePercent: number; // ۳۵٪
  fridayWorkRatePercent: number; // ۴۰٪ فوق‌العاده جمعه‌کاری ماده ۶۲
  shiftWorkRatePercent: number; // نوبت‌کاری پیش‌فرض ۱۵٪
  missionDailyMin: number; // حداقل فوق‌العاده روزانه مأموریت
  taxExemptionMonthlyCeiling: number; // سقف معافیت مالیاتی ماهانه
  taxBrackets: TaxBracket[];
  workerInsuranceRate: number; // ۷٪
  employerInsuranceRate: number; // ۲۰٪
  unemploymentInsuranceRate: number; // ۳٪
  maxInsuredDailyMultiplier: number; // ۷ برابر حداقل مزد
  standardDailyHours: number; // ۷.۳۳۳ ساعت (۷ ساعت و ۲۰ دقیقه)
  sourceReference: string;
  circularNumber: string;
  effectiveDate: string;
  updatedAt: string;
}

export type SalaryItemCalcType =
  | 'monthly'
  | 'daily'
  | 'hourly'
  | 'percentage'
  | 'percent_of_item'
  | 'formula'
  | 'fixed'
  | 'agreed';

export type SalaryItemCategory = 'earning' | 'deduction';

export interface SalaryItemConfig {
  id: string;
  code: string;
  title: string;
  category?: SalaryItemCategory;
  calcType: SalaryItemCalcType;
  defaultAmount: number;
  ratePercent?: number;
  referenceItemCode?: string;
  unit?: string;
  formulaExpression?: string;
  isInsurable: boolean;
  isTaxable: boolean;
  /** اعمال ضریب پاره‌وقت (ساعات کار هفتگی ÷ ۴۴) */
  applyPartTimeCoefficient: boolean;
  /** اعمال ضریب کارکرد ماهانه (روزهای تقویمی اشتغال ÷ روزهای مبنای ماه) */
  applyMonthlyWorkCoefficient: boolean;
  /** @deprecated Legacy alias preserved for migration compatibility */
  applyWorkCoefficient?: boolean;
  isActive: boolean;
  isEditable: boolean;
  isStatutory?: boolean;
  useCustomAmountOverride?: boolean;
  mandatoryWorkCoefficientWarning?: string;
  legalReference: string;
  description?: string;
  isSeedData?: boolean;
}

export type SalaryOverrideScopeType = 'month' | 'year' | 'range';

export interface EmployeeSalaryItemOverride {
  id: string;
  employeeId: string;
  itemCode: string;
  scopeType: SalaryOverrideScopeType;
  year: number;
  month?: number; // 1..12 when scopeType === 'month'
  fromMonth?: number; // 1..12 when scopeType === 'range'
  toMonth?: number; // 1..12 when scopeType === 'range'
  isActive?: boolean;
  customAmount?: number | null;
  ratePercent?: number | null;
  isInsurable?: boolean;
  isTaxable?: boolean;
  applyPartTimeCoefficient?: boolean;
  applyMonthlyWorkCoefficient?: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface SalarySettingsAuditLog {
  id: string;
  timestamp: string;
  actor: string;
  targetScopeLabel: string;
  affectedEmployeeCount: number;
  timeScopeLabel: string;
  summary: string;
}

export interface DemoCleanupOptions {
  clearWorkshops: boolean;
  clearEmployees: boolean;
  clearContracts: boolean;
  clearAttendance: boolean;
  clearLoans: boolean;
  clearSettlements: boolean;
  clearPayslips: boolean;
}

export interface DemoCleanupReport {
  removedWorkshops: number;
  removedEmployees: number;
  removedContracts: number;
  removedAttendance: number;
  removedLoans: number;
  removedSettlements: number;
  removedPayslips: number;
  preservedDependencies: string[];
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  year: number;
  month: number; // 1..12
  standardMonthDays: number; // 30
  /** ساعات کار هفتگی مبنای این ماه (اگر خالی باشد از قرارداد خوانده می‌شود) */
  weeklyWorkHours?: number;
  /** تعداد روزهای تقویمی اشتغال در ماه (شامل جمعه‌های تعطیل با مزد) */
  actualWorkDays: number;
  actualWorkHours: number; // ساعات حضور و کارکرد واقعی
  overtimeHours: number; // ساعات اضافه‌کاری
  undertimeHours: number; // ساعات کسر کار
  missionDays: number; // روزهای مأموریت
  missionHours: number;
  paidLeaveDays: number; // مرخصی استحقاقی با حقوق
  sickLeaveDays: number; // مرخصی استعلاجی
  unpaidLeaveDays: number; // مرخصی بدون حقوق
  absenceDays: number; // روزهای غیبت
  officialHolidayDays: number; // تعطیلات رسمی
  weeklyPaidFridays: number; // جمعه‌های تعطیل هفتگی با مزد (ماده ۶۲)
  fridayWorkDays: number; // روزهای کار در جمعه
  fridayWorkHours: number; // ساعات کار در روز جمعه
  nightWorkHours: number; // ساعات شب‌کاری
  shiftWorkPercent: number; // درصد نوبت‌کاری (۰، ۱۰، ۱۵، ۲۲.۵)
  agreedBonus: number; // پاداش ماهانه (تومان)
  otherBenefits: number; // سایر مزایای توافقی
  advancePayment: number; // مساعده دریافتی در ماه
  otherDeductions: number; // سایر کسورات
  description: string;
  isSeedData?: boolean;
}

export interface EmployeeLoan {
  id: string;
  employeeId: string;
  title: string;
  totalAmount: number;
  installmentsCount: number;
  monthlyInstallment: number;
  paidInstallments: number;
  remainingAmount: number;
  startYear: number;
  startMonth: number;
  isActive: boolean;
  isSeedData?: boolean;
}

export interface PayslipLineItem {
  row: number;
  code: string;
  title: string;
  baseAmount: number; // مبلغ مبنای ماهانه قبل از اعمال ضرایب
  amount: number; // مبلغ نهایی پس از اعمال ضرایب
  isInsurable: boolean;
  isTaxable: boolean;
  partTimeCoefficientApplied: boolean;
  monthlyCoefficientApplied: boolean;
  effectiveCoefficient: number;
  coefficientLabel: string; // توضیح شفاف ضریب اعمال‌شده برای نمایش در فیش
  formulaSummary: string;
  /** @deprecated Legacy alias */
  coefficientApplied?: boolean;
}

export interface PayslipDeductionItem {
  row: number;
  code: string;
  title: string;
  amount: number;
}

export interface CalculatedPayrollResult {
  employee: Employee;
  workshop: Workshop;
  contract?: EmploymentContractTemplate;
  attendance: AttendanceRecord;
  law: AnnualLaw;
  payslipNumber: string;
  issueDate: string;
  weeklyWorkHours: number;
  partTimeCoefficient: number; // مثلاً ۳۶ ÷ ۴۴ = ۰.۸۱۸۲
  monthlyWorkCoefficient: number; // مثلاً ۲۲ ÷ ۳۰ = ۰.۷۳۳۳
  finalCoefficient: number; // مثلاً ۰.۸۱۸۲ × ۰.۷۳۳۳ = ۰.۶۰۰۰
  /** @deprecated Alias of monthlyWorkCoefficient */
  workCoefficient: number;
  effectivePaidDays: number;
  earnings: PayslipLineItem[];
  deductions: PayslipDeductionItem[];
  grossSalary: number;
  insurableSalary: number;
  taxableSalary: number;
  workerInsurance: number; // ۷٪
  employerInsurance: number; // ۲۰٪
  unemploymentInsurance: number; // ۳٪
  incomeTax: number;
  loanDeduction: number;
  advanceDeduction: number;
  undertimeAndAbsenceDeduction: number;
  totalDeductions: number;
  netPayable: number;
  netPayableInWords: string;
  warnings: string[];
  isFinalized?: boolean;
  finalizedAt?: string;
}

export interface FinalizedPayslipRecord {
  id: string; // `${employeeId}-${year}-${month}`
  employeeId: string;
  workshopId: string;
  year: number;
  month: number;
  finalizedAt: string;
  snapshot: CalculatedPayrollResult;
  isSeedData?: boolean;
}

export interface EndOfServiceSettlement {
  id: string;
  employeeId: string;
  employeeName: string;
  startDate: string;
  endDate: string;
  totalServiceDays: number;
  serviceYearsExact: number;
  lastLegalBaseMonthly: number; // آخرین حقوق مبنای قانونی ماده ۲۴
  severancePayTotal: number; // سنوات پایان کار (ماده ۲۴)
  eidiPayTotal: number; // عیدی و پاداش متناسب با کارکرد سال
  unusedLeaveDays: number;
  unusedLeavePay: number; // بازخرید مرخصی
  delayedSalary: number; // حقوق معوقه
  otherClaims: number; // سایر مطالبات
  finalDeductions: number; // کسورات نهایی و تسویه وام
  netSettlementPayable: number;
  createdAt: string;
  isSeedData?: boolean;
}
