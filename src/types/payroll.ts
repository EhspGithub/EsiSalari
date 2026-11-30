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
}

export type MaritalStatus = 'single' | 'married';
export type EmploymentType = 'official' | 'contractual' | 'project' | 'hourly';
export type ContractType = 'full_time' | 'part_time' | 'hourly' | 'daily';

export interface Employee {
  id: string;
  workshopId: string;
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
  agreedBaseMonthly: number; // مبلغ حقوق پایه توافقی/قانونی (تومان)
  agreedSeniorityMonthly: number; // پایه سنوات ماهانه فرد بر اساس سابقه (تومان)
  previousYearsExperience: number;
  lastSeveranceBaseDate: string;
  hasPayrollHistory: boolean;
  isActive: boolean;
  description: string;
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
  shiftWorkRatePercent: number; // نوبت‌کاری ۱۵٪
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

export type SalaryItemCalcType = 'monthly' | 'daily' | 'hourly' | 'percentage' | 'formula' | 'fixed';

export interface SalaryItemConfig {
  id: string;
  code:
    | 'base_salary'
    | 'seniority_base'
    | 'housing'
    | 'grocery'
    | 'marriage'
    | 'children'
    | 'overtime'
    | 'friday_work'
    | 'night_work'
    | 'shift_work'
    | 'mission'
    | 'bonus'
    | 'custom_benefit';
  title: string;
  calcType: SalaryItemCalcType;
  defaultAmount: number;
  isInsurable: boolean;
  isTaxable: boolean;
  applyWorkCoefficient: boolean; // اعمال ضریب کارکرد (مثلاً ۲۰/۳۰)
  isActive: boolean;
  isEditable: boolean;
  mandatoryWorkCoefficientWarning?: string;
  legalReference: string;
}

export interface AttendanceRecord {
  id: string;
  employeeId: string;
  year: number;
  month: number; // 1..12
  standardMonthDays: number; // 30
  actualWorkDays: number; // روزهای کارکرد واقعی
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
}

export interface PayslipLineItem {
  row: number;
  code: string;
  title: string;
  amount: number;
  isInsurable: boolean;
  isTaxable: boolean;
  coefficientApplied: boolean;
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
  attendance: AttendanceRecord;
  law: AnnualLaw;
  payslipNumber: string;
  issueDate: string;
  workCoefficient: number; // مثلاً ۲۰/۳۰ = ۰.۶۶۶۷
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
}
