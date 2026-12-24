export type PayslipStampAlignment = 'right' | 'center' | 'left';

export interface WorkshopPayslipAppearance {
  showStampAndSignature: boolean;
  stampImageDataUrl?: string | null;
  stampFileName?: string | null;
  signatureImageDataUrl?: string | null;
  signatureFileName?: string | null;
  combinedImageDataUrl?: string | null;
  combinedFileName?: string | null;
  /** @deprecated Legacy single alignment preserved for backward compatibility */
  alignment: PayslipStampAlignment;
  /** جایگاه لوگوی مجموعه در سربرگ فیش حقوقی (پیش‌فرض: بالا، سمت چپ) */
  logoAlignment?: PayslipStampAlignment;
  /** اندازه لوگوی مجموعه در سربرگ فیش حقوقی بر حسب درصد (پیش‌فرض: 100، بازه مجاز: 60 تا 180) */
  logoScalePercent?: number;
  /** جایگاه مهر و امضای کارفرما در پاورقی فیش (پیش‌فرض: سمت راست) */
  employerAlignment?: PayslipStampAlignment;
  /** جایگاه امضا و تأیید کارگر در پاورقی فیش (پیش‌فرض: سمت چپ) */
  workerAlignment?: PayslipStampAlignment;
}

export interface Workshop {
  archivedAt?: string;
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
  /** لوگوی اختصاصی کارگاه (Data URL یا مسیر امن فایل تصویر) */
  logoDataUrl?: string | null;
  logoFileName?: string | null;
  /** تنظیمات مستقل مهر و امضای فیش حقوقی برای این کارگاه */
  stampAndSignature?: WorkshopPayslipAppearance;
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
export type ContractPayBasis = 'monthly' | 'hourly';

export type ShiftPatternType =
  | 'fixed_morning' // شیفت ثابت صبح
  | 'fixed_evening' // شیفت ثابت عصر
  | 'fixed_night' // شیفت ثابت شب
  | 'rotating_morning_evening' // گردش صبح و عصر
  | 'rotating_morning_night' // گردش صبح و شب
  | 'rotating_three_shifts'; // گردش صبح، عصر و شب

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
  archivedAt?: string;
  id: string;
  code: string;
  title: string;
  method: ContractTemplateMethod; // روش اول: مطابق قانون کار | روش دوم: اختصاصی کارفرما
  /** نوع پرداخت قرارداد: ماهانه یا ساعتی */
  payBasis?: ContractPayBasis;
  /** وضعیت قرارداد: تمام‌وقت، پاره‌وقت، ساعتی یا روزمزد */
  contractType: ContractType;
  referenceYear: number; // سال مبنای قوانین برای قرارداد قانون کار
  validFrom: string; // تاریخ شروع اعتبار (شمسی)
  validTo: string; // تاریخ پایان اعتبار (شمسی)
  isActive: boolean;
  weeklyWorkHours: number; // مثلاً ۴۴ (تمام‌وقت) یا ۳۶ یا ۳۰ یا ۲۰ (پاره‌وقت)
  /** ساعات کار روزانه قرارداد (مثلاً ۷.۳۳ یا ۸ یا ۷ یا ۵ یا ۴ ساعت) */
  dailyWorkHours?: number;
  /** تعداد روزهای کاری در هفته (محاسبه‌شده از فهرست روزهای انتخابی، مثلاً ۵ یا ۶ روز) */
  workingDaysPerWeek?: number;
  /** روزهای مشخص انتخاب‌شده کاری هفته (مثلاً ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه']) */
  workingDaysList?: string[];
  /** آیا ساعت کار هفتگی به‌صورت دستی توسط مدیر اصلاح شده است؟ */
  isWeeklyWorkHoursManual?: boolean;
  /** ضریب پاره‌وقت محاسبه‌شده و ذخیره‌شده (ساعت کار هفتگی ÷ ۴۴) */
  partTimeCoefficient?: number;
  /** الگوی شیفت کاری (مجزا از عنوان نوبت‌کاری) */
  shiftPattern?: ShiftPatternType;
  /** نوع نوبت‌کاری قانونی طبق ماده ۵۶ قانون کار */
  shiftRotationType: ShiftRotationType;
  /** الزام احراز گردش واقعی شیفت در ماه جهت تعلق فوق‌العاده نوبت‌کاری */
  requiresVerifiedShiftRotation?: boolean;
  /** نرخ ساعتی اختصاصی برای قراردادهای ساعتی (تومان) */
  hourlyRate?: number | null;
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

export type PerContractInsuranceBasis =
  | 'statutory' // مشمول بیمه تأمین اجتماعی (پیش‌فرض قانونی ماده ۱۴۸ قانون کار)
  | 'retired_exempt' // بازنشسته / مستمری‌بگیر (معاف از بیمه مجدد)
  | 'statutory_exemption' // دارای مستند قانونی معافیت یا بیمه‌پردازی هم‌زمان در کارگاه دیگر
  | 'by_agreement'; // عدم اعمال بیمه بنا به توافق (با ثبت مستند و آگاهی از مسئولیت ماده ۱۴۸)

export interface ContractInsuranceOptions {
  completeInsuranceMonth?: boolean;
  insuranceApplied: boolean;
  insuranceBasis: PerContractInsuranceBasis;
  insuranceReason?: string;
}

export type ContractAssignmentStatus =
  | 'active'
  | 'expired'
  | 'replaced'
  | 'terminated'
  | 'cancelled';

export interface ContractAssignmentDependencyCheck {
  hasDependencies: boolean;
  finalizedPayslipCount: number;
  attendanceRecordCount: number;
  dependentPeriods: string[];
}

export interface EmployeeContractAssignment {
  completeInsuranceMonth?: boolean;
  id: string;
  contractId: string;
  contractTitle: string;
  contractCode: string;
  workshopId: string;
  workshopName: string;
  startDate: string; // تاریخ شروع قرارداد اختصاصی این پرسنل (شمسی)
  endDate: string; // تاریخ پایان قرارداد اختصاصی این پرسنل (شمسی)
  status: ContractAssignmentStatus;
  /** وضعیت مستقل بیمه تأمین اجتماعی مختص همین قرارداد (بدون اثر بر قراردادها و فیش‌های دیگر) */
  insuranceApplied?: boolean;
  insuranceBasis?: PerContractInsuranceBasis;
  insuranceReason?: string;
  /** اطلاعات ابطال کنترل‌شده (در صورت وجود سوابق مالی/فیش نهایی که مانع حذف فیزیکی می‌شود) */
  cancelledAt?: string;
  cancellationReason?: string;
  updatedAt?: string;
  /** اسنپ‌شات قوانین اختصاصی آیتم‌ها و تنظیمات ساعت کار در لحظه انعقاد قرارداد */
  itemRulesSnapshot?: ContractItemRule[];
  workHoursConfigSnapshot?: EmployeeWorkHoursConfig;
  baseMonthlySnapshot: number | null;
  weeklyWorkHoursSnapshot: number;
  dailyWorkHoursSnapshot?: number;
  workingDaysPerWeekSnapshot?: number;
  workingDaysListSnapshot?: string[];
  partTimeCoefficientSnapshot?: number;
  payBasisSnapshot?: ContractPayBasis;
  shiftPatternSnapshot?: ShiftPatternType;
  shiftRotationSnapshot: ShiftRotationType;
  /** اسنپ‌شات تاریخی کامل اطلاعات کارمند، کارفرما و مزایا در زمان انعقاد این قرارداد */
  methodSnapshot?: ContractTemplateMethod;
  contractTypeSnapshot?: ContractType;
  referenceYearSnapshot?: number;
  hourlyRateSnapshot?: number | null;
  seniorityMonthlySnapshot?: number | null;
  housingSnapshot?: number | null;
  grocerySnapshot?: number | null;
  marriageSnapshot?: number | null;
  specialConditionsSnapshot?: string;
  contractBodyTextSnapshot?: string;
  /** متن کامل و شخصی‌سازی‌شده قرارداد مختص همین کارمند (ویرایش اختصاصی بدون اثر بر قالب‌ها یا سایر پرسنل) */
  customFullContractText?: string;
  customContractTextUpdatedAt?: string;
  employeeFullNameSnapshot?: string;
  fatherNameSnapshot?: string;
  nationalCodeSnapshot?: string;
  idNumberSnapshot?: string;
  birthDateSnapshot?: string;
  personnelCodeSnapshot?: string;
  jobTitleSnapshot?: string;
  departmentSnapshot?: string;
  maritalStatusSnapshot?: MaritalStatus;
  childrenCountSnapshot?: number;
  employerNameSnapshot?: string;
  workshopSocialSecurityCodeSnapshot?: string;
  workshopNationalIdSnapshot?: string;
  workshopAddressSnapshot?: string;
  workshopPhoneSnapshot?: string;
  note?: string;
  assignedAt: string;
}

export interface EmployeeGroup {
  id: string;
  name: string;
  createdAt: string;
  updatedAt?: string;
}

export interface Employee {
  archivedAt?: string;
  id: string;
  workshopId: string;
  /** شناسه گروه پرسنلی تعریف‌شده توسط کاربر در تب «ثبت گروه» تنظیمات */
  groupId?: string;
  currentContractId: string;
  contractStartDate: string;
  contractEndDate: string;
  contractHistory: EmployeeContractAssignment[];
  personnelCode: string;
  firstName?: string;
  lastName?: string;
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
  taxExemptionStatus: 'normal' | 'free_zone' | 'veteran_exempt' | 'employer_discretion';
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
  /** تنظیمات ساعت کار و نرخ‌های ساعتی اختصاصی کارمند (تب ۲ منوی تنظیم حقوق و ساعت کار) */
  workHoursConfig?: EmployeeWorkHoursConfig;
}

export type WorkHoursCalculationMode = 'labor_law' | 'manual';

export type MissionRateCalculationBasis = 'daily_law_min' | 'daily_salary' | 'hourly_custom';

export interface EmployeeWorkHoursConfig {
  mode: WorkHoursCalculationMode; // 'labor_law' = محاسبه طبق قانون کار | 'manual' = تنظیم دستی
  referenceYear?: number;
  normalHourlyRate?: number | null; // نرخ یک ساعت کار عادی (تومان)
  overtimeRatePercent?: number | null; // درصد اضافه‌کاری اختصاصی (پیش‌فرض ۴۰ درصد معادل ضریب ۱.۴)
  overtimeMultiplier?: number | null; // ضریب اضافه‌کاری (پیش‌فرض ۱.۴ معادل ۴۰٪ مازاد)
  overtimeRateEntryMode?: 'percent' | 'direct_rate'; // محاسبه خودکار از درصد یا ورود مستقیم نرخ نهایی
  overtimeHourlyRate?: number | null; // نرخ یک ساعت اضافه‌کاری (تومان)
  undertimeHourlyRate?: number | null; // نرخ یک ساعت کسر کار (تومان)
  missionCalculationBasis?: MissionRateCalculationBasis; // مبنای محاسبه مأموریت
  missionRate?: number | null; // نرخ مأموریت (تومان)
  fridayWorkRatePercent?: number | null; // درصد فوق‌العاده جمعه‌کاری (پیش‌فرض ۴۰٪)
  fridayWorkMultiplier?: number | null; // ضریب جمعه‌کاری (پیش‌فرض ۱.۴)
  fridayWorkHourlyRate?: number | null; // نرخ یک ساعت کار در روز جمعه (تومان)
  officialHolidayMultiplier?: number | null; // ضریب کار در تعطیلات رسمی (پیش‌فرض ۱.۴ یا ۲.۴)
  officialHolidayHourlyRate?: number | null; // نرخ یک ساعت کار در تعطیلات رسمی (تومان)
  annualLeaveHours?: number | null; // میزان مرخصی استحقاقی سالانه بر حسب ساعت
  dailyWorkHours?: number | null; // ساعت کار روزانه قرارداد
  weeklyWorkHours?: number | null; // ساعات کار هفتگی قرارداد
  workingDaysPerWeek?: number | null; // تعداد روزهای کاری هفته (مثلاً ۵ روز برای شنبه تا چهارشنبه یا ۶ روز)
  workingDaysList?: string[]; // روزهای کاری هفته
  contractualRestDays?: string[]; // روزهای استراحت قراردادی (مثلاً ['پنجشنبه'])
  weeklyRestDay?: string; // روز استراحت هفتگی قانونی (پیش‌فرض 'جمعه')
  note?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface TaxBracket {
  upToMonthly: number | null; // null means infinity
  ratePercent: number;
}

export type LawEntryStatus = 'official_source' | 'manual_entry' | 'pending_approval';

export interface LawItemMetaEntry {
  status?: LawEntryStatus;
  source?: string;
  circularNumber?: string;
  effectiveDate?: string;
  receivedAt?: string;
  lastManualEditAt?: string;
  unit?: string;
  updatedAt?: string;
}

export interface OfficialLawValidationIssue {
  fieldId: string;
  fieldTitle: string;
  severity: 'info' | 'warning' | 'error';
  code:
    | 'rial_to_toman_converted'
    | 'daily_monthly_synced'
    | 'year_mismatch'
    | 'abnormal_deviation'
    | 'manual_override_protected';
  message: string;
}

export interface OfficialLawValidationResult {
  isValid: boolean;
  normalizedLaw: Partial<AnnualLaw>;
  issues: OfficialLawValidationIssue[];
  protectedManualFieldIds: string[];
}

export interface SeniorityTable {
  year: number;
  dailyRials: number[];
  fetchedAt: string;
  imported?: boolean;
}

export interface AnnualLaw {
  seniorityTable?: SeniorityTable;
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

  // فیلدهای تکمیلی ۳۷ گانه جدول جامع قوانین، بیمه و مالیات (منوی شماره ۸)
  baseWeeklyHours?: number; // ۴. ساعات کار هفتگی مبنا (۴۴ ساعت)
  baseMonthlyHours?: number; // ۵. ساعات کار ماهانه مبنا (۲۲۰ ساعت / ۱۹۱.۳۶ ساعت)
  maxChildrenAllowanceCount?: string; // ۱۰. حداکثر تعداد فرزندان مشمول حق اولاد
  maxInsuredDailyCeiling?: number; // ۱۷. سقف روزانه دستمزد مشمول بیمه
  maxInsuredMonthlyCeiling?: number; // ۱۸. سقف ماهانه دستمزد مشمول بیمه
  insurabilityRulesSummary?: string; // ۱۹. شرایط و محدودیت‌های مشمولیت بیمه‌ای آیتم‌ها
  taxExemptionAnnualCeiling?: number; // ۲۰. سقف معافیت مالیاتی سالانه
  taxBracketsSummary?: string; // ۲۲. شرح نرخ‌ها و پله‌های مالیاتی
  taxCalculationMethodSummary?: string; // ۲۳. نحوه محاسبه مالیات حقوق
  overtimeCoefficient?: number; // ۲۴. ضریب اضافه‌کاری (۱.۴)
  fridayWorkCoefficient?: number; // ۲۶. ضریب جمعه‌کاری (۱.۴)
  officialHolidayWorkRatePercent?: number; // ۲۷. درصد فوق‌العاده کار در تعطیلات رسمی
  officialHolidayWorkCoefficient?: number; // ۲۷. ضریب کار در تعطیلات رسمی (۱.۴ یا ۲.۴)
  officialHolidayWorkRules?: string; // ۲۷. ضوابط کار در تعطیلات رسمی
  shiftWorkRatesSummary?: string; // ۲۹. ضریب نوبت‌کاری در شیفت‌های مختلف (۱۰٪، ۱۵٪، ۲۲.۵٪)
  normalHourCalcBasis?: string; // ۳۰. مبنای محاسبه یک ساعت کار عادی
  overtimeHourCalcBasis?: string; // ۳۱. مبنای محاسبه یک ساعت اضافه‌کاری
  undertimeHourCalcBasis?: string; // ۳۲. مبنای محاسبه یک ساعت کسر کار
  annualLeaveCalcBasis?: string; // ۳۳. مبنای محاسبه مرخصی استحقاقی
  missionCalcBasis?: string; // ۳۴. مبنای محاسبه مأموریت
  minServiceMonthsForChildAllowance?: string; // ۳۵. حداقل سابقه لازم برای دریافت حق اولاد
  childAgeAndEducationRules?: string; // ۳۶. شرایط سنی و تحصیلی فرزندان
  specialLegalLimitations?: string; // ۳۷. سایر محدودیت‌ها و آیتم‌های خاص قانونی
  entryStatus?: LawEntryStatus; // وضعیت کلی ثبت سال مالی
  itemMeta?: Record<string, LawItemMetaEntry>; // متادیتای اختصاصی هر ردیف از جدول ۳۷ گانه
}

export type SalaryItemCalcType =
  | 'monthly'
  | 'daily'
  | 'hourly'
  | 'percentage'
  | 'percent_of_item'
  | 'formula'
  | 'fixed'
  | 'agreed'
  | 'statutory';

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
  /** نمایش در فیش حقوقی (همگام با وضعیت فعال بودن در فیش) */
  showInPayslip?: boolean;
  isEditable: boolean;
  isStatutory?: boolean;
  useCustomAmountOverride?: boolean;
  mandatoryWorkCoefficientWarning?: string;
  legalReference: string;
  description?: string;
  isSeedData?: boolean;
  syncedLawYear?: number;
  updatedAt?: string;
}

export type SalaryOverrideScopeType = 'month' | 'year' | 'range' | 'permanent';

export interface EmployeeSalaryItemOverride {
  excludedYears?: number[]; // سال‌هایی که تنظیم دائمی به حالت عمومی بازگشته است
  id: string;
  employeeId: string;
  itemCode: string;
  scopeType: SalaryOverrideScopeType;
  year: number;
  month?: number; // 1..12 when scopeType === 'month'
  fromMonth?: number; // 1..12 when scopeType === 'range'
  toMonth?: number; // 1..12 when scopeType === 'range'
  isActive?: boolean;
  showInPayslip?: boolean;
  customAmount?: number | null;
  ratePercent?: number | null;
  isInsurable?: boolean;
  isTaxable?: boolean;
  /** آیا عدم شمول مالیات این آیتم به‌صورت خودکار به‌واسطه «معاف با صلاحدید کارفرما» تنظیم شده است؟ */
  autoTaxExemptByEmployerDiscretion?: boolean;
  applyPartTimeCoefficient?: boolean;
  applyMonthlyWorkCoefficient?: boolean;
  note?: string;
  /** خلاصه تغییرات عددی و درصدی اختصاصی (بدون درج تغییرات تیک فعال/غیرفعال) */
  numericChangeSummary?: string[];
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

export interface EmployeeSalaryChangeHistoryEntry {
  id: string;
  employeeId: string;
  year: number;
  itemCode: string;
  itemTitle: string;
  changeDate: string;
  createdAtIso: string;
  sourceTab: 'person_items' | 'work_hours';
  /** عنوان پارامتر و مقدار قبلی و جدید (بدون عبارات اضافه؛ فقط تغییرات عددی و درصدی) */
  changeDescription: string;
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

export interface AttendanceRevisionEntry {
  editedAt: string;
  editedBy: string;
  reason: string;
  actionType?: 'edit' | 'refresh_calculations' | 'batch_refresh';
  previousActualWorkHours: number;
  newActualWorkHours: number;
  previousDeductibleDeficitHours: number;
  newDeductibleDeficitHours: number;
  previousNetPayable?: number;
  newNetPayable?: number;
  referenceSummary?: string;
  changedItemsSummary?: string[];
}

export interface PayrollRefreshDiffItem {
  code: string;
  title: string;
  category: 'earning' | 'deduction' | 'summary' | 'employer_cost';
  previousAmount: number;
  newAmount: number;
  delta: number;
  previousFormula?: string;
  newFormula?: string;
}

export interface PayrollRefreshComparisonResult {
  employeeId: string;
  employeeName: string;
  personnelCode: string;
  workshopName: string;
  year: number;
  month: number;
  hasFinalizedPayslip: boolean;
  hasChanges: boolean;
  previousResult: CalculatedPayrollResult;
  refreshedResult: CalculatedPayrollResult;
  changedItems: PayrollRefreshDiffItem[];
  allItems: PayrollRefreshDiffItem[];
  referenceSourcesUsed: string[];
  referenceSummaryText: string;
}

export interface AttendanceDeletionAuditLog {
  id: string;
  employeeId: string;
  employeeName: string;
  personnelCode: string;
  workshopName: string;
  year: number;
  month: number;
  deletedAt: string;
  deletedBy: string;
  previousStatus: 'draft' | 'final';
  hadFinalizedPayslip: boolean;
  previousNetPayable?: number;
  reversedLoanDeductionTotal?: number;
  reason?: string;
}

export interface InsuranceCompletionInput {
  ordinaryDays?: number;
  extraDays?: number;
  authority?: string;
  approval?: { basis: string; confirmedAt: string; permissionVerified?: boolean };
}

export interface InsuranceCompletion {
  ordinaryDays: number;
  remainingDays: number;
  extraDays: number;
  totalRate: number;
  dailyBase: number;
  extraBase: number;
  cost: number;
  approvalBasis: string;
  deduction: number;
}

export interface AttendanceRecord {
  payslipDeletedAt?: string;
  insuranceCompletion?: InsuranceCompletionInput;
  insuranceCompletionSnapshot?: InsuranceCompletion;
  archivedAt?: string;
  id: string;
  employeeId: string;
  year: number;
  month: number; // 1..12
  standardMonthDays: number; // 29 / 30 / 31
  /** ساعات کار هفتگی مبنای این ماه (از قرارداد معتبر خوانده می‌شود) */
  weeklyWorkHours?: number;
  /** تعداد روزهای تقویمی اشتغال در ماه (شامل جمعه‌های تعطیل با مزد) */
  actualWorkDays: number;
  /** تعداد روزهای مبنای محاسبه ماه (مفهوم مستقل از روزهای تقویمی اشتغال) */
  calculationBaseDays?: number;
  /** ساعات موظفی ماهانه محاسبه‌شده بر اساس تقویم و برنامه شیفت ماه */
  monthlyDutyHours?: number;
  /** ساعات برنامه‌ریزی‌شده توسط کارفرما در این ماه */
  scheduledWorkHours?: number;
  actualWorkHours: number; // ساعات حضور و کارکرد واقعی در ماه
  overtimeHours: number; // ساعات اضافه‌کاری
  undertimeHours: number; // ساعات کسر کار (قدیمی / پشتیبان)
  missionDays: number; // روزهای مأموریت
  missionHours: number; // ساعات مأموریت
  missionType?: 'daily' | 'hourly'; // نوع مأموریت: روزانه یا ساعتی
  paidLeaveDays: number; // مرخصی استحقاقی با حقوق (روز)
  paidLeaveHours?: number; // ساعات مرخصی استحقاقی با حقوق
  sickLeaveDays: number; // مرخصی استعلاجی با حقوق (روز)
  sickLeaveHours?: number; // ساعات مرخصی استعلاجی با حقوق
  unpaidLeaveDays: number; // مرخصی بدون حقوق (روز)
  unpaidLeaveHours?: number; // ساعات مرخصی بدون حقوق
  absenceDays: number; // روزهای غیبت (قدیمی / پشتیبان)
  absenceHours?: number; // ساعات غیبت غیرمجاز
  officialHolidayDays: number; // تعطیلات رسمی
  weeklyPaidFridays: number; // جمعه‌های تعطیل هفتگی با مزد (ماده ۶۲)
  fridayWorkDays: number; // روزهای کار در جمعه
  fridayWorkHours: number; // ساعات کار در روز جمعه
  nightWorkHours: number; // ساعات شب‌کاری
  shiftWorkPercent: number; // درصد نوبت‌کاری (۰، ۱۰، ۱۵، ۲۲.۵)
  /** آیا گردش واقعی شیفت در این ماه جهت احراز شرایط ماده ۵۶ تأیید شده است؟ */
  verifiedShiftRotation?: boolean;
  /** تفکیک علل کسری کار */
  employerCausedDeficitHours?: number; // ساعات کسری ناشی از کمبود شیفت کارفرما (غیرقابل کسر از حقوق)
  employeeCausedDeficitHours?: number; // ساعات کسری ناشی از کارمند
  approvedDeficitHours?: number; // ساعات کسری ناشی از عوامل مجاز یا مورد تأیید
  deductibleDeficitHours?: number; // ساعات کسری قابل کسر از حقوق (تأییدشده)
  unapprovedDeficitHours?: number; // ساعات کسری تأییدنشده (در انتظار بررسی)
  manualAdjustmentReason?: string; // علت اصلاح دستی مقادیر
  /** وضعیت ثبت کارکرد: موقت (draft) یا نهایی (final) */
  status?: 'draft' | 'final';
  /** وضعیت ثبت موقت یا نهایی فیش حقوقی مرتبط با این دوره کارکرد */
  payslipDraftStatus?: 'draft' | 'final';
  isSubmitted?: boolean; // آیا به صورت قطعی ثبت شده است؟
  submittedAt?: string;
  /** تاریخ صدور سفارشی فیش حقوقی (پیش‌فرض: آخرین روز ماه مربوط به فیش) */
  customIssueDate?: string;
  revisionHistory?: AttendanceRevisionEntry[];
  agreedBonus: number; // پاداش ماهانه (تومان)
  otherBenefits: number; // سایر مزایای توافقی
  advancePayment: number; // مساعده دریافتی در ماه (ثبت سریع دستی)
  otherDeductions: number; // سایر کسورات
  /** انتخاب‌های تأییدشده کارفرما برای کسر اقساط وام و مساعده در این دوره حقوقی */
  loanInstallmentDeductions?: AttendanceInstallmentDeduction[];
  description: string;
  /** خطوط توضیحات محاسباتی خودکار که قبلاً به فیلد توضیحات کارکرد منتقل شده‌اند (جهت جلوگیری از تکرار و حفظ یادداشت‌های دستی) */
  syncedAutoNotes?: string[];
  isSeedData?: boolean;
}

export type LoanFacilityType = 'loan' | 'advance';

export type InstallmentStatus =
  | 'unpaid' // پرداخت‌نشده
  | 'pending_deduction' // در انتظار کسر از حقوق
  | 'settled' // تسویه‌شده
  | 'partial' // پرداخت جزئی
  | 'overdue'; // معوق

export type LoanFacilityStatus = 'active' | 'settled' | 'early_settled' | 'forgiven';

export interface InstallmentDeductionLedgerEntry {
  id: string;
  periodKey: string; // `${year}-${String(month).padStart(2, '0')}`
  year: number;
  month: number;
  payslipId: string; // `${employeeId}-${year}-${month}`
  previousAmount: number;
  amount: number; // مبلغ مؤثر کسرشده در این دوره پس از ثبت/اصلاح (تومان)
  delta: number; // تفاوت نسبت به مبلغ قبلی همین دوره
  mode: 'final' | 'revision' | 'reversal';
  recordedAt: string;
  recordedBy: string;
  note?: string;
}

export interface LoanInstallment {
  id: string;
  installmentNumber: number; // ۱ تا N
  dueYear: number;
  dueMonth: number; // ۱ تا ۱۲
  dueDate: string; // تاریخ شمسی سررسید مثلاً 1405/09/01
  scheduledAmount: number; // مبلغ قسط تعیین‌شده (قابل ویرایش دستی)
  deductedAmount: number; // جمع خالص مبالغ کسرشده قطعی از حقوق
  forgivenAmount: number; // مبلغ بخشوده‌شده از این قسط
  earlySettledAmount: number; // مبلغ تسویه زودتر از موعد
  remainingAmount: number; // مانده قابل پرداخت قسط
  status: InstallmentStatus;
  isManuallyAdjusted?: boolean;
  deductionHistory: InstallmentDeductionLedgerEntry[];
}

export interface LoanForgivenessRecord {
  id: string;
  date: string; // تاریخ شمسی
  amount: number;
  reason: string;
  recordedBy: string;
  recordedAt: string;
}

export interface LoanEarlySettlementRecord {
  date: string; // تاریخ شمسی
  amount: number;
  reason: string;
  recordedBy: string;
  recordedAt: string;
}

export interface LoanHistoryEntry {
  id: string;
  timestamp: string;
  actor: string;
  action:
    | 'created'
    | 'edited'
    | 'installment_adjusted'
    | 'payroll_deducted'
    | 'payroll_revised'
    | 'early_settlement'
    | 'forgiveness';
  summary: string;
  amountDelta?: number;
  reason?: string;
}

export interface AttendanceInstallmentDeduction {
  loanId: string;
  installmentId: string;
  installmentNumber: number;
  facilityType: LoanFacilityType;
  loanTitle: string;
  dueDate: string;
  scheduledAmount: number;
  availableBalanceBeforeDeduction: number;
  enabled: boolean; // تیک «این ماه از حقوق کسر شود»
  deductionAmount: number; // مبلغ تأییدشده برای کسر از حقوق این ماه
}

export interface EmployeeLoan {
  id: string;
  employeeId: string;
  /** اسنپ‌شات اطلاعات کارمند جهت حفظ کامل سوابق حتی پس از حذف یا غیرفعال‌سازی کارمند */
  employeeNameSnapshot?: string;
  employeePersonnelCodeSnapshot?: string;
  /** نوع تسهیلات: وام یا مساعده */
  type?: LoanFacilityType;
  title: string;
  totalAmount: number;
  /** تاریخ پرداخت تسهیلات (شمسی) */
  paymentDate?: string;
  installmentsCount: number;
  monthlyInstallment: number;
  /** فاصله اقساط به ماه (پیش‌فرض ۱) */
  intervalMonths?: number;
  paidInstallments: number;
  remainingAmount: number;
  totalDeductedAmount?: number;
  totalForgivenAmount?: number;
  totalEarlySettledAmount?: number;
  startYear: number;
  startMonth: number;
  /** تاریخ شروع اولین قسط (شمسی) */
  firstInstallmentDate?: string;
  description?: string;
  status?: LoanFacilityStatus;
  installments?: LoanInstallment[];
  forgivenessRecords?: LoanForgivenessRecord[];
  earlySettlement?: LoanEarlySettlementRecord | null;
  history?: LoanHistoryEntry[];
  createdAt?: string;
  updatedAt?: string;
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

export interface CalculatedFacilityDeductionItem {
  loanId: string;
  installmentId: string;
  installmentNumber: number;
  facilityType: LoanFacilityType;
  loanTitle: string;
  /** مبلغ قسط یا بدهی سررسیدشده */
  scheduledAmount?: number;
  /** مبلغ کسرشده از حقوق در این دوره */
  amount: number;
  /** مانده بدهی پس از کسر در این دوره */
  remainingBalanceAfterDeduction?: number;
}

export interface WeeklyFridayRestBreakdown {
  normalHourlyRate: number; // نرخ پایه یک ساعت کار عادی (تومان)
  workingDaysPerWeek: number; // تعداد روزهای کاری هفته (مثلاً ۴، ۵ یا ۶ روز)
  dailyWorkHours: number; // ساعات کار روزانه قرارداد
  weeklyWorkHours: number; // ساعات کار هفتگی (مثلاً ۲۰ یا ۱۶ ساعت)
  weeklyWorkingDaysWage: number; // مجموع مزد روزهای کاری هفته (ساعات هفتگی × نرخ ساعتی)
  weeklyFridayRestHours: number; // ساعات معادل تعطیل هفتگی جمعه (ساعات هفتگی ÷ ۶)
  weeklyFridayRestPay: number; // مزد تعطیل هفتگی جمعه طبق تبصره ۲ ماده ۶۲ (مزد روزهای کاری هفته ÷ ۶)
  weeklyTotalWithFriday: number; // مجموع مزد هفتگی با احتساب تعطیل هفتگی جمعه
  contractualNonWorkingDaysPerWeek: number; // روزهای استراحت قراردادی بدون مزد کارکرد مستقل (مثلاً پنج‌شنبه در قرارداد ۵ روزه)
  monthlyDaysBasis: number; // مبنای روز ماه (پیش‌فرض ۳۰)
  monthlyAverageActualWorkHours: number; // متوسط ساعات کار واقعی در ماه ((ساعات هفتگی × ۳۰) ÷ ۷)
  monthlyAverageFridayRestHours: number; // متوسط معادل ساعات تعطیل هفتگی جمعه در ماه
  monthlyPaidEquivalentHours: number; // مجموع ساعات معادل پرداختی ماهانه (مثلاً ۱۰۰ ساعت برای ۲۰ ساعت هفتگی)
  partTimeMonthlyBase: number; // حقوق پایه ماهانه پس از ضریب پاره‌وقت
  impliedMonthlyFromHourly: number; // کنترل عددی (ساعات معادل پرداختی × نرخ پایه ساعتی گردشده)
  roundingDifferenceToman: number; // اختلاف جزئی ناشی از گرد کردن نرخ پایه ساعتی به تومان
  includedInMonthlyBase: boolean; // آیا مزد جمعه در حقوق پایه ماهانه لحاظ شده است؟ (جلوگیری از محاسبه مضاعف)
  legalBasisNote: string; // شرح کوتاه مبنای قانونی تبصره ۲ ماده ۶۲
}

export interface PayrollExplanationItem {
  key: string;
  category: 'attendance' | 'part_time' | 'friday_rest' | 'overtime' | 'other';
  title: string;
  text: string;
  tone?: 'default' | 'green' | 'info' | 'warning';
}

export interface SeniorityBase {
  tableYear?: number;
  monthlyToman: number;
  dailyRial?: number;
  years: number;
  warning?: string;
}

export interface CalculatedPayrollResult {
  seniorityBaseSnapshot?: SeniorityBase;
  equivalentInsuranceDays?: number;
  insuranceCompletion?: InsuranceCompletion;
  employee: Employee;
  workshop: Workshop;
  contract?: EmploymentContractTemplate;
  attendance: AttendanceRecord;
  law: AnnualLaw;
  payslipNumber: string;
  issueDate: string;
  weeklyWorkHours: number;
  contractDailyWorkHours: number;
  workingDaysPerWeek: number;
  normalHourlyRate: number; // نرخ پایه یک ساعت کار عادی (مزد روزانه مبنای تمام‌وقت ÷ ۷٫۳۳۳۳ ساعت؛ یکسان برای تمام‌وقت و پاره‌وقت)
  weeklyFridayRest?: WeeklyFridayRestBreakdown; // جزئیات مزد تعطیل هفتگی جمعه (تبصره ۲ ماده ۶۲ قانون کار)
  monthlyDutyHours: number; // ساعات موظفی محاسبه‌شده از تقویم و شیفت ماه
  scheduledWorkHours: number; // ساعات برنامه‌ریزی‌شده کارفرما
  employerCausedDeficitHours: number; // کسری ناشی از کارفرما (بدون کسر از حقوق)
  employeeCausedDeficitHours: number; // کسری ناشی از کارمند
  approvedDeficitHours: number; // کسری مجاز / تأییدشده
  deductibleDeficitHours: number; // کسری قابل کسر از حقوق
  unapprovedDeficitHours: number; // کسری تأییدنشده
  workDeficitDeduction: number; // مبلغ کسری کار قابل کسر
  contractBaseSalary: number; // حقوق پایه قرارداد پس از ضرایب دوره‌ای (قبل از کسر کار)
  payableBaseSalary: number; // حقوق پایه قابل پرداخت پس از کسر کار تأییدشده
  shiftAllowanceVerified: boolean;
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
  /** جزئیات اقساط وام و مساعده تأییدشده جهت نمایش در فیش، گزارش و همگام‌سازی قطعی */
  facilityDeductions?: CalculatedFacilityDeductionItem[];
  undertimeAndAbsenceDeduction: number;
  totalDeductions: number;
  netPayable: number;
  netPayableInWords: string;
  /** توضیحات پویا و هوشمند فیش بر اساس رویدادهای واقعی کارکرد و محاسبات */
  dynamicExplanations?: string[];
  /** توضیحات ساختاریافته محاسباتی برای نمایش خوانا و تفکیک‌شده در فرم H (از جمله خط سبز مزد جمعه) */
  structuredExplanations?: PayrollExplanationItem[];
  warnings: string[];
  /** نسخه منجمد لوگوی کارگاه در لحظه صدور فیش جهت پایداری فیش‌های تاریخی */
  workshopLogoSnapshot?: string | null;
  /** نسخه منجمد تنظیمات مهر و امضا در لحظه صدور فیش جهت پایداری فیش‌های تاریخی */
  stampAndSignatureSnapshot?: WorkshopPayslipAppearance | null;
  /** اسنپ‌شات منجمد قرارداد دوره‌ای، وضعیت بیمه و تنظیمات آیتم‌ها برای استقلال کامل تاریخی هنگام ویرایش کنترل‌شده */
  contractAssignmentSnapshot?: EmployeeContractAssignment;
  itemConfigsSnapshot?: SalaryItemConfig[];
  salaryItemOverridesSnapshot?: EmployeeSalaryItemOverride[];
  insuranceAppliedSnapshot?: boolean;
  insuranceBasisSnapshot?: PerContractInsuranceBasis;
  insuranceReasonSnapshot?: string;
  isFinalized?: boolean;
  finalizedAt?: string;
}

export type PayslipPaymentStatus = 'unpaid' | 'paid';

export interface PayslipPaymentRevisionEntry {
  id: string;
  editedAt: string;
  editedBy: string;
  reason: string;
  previousPaidAtJalali: string;
  newPaidAtJalali: string;
  previousNote?: string;
  newNote?: string;
}

export interface PayslipPaymentRecord {
  status: PayslipPaymentStatus;
  /** تاریخ پرداخت حقوق به تقویم شمسی (مستقل از تاریخ صدور فیش) */
  paidAtJalali: string;
  /** زمان واقعی ثبت پرداخت در سیستم (ISO) */
  recordedAt: string;
  recordedBy: string;
  /** مبلغ خالص قابل پرداخت در زمان ثبت پرداخت */
  paidAmount: number;
  note?: string;
  revisionHistory: PayslipPaymentRevisionEntry[];
}

export interface FinalizedPayslipRecord {
  payslipDeletedAt?: string;
  archivedAt?: string;
  id: string; // `${employeeId}-${year}-${month}`
  employeeId: string;
  workshopId: string;
  year: number;
  month: number;
  finalizedAt: string;
  snapshot: CalculatedPayrollResult;
  /** وضعیت و اطلاعات مستقل پرداخت حقوق این فیش (بدون تغییر در اسنپ‌شات مالی فیش) */
  payment?: PayslipPaymentRecord;
  isSeedData?: boolean;
}

export type SmsProviderId =
  | 'faraz_sms'
  | 'idehpardazan'
  | 'melipayamak'
  | 'ippanel'
  | 'modirpayamak'
  | 'tabannegar'
  | 'custom_rest'
  | 'other_provider';

export type SmsAdapterType =
  | 'ippanel_edge'
  | 'sms_ir_v1'
  | 'melipayamak_rest'
  | 'generic_rest_json';

export type SmsSendStatus = 'not_sent' | 'sending' | 'sent' | 'failed';

export type SmsDeliveryStatus =
  | 'not_sent'
  | 'sending'
  | 'accepted_by_provider'
  | 'sent_to_operator'
  | 'delivered'
  | 'delivery_failed'
  | 'failed'
  | 'delivery_unknown'
  | 'sent_to_provider'
  | 'pending_delivery';

export interface SmsProviderProfileConfig {
  providerId: SmsProviderId;
  customProviderTitle?: string;
  adapterType?: SmsAdapterType;
  apiBaseUrl: string;
  /** نام کاربری پنل (برای سرویس‌دهندگانی مانند ملی پیامک که احراز هویت نام کاربری + رمز دارند) */
  username?: string;
  senderNumber: string;
  /** نام هدر احراز هویت سفارشی برای سرویس‌های سازگار با REST (مانند Authorization یا X-API-KEY) */
  authHeaderName?: string;
  sendPath?: string;
  creditPath?: string;
  deliveryPath?: string;
  supportsDeliveryCheck?: boolean;
  lastTestAt?: string;
  lastTestSuccess?: boolean;
  lastTestMessage?: string;
  lastTestCredit?: string;
}

/**
 * تنظیمات غیرمحرمانه سامانه پیامکی (کلید API / رمز عبور هرگز در این ساختار یا فایل پشتیبان ذخیره نمی‌شود)
 */
export interface SmsSettingsConfig {
  enabled: boolean;
  providerId: SmsProviderId;
  apiBaseUrl: string;
  /** نام کاربری اختیاری پنل یا برچسب حساب (اطلاعات محرمانه در مخزن امن سمت سرور/سیستم‌عامل نگهداری می‌شود) */
  username?: string;
  senderNumber: string;
  templateText: string;
  autoPromptAfterPayment: boolean;
  customProviderTitle?: string;
  adapterType?: SmsAdapterType;
  authHeaderName?: string;
  sendPath?: string;
  creditPath?: string;
  deliveryPath?: string;
  supportsDeliveryCheck?: boolean;
  /** پروفایل مجزای تنظیمات غیرمحرمانه هر سرویس‌دهنده جهت جلوگیری از تداخل تنظیمات هنگام جابه‌جایی بین درگاه‌ها */
  providerConfigs?: Partial<Record<SmsProviderId, SmsProviderProfileConfig>>;
  lastTestAt?: string;
  lastTestSuccess?: boolean;
  lastTestMessage?: string;
  lastTestCredit?: string;
}

export interface SmsDispatchLog {
  id: string;
  payslipId?: string;
  employeeId?: string;
  employeeName: string;
  year?: number;
  month?: number;
  mobile: string;
  message: string;
  charCount: number;
  segmentCount: number;
  providerId: SmsProviderId;
  status: SmsDeliveryStatus;
  /** وضعیت مستقل ارسال به درگاه پیامکی */
  sendStatus?: SmsSendStatus;
  /** برچسب خوانای وضعیت تحویل به گیرنده */
  deliveryStatusLabel?: string;
  providerMessageId?: string;
  providerResultMessage?: string;
  errorMessage?: string;
  deliveryStatusText?: string;
  deliveryCheckedAt?: string;
  sentAt: string;
  isTest?: boolean;
  isResend?: boolean;
  attemptNumber?: number;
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
