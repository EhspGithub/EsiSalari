import { connectNativeStore, nativePlatform, SQLiteSession } from './payrollStorage';
import { resolveSeniorityBase } from './seniorityBase';
import { periodId } from './archive';
import {
  AnnualLaw,
  AttendanceDeletionAuditLog,
  AttendanceRecord,
  DemoCleanupOptions,
  DemoCleanupReport,
  Employee,
  EmployeeContractAssignment,
  EmployeeGroup,
  EmployeeLoan,
  EmployeeSalaryChangeHistoryEntry,
  EmployeeSalaryItemOverride,
  EmploymentContractTemplate,
  EndOfServiceSettlement,
  FinalizedPayslipRecord,
  FiscalYearRecord,
  SalaryItemConfig,
  SalarySettingsAuditLog,
  SmsDispatchLog,
  SmsProviderId,
  SmsProviderProfileConfig,
  SmsSettingsConfig,
  Workshop,
} from '../types/payroll';
import { formatToman, toPersianDigits } from './numberToPersianWords';
import {
  calculateContractPartTimeCoefficient,
  getDefaultWorkingDaysList,
  getShiftRotationLabel,
  splitPersianFullName,
  syncSalaryItemConfigsFromAnnualLaw,
} from './payrollEngine';
import { normalizeLegacyLoanRecord } from './loanEngine';
import { BUILD_APP_VERSION } from './appVersion';
import { createDefaultProviderProfile, getDefaultSmsSettings, SMS_PROVIDERS } from './smsService';

export interface PayrollDatabaseSnapshot {
  version: string;
  exportedAt: string;
  demoDataCleared?: boolean;
  fiscalYears: FiscalYearRecord[];
  workshops: Workshop[];
  contracts: EmploymentContractTemplate[];
  employees: Employee[];
  /** گروه‌های پرسنلی تعریف‌شده توسط کاربر در تب «ثبت گروه» منوی تنظیمات */
  employeeGroups?: EmployeeGroup[];
  annualLaws: Record<number, AnnualLaw>;
  salaryItemConfigs: SalaryItemConfig[];
  salaryItemConfigsByYear?: Record<number, SalaryItemConfig[]>;
  salaryItemOverrides: EmployeeSalaryItemOverride[];
  /** تاریخچه دائمی تغییرات عددی و درصدی اختصاصی هر پرسنل (از هر دو تب حقوق و مزایا و ساعت کار) */
  employeeSalaryChangeHistory?: EmployeeSalaryChangeHistoryEntry[];
  salarySettingsAuditLogs: SalarySettingsAuditLog[];
  attendanceDeletionAuditLogs?: AttendanceDeletionAuditLog[];
  attendanceRecords: AttendanceRecord[];
  loans: EmployeeLoan[];
  deletedLoans?: EmployeeLoan[];
  settlements: EndOfServiceSettlement[];
  finalizedPayslips: FinalizedPayslipRecord[];
  /** تنظیمات غیرمحرمانه سامانه پیامکی (کلید API هرگز در این شیء یا پشتیبان JSON ذخیره نمی‌شود) */
  smsSettings?: SmsSettingsConfig;
  /** تاریخچه ارسال و وضعیت تحویل پیامک‌های حقوق */
  smsHistory?: SmsDispatchLog[];
}

export const INITIAL_FISCAL_YEARS: FiscalYearRecord[] = [
  {
    year: 1403,
    title: 'سال مالی ۱۴۰۳',
    startDate: '1403/01/01',
    endDate: '1403/12/30',
    lawReferenceYear: 1403,
    isActive: true,
    isDefault: false,
    isClosed: false,
    createdAt: '1403/01/01',
  },
  {
    year: 1404,
    title: 'سال مالی ۱۴۰۴',
    startDate: '1404/01/01',
    endDate: '1404/12/29',
    lawReferenceYear: 1404,
    isActive: true,
    isDefault: false,
    isClosed: false,
    createdAt: '1404/01/01',
  },
  {
    year: 1405,
    title: 'سال مالی ۱۴۰۵',
    startDate: '1405/01/01',
    endDate: '1405/12/29',
    lawReferenceYear: 1405,
    isActive: true,
    isDefault: true,
    isClosed: false,
    createdAt: '1405/01/01',
  },
];

const DB_NAME = 'ParsianPayrollIndexedDB_v1';
const DB_VERSION = 1;
const STORE_NAME = 'app_state';
const SNAPSHOT_KEY = 'primary_snapshot';

/**
 * تولید متن استاندارد قرارداد کار مطابق ماده ۱۰ قانون کار جمهوری اسلامی ایران
 */
export function generateOfficialContractBodyText(params: {
  title: string;
  method: 'labor_law' | 'custom_employer';
  year: number;
  weeklyWorkHours: number;
  dailyWorkHours?: number;
  workingDaysList?: string[];
  shiftRotationType: EmploymentContractTemplate['shiftRotationType'];
  baseMonthly: number;
  housing: number;
  grocery: number;
  marriage: number;
  seniority: number;
  validFrom: string;
  validTo: string;
  itemRules?: EmploymentContractTemplate['itemRules'];
  specialConditions?: string;
}): string {
  const {
    title,
    method,
    year,
    weeklyWorkHours,
    dailyWorkHours,
    workingDaysList,
    shiftRotationType,
    baseMonthly,
    housing,
    grocery,
    marriage,
    seniority,
    validFrom,
    validTo,
    itemRules,
    specialConditions,
  } = params;

  const isPartTime = weeklyWorkHours < 44;
  const ptPercent = toPersianDigits(((weeklyWorkHours / 44) * 100).toFixed(2));
  const resolvedDaily =
    dailyWorkHours && dailyWorkHours > 0
      ? Number(dailyWorkHours.toFixed(2))
      : Number((weeklyWorkHours / (workingDaysList?.length || 6)).toFixed(2));
  const workingDaysText =
    workingDaysList && workingDaysList.length > 0
      ? workingDaysList.join('، ')
      : isPartTime
      ? 'مطابق برنامه شیفت ابلاغی کارفرما'
      : 'شنبه تا پنج‌شنبه';

  const workMode = !isPartTime
    ? 'تمام‌وقت (۴۴ ساعت کار هفتگی مطابق ماده ۵۱ قانون کار)'
    : `پاره‌وقت (${toPersianDigits(weeklyWorkHours)} ساعت کار هفتگی از مبنای ۴۴ ساعت قانونی؛ معادل ضریب پاره‌وقت ${ptPercent} درصد)`;

  const defaultProportional = ['حقوق پایه', 'پایه سنوات (در صورت احراز سابقه)', 'حق مسکن', 'کمک‌هزینه اقلام مصرفی خانوار (بن کارگری)', 'حق تأهل'];
  const defaultFullRate = ['حق اولاد (در صورت شمول قانونی، وفق مقررات آمره)'];

  let proportionalItemsText = defaultProportional.join('، ');
  let fullRateItemsText = defaultFullRate.join('، ');

  if (itemRules && itemRules.length > 0) {
    const fixedCodes = new Set(['base_salary', 'seniority_base', 'housing', 'grocery', 'marriage', 'children']);
    const propTitles = itemRules
      .filter((r) => r.isActive && fixedCodes.has(r.code) && r.applyPartTimeCoefficient)
      .map((r) => r.title);
    const fullTitles = itemRules
      .filter((r) => r.isActive && fixedCodes.has(r.code) && !r.applyPartTimeCoefficient)
      .map((r) => r.title);
    if (propTitles.length > 0) proportionalItemsText = propTitles.join('، ');
    if (fullTitles.length > 0) fullRateItemsText = fullTitles.join('، ');
  }

  const partTimeClauseText = isPartTime
    ? `تبصره ضریب پاره‌وقت و تناسب اقلام حقوق و مزایا:
- مبنای محاسبه ضریب پاره‌وقت در این قرارداد نسبت ساعات کار هفتگی به سقف قانونی ۴۴ ساعت در هفته (${toPersianDigits(weeklyWorkHours)} ÷ ۴۴ = ${ptPercent}٪) است.
- اقلام مشمول تعدیل بر اساس ضریب پاره‌وقت (تناسب ساعات کار): ${proportionalItemsText}.
- اقلام قابل پرداخت با ضریب ۱۰۰٪ (کامل و بدون تعدیل پاره‌وقت، بنا بر سیاست کارفرما و با رعایت حقوق قانونی کارگر): ${fullRateItemsText}.
- تبصره آمره: تعیین ضریب کامل (۱۰۰٪) برای برخی مزایا به‌نفع کارگر مجاز است، اما هیچ حق یا مزیت قانونی آمره و الزامی کارگر صرفاً با توافق طرفین یا تنظیمات نرم‌افزاری قابل اسقاط، حذف یا کاهش به کمتر از حداقل‌های قانونی نخواهد بود.`
    : `تبصره تمام‌وقت: با توجه به تمام‌وقت بودن قرارداد (۴۴ ساعت در هفته)، ضریب پاره‌وقت معادل ۱۰۰٪ بوده و کلیه اقلام قانونی و توافقی مطابق روزهای کارکرد مؤثر دوره پرداخت می‌گردد. هیچ حق یا مزیت قانونی آمره صرفاً با توافق طرفین یا تنظیمات نرم‌افزاری قابل حذف یا اسقاط نیست.`;

  const durationClauseText =
    validFrom.trim() && validTo.trim()
      ? `این قرارداد از تاریخ ${toPersianDigits(validFrom)} لغایت ${toPersianDigits(validTo)} معتبر است. تمدید، تجدید یا تغییر شرایط قرارداد منوط به توافق کتبی طرفین و ثبت در تاریخچه رسمی قراردادهای کارمند خواهد بود. در قراردادهای چندساله، اقلام و مقررات آمره قانون کار، بیمه و مالیات در هر ماه بر اساس بخشنامه‌های مصوب همان سال محاسبه می‌گردد.`
      : `تاریخ شروع و پایان همکاری به‌صورت اختصاصی برای هر پرسنل در زمان تخصیص قرارداد در پرونده پرسنلی ثبت می‌گردد. در قراردادهای چندساله، اقلام و مقررات آمره قانون کار، بیمه و مالیات در هر ماه به‌صورت خودکار مطابق بخشنامه‌های مصوب همان سال اعمال می‌شود.`;

  return `بسمه تعالی
قرارداد کار ${method === 'labor_law' ? 'مطابق قانون کار جمهوری اسلامی ایران' : 'اختصاصی کارفرما (با رعایت حداقل‌های قانون کار)'} — ${title}

ماده ۱ - موضوع و مبنای قانونی قرارداد:
موضوع این قرارداد انجام وظایف و امور محوله در کارگاه محل اشتغال وفق شرح شغل، ضوابط کارگاه و مقررات آمره قانون کار جمهوری اسلامی ایران (ماده ۱۰ قانون کار) است (پیش‌نمایش ارقام مبنا بر اساس سال ${toPersianDigits(year)} و محاسبه ماهانه وفق قوانین مصوب سال هر دوره).

ماده ۲ - مدت اعتبار قرارداد:
${durationClauseText}

ماده ۳ - ساعات کار، روزهای کاری، تعطیلات و مرخصی:
- الگوی اشتغال: ${workMode} (متوسط ${toPersianDigits(resolvedDaily)} ساعت کار در هر روز کاری).
- روزهای کاری هفته: ${workingDaysText} | وضعیت نوبت‌کاری و شیفت: ${getShiftRotationLabel(shiftRotationType)}.
- تعطیل هفتگی (ماده ۶۲ قانون کار و تبصره ۲ آن): روز جمعه روز تعطیل هفتگی با استفاده از مزد است. در قراردادهای پاره‌وقت نیز مزد تعطیل هفتگی جمعه معادل یک‌ششم مزد روزهای کاری هفته محاسبه و در حقوق پایه ماهانه منظور می‌گردد.
- مرخصی استحقاقی سالانه و تعطیلات رسمی: مطابق مواد ۶۳ و ۶۴ قانون کار و متناسب با مدت و ساعات اشتغال محاسبه و اعطا می‌شود.

ماده ۴ - حق‌السعی، حقوق و مزایای مبنای ماهانه (به تومان):
- حقوق پایه ماهانه مبنا (تمام‌وقت): ${formatToman(baseMonthly)} تومان
- کمک‌هزینه اقلام مصرفی خانوار (بن کارگری): ${formatToman(grocery)} تومان
- کمک‌هزینه مسکن ماهانه: ${formatToman(housing)} تومان
- حق تأهل (در صورت تأهل قانونی): ${formatToman(marriage)} تومان
- پایه سنوات ماهانه: ${method === 'labor_law' && year === 1405
  ? 'بر اساس سال‌های کامل سابقه در همین کارگاه و جدول پایه سنوات تجمیعی سال ۱۴۰۵'
  : formatToman(seniority) + ' تومان (در صورت احراز حداقل یک سال سابقه مطابق بخشنامه)'}
- فوق‌العاده اضافه‌کاری (ماده ۵۹ قانون کار): با توافق کارگر و رعایت سقف قانونی، معادل ۴۰٪ مازاد بر مزد هر ساعت کار عادی (مگر آنکه توافق قانونی مساعدتر یا نرخ مصوب معتبر دیگری ثبت شده باشد).
- فوق‌العاده جمعه‌کاری (ماده ۶۲)، شب‌کاری (ماده ۵۸) و نوبت‌کاری (ماده ۵۶): مطابق بخشنامه مصوب سال ${toPersianDigits(year)} و در صورت احراز شرایط قانونی.

${partTimeClauseText}

ماده ۵ - بیمه تأمین اجتماعی (ماده ۱۴۸ قانون کار):
کارفرما مکلف است وفق ماده ۱۴۸ قانون کار و قانون تأمین اجتماعی، نسبت به ارسال لیست ماهانه، کسر سهم کارگر و پرداخت حق بیمه کارمند نزد سازمان تأمین اجتماعی بر اساس وضعیت قانونی و میزان اشتغال اقدام نماید. تصریح می‌گردد صرف اشتغال به‌صورت پاره‌وقت به هیچ عنوان به‌معنای معافیت از بیمه تأمین اجتماعی نبوده و شمول بیمه مطابق ضوابط سازمان تأمین اجتماعی الزامی است.

ماده ۶ - مالیات بر درآمد حقوق:
مالیات حقوق و مزایای مشمول، هر ماه بر اساس قانون مالیات‌های مستقیم، نرخ‌های پلکانی و سقف معافیت‌های مصوب قانون بودجه سال ${toPersianDigits(year)} توسط کارفرما محاسبه، کسر و به سازمان امور مالیاتی پرداخت می‌گردد. صفر شدن مالیات صرفاً در موارد مجاز قانونی (از جمله قرار گرفتن درآمد مشمول زیر سقف معافیت قانونی یا برخورداری از معافیت مصرح قانونی) موضوعیت داشته و به‌معنای معافیت عمومی یا اختیار نامحدود کارفرما برای عدم اجرای تکلیف قانونی کسر و پرداخت مالیات نیست.

ماده ۷ - تعهدات طرفین:
- تعهدات کارفرما: پرداخت به‌موقع حقوق و مزایای قانونی، ارائه فیش حقوقی شفاف، رعایت مقررات حفاظت فنی و بهداشت کار، ارسال لیست بیمه و انجام تکالیف قانونی مالیاتی.
- تعهدات کارگر / کارمند: انجام دقیق و امانت‌دارانه وظایف محوله، رعایت ساعات حضور و انضباط کاری، حفظ اسرار حرفه‌ای و اموال کارگاه و رعایت دستورالعمل‌های ایمنی.

ماده ۸ - شرایط اختصاصی و حل اختلاف:
${specialConditions?.trim() || 'رعایت محرمانگی اطلاعات کارگاه، حفظ اموال شرکت و پیروی از مقررات ایمنی و بهداشت کار الزامی است.'}
در مواردی که در این قرارداد پیش‌بینی نشده باشد، مقررات آمره قانون کار جمهوری اسلامی ایران حاکم بوده و هیچ شرطی که مغایر با حداقل‌های قانونی باشد نافذ نخواهد بود.

امضاء و مهر کارفرما: ___________________          امضاء و اثر انگشت کارمند: ___________________`;
}

/**
 * تولید سند رسمی و کامل قرارداد کار از روی اسنپ‌شات تاریخی ثبت‌شده در تاریخچه قراردادهای کارمند
 * (حتی در صورت تغییر بعدی قرارداد یا اطلاعات کارمند، مقادیر تاریخی زمان انعقاد همان قرارداد چاپ می‌شود)
 */
export function generatePopulatedHistoricalContractDocument(params: {
  historyEntry: EmployeeContractAssignment;
  employee: Employee;
  workshop?: Workshop;
  contractTemplate?: EmploymentContractTemplate;
  law?: AnnualLaw;
}): {
  documentNumber: string;
  contractTitle: string;
  contractCode: string;
  methodLabel: string;
  contractTypeLabel: string;
  startDate: string;
  endDate: string;
  workshopName: string;
  employerName: string;
  workshopSocialSecurityCode: string;
  workshopNationalId: string;
  workshopAddress: string;
  workshopPhone: string;
  employeeFullName: string;
  fatherName: string;
  nationalCode: string;
  idNumber: string;
  birthDate: string;
  personnelCode: string;
  jobTitle: string;
  department: string;
  maritalLabel: string;
  childrenCount: number;
  weeklyWorkHours: number;
  dailyWorkHours: number;
  partTimePercentLabel: string;
  shiftLabel: string;
  baseMonthly: number;
  seniorityMonthly: number;
  housingAllowance: number;
  groceryAllowance: number;
  marriageAllowance: number;
  childAllowanceTotal: number;
  specialConditions: string;
  bodyText: string;
  autoGeneratedBodyText: string;
  isCustomized: boolean;
} {
  const { historyEntry, employee, workshop, contractTemplate, law } = params;

  const inferredYear =
    historyEntry.referenceYearSnapshot ||
    Number((historyEntry.startDate || '').slice(0, 4)) ||
    contractTemplate?.referenceYear ||
    law?.year ||
    1404;

  const fallbackLaw = INITIAL_LAWS[inferredYear] || law || INITIAL_LAWS[1404];
  const method = historyEntry.methodSnapshot || contractTemplate?.method || 'custom_employer';
  const methodLabel =
    method === 'labor_law' ? 'مطابق قانون کار جمهوری اسلامی ایران' : 'قرارداد اختصاصی کارفرما';

  const cType =
    historyEntry.contractTypeSnapshot ||
    contractTemplate?.contractType ||
    (historyEntry.weeklyWorkHoursSnapshot < 44 ? 'part_time' : 'full_time');
  const contractTypeLabel =
    cType === 'part_time'
      ? 'پاره‌وقت'
      : cType === 'hourly'
      ? 'ساعتی'
      : cType === 'daily'
      ? 'روزمزد'
      : 'تمام‌وقت';

  const weeklyHours = historyEntry.weeklyWorkHoursSnapshot || contractTemplate?.weeklyWorkHours || 44;
  const dailyHours =
    historyEntry.dailyWorkHoursSnapshot ||
    contractTemplate?.dailyWorkHours ||
    (weeklyHours >= 44 ? 7.33 : Number((weeklyHours / 6).toFixed(2)));
  const ptPercent = weeklyHours >= 44 ? '۱۰۰.۰۰٪' : `${toPersianDigits(((weeklyHours / 44) * 100).toFixed(2))}٪`;

  const baseMonthly =
    historyEntry.baseMonthlySnapshot != null && historyEntry.baseMonthlySnapshot > 0
      ? historyEntry.baseMonthlySnapshot
      : contractTemplate?.baseMonthlySalary != null && contractTemplate.baseMonthlySalary > 0
      ? contractTemplate.baseMonthlySalary
      : fallbackLaw.minMonthlyWage;

  const seniorityMonthly = historyEntry.seniorityMonthlySnapshot ?? resolveSeniorityBase(employee, fallbackLaw, {
    method,
    seniorityMonthlySalary: contractTemplate?.seniorityMonthlySalary ?? null,
  }).monthlyToman;

  const housingAllowance =
    historyEntry.housingSnapshot != null
      ? historyEntry.housingSnapshot
      : contractTemplate?.housingOverride != null
      ? contractTemplate.housingOverride
      : fallbackLaw.housingAllowance;

  const groceryAllowance =
    historyEntry.grocerySnapshot != null
      ? historyEntry.grocerySnapshot
      : contractTemplate?.groceryOverride != null
      ? contractTemplate.groceryOverride
      : fallbackLaw.groceryAllowance;

  const maritalStatus = historyEntry.maritalStatusSnapshot || employee.maritalStatus;
  const childrenCount =
    historyEntry.childrenCountSnapshot !== undefined
      ? historyEntry.childrenCountSnapshot
      : employee.childrenCount;

  const marriageAllowance =
    maritalStatus === 'married'
      ? historyEntry.marriageSnapshot != null
        ? historyEntry.marriageSnapshot
        : contractTemplate?.marriageOverride != null
        ? contractTemplate.marriageOverride
        : fallbackLaw.marriageAllowance
      : 0;

  const childAllowanceTotal = childrenCount * fallbackLaw.childAllowancePerChild;

  const specialConditions =
    historyEntry.specialConditionsSnapshot ||
    contractTemplate?.specialConditions ||
    'رعایت مقررات انضباطی کارگاه، حفظ اسرار کاری و اجرای دقیق وظایف محوله الزامی است.';

  const documentNumber = `${historyEntry.contractCode}-${historyEntry.personnelCodeSnapshot || employee.personnelCode}-${(historyEntry.startDate || '').replace(/\//g, '')}`;
  const workshopName = historyEntry.workshopName || workshop?.name || '—';
  const employerName = historyEntry.employerNameSnapshot || workshop?.employerName || '—';
  const workshopSocialSecurityCode =
    historyEntry.workshopSocialSecurityCodeSnapshot || workshop?.socialSecurityCode || '—';
  const workshopNationalId =
    historyEntry.workshopNationalIdSnapshot || workshop?.nationalId || '—';
  const workshopAddress = historyEntry.workshopAddressSnapshot || workshop?.address || '—';
  const workshopPhone = historyEntry.workshopPhoneSnapshot || workshop?.phone || '—';
  const employeeFullName = historyEntry.employeeFullNameSnapshot || employee.fullName;
  const fatherName = historyEntry.fatherNameSnapshot || employee.fatherName || '—';
  const nationalCode = historyEntry.nationalCodeSnapshot || employee.nationalCode || '—';
  const idNumber = historyEntry.idNumberSnapshot || employee.idNumber || '—';
  const birthDate = historyEntry.birthDateSnapshot || employee.birthDate || '—';
  const personnelCode = historyEntry.personnelCodeSnapshot || employee.personnelCode || '—';
  const jobTitle = historyEntry.jobTitleSnapshot || employee.jobTitle || '—';
  const department = historyEntry.departmentSnapshot || employee.department || '—';
  const maritalLabel = maritalStatus === 'married' ? 'متأهل' : 'مجرد';

  const coreClauses =
    historyEntry.contractBodyTextSnapshot ||
    generateOfficialContractBodyText({
      title: historyEntry.contractTitle,
      method,
      year: inferredYear,
      weeklyWorkHours: weeklyHours,
      shiftRotationType: historyEntry.shiftRotationSnapshot,
      baseMonthly,
      housing: housingAllowance,
      grocery: groceryAllowance,
      marriage: marriageAllowance,
      seniority: seniorityMonthly,
      validFrom: historyEntry.startDate,
      validTo: historyEntry.endDate || '—',
      specialConditions,
    });

  const autoGeneratedBodyText = `شماره سند قرارداد: ${toPersianDigits(documentNumber)}
عنوان قرارداد: ${historyEntry.contractTitle} (کد: ${historyEntry.contractCode})
نوع و روش قرارداد: ${contractTypeLabel} — ${methodLabel}
مدت قرارداد: از تاریخ ${toPersianDigits(historyEntry.startDate)} لغایت ${toPersianDigits(historyEntry.endDate || 'پایان سال مالی')}

مشخصات کارفرما / کارگاه:
- نام کارگاه / شرکت: ${workshopName}
- نام کارفرما / نماینده قانونی: ${employerName}
- کد کارگاهی تأمین اجتماعی: ${toPersianDigits(workshopSocialSecurityCode)} | شناسه ملی: ${toPersianDigits(workshopNationalId)}
- تلفن: ${toPersianDigits(workshopPhone)} | نشانی: ${workshopAddress}

مشخصات کارگر / کارمند (در زمان انعقاد این قرارداد):
- نام و نام خانوادگی: ${employeeFullName} | فرزند: ${fatherName}
- کد ملی: ${toPersianDigits(nationalCode)} | شماره شناسنامه: ${toPersianDigits(idNumber)} | تاریخ تولد: ${toPersianDigits(birthDate)}
- کد پرسنلی: ${toPersianDigits(personnelCode)} | سمت شغلی: ${jobTitle} | واحد سازمانی: ${department}
- وضعیت تأهل: ${maritalLabel} | تعداد فرزندان مشمول: ${toPersianDigits(childrenCount)} نفر

خلاصه شرایط کارکرد و مزایای مبنای این قرارداد:
- ساعات کار هفتگی: ${toPersianDigits(weeklyHours)} ساعت (روزانه ${toPersianDigits(dailyHours)} ساعت — ضریب پاره‌وقت: ${ptPercent})
- الگوی شیفت و نوبت‌کاری: ${getShiftRotationLabel(historyEntry.shiftRotationSnapshot)}
- حقوق پایه ماهانه مبنا: ${formatToman(baseMonthly)} تومان | پایه سنوات ماهانه: ${formatToman(seniorityMonthly)} تومان
- حق مسکن: ${formatToman(housingAllowance)} تومان | بن خواروبار: ${formatToman(groceryAllowance)} تومان
- حق تأهل: ${formatToman(marriageAllowance)} تومان | حق اولاد: ${formatToman(childAllowanceTotal)} تومان

────────────────────────────────────────────────────────────
${coreClauses}`;

  const isCustomized = Boolean(historyEntry.customFullContractText?.trim());
  const bodyText = isCustomized ? historyEntry.customFullContractText! : autoGeneratedBodyText;

  return {
    documentNumber,
    contractTitle: historyEntry.contractTitle,
    contractCode: historyEntry.contractCode,
    methodLabel,
    contractTypeLabel,
    startDate: historyEntry.startDate,
    endDate: historyEntry.endDate || 'پایان سال مالی',
    workshopName,
    employerName,
    workshopSocialSecurityCode,
    workshopNationalId,
    workshopAddress,
    workshopPhone,
    employeeFullName,
    fatherName,
    nationalCode,
    idNumber,
    birthDate,
    personnelCode,
    jobTitle,
    department,
    maritalLabel,
    childrenCount,
    weeklyWorkHours: weeklyHours,
    dailyWorkHours: dailyHours,
    partTimePercentLabel: ptPercent,
    shiftLabel: getShiftRotationLabel(historyEntry.shiftRotationSnapshot),
    baseMonthly,
    seniorityMonthly,
    housingAllowance,
    groceryAllowance,
    marriageAllowance,
    childAllowanceTotal,
    specialConditions,
    bodyText,
    autoGeneratedBodyText,
    isCustomized,
  };
}

export const INITIAL_WORKSHOPS: Workshop[] = [
  {
    id: 'ws-parsian-1',
    name: 'شرکت توسعه فناوری پارسیان',
    departmentSubtitle: 'مدیریت منابع انسانی و رفاه کارکنان',
    employerName: 'مهندس سید محمدرضا پارسیان',
    nationalId: '10104589231',
    socialSecurityCode: '0412890054',
    economicCode: '411398765432',
    phone: '021-88994400',
    address: 'تهران، خیابان ولیعصر، بالاتر از میدان ونک، برج فناوری پارسیان، طبقه ۸',
    description: 'کارگاه اصلی توسعه نرم‌افزار و زیرساخت‌های سازمانی مشمول قانون کار جمهوری اسلامی ایران',
    isActive: true,
    isSeedData: true,
  },
  {
    id: 'ws-parsian-3',
    name: 'داروخانه دکتر شبنم قلندر',
    departmentSubtitle: 'مدیریت امور پرسنلی و شیفت‌های داروخانه',
    employerName: 'دکتر شبنم قلندر',
    nationalId: '14009981240',
    socialSecurityCode: '0419823311',
    economicCode: '411512987654',
    phone: '021-44221100',
    address: 'تهران، بلوار فردوس شرق، نبش خیابان ولیعصر، پلاک ۱۱۸',
    description: 'داروخانه با الگوی شیفت‌های چرخشی صبح و عصر',
    isActive: true,
    isSeedData: true,
  },
];

export const INITIAL_LAWS: Record<number, AnnualLaw> = {
  1403: {
    year: 1403,
    minDailyWage: 238872,
    minMonthlyWage: 7166184,
    hourlyWage: 32573,
    housingAllowance: 900000,
    groceryAllowance: 1400000,
    marriageAllowance: 500000,
    childAllowancePerChild: 716618,
    dailySeveranceBase: 7000,
    monthlySeveranceBase: 210000,
    overtimeRatePercent: 40,
    nightShiftRatePercent: 35,
    fridayWorkRatePercent: 40,
    shiftWorkRatePercent: 15,
    missionDailyMin: 250000,
    taxExemptionMonthlyCeiling: 12000000,
    taxBrackets: [
      { upToMonthly: 16500000, ratePercent: 10 },
      { upToMonthly: 27000000, ratePercent: 15 },
      { upToMonthly: 40000000, ratePercent: 20 },
      { upToMonthly: null, ratePercent: 30 },
    ],
    workerInsuranceRate: 7,
    employerInsuranceRate: 20,
    unemploymentInsuranceRate: 3,
    maxInsuredDailyMultiplier: 7,
    standardDailyHours: 7.3333,
    sourceReference: 'مصوبه شورای عالی کار - وزارت تعاون، کار و رفاه اجتماعی',
    circularNumber: 'بخشنامه مزد ۱۴۰۳ / شماره ۲۳۵۹۸۱',
    effectiveDate: '۱۴۰۳/۰۱/۰۱',
    updatedAt: '۱۴۰۳/۰۱/۱۵',
  },
  1404: {
    year: 1404,
    minDailyWage: 346365,
    minMonthlyWage: 10390968,
    hourlyWage: 47231,
    housingAllowance: 9000000,
    groceryAllowance: 12000000,
    marriageAllowance: 500000,
    childAllowancePerChild: 3000000,
    dailySeveranceBase: 100000,
    monthlySeveranceBase: 3000000,
    overtimeRatePercent: 40,
    nightShiftRatePercent: 35,
    fridayWorkRatePercent: 40,
    shiftWorkRatePercent: 15,
    missionDailyMin: 350000,
    taxExemptionMonthlyCeiling: 30900000,
    taxBrackets: [
      { upToMonthly: 55000000, ratePercent: 10 },
      { upToMonthly: 75000000, ratePercent: 15 },
      { upToMonthly: 100000000, ratePercent: 20 },
      { upToMonthly: null, ratePercent: 30 },
    ],
    workerInsuranceRate: 7,
    employerInsuranceRate: 20,
    unemploymentInsuranceRate: 3,
    maxInsuredDailyMultiplier: 7,
    standardDailyHours: 7.3333,
    sourceReference: 'شورای عالی کار و آیین‌نامه رفاهی شرکت توسعه فناوری پارسیان',
    circularNumber: 'بخشنامه ۱۴۰۴ / شماره ۲۴۸۹۱۵',
    effectiveDate: '۱۴۰۴/۰۱/۰۱',
    updatedAt: '۱۴۰۴/۰۲/۲۰',
  },
  1405: {
    year: 1405,
    minDailyWage: 554185,
    minMonthlyWage: 16625550,
    hourlyWage: 75571,
    housingAllowance: 3000000,
    groceryAllowance: 2200000,
    marriageAllowance: 1000000,
    childAllowancePerChild: 1662555,
    dailySeveranceBase: 16667,
    monthlySeveranceBase: 500000,
    overtimeRatePercent: 40,
    nightShiftRatePercent: 35,
    fridayWorkRatePercent: 40,
    shiftWorkRatePercent: 10,
    missionDailyMin: 450000,
    taxExemptionMonthlyCeiling: 36000000,
    taxBrackets: [
      { upToMonthly: 65000000, ratePercent: 10 },
      { upToMonthly: 90000000, ratePercent: 15 },
      { upToMonthly: 120000000, ratePercent: 20 },
      { upToMonthly: null, ratePercent: 30 },
    ],
    workerInsuranceRate: 7,
    employerInsuranceRate: 20,
    unemploymentInsuranceRate: 3,
    maxInsuredDailyMultiplier: 7,
    standardDailyHours: 7.3333,
    sourceReference: 'بخشنامه سال مالی ۱۴۰۵ شورای عالی کار و سازمان امور مالیاتی',
    circularNumber: 'بخشنامه ۱۴۰۵ / شماره ۳۱۰۴۵۲',
    effectiveDate: '۱۴۰۵/۰۱/۰۱',
    updatedAt: '۱۴۰۵/۰۱/۱۰',
  },
};

/**
 * سیاست پیش‌فرض کارفرما برای کنترل مستقل ضریب پاره‌وقت و ضریب کارکرد ماهانه
 * (کاملاً قابل ویرایش در منوی حقوق و مزایا؛ به هیچ وجه ثابت و غیرقابل تغییر نیست)
 */
export const INITIAL_SALARY_ITEM_CONFIGS: SalaryItemConfig[] = [
  {
    id: 'cfg-1',
    code: 'base_salary',
    title: 'حقوق پایه',
    category: 'earning',
    calcType: 'monthly',
    defaultAmount: 30000000,
    unit: 'تومان / ماه',
    isInsurable: true,
    isTaxable: true,
    applyPartTimeCoefficient: true,
    applyMonthlyWorkCoefficient: true,
    applyWorkCoefficient: true,
    isActive: true,
    isEditable: true,
    isStatutory: true,
    mandatoryWorkCoefficientWarning: 'حقوق پایه طبق قانون کار مشمول ضریب پاره‌وقت و کارکرد ماهانه است.',
    legalReference: 'ماده ۳۵ و ۴۱ قانون کار',
  },
  {
    id: 'cfg-2',
    code: 'seniority_base',
    title: 'پایه سنوات',
    category: 'earning',
    calcType: 'monthly',
    defaultAmount: 3000000,
    unit: 'تومان / ماه',
    isInsurable: true,
    isTaxable: true,
    applyPartTimeCoefficient: false,
    applyMonthlyWorkCoefficient: true,
    applyWorkCoefficient: true,
    isActive: true,
    isEditable: true,
    isStatutory: true,
    legalReference: 'بخشنامه مزد سالانه شورای عالی کار (مستقل از سنوات ماده ۲۴)',
  },
  {
    id: 'cfg-3',
    code: 'housing',
    title: 'حق مسکن',
    category: 'earning',
    calcType: 'monthly',
    defaultAmount: 9000000,
    unit: 'تومان / ماه',
    isInsurable: true,
    isTaxable: true,
    applyPartTimeCoefficient: false,
    applyMonthlyWorkCoefficient: false,
    applyWorkCoefficient: false,
    isActive: true,
    isEditable: true,
    isStatutory: true,
    legalReference: 'مصوبه هیئت وزیران و شورای عالی کار',
  },
  {
    id: 'cfg-4',
    code: 'grocery',
    title: 'بن کارگری (خواروبار)',
    category: 'earning',
    calcType: 'monthly',
    defaultAmount: 12000000,
    unit: 'تومان / ماه',
    isInsurable: true,
    isTaxable: true,
    applyPartTimeCoefficient: false,
    applyMonthlyWorkCoefficient: false,
    applyWorkCoefficient: false,
    isActive: true,
    isEditable: true,
    isStatutory: true,
    legalReference: 'بند کمک‌هزینه اقلام مصرفی خانوار بخشنامه دستمزد',
  },
  {
    id: 'cfg-5',
    code: 'marriage',
    title: 'حق تأهل',
    category: 'earning',
    calcType: 'monthly',
    defaultAmount: 500000,
    unit: 'تومان / ماه',
    isInsurable: true,
    isTaxable: true,
    applyPartTimeCoefficient: false,
    applyMonthlyWorkCoefficient: false,
    applyWorkCoefficient: false,
    isActive: false,
    isEditable: true,
    isStatutory: true,
    legalReference: 'بخشنامه مزد سالانه شورای عالی کار',
  },
  {
    id: 'cfg-6',
    code: 'children',
    title: 'حق اولاد',
    category: 'earning',
    calcType: 'monthly',
    defaultAmount: 3000000,
    unit: 'تومان / فرزند',
    isInsurable: false,
    isTaxable: true,
    applyPartTimeCoefficient: false,
    applyMonthlyWorkCoefficient: false,
    applyWorkCoefficient: false,
    isActive: true,
    isEditable: true,
    isStatutory: true,
    legalReference: 'ماده ۸۶ قانون تأمین اجتماعی',
  },
  {
    id: 'cfg-7',
    code: 'overtime',
    title: 'اضافه‌کاری',
    category: 'earning',
    calcType: 'hourly',
    defaultAmount: 2500000,
    ratePercent: 40,
    unit: 'ساعت',
    isInsurable: true,
    isTaxable: true,
    applyPartTimeCoefficient: false,
    applyMonthlyWorkCoefficient: false,
    applyWorkCoefficient: false,
    isActive: true,
    isEditable: true,
    isStatutory: true,
    legalReference: 'ماده ۵۹ قانون کار (۴۰٪ فوق‌العاده مازاد بر مزد هر ساعت)',
  },
  {
    id: 'cfg-8',
    code: 'friday_work',
    title: 'فوق‌العاده جمعه‌کاری',
    category: 'earning',
    calcType: 'hourly',
    defaultAmount: 0,
    ratePercent: 40,
    unit: 'ساعت',
    isInsurable: true,
    isTaxable: true,
    applyPartTimeCoefficient: false,
    applyMonthlyWorkCoefficient: false,
    applyWorkCoefficient: false,
    isActive: true,
    isEditable: true,
    isStatutory: true,
    legalReference: 'ماده ۶۲ قانون کار (۴۰٪ فوق‌العاده کار در روز جمعه)',
  },
  {
    id: 'cfg-9',
    code: 'night_work',
    title: 'فوق‌العاده شب‌کاری',
    category: 'earning',
    calcType: 'hourly',
    defaultAmount: 0,
    ratePercent: 35,
    unit: 'ساعت',
    isInsurable: true,
    isTaxable: true,
    applyPartTimeCoefficient: false,
    applyMonthlyWorkCoefficient: false,
    applyWorkCoefficient: false,
    isActive: true,
    isEditable: true,
    isStatutory: true,
    legalReference: 'ماده ۵۸ قانون کار (۳۵٪ فوق‌العاده ساعت ۲۲ الی ۶ صبح)',
  },
  {
    id: 'cfg-10',
    code: 'shift_work',
    title: 'فوق‌العاده نوبت‌کاری',
    category: 'earning',
    calcType: 'percentage',
    defaultAmount: 0,
    ratePercent: 10,
    unit: 'درصد حقوق پایه',
    isInsurable: true,
    isTaxable: true,
    applyPartTimeCoefficient: false,
    applyMonthlyWorkCoefficient: false,
    applyWorkCoefficient: false,
    isActive: true,
    isEditable: true,
    isStatutory: true,
    legalReference: 'مواد ۵۵ و ۵۶ قانون کار (۱۰٪، ۱۵٪ یا ۲۲.۵٪)',
  },
  {
    id: 'cfg-11',
    code: 'mission',
    title: 'فوق‌العاده مأموریت',
    category: 'earning',
    calcType: 'daily',
    defaultAmount: 0,
    unit: 'روز',
    isInsurable: false,
    isTaxable: false,
    applyPartTimeCoefficient: false,
    applyMonthlyWorkCoefficient: false,
    applyWorkCoefficient: false,
    isActive: true,
    isEditable: true,
    isStatutory: true,
    legalReference: 'ماده ۴۶ قانون کار',
  },
  {
    id: 'cfg-12',
    code: 'bonus',
    title: 'پاداش',
    category: 'earning',
    calcType: 'agreed',
    defaultAmount: 0,
    unit: 'تومان',
    isInsurable: true,
    isTaxable: true,
    applyPartTimeCoefficient: false,
    applyMonthlyWorkCoefficient: false,
    applyWorkCoefficient: false,
    isActive: true,
    isEditable: true,
    isStatutory: false,
    legalReference: 'ماده ۴۷ قانون کار (پاداش افزایش تولید و عملکرد)',
  },
  {
    id: 'cfg-13',
    code: 'custom_benefit',
    title: 'سایر مزایای توافقی',
    category: 'earning',
    calcType: 'agreed',
    defaultAmount: 0,
    unit: 'تومان',
    isInsurable: true,
    isTaxable: true,
    applyPartTimeCoefficient: false,
    applyMonthlyWorkCoefficient: false,
    applyWorkCoefficient: false,
    isActive: true,
    isEditable: true,
    isStatutory: false,
    legalReference: 'توافق قرارداد کار',
  },
];

export const INITIAL_CONTRACTS: EmploymentContractTemplate[] = [
  {
    id: 'cnt-labor-law-1404',
    code: 'CNT-LAW-1404',
    title: 'قرارداد استاندارد مطابق قانون کار (تمام‌وقت ۴۴ ساعت - شیفت ثابت صبح)',
    method: 'labor_law',
    payBasis: 'monthly',
    contractType: 'full_time',
    referenceYear: 1404,
    validFrom: '1404/01/01',
    validTo: '1405/12/29',
    isActive: true,
    weeklyWorkHours: 44,
    dailyWorkHours: 7.3333,
    workingDaysPerWeek: 6,
    shiftPattern: 'fixed_morning',
    shiftRotationType: 'fixed',
    requiresVerifiedShiftRotation: true,
    baseMonthlySalary: null,
    seniorityMonthlySalary: null,
    housingOverride: null,
    groceryOverride: null,
    marriageOverride: null,
    specialConditions: 'کلیه حقوق، مزایا، مرخصی و سنوات دقیقاً مطابق مصوبه سالانه شورای عالی کار محاسبه می‌شود.',
    contractBodyText: generateOfficialContractBodyText({
      title: 'قرارداد استاندارد مطابق قانون کار (تمام‌وقت ۴۴ ساعت - شیفت ثابت صبح)',
      method: 'labor_law',
      year: 1404,
      weeklyWorkHours: 44,
      shiftRotationType: 'fixed',
      baseMonthly: INITIAL_LAWS[1404].minMonthlyWage,
      housing: INITIAL_LAWS[1404].housingAllowance,
      grocery: INITIAL_LAWS[1404].groceryAllowance,
      marriage: INITIAL_LAWS[1404].marriageAllowance,
      seniority: INITIAL_LAWS[1404].monthlySeveranceBase,
      validFrom: '1404/01/01',
      validTo: '1405/12/29',
    }),
    description: 'قرائت خودکار مقادیر پایه، بن، مسکن و سنوات از بخشنامه سال مالی جاری',
    createdAt: '1404/01/01',
    updatedAt: '1404/01/01',
    isSeedData: true,
  },
  {
    id: 'cnt-custom-tech-senior',
    code: 'CNT-TECH-30M',
    title: 'قرارداد اختصاصی کارشناسان فناوری اطلاعات (تمام‌وقت ۴۴ ساعت)',
    method: 'custom_employer',
    payBasis: 'monthly',
    contractType: 'full_time',
    referenceYear: 1404,
    validFrom: '1404/01/01',
    validTo: '1405/12/29',
    isActive: true,
    weeklyWorkHours: 44,
    dailyWorkHours: 7.3333,
    workingDaysPerWeek: 6,
    shiftPattern: 'fixed_morning',
    shiftRotationType: 'fixed',
    requiresVerifiedShiftRotation: true,
    baseMonthlySalary: 30000000,
    seniorityMonthlySalary: 3000000,
    housingOverride: 9000000,
    groceryOverride: 12000000,
    marriageOverride: 500000,
    specialConditions: 'پرداخت مزایای رفاهی و تخصصی طبق آیین‌نامه شرکت توسعه فناوری پارسیان.',
    contractBodyText: generateOfficialContractBodyText({
      title: 'قرارداد اختصاصی کارشناسان فناوری اطلاعات (تمام‌وقت ۴۴ ساعت)',
      method: 'custom_employer',
      year: 1404,
      weeklyWorkHours: 44,
      shiftRotationType: 'fixed',
      baseMonthly: 30000000,
      housing: 9000000,
      grocery: 12000000,
      marriage: 500000,
      seniority: 3000000,
      validFrom: '1404/01/01',
      validTo: '1405/12/29',
    }),
    description: 'قرارداد کارشناسی ارشد و توسعه نرم‌افزار با حقوق پایه ۳۰ میلیون تومان',
    createdAt: '1404/01/01',
    updatedAt: '1404/01/01',
    isSeedData: true,
  },
  {
    id: 'cnt-custom-manager',
    code: 'CNT-MGR-38M',
    title: 'قرارداد اختصاصی مدیران و سرپرستان (تمام‌وقت ۴۴ ساعت)',
    method: 'custom_employer',
    payBasis: 'monthly',
    contractType: 'full_time',
    referenceYear: 1404,
    validFrom: '1404/01/01',
    validTo: '1405/12/29',
    isActive: true,
    weeklyWorkHours: 44,
    dailyWorkHours: 7.3333,
    workingDaysPerWeek: 6,
    shiftPattern: 'fixed_morning',
    shiftRotationType: 'fixed',
    requiresVerifiedShiftRotation: true,
    baseMonthlySalary: 38000000,
    seniorityMonthlySalary: 4200000,
    housingOverride: 9000000,
    groceryOverride: 12000000,
    marriageOverride: 500000,
    specialConditions: 'مختص مدیران واحدهای مالی، اداری و سرپرستان ارشد.',
    contractBodyText: generateOfficialContractBodyText({
      title: 'قرارداد اختصاصی مدیران و سرپرستان (تمام‌وقت ۴۴ ساعت)',
      method: 'custom_employer',
      year: 1404,
      weeklyWorkHours: 44,
      shiftRotationType: 'fixed',
      baseMonthly: 38000000,
      housing: 9000000,
      grocery: 12000000,
      marriage: 500000,
      seniority: 4200000,
      validFrom: '1404/01/01',
      validTo: '1405/12/29',
    }),
    description: 'قرارداد مدیریتی با حقوق پایه ۳۸ میلیون تومان',
    createdAt: '1404/01/01',
    updatedAt: '1404/01/01',
    isSeedData: true,
  },
  {
    id: 'cnt-custom-shift-prod',
    code: 'CNT-SHIFT-15',
    title: 'قرارداد نوبت‌کاری عملیات و پشتیبانی (گردش ۳ شیفت ۱۵٪)',
    method: 'custom_employer',
    payBasis: 'monthly',
    contractType: 'full_time',
    referenceYear: 1404,
    validFrom: '1404/01/01',
    validTo: '1405/12/29',
    isActive: true,
    weeklyWorkHours: 44,
    dailyWorkHours: 7.3333,
    workingDaysPerWeek: 6,
    shiftPattern: 'rotating_three_shifts',
    shiftRotationType: 'three_shifts',
    requiresVerifiedShiftRotation: true,
    baseMonthlySalary: 28000000,
    seniorityMonthlySalary: 4500000,
    housingOverride: 9000000,
    groceryOverride: 12000000,
    marriageOverride: 500000,
    specialConditions: 'شامل ۱۵٪ فوق‌العاده نوبت‌کاری گردش صبح، عصر و شب طبق ماده ۵۶ قانون کار (منوط به گردش واقعی شیفت).',
    contractBodyText: generateOfficialContractBodyText({
      title: 'قرارداد نوبت‌کاری عملیات و پشتیبانی (گردش ۳ شیفت ۱۵٪)',
      method: 'custom_employer',
      year: 1404,
      weeklyWorkHours: 44,
      shiftRotationType: 'three_shifts',
      baseMonthly: 28000000,
      housing: 9000000,
      grocery: 12000000,
      marriage: 500000,
      seniority: 4500000,
      validFrom: '1404/01/01',
      validTo: '1405/12/29',
    }),
    description: 'مختص شیفت‌های عملیات و پشتیبانی ۲۴ ساعته با گردش سه شیفت',
    createdAt: '1404/01/01',
    updatedAt: '1404/01/01',
    isSeedData: true,
  },
  {
    id: 'cnt-parttime-36-shift10',
    code: 'CNT-PT36-SH10',
    title: 'قرارداد ماهانه پاره‌وقت ۳۶ ساعت هفتگی — گردش صبح و عصر (۱۰٪)',
    method: 'custom_employer',
    payBasis: 'monthly',
    contractType: 'part_time',
    referenceYear: 1405,
    validFrom: '1405/08/09',
    validTo: '1406/08/09',
    isActive: true,
    weeklyWorkHours: 36,
    dailyWorkHours: 6,
    workingDaysPerWeek: 6,
    shiftPattern: 'rotating_morning_evening',
    shiftRotationType: 'morning_evening',
    requiresVerifiedShiftRotation: true,
    baseMonthlySalary: 16625550,
    seniorityMonthlySalary: 0,
    housingOverride: 3000000,
    groceryOverride: 2200000,
    marriageOverride: 0,
    specialConditions:
      'ساعات کار روزانه ۶ ساعت (۳۶ ساعت در هفته، ضریب پاره‌وقت ۸۱.۸۲٪)، گردش یک‌روزدرمیان شیفت صبح (۹ تا ۱۵) و عصر (۱۵ تا ۲۱) مشمول ۱۰٪ فوق‌العاده نوبت‌کاری ماده ۵۶، و سیاست ارفاقی کارفرما برای بن و مسکن.',
    contractBodyText: generateOfficialContractBodyText({
      title: 'قرارداد ماهانه پاره‌وقت ۳۶ ساعت هفتگی — گردش صبح و عصر (۱۰٪)',
      method: 'custom_employer',
      year: 1405,
      weeklyWorkHours: 36,
      shiftRotationType: 'morning_evening',
      baseMonthly: 16625550,
      housing: 3000000,
      grocery: 2200000,
      marriage: 0,
      seniority: 0,
      validFrom: '1405/08/09',
      validTo: '1406/08/09',
      specialConditions:
        'شیفت صبح ۹ تا ۱۵ و شیفت عصر ۱۵ تا ۲۱ به‌صورت یک‌روزدرمیان، تعطیلی هفتگی جمعه، اعمال ضریب پاره‌وقت صرفاً بر حقوق پایه و پرداخت ارفاقی بن، مسکن و نوبت‌کاری صرفاً با ضریب کارکرد ماهانه.',
    }),
    description: 'قرارداد پاره‌وقت ۳۶ ساعت هفتگی با گردش صبح و عصر (منطبق با سناریوی آموزشی ادریس رحمتی)',
    createdAt: '1405/08/09',
    updatedAt: '1405/08/09',
    isSeedData: true,
  },
  {
    id: 'cnt-parttime-30-morning',
    code: 'CNT-PT30-MRN',
    title: 'قرارداد ماهانه پاره‌وقت ۳۰ ساعت هفتگی — شیفت ثابت صبح',
    method: 'labor_law',
    payBasis: 'monthly',
    contractType: 'part_time',
    referenceYear: 1405,
    validFrom: '1405/01/01',
    validTo: '1405/12/29',
    isActive: true,
    weeklyWorkHours: 30,
    dailyWorkHours: 5,
    workingDaysPerWeek: 6,
    shiftPattern: 'fixed_morning',
    shiftRotationType: 'fixed',
    requiresVerifiedShiftRotation: true,
    baseMonthlySalary: null,
    seniorityMonthlySalary: null,
    housingOverride: null,
    groceryOverride: null,
    marriageOverride: null,
    specialConditions: 'شیفت ثابت صبح (۵ ساعت روزانه در ۶ روز کاری هفته، بدون گردش نوبت‌کاری).',
    contractBodyText: generateOfficialContractBodyText({
      title: 'قرارداد ماهانه پاره‌وقت ۳۰ ساعت هفتگی — شیفت ثابت صبح',
      method: 'labor_law',
      year: 1405,
      weeklyWorkHours: 30,
      shiftRotationType: 'fixed',
      baseMonthly: INITIAL_LAWS[1405].minMonthlyWage,
      housing: INITIAL_LAWS[1405].housingAllowance,
      grocery: INITIAL_LAWS[1405].groceryAllowance,
      marriage: INITIAL_LAWS[1405].marriageAllowance,
      seniority: INITIAL_LAWS[1405].monthlySeveranceBase,
      validFrom: '1405/01/01',
      validTo: '1405/12/29',
    }),
    description: 'الگوی آماده پاره‌وقت ۳۰ ساعت هفتگی با شیفت ثابت صبح',
    createdAt: '1405/01/01',
    updatedAt: '1405/01/01',
    isSeedData: true,
  },
  {
    id: 'cnt-parttime-24-shift10',
    code: 'CNT-PT24-SH10',
    title: 'قرارداد ماهانه پاره‌وقت ۲۴ ساعت هفتگی — گردش صبح و عصر',
    method: 'labor_law',
    payBasis: 'monthly',
    contractType: 'part_time',
    referenceYear: 1405,
    validFrom: '1405/01/01',
    validTo: '1405/12/29',
    isActive: true,
    weeklyWorkHours: 24,
    dailyWorkHours: 4,
    workingDaysPerWeek: 6,
    shiftPattern: 'rotating_morning_evening',
    shiftRotationType: 'morning_evening',
    requiresVerifiedShiftRotation: true,
    baseMonthlySalary: null,
    seniorityMonthlySalary: null,
    housingOverride: null,
    groceryOverride: null,
    marriageOverride: null,
    specialConditions: 'پاره‌وقت ۲۴ ساعت هفتگی (۴ ساعت روزانه) با گردش صبح و عصر منوط به احراز گردش واقعی.',
    contractBodyText: generateOfficialContractBodyText({
      title: 'قرارداد ماهانه پاره‌وقت ۲۴ ساعت هفتگی — گردش صبح و عصر',
      method: 'labor_law',
      year: 1405,
      weeklyWorkHours: 24,
      shiftRotationType: 'morning_evening',
      baseMonthly: INITIAL_LAWS[1405].minMonthlyWage,
      housing: INITIAL_LAWS[1405].housingAllowance,
      grocery: INITIAL_LAWS[1405].groceryAllowance,
      marriage: INITIAL_LAWS[1405].marriageAllowance,
      seniority: INITIAL_LAWS[1405].monthlySeveranceBase,
      validFrom: '1405/01/01',
      validTo: '1405/12/29',
    }),
    description: 'الگوی آماده پاره‌وقت ۲۴ ساعت هفتگی با گردش صبح و عصر',
    createdAt: '1405/01/01',
    updatedAt: '1405/01/01',
    isSeedData: true,
  },
  {
    id: 'cnt-parttime-36-evening',
    code: 'CNT-PT36-EVN',
    title: 'قرارداد ماهانه پاره‌وقت ۳۶ ساعت هفتگی — شیفت ثابت عصر',
    method: 'labor_law',
    payBasis: 'monthly',
    contractType: 'part_time',
    referenceYear: 1405,
    validFrom: '1405/01/01',
    validTo: '1405/12/29',
    isActive: true,
    weeklyWorkHours: 36,
    dailyWorkHours: 6,
    workingDaysPerWeek: 6,
    shiftPattern: 'fixed_evening',
    shiftRotationType: 'fixed',
    requiresVerifiedShiftRotation: true,
    baseMonthlySalary: null,
    seniorityMonthlySalary: null,
    housingOverride: null,
    groceryOverride: null,
    marriageOverride: null,
    specialConditions: 'شیفت ثابت عصر (۶ ساعت روزانه در ۶ روز کاری هفته — فاقد گردش نوبت‌کاری).',
    contractBodyText: generateOfficialContractBodyText({
      title: 'قرارداد ماهانه پاره‌وقت ۳۶ ساعت هفتگی — شیفت ثابت عصر',
      method: 'labor_law',
      year: 1405,
      weeklyWorkHours: 36,
      shiftRotationType: 'fixed',
      baseMonthly: INITIAL_LAWS[1405].minMonthlyWage,
      housing: INITIAL_LAWS[1405].housingAllowance,
      grocery: INITIAL_LAWS[1405].groceryAllowance,
      marriage: INITIAL_LAWS[1405].marriageAllowance,
      seniority: INITIAL_LAWS[1405].monthlySeveranceBase,
      validFrom: '1405/01/01',
      validTo: '1405/12/29',
    }),
    description: 'الگوی آماده پاره‌وقت ۳۶ ساعت هفتگی با شیفت ثابت عصر (بدون فوق‌العاده نوبت‌کاری)',
    createdAt: '1405/01/01',
    updatedAt: '1405/01/01',
    isSeedData: true,
  },
  {
    id: 'cnt-hourly-specialist',
    code: 'CNT-HRL-1405',
    title: 'قرارداد ساعتی تخصصی (محاسبه بر مبنای نرخ هر ساعت حضور)',
    method: 'custom_employer',
    payBasis: 'hourly',
    contractType: 'hourly',
    referenceYear: 1405,
    validFrom: '1405/01/01',
    validTo: '1405/12/29',
    isActive: true,
    weeklyWorkHours: 24,
    dailyWorkHours: 4,
    workingDaysPerWeek: 6,
    shiftPattern: 'fixed_morning',
    shiftRotationType: 'fixed',
    requiresVerifiedShiftRotation: true,
    hourlyRate: 185000,
    baseMonthlySalary: INITIAL_LAWS[1405].minMonthlyWage,
    seniorityMonthlySalary: 0,
    housingOverride: 0,
    groceryOverride: 0,
    marriageOverride: 0,
    specialConditions: 'پرداخت بر مبنای ساعات حضور واقعی و تأییدشده ضربدر نرخ ساعتی قرارداد.',
    contractBodyText: generateOfficialContractBodyText({
      title: 'قرارداد ساعتی تخصصی (محاسبه بر مبنای نرخ هر ساعت حضور)',
      method: 'custom_employer',
      year: 1405,
      weeklyWorkHours: 24,
      shiftRotationType: 'fixed',
      baseMonthly: INITIAL_LAWS[1405].minMonthlyWage,
      housing: 0,
      grocery: 0,
      marriage: 0,
      seniority: 0,
      validFrom: '1405/01/01',
      validTo: '1405/12/29',
    }),
    description: 'الگوی قرارداد ساعتی با نرخ ساعتی ۱۸۵,۰۰۰ تومان',
    createdAt: '1405/01/01',
    updatedAt: '1405/01/01',
    isSeedData: true,
  },
];

export const INITIAL_EMPLOYEES: Employee[] = [
  {
    id: 'emp-1023',
    workshopId: 'ws-parsian-1',
    currentContractId: 'cnt-custom-tech-senior',
    contractStartDate: '1404/01/01',
    contractEndDate: '1404/12/29',
    contractHistory: [
      {
        id: 'hist-1023-1',
        contractId: 'cnt-labor-law-1404',
        contractTitle: 'قرارداد کارشناسی سال ۱۴۰۳ (تمدیدشده)',
        contractCode: 'CNT-TECH-1403',
        workshopId: 'ws-parsian-1',
        workshopName: 'شرکت توسعه فناوری پارسیان',
        startDate: '1403/01/01',
        endDate: '1403/12/29',
        status: 'expired',
        baseMonthlySnapshot: 22000000,
        weeklyWorkHoursSnapshot: 44,
        shiftRotationSnapshot: 'fixed',
        note: 'قرارداد یک‌ساله سال ۱۴۰۳',
        assignedAt: '1403/01/01',
      },
      {
        id: 'hist-1023-2',
        contractId: 'cnt-custom-tech-senior',
        contractTitle: 'قرارداد اختصاصی کارشناسان فناوری اطلاعات (تمام‌وقت)',
        contractCode: 'CNT-TECH-30M',
        workshopId: 'ws-parsian-1',
        workshopName: 'شرکت توسعه فناوری پارسیان',
        startDate: '1404/01/01',
        endDate: '1404/12/29',
        status: 'active',
        baseMonthlySnapshot: 30000000,
        weeklyWorkHoursSnapshot: 44,
        shiftRotationSnapshot: 'fixed',
        note: 'تمدید سال ۱۴۰۴ با ارتقای رتبه کارشناسی',
        assignedAt: '1404/01/01',
      },
    ],
    personnelCode: '0123',
    fullName: 'علی محمدی',
    fatherName: 'حسین',
    nationalCode: '00123456789',
    idNumber: '1245',
    birthDate: '1371/04/15',
    maritalStatus: 'married',
    childrenCount: 1,
    mobile: '09123456789',
    address: 'تهران، سعادت‌آباد، بلوار دریا، پلاک ۴۲',
    educationDegree: 'کارشناسی ارشد',
    studyField: 'مهندسی نرم‌افزار',
    jobTitle: 'کارشناس نرم‌افزار',
    department: 'فناوری اطلاعات',
    hireDate: '1401/01/01',
    startDate: '1401/01/01',
    employmentType: 'contractual',
    contractType: 'full_time',
    insuranceNumber: '1234567890',
    bankCard: '6104-3378-9012-3456',
    bankAccount: '0102345678009',
    shebaNumber: 'IR450120000000102345678009',
    taxExemptionStatus: 'normal',
    insuranceStatus: 'insured',
    agreedBaseMonthly: 30000000,
    agreedSeniorityMonthly: 3000000,
    previousYearsExperience: 3,
    lastSeveranceBaseDate: '1404/01/01',
    hasPayrollHistory: true,
    isActive: true,
    description: 'کارشناس ارشد توسعه نرم‌افزار',
    isSeedData: true,
  },
  {
    id: 'emp-1024',
    workshopId: 'ws-parsian-1',
    currentContractId: 'cnt-custom-manager',
    contractStartDate: '1404/01/01',
    contractEndDate: '1404/12/29',
    contractHistory: [
      {
        id: 'hist-1024-1',
        contractId: 'cnt-custom-manager',
        contractTitle: 'قرارداد اختصاصی مدیران و سرپرستان (تمام‌وقت)',
        contractCode: 'CNT-MGR-38M',
        workshopId: 'ws-parsian-1',
        workshopName: 'شرکت توسعه فناوری پارسیان',
        startDate: '1404/01/01',
        endDate: '1404/12/29',
        status: 'active',
        baseMonthlySnapshot: 38000000,
        weeklyWorkHoursSnapshot: 44,
        shiftRotationSnapshot: 'fixed',
        assignedAt: '1404/01/01',
      },
    ],
    personnelCode: '0124',
    fullName: 'سارا رضایی',
    fatherName: 'مهدی',
    nationalCode: '0079812345',
    idNumber: '8812',
    birthDate: '1374/09/22',
    maritalStatus: 'married',
    childrenCount: 2,
    mobile: '09121112233',
    address: 'تهران، شهرک غرب، خیابان ایران‌زمین',
    educationDegree: 'کارشناسی ارشد',
    studyField: 'مدیریت مالی',
    jobTitle: 'مدیر امور مالی و حقوق',
    department: 'مالی و حسابداری',
    hireDate: '1399/06/01',
    startDate: '1399/06/01',
    employmentType: 'official',
    contractType: 'full_time',
    insuranceNumber: '0098712345',
    bankCard: '6219-8610-4455-6677',
    bankAccount: '0209876543001',
    shebaNumber: 'IR820560000000209876543001',
    taxExemptionStatus: 'normal',
    insuranceStatus: 'insured',
    agreedBaseMonthly: 38000000,
    agreedSeniorityMonthly: 4200000,
    previousYearsExperience: 5,
    lastSeveranceBaseDate: '1404/01/01',
    hasPayrollHistory: true,
    isActive: true,
    description: 'مدیر مالی و سرپرست حسابداری حقوق و دستمزد',
    isSeedData: true,
  },
  {
    id: 'emp-1025',
    workshopId: 'ws-parsian-1',
    currentContractId: 'cnt-custom-tech-senior',
    contractStartDate: '1404/01/01',
    contractEndDate: '1404/12/29',
    contractHistory: [
      {
        id: 'hist-1025-1',
        contractId: 'cnt-custom-tech-senior',
        contractTitle: 'قرارداد اختصاصی کارشناسان فناوری اطلاعات (تمام‌وقت)',
        contractCode: 'CNT-TECH-30M',
        workshopId: 'ws-parsian-1',
        workshopName: 'شرکت توسعه فناوری پارسیان',
        startDate: '1404/01/01',
        endDate: '1404/12/29',
        status: 'active',
        baseMonthlySnapshot: 30000000,
        weeklyWorkHoursSnapshot: 44,
        shiftRotationSnapshot: 'fixed',
        assignedAt: '1404/01/01',
      },
    ],
    personnelCode: '0125',
    fullName: 'امیرحسین کریمی',
    fatherName: 'رضا',
    nationalCode: '0065432198',
    idNumber: '4510',
    birthDate: '1376/11/03',
    maritalStatus: 'single',
    childrenCount: 0,
    mobile: '09354445566',
    address: 'تهران، یوسف‌آباد، خیابان ۲۳',
    educationDegree: 'کارشناسی',
    studyField: 'مهندسی شبکه',
    jobTitle: 'کارشناس زیرساخت و امنیت',
    department: 'فناوری اطلاعات',
    hireDate: '1402/03/01',
    startDate: '1402/03/01',
    employmentType: 'contractual',
    contractType: 'full_time',
    insuranceNumber: '0045123698',
    bankCard: '5892-1011-2233-4455',
    bankAccount: '0301122334455',
    shebaNumber: 'IR190150000000301122334455',
    taxExemptionStatus: 'normal',
    insuranceStatus: 'insured',
    agreedBaseMonthly: 30000000,
    agreedSeniorityMonthly: 3000000,
    previousYearsExperience: 2,
    lastSeveranceBaseDate: '1404/01/01',
    hasPayrollHistory: true,
    isActive: true,
    description: 'مسئول سرورها و شبکه داخلی شرکت',
    isSeedData: true,
  },
  {
    id: 'emp-1026',
    workshopId: 'ws-parsian-1',
    currentContractId: 'cnt-labor-law-1404',
    contractStartDate: '1404/01/01',
    contractEndDate: '1404/12/29',
    contractHistory: [
      {
        id: 'hist-1026-1',
        contractId: 'cnt-labor-law-1404',
        contractTitle: 'قرارداد استاندارد مطابق قانون کار (تمام‌وقت ۴۴ ساعت)',
        contractCode: 'CNT-LAW-1404',
        workshopId: 'ws-parsian-1',
        workshopName: 'شرکت توسعه فناوری پارسیان',
        startDate: '1404/01/01',
        endDate: '1404/12/29',
        status: 'active',
        baseMonthlySnapshot: null,
        weeklyWorkHoursSnapshot: 44,
        shiftRotationSnapshot: 'fixed',
        assignedAt: '1404/01/01',
      },
    ],
    personnelCode: '0126',
    fullName: 'مریم شریفی',
    fatherName: 'احمد',
    nationalCode: '0081239876',
    idNumber: '1920',
    birthDate: '1375/02/18',
    maritalStatus: 'married',
    childrenCount: 1,
    mobile: '09128887766',
    address: 'تهران، پونک، اشرفی اصفهانی',
    educationDegree: 'کارشناسی',
    studyField: 'روانشناسی صنعتی',
    jobTitle: 'کارشناس منابع انسانی',
    department: 'منابع انسانی',
    hireDate: '1401/07/01',
    startDate: '1401/07/01',
    employmentType: 'contractual',
    contractType: 'full_time',
    insuranceNumber: '0076543219',
    bankCard: '6037-9918-7766-5544',
    bankAccount: '0405566778899',
    shebaNumber: 'IR640170000000405566778899',
    taxExemptionStatus: 'normal',
    insuranceStatus: 'insured',
    previousYearsExperience: 3,
    lastSeveranceBaseDate: '1404/01/01',
    hasPayrollHistory: true,
    isActive: true,
    description: 'کارشناس جذب و امور قراردادها',
    isSeedData: true,
  },
  {
    id: 'emp-1027',
    workshopId: 'ws-parsian-1',
    currentContractId: 'cnt-custom-shift-prod',
    contractStartDate: '1404/01/01',
    contractEndDate: '1404/12/29',
    contractHistory: [
      {
        id: 'hist-1027-1',
        contractId: 'cnt-custom-shift-prod',
        contractTitle: 'قرارداد نوبت‌کاری عملیات و پشتیبانی (گردش ۳ شیفت ۱۵٪)',
        contractCode: 'CNT-SHIFT-15',
        workshopId: 'ws-parsian-1',
        workshopName: 'شرکت توسعه فناوری پارسیان',
        startDate: '1404/01/01',
        endDate: '1404/12/29',
        status: 'active',
        baseMonthlySnapshot: 28000000,
        weeklyWorkHoursSnapshot: 44,
        shiftRotationSnapshot: 'three_shifts',
        assignedAt: '1404/01/01',
      },
    ],
    personnelCode: '0127',
    fullName: 'بهرام صادقی',
    fatherName: 'کریم',
    nationalCode: '0321456987',
    idNumber: '512',
    birthDate: '1368/07/10',
    maritalStatus: 'married',
    childrenCount: 3,
    mobile: '09126655443',
    address: 'تهران، سعادت‌آباد، میدان کاج',
    educationDegree: 'کارشناسی',
    studyField: 'مهندسی صنایع',
    jobTitle: 'سرپرست شیفت عملیات',
    department: 'عملیات و پشتیبانی',
    hireDate: '1398/01/15',
    startDate: '1398/01/15',
    employmentType: 'official',
    contractType: 'full_time',
    insuranceNumber: '0269874512',
    bankCard: '6274-1211-9988-7766',
    bankAccount: '0509988776655',
    shebaNumber: 'IR330550000000509988776655',
    taxExemptionStatus: 'normal',
    insuranceStatus: 'insured',
    previousYearsExperience: 6,
    lastSeveranceBaseDate: '1404/01/01',
    hasPayrollHistory: true,
    isActive: true,
    description: 'سرپرست شیفت و کنترل عملیات ۲۴ ساعته',
    isSeedData: true,
  },
  {
    id: 'emp-1029',
    workshopId: 'ws-parsian-3',
    currentContractId: 'cnt-parttime-36-shift10',
    contractStartDate: '1405/08/09',
    contractEndDate: '1406/08/09',
    contractHistory: [
      {
        id: 'hist-1029-1',
        contractId: 'cnt-parttime-36-shift10',
        contractTitle: 'قرارداد پاره‌وقت ۳۶ ساعت هفتگی + نوبت‌کاری صبح و عصر (۱۰٪)',
        contractCode: 'CNT-PT36-SH10',
        workshopId: 'ws-parsian-3',
        workshopName: 'داروخانه دکتر شبنم قلندر',
        startDate: '1405/08/09',
        endDate: '1406/08/09',
        status: 'active',
        baseMonthlySnapshot: 16625550,
        weeklyWorkHoursSnapshot: 36,
        shiftRotationSnapshot: 'morning_evening',
        note: 'شروع اشتغال از روز نهم آبان با گردش یک‌روزدرمیان صبح و عصر',
        assignedAt: '1405/08/09',
      },
    ],
    personnelCode: '0129',
    fullName: 'ادریس رحمتی',
    fatherName: 'جلال',
    nationalCode: '0091122334',
    idNumber: '2209',
    birthDate: '1377/03/19',
    maritalStatus: 'single',
    childrenCount: 0,
    mobile: '09127778899',
    address: 'تهران، صادقیه، بلوار فردوس',
    educationDegree: 'کارشناسی',
    studyField: 'علوم آزمایشگاهی',
    jobTitle: 'کارشناس شیفت و پذیرش داروخانه',
    department: 'خدمات دارویی',
    hireDate: '1405/08/09',
    startDate: '1405/08/09',
    employmentType: 'contractual',
    contractType: 'part_time',
    insuranceNumber: '0099112233',
    bankCard: '6037-9971-1122-3344',
    bankAccount: '0701122334455',
    shebaNumber: 'IR210170000000701122334455',
    taxExemptionStatus: 'normal',
    insuranceStatus: 'insured',
    previousYearsExperience: 0,
    lastSeveranceBaseDate: '1405/08/09',
    hasPayrollHistory: true,
    isActive: true,
    description: 'کارمند پاره‌وقت ۳۶ ساعت هفتگی (گردش یک‌روزدرمیان صبح ۹-۱۵ و عصر ۱۵-۲۱)',
    isSeedData: true,
  },
  {
    id: 'emp-1028',
    workshopId: 'ws-parsian-3',
    currentContractId: 'cnt-labor-law-1404',
    contractStartDate: '1404/01/01',
    contractEndDate: '1404/06/31',
    contractHistory: [
      {
        id: 'hist-1028-1',
        contractId: 'cnt-labor-law-1404',
        contractTitle: 'قرارداد استاندارد مطابق قانون کار (تمام‌وقت ۴۴ ساعت)',
        contractCode: 'CNT-LAW-1404',
        workshopId: 'ws-parsian-3',
        workshopName: 'داروخانه دکتر شبنم قلندر',
        startDate: '1404/01/01',
        endDate: '1404/06/31',
        status: 'terminated',
        baseMonthlySnapshot: 18500000,
        weeklyWorkHoursSnapshot: 44,
        shiftRotationSnapshot: 'fixed',
        note: 'پایان همکاری و تسویه‌حساب در پایان شهریور ۱۴۰۴',
        assignedAt: '1404/01/01',
      },
    ],
    personnelCode: '0128',
    fullName: 'محسن نوری',
    fatherName: 'ابراهیم',
    nationalCode: '0319874561',
    idNumber: '904',
    birthDate: '1365/12/01',
    maritalStatus: 'married',
    childrenCount: 2,
    mobile: '09123339988',
    address: 'تهران، گیشا، خیابان سوم',
    educationDegree: 'کاردانی',
    studyField: 'امور دارویی',
    jobTitle: 'تکنسین داروخانه',
    department: 'خدمات دارویی',
    hireDate: '1400/04/01',
    startDate: '1400/04/01',
    endDate: '1404/06/31',
    employmentType: 'contractual',
    contractType: 'full_time',
    insuranceNumber: '0261122334',
    bankCard: '5022-2910-3344-5566',
    bankAccount: '0601234567890',
    shebaNumber: 'IR770570000000601234567890',
    taxExemptionStatus: 'normal',
    insuranceStatus: 'insured',
    previousYearsExperience: 4,
    lastSeveranceBaseDate: '1404/01/01',
    hasPayrollHistory: true,
    isActive: false,
    description: 'پایان همکاری و تسویه‌حساب در پایان شهریور ۱۴۰۴',
    isSeedData: true,
  },
];

export const INITIAL_ATTENDANCE: AttendanceRecord[] = [
  {
    id: 'att-1023-1404-08',
    employeeId: 'emp-1023',
    year: 1404,
    month: 8,
    standardMonthDays: 30,
    weeklyWorkHours: 44,
    actualWorkDays: 30,
    actualWorkHours: 220,
    overtimeHours: 13.1,
    undertimeHours: 0,
    missionDays: 0,
    missionHours: 0,
    paidLeaveDays: 0,
    sickLeaveDays: 0,
    unpaidLeaveDays: 0,
    absenceDays: 0,
    officialHolidayDays: 1,
    weeklyPaidFridays: 4,
    fridayWorkDays: 0,
    fridayWorkHours: 0,
    nightWorkHours: 0,
    shiftWorkPercent: 0,
    agreedBonus: 0,
    otherBenefits: 0,
    advancePayment: 1000000,
    otherDeductions: 0,
    description: 'پرداخت حقوق ماه آبان ۱۴۰۴ طبق قوانین جاری کشور',
  },
  {
    id: 'att-1024-1404-08',
    employeeId: 'emp-1024',
    year: 1404,
    month: 8,
    standardMonthDays: 30,
    weeklyWorkHours: 44,
    actualWorkDays: 30,
    actualWorkHours: 220,
    overtimeHours: 18,
    undertimeHours: 0,
    missionDays: 2,
    missionHours: 16,
    paidLeaveDays: 0,
    sickLeaveDays: 0,
    unpaidLeaveDays: 0,
    absenceDays: 0,
    officialHolidayDays: 1,
    weeklyPaidFridays: 4,
    fridayWorkDays: 0,
    fridayWorkHours: 0,
    nightWorkHours: 0,
    shiftWorkPercent: 0,
    agreedBonus: 4000000,
    otherBenefits: 0,
    advancePayment: 0,
    otherDeductions: 0,
    description: 'کارکرد کامل آبان ۱۴۰۴ به همراه ۲ روز مأموریت',
  },
  {
    id: 'att-1025-1404-08',
    employeeId: 'emp-1025',
    year: 1404,
    month: 8,
    standardMonthDays: 30,
    weeklyWorkHours: 44,
    actualWorkDays: 28,
    actualWorkHours: 205.3,
    overtimeHours: 10,
    undertimeHours: 0,
    missionDays: 0,
    missionHours: 0,
    paidLeaveDays: 2,
    sickLeaveDays: 0,
    unpaidLeaveDays: 0,
    absenceDays: 0,
    officialHolidayDays: 1,
    weeklyPaidFridays: 4,
    fridayWorkDays: 1,
    fridayWorkHours: 7.33,
    nightWorkHours: 12,
    shiftWorkPercent: 0,
    agreedBonus: 0,
    otherBenefits: 0,
    advancePayment: 2000000,
    otherDeductions: 0,
    description: 'کارکرد آبان ۱۴۰۴ شامل ۱ روز جمعه‌کاری و ۱۲ ساعت شب‌کاری',
  },
  {
    id: 'att-1026-1404-08',
    employeeId: 'emp-1026',
    year: 1404,
    month: 8,
    standardMonthDays: 30,
    weeklyWorkHours: 44,
    actualWorkDays: 20,
    actualWorkHours: 146.6,
    overtimeHours: 5,
    undertimeHours: 0,
    missionDays: 0,
    missionHours: 0,
    paidLeaveDays: 0,
    sickLeaveDays: 0,
    unpaidLeaveDays: 10,
    absenceDays: 0,
    officialHolidayDays: 1,
    weeklyPaidFridays: 4,
    fridayWorkDays: 0,
    fridayWorkHours: 0,
    nightWorkHours: 0,
    shiftWorkPercent: 0,
    agreedBonus: 2000000,
    otherBenefits: 0,
    advancePayment: 0,
    otherDeductions: 0,
    description: '۲۰ روز کارکرد واقعی و ۱۰ روز مرخصی بدون حقوق (ضریب کارکرد ۲۰/۳۰)',
  },
  {
    id: 'att-1027-1404-08',
    employeeId: 'emp-1027',
    year: 1404,
    month: 8,
    standardMonthDays: 30,
    weeklyWorkHours: 44,
    actualWorkDays: 30,
    actualWorkHours: 220,
    overtimeHours: 25,
    undertimeHours: 0,
    missionDays: 0,
    missionHours: 0,
    paidLeaveDays: 0,
    sickLeaveDays: 0,
    unpaidLeaveDays: 0,
    absenceDays: 0,
    officialHolidayDays: 1,
    weeklyPaidFridays: 4,
    fridayWorkDays: 2,
    fridayWorkHours: 14.66,
    nightWorkHours: 20,
    shiftWorkPercent: 15,
    agreedBonus: 3500000,
    otherBenefits: 0,
    advancePayment: 0,
    otherDeductions: 0,
    description: 'کارکرد شیفت و نوبت‌کاری ۱۵٪ به همراه ۲ روز جمعه‌کاری',
  },
  {
    id: 'att-1029-1404-08',
    employeeId: 'emp-1029',
    year: 1404,
    month: 8,
    standardMonthDays: 30,
    weeklyWorkHours: 36,
    actualWorkDays: 22,
    actualWorkHours: 114,
    overtimeHours: 0,
    undertimeHours: 0,
    missionDays: 0,
    missionHours: 0,
    paidLeaveDays: 0,
    sickLeaveDays: 0,
    unpaidLeaveDays: 8,
    absenceDays: 0,
    officialHolidayDays: 0,
    weeklyPaidFridays: 3,
    fridayWorkDays: 0,
    fridayWorkHours: 0,
    nightWorkHours: 0,
    shiftWorkPercent: 10,
    agreedBonus: 0,
    otherBenefits: 0,
    advancePayment: 0,
    otherDeductions: 0,
    description: 'شروع اشتغال از روز ۹ ماه (۲۲ روز تقویمی اشتغال، ۱۹ روز کاری، ۳ جمعه، ۱۱۴ ساعت کارکرد واقعی، ۳۶ ساعت هفتگی، گردش صبح و عصر ۱۰٪)',
  },
  {
    id: 'att-1029-1405-08',
    employeeId: 'emp-1029',
    year: 1405,
    month: 8,
    standardMonthDays: 30,
    weeklyWorkHours: 36,
    actualWorkDays: 22,
    actualWorkHours: 114,
    overtimeHours: 0,
    undertimeHours: 0,
    missionDays: 0,
    missionHours: 0,
    paidLeaveDays: 0,
    sickLeaveDays: 0,
    unpaidLeaveDays: 8,
    absenceDays: 0,
    officialHolidayDays: 0,
    weeklyPaidFridays: 3,
    fridayWorkDays: 0,
    fridayWorkHours: 0,
    nightWorkHours: 0,
    shiftWorkPercent: 10,
    agreedBonus: 0,
    otherBenefits: 0,
    advancePayment: 0,
    otherDeductions: 0,
    description: 'سناریوی عملی آبان ۱۴۰۵: شروع اشتغال از ۹ آبان (۲۲ روز تقویمی، ۳ جمعه، ۱۹ روز کاری، ۱۱۴ ساعت کارکرد واقعی)',
    isSeedData: true,
  },
].map((a) => ({ ...a, isSeedData: true }));

export const INITIAL_LOANS: EmployeeLoan[] = [
  {
    id: 'loan-1',
    employeeId: 'emp-1024',
    title: 'وام ضروری قرض‌الحسنه پرسنلی',
    totalAmount: 60000000,
    installmentsCount: 12,
    monthlyInstallment: 5000000,
    paidInstallments: 4,
    remainingAmount: 40000000,
    startYear: 1404,
    startMonth: 5,
    isActive: true,
    isSeedData: true,
  },
  {
    id: 'loan-2',
    employeeId: 'emp-1027',
    title: 'وام تعمیرات مسکن کارگاهی',
    totalAmount: 48000000,
    installmentsCount: 24,
    monthlyInstallment: 2000000,
    paidInstallments: 7,
    remainingAmount: 34000000,
    startYear: 1404,
    startMonth: 2,
    isActive: true,
    isSeedData: true,
  },
];

export const INITIAL_SETTLEMENTS: EndOfServiceSettlement[] = [
  {
    id: 'settle-emp-1028',
    employeeId: 'emp-1028',
    employeeName: 'محسن نوری',
    startDate: '1400/04/01',
    endDate: '1404/06/31',
    totalServiceDays: 1552,
    serviceYearsExact: 4.25,
    lastLegalBaseMonthly: 18500000,
    severancePayTotal: 78663014,
    eidiPayTotal: 15701918,
    unusedLeaveDays: 14,
    unusedLeavePay: 8633333,
    delayedSalary: 0,
    otherClaims: 2500000,
    finalDeductions: 1200000,
    netSettlementPayable: 104298265,
    createdAt: '1404/06/31',
    isSeedData: true,
  },
];

const KNOWN_SEED_WORKSHOP_IDS = new Set(['ws-parsian-1', 'ws-parsian-2', 'ws-parsian-3']);
const KNOWN_SEED_CONTRACT_IDS = new Set([
  'cnt-labor-law-1404',
  'cnt-custom-tech-senior',
  'cnt-custom-manager',
  'cnt-custom-shift-prod',
  'cnt-parttime-36-shift10',
  'cnt-parttime-30-morning',
  'cnt-parttime-24-shift10',
  'cnt-parttime-36-evening',
  'cnt-hourly-specialist',
]);
const KNOWN_SEED_EMPLOYEE_IDS = new Set([
  'emp-1023',
  'emp-1024',
  'emp-1025',
  'emp-1026',
  'emp-1027',
  'emp-1028',
  'emp-1029',
]);
const KNOWN_SEED_ATTENDANCE_IDS = new Set([
  'att-1023-1404-08',
  'att-1024-1404-08',
  'att-1025-1404-08',
  'att-1026-1404-08',
  'att-1027-1404-08',
  'att-1029-1404-08',
  'att-1029-1405-08',
]);
const KNOWN_SEED_LOAN_IDS = new Set(['loan-1', 'loan-2']);
const KNOWN_SEED_SETTLEMENT_IDS = new Set(['settle-emp-1028']);

export function getDefaultSnapshot(): PayrollDatabaseSnapshot {
  const defaultWorkshops = INITIAL_WORKSHOPS.map((w) => ({
    ...w,
    stampAndSignature: {
      showStampAndSignature: w.stampAndSignature?.showStampAndSignature ?? false,
      stampImageDataUrl: w.stampAndSignature?.stampImageDataUrl ?? null,
      stampFileName: w.stampAndSignature?.stampFileName ?? null,
      signatureImageDataUrl: w.stampAndSignature?.signatureImageDataUrl ?? null,
      signatureFileName: w.stampAndSignature?.signatureFileName ?? null,
      combinedImageDataUrl: w.stampAndSignature?.combinedImageDataUrl ?? null,
      combinedFileName: w.stampAndSignature?.combinedFileName ?? null,
      alignment: w.stampAndSignature?.alignment ?? 'right',
      logoAlignment: w.stampAndSignature?.logoAlignment ?? 'left',
      logoScalePercent:
        typeof w.stampAndSignature?.logoScalePercent === 'number'
          ? Math.min(180, Math.max(60, Math.round(w.stampAndSignature.logoScalePercent)))
          : 100,
      employerAlignment: w.stampAndSignature?.employerAlignment ?? 'right',
      workerAlignment: w.stampAndSignature?.workerAlignment ?? 'left',
    },
  }));
  const defaultContracts = INITIAL_CONTRACTS.map((c) => ({ ...c }));
  const defaultEmployees = INITIAL_EMPLOYEES.map((e) => {
    const splitName = splitPersianFullName(e);
    return {
      ...e,
      firstName: splitName.firstName,
      lastName: splitName.lastName,
      contractHistory: e.contractHistory.map((h) => {
        const cnt = defaultContracts.find((c) => c.id === h.contractId);
        const ws = defaultWorkshops.find((w) => w.id === h.workshopId);
        return {
          ...h,
          methodSnapshot: h.methodSnapshot ?? cnt?.method,
          contractTypeSnapshot: h.contractTypeSnapshot ?? cnt?.contractType,
          referenceYearSnapshot: h.referenceYearSnapshot ?? cnt?.referenceYear,
          hourlyRateSnapshot: h.hourlyRateSnapshot ?? cnt?.hourlyRate,
          seniorityMonthlySnapshot: h.seniorityMonthlySnapshot ?? cnt?.seniorityMonthlySalary,
          housingSnapshot: h.housingSnapshot ?? cnt?.housingOverride,
          grocerySnapshot: h.grocerySnapshot ?? cnt?.groceryOverride,
          marriageSnapshot: h.marriageSnapshot ?? cnt?.marriageOverride,
          specialConditionsSnapshot: h.specialConditionsSnapshot ?? cnt?.specialConditions,
          contractBodyTextSnapshot: h.contractBodyTextSnapshot ?? cnt?.contractBodyText,
          employeeFullNameSnapshot: h.employeeFullNameSnapshot ?? e.fullName,
          fatherNameSnapshot: h.fatherNameSnapshot ?? e.fatherName,
          nationalCodeSnapshot: h.nationalCodeSnapshot ?? e.nationalCode,
          idNumberSnapshot: h.idNumberSnapshot ?? e.idNumber,
          birthDateSnapshot: h.birthDateSnapshot ?? e.birthDate,
          personnelCodeSnapshot: h.personnelCodeSnapshot ?? e.personnelCode,
          jobTitleSnapshot: h.jobTitleSnapshot ?? e.jobTitle,
          departmentSnapshot: h.departmentSnapshot ?? e.department,
          maritalStatusSnapshot: h.maritalStatusSnapshot ?? e.maritalStatus,
          childrenCountSnapshot: h.childrenCountSnapshot ?? e.childrenCount,
          employerNameSnapshot: h.employerNameSnapshot ?? ws?.employerName,
          workshopSocialSecurityCodeSnapshot: h.workshopSocialSecurityCodeSnapshot ?? ws?.socialSecurityCode,
          workshopNationalIdSnapshot: h.workshopNationalIdSnapshot ?? ws?.nationalId,
          workshopAddressSnapshot: h.workshopAddressSnapshot ?? ws?.address,
          workshopPhoneSnapshot: h.workshopPhoneSnapshot ?? ws?.phone,
        };
      }),
    };
  });
  return {
    version: BUILD_APP_VERSION,
    exportedAt: new Date().toISOString(),
    demoDataCleared: false,
    fiscalYears: INITIAL_FISCAL_YEARS.map((fy) => ({ ...fy })),
    workshops: defaultWorkshops,
    contracts: defaultContracts,
    employees: defaultEmployees,
    employeeGroups: [],
    annualLaws: JSON.parse(JSON.stringify(INITIAL_LAWS)),
    salaryItemConfigs: INITIAL_SALARY_ITEM_CONFIGS.map((c) => ({ ...c })),
    salaryItemOverrides: [],
    employeeSalaryChangeHistory: [],
    salarySettingsAuditLogs: [],
    attendanceRecords: INITIAL_ATTENDANCE.map((a) => ({ ...a })),
    loans: INITIAL_LOANS.map((l) => normalizeLegacyLoanRecord({ ...l }, defaultEmployees)),
    settlements: INITIAL_SETTLEMENTS.map((s) => ({ ...s })),
    finalizedPayslips: [],
    smsSettings: getDefaultSmsSettings(),
    smsHistory: [],
  };
}

/**
 * شمارش دقیق داده‌های نمونه (isSeedData === true) در پایگاه داده فعلی
 */
export function getDemoDataInventory(snapshot: PayrollDatabaseSnapshot) {
  const demoWorkshops = snapshot.workshops.filter((w) => w.isSeedData === true);
  const demoEmployees = snapshot.employees.filter((e) => e.isSeedData === true);
  const demoContracts = snapshot.contracts.filter((c) => c.isSeedData === true);
  const demoAttendance = snapshot.attendanceRecords.filter((a) => a.isSeedData === true);
  const demoLoans = snapshot.loans.filter((l) => l.isSeedData === true);
  const demoSettlements = snapshot.settlements.filter((s) => s.isSeedData === true);
  const demoPayslips = snapshot.finalizedPayslips.filter((p) => p.isSeedData === true);

  return {
    demoWorkshops,
    demoEmployees,
    demoContracts,
    demoAttendance,
    demoLoans,
    demoSettlements,
    demoPayslips,
    totalDemoItems:
      demoWorkshops.length +
      demoEmployees.length +
      demoContracts.length +
      demoAttendance.length +
      demoLoans.length +
      demoSettlements.length +
      demoPayslips.length,
    realWorkshopsCount: snapshot.workshops.length - demoWorkshops.length,
    realEmployeesCount: snapshot.employees.length - demoEmployees.length,
    realContractsCount: snapshot.contracts.length - demoContracts.length,
  };
}

/**
 * پاک‌سازی ایمن و هدفمند صرفاً داده‌های نمونه (isSeedData === true)
 * بدون کوچک‌ترین آسیب به داده‌های واقعی کاربر و با حفظ یکپارچگی ارجاعات دیتابیس
 */
export function cleanupDemoDataSnapshot(
  snapshot: PayrollDatabaseSnapshot,
  options: DemoCleanupOptions
): { nextSnapshot: PayrollDatabaseSnapshot; report: DemoCleanupReport } {
  const preservedDependencies: string[] = [];

  // ۱. حذف پرسنل نمونه (اگر انتخاب شده باشد)
  const removedDemoEmployeeIds = new Set<string>();
  const nextEmployees = snapshot.employees.filter((emp) => {
    if (options.clearEmployees && emp.isSeedData === true) {
      const realHistory = emp.archivedAt ||
        snapshot.attendanceRecords.some(a => a.employeeId === emp.id && (a.isSeedData !== true || a.archivedAt)) ||
        snapshot.finalizedPayslips.some(p => p.employeeId === emp.id && (p.isSeedData !== true || p.payment || p.archivedAt)) ||
        snapshot.loans.some(l => l.employeeId === emp.id && (l.isSeedData !== true || l.installments?.some(i => i.deductionHistory?.length))) ||
        snapshot.settlements.some(s => s.employeeId === emp.id && s.isSeedData !== true) ||
        snapshot.salaryItemOverrides.some(o => o.employeeId === emp.id) ||
        snapshot.smsHistory?.some(log => log.employeeId === emp.id) ||
        snapshot.attendanceDeletionAuditLogs?.some(log => log.employeeId === emp.id);
      if (realHistory) {
        preservedDependencies.push('پرونده دارای سابقه حفظ شد: ' + emp.fullName);
        return true;
      }
      removedDemoEmployeeIds.add(emp.id);
      return false;
    }
    return true;
  });

  // کارگاه‌ها و قراردادهایی که توسط پرسنل واقعی (یا پرسنل باقی‌مانده) ارجاع شده‌اند باید حفظ شوند
  const referencedWorkshopIds = new Set<string>();
  const referencedContractIds = new Set<string>();
  for (const emp of nextEmployees) {
    if (emp.workshopId) referencedWorkshopIds.add(emp.workshopId);
    if (emp.currentContractId) referencedContractIds.add(emp.currentContractId);
    for (const h of emp.contractHistory || []) {
      if (h.workshopId) referencedWorkshopIds.add(h.workshopId);
      if (h.contractId) referencedContractIds.add(h.contractId);
    }
  }

  // همچنین فیش‌های قطعی واقعی که باقی می‌مانند
  const nextPayslips = snapshot.finalizedPayslips.filter((fp) => {
    if (fp.archivedAt || fp.payment ||
        snapshot.attendanceRecords.some(a => periodId(a) === periodId(fp) && (a.archivedAt || a.isSeedData !== true)) ||
        snapshot.smsHistory?.some(log => log.payslipId === fp.id) ||
        snapshot.loans.some(l => l.installments?.some(i => i.deductionHistory?.some(d => d.payslipId === fp.id)))) return true;
    if (options.clearPayslips && fp.isSeedData === true) {
      return false;
    }
    if (removedDemoEmployeeIds.has(fp.employeeId) && fp.isSeedData === true) {
      return false;
    }
    return true;
  });
  for (const fp of nextPayslips) {
    if (fp.snapshot?.contract?.id) referencedContractIds.add(fp.snapshot.contract.id);
    if (fp.workshopId) referencedWorkshopIds.add(fp.workshopId);
  }

  // ۲. حذف کارگاه‌های نمونه (به جز کارگاه‌هایی که به پرسنل واقعی یا فیش واقعی متصل‌اند)
  let removedWorkshops = 0;
  const nextWorkshops = snapshot.workshops.filter((ws) => {
    if (options.clearWorkshops && ws.isSeedData === true) {
      if (ws.archivedAt || referencedWorkshopIds.has(ws.id)) {
        preservedDependencies.push(
          `کارگاه «${ws.name}» به دلیل اتصال به پرسنل یا سوابق واقعی حفظ شد تا خطای ارجاعی رخ ندهد.`
        );
        return true;
      }
      removedWorkshops += 1;
      return false;
    }
    return true;
  });

  // ۳. حذف قراردادهای نمونه (به جز قراردادهایی که به پرسنل باقی‌مانده متصل‌اند)
  let removedContracts = 0;
  const nextContracts = snapshot.contracts.filter((cnt) => {
    if (options.clearContracts && cnt.isSeedData === true) {
      if (cnt.archivedAt || referencedContractIds.has(cnt.id)) {
        preservedDependencies.push(
          `قرارداد «${cnt.title}» به دلیل استفاده در پرونده پرسنل واقعی حفظ شد.`
        );
        return true;
      }
      removedContracts += 1;
      return false;
    }
    return true;
  });

  // ۴. حذف کارکردهای نمونه (یا کارکردهای وابسته به پرسنل نمونه حذف‌شده)
  let removedAttendance = 0;
  const nextAttendance = snapshot.attendanceRecords.filter((att) => {
    if (att.archivedAt || nextPayslips.some(p => periodId(p) === periodId(att))) return true;
    const shouldRemove =
      (options.clearAttendance && att.isSeedData === true) ||
      (removedDemoEmployeeIds.has(att.employeeId) && att.isSeedData !== false);
    if (shouldRemove) {
      removedAttendance += 1;
      return false;
    }
    return true;
  });

  // ۵. حذف وام‌های نمونه
  let removedLoans = 0;
  const nextLoans = snapshot.loans.filter((ln) => {
    if (ln.installments?.some(i => i.deductionHistory?.length)) return true;
    const shouldRemove =
      (options.clearLoans && ln.isSeedData === true) ||
      (removedDemoEmployeeIds.has(ln.employeeId) && ln.isSeedData !== false);
    if (shouldRemove) {
      removedLoans += 1;
      return false;
    }
    return true;
  });

  // ۶. حذف تسویه‌حساب‌های نمونه
  let removedSettlements = 0;
  const nextSettlements = snapshot.settlements.filter((st) => {
    const shouldRemove =
      (options.clearSettlements && st.isSeedData === true) ||
      (removedDemoEmployeeIds.has(st.employeeId) && st.isSeedData !== false);
    if (shouldRemove) {
      removedSettlements += 1;
      return false;
    }
    return true;
  });

  // ۷. پاک‌سازی تنظیمات اختصاصی و تاریخچه تغییرات آیتم حقوقی برای پرسنل نمونه حذف‌شده
  const nextOverrides = (snapshot.salaryItemOverrides || []).filter(
    (ov) => !removedDemoEmployeeIds.has(ov.employeeId)
  );
  const nextChangeHistory = (snapshot.employeeSalaryChangeHistory || []).filter(
    (entry) => !removedDemoEmployeeIds.has(entry.employeeId)
  );

  const report: DemoCleanupReport = {
    removedWorkshops,
    removedEmployees: removedDemoEmployeeIds.size,
    removedContracts,
    removedAttendance,
    removedLoans,
    removedSettlements,
    removedPayslips: snapshot.finalizedPayslips.length - nextPayslips.length,
    preservedDependencies,
  };

  return {
    nextSnapshot: {
      ...snapshot,
      demoDataCleared: true,
      workshops: nextWorkshops,
      contracts: nextContracts,
      employees: nextEmployees,
      attendanceRecords: nextAttendance,
      loans: nextLoans,
      settlements: nextSettlements,
      finalizedPayslips: nextPayslips,
      salaryItemOverrides: nextOverrides,
      employeeSalaryChangeHistory: nextChangeHistory,
    },
    report,
  };
}

/**
 * مهاجرت امن و غیرمخرب پایگاه داده از نسخه‌های قبلی (v1.0.0 / v1.1.0) به v1.2.0
 * کلیه کارگاه‌ها، پرسنل، کارکردها، وام‌ها و سوابق واقعی کاربران بدون کوچک‌ترین حذف حفظ می‌شوند.
 */
export function migrateDatabaseSnapshot(raw: Partial<PayrollDatabaseSnapshot>): PayrollDatabaseSnapshot {
  const defaults = getDefaultSnapshot();
  const isCleared = raw.demoDataCleared === true;

  // مهاجرت کارگاه‌ها با حفظ کامل داده‌های واقعی و به‌روزرسانی ایمن کارگاه‌های نمونه قدیمی
  const sanitizedRawWorkshops = Array.isArray(raw.workshops)
    ? raw.workshops.filter((w): w is Workshop => Boolean(w && typeof w === 'object' && typeof w.id === 'string'))
    : [];
  const rawWorkshops = Array.isArray(raw.workshops)
    ? sanitizedRawWorkshops
    : defaults.workshops;

  const sanitizedRawEmployees = Array.isArray(raw.employees)
    ? raw.employees.filter((e): e is Employee => Boolean(e && typeof e === 'object' && typeof e.id === 'string'))
    : [];
  const rawEmployeesSource = Array.isArray(raw.employees)
    ? sanitizedRawEmployees
    : defaults.employees;

  // تشخیص اینکه آیا کارگاه نمونه قدیمی ws-parsian-2 هنوز کارمند واقعی دارد یا خیر
  const realUserOnWs2 = rawEmployeesSource.some(
    (e) => e.workshopId === 'ws-parsian-2' && !KNOWN_SEED_EMPLOYEE_IDS.has(e.id) && e.isSeedData !== true
  );

  const workshops: Workshop[] = rawWorkshops
    .filter((w) => {
      // حذف کارگاه نمونه سوم قدیمی فقط در صورت عدم وجود کارمند واقعی و عدم ویرایش کاربر
      if (
        !isCleared &&
        !w.archivedAt && w.id === 'ws-parsian-2' &&
        w.name === 'مجتمع تولیدی و صنعتی البرز پارسیان' &&
        !realUserOnWs2 &&
        raw.version !== '1.2.0'
      ) {
        return false;
      }
      return true;
    })
    .map((w) => {
      const inferredSeed =
        typeof w.isSeedData === 'boolean' ? w.isSeedData : KNOWN_SEED_WORKSHOP_IDS.has(w.id);
      const defaultStampAppearance = {
        showStampAndSignature: w.stampAndSignature?.showStampAndSignature ?? false,
        stampImageDataUrl: w.stampAndSignature?.stampImageDataUrl ?? null,
        stampFileName: w.stampAndSignature?.stampFileName ?? null,
        signatureImageDataUrl: w.stampAndSignature?.signatureImageDataUrl ?? null,
        signatureFileName: w.stampAndSignature?.signatureFileName ?? null,
        combinedImageDataUrl: w.stampAndSignature?.combinedImageDataUrl ?? null,
        combinedFileName: w.stampAndSignature?.combinedFileName ?? null,
        alignment: w.stampAndSignature?.alignment ?? ('right' as const),
        logoAlignment: w.stampAndSignature?.logoAlignment ?? ('left' as const),
        logoScalePercent:
          typeof w.stampAndSignature?.logoScalePercent === 'number'
            ? Math.min(180, Math.max(60, Math.round(w.stampAndSignature.logoScalePercent)))
            : 100,
        employerAlignment: w.stampAndSignature?.employerAlignment ?? ('right' as const),
        workerAlignment: w.stampAndSignature?.workerAlignment ?? ('left' as const),
      };
      if (
        inferredSeed &&
        w.id === 'ws-parsian-3' &&
        w.name === 'داروخانه و کلینیک شبانه‌روزی مهر پارسیان'
      ) {
        return {
          ...w,
          name: 'داروخانه دکتر شبنم قلندر',
          departmentSubtitle: 'مدیریت امور پرسنلی و شیفت‌های داروخانه',
          employerName: 'دکتر شبنم قلندر',
          description: 'داروخانه با الگوی شیفت‌های چرخشی صبح و عصر',
          logoDataUrl: w.logoDataUrl ?? null,
          logoFileName: w.logoFileName ?? null,
          stampAndSignature: defaultStampAppearance,
          isSeedData: true,
        };
      }
      return {
        ...w,
        logoDataUrl: w.logoDataUrl ?? null,
        logoFileName: w.logoFileName ?? null,
        stampAndSignature: defaultStampAppearance,
        isSeedData: inferredSeed,
      };
    });

  const sanitizedRawContracts = Array.isArray(raw.contracts)
    ? raw.contracts.filter((c): c is EmploymentContractTemplate => Boolean(c && typeof c === 'object' && typeof c.id === 'string'))
    : [];
  const rawContracts = Array.isArray(raw.contracts)
    ? sanitizedRawContracts
    : defaults.contracts;

  const contracts: EmploymentContractTemplate[] = rawContracts.map((c) => {
    const inferredDaysList =
      Array.isArray(c.workingDaysList) && c.workingDaysList.length > 0
        ? c.workingDaysList
        : getDefaultWorkingDaysList(c.workingDaysPerWeek && c.workingDaysPerWeek > 0 ? c.workingDaysPerWeek : 6);
    const workingDaysPerWeek = inferredDaysList.length;
    const weekly = c.weeklyWorkHours || 44;
    const inferredDaily =
      c.dailyWorkHours && c.dailyWorkHours > 0
        ? c.dailyWorkHours
        : weekly >= 44 && workingDaysPerWeek === 6
        ? 7.3333
        : Number((weekly / workingDaysPerWeek).toFixed(2));
    const inferredShiftPattern =
      c.shiftPattern ||
      (c.shiftRotationType === 'morning_evening'
        ? 'rotating_morning_evening'
        : c.shiftRotationType === 'three_shifts'
        ? 'rotating_three_shifts'
        : c.shiftRotationType === 'night_combo'
        ? 'rotating_morning_night'
        : 'fixed_morning');
    const computedPartTimeCoeff = Number(calculateContractPartTimeCoefficient(weekly).toFixed(4));
    return {
      ...c,
      payBasis: c.payBasis || (c.contractType === 'hourly' ? 'hourly' : 'monthly'),
      workingDaysPerWeek,
      workingDaysList: inferredDaysList,
      isWeeklyWorkHoursManual:
        typeof c.isWeeklyWorkHoursManual === 'boolean' ? c.isWeeklyWorkHoursManual : false,
      partTimeCoefficient: computedPartTimeCoeff,
      dailyWorkHours: inferredDaily,
      shiftPattern: inferredShiftPattern,
      requiresVerifiedShiftRotation:
        typeof c.requiresVerifiedShiftRotation === 'boolean' ? c.requiresVerifiedShiftRotation : true,
      isSeedData: typeof c.isSeedData === 'boolean' ? c.isSeedData : KNOWN_SEED_CONTRACT_IDS.has(c.id),
    };
  });

  // مهاجرت تنظیمات آیتم‌های حقوق و مزایا جهت پشتیبانی از دو ضریب مستقل، دسته‌بندی و اقلام قانونی
  const rawConfigs =
    Array.isArray(raw.salaryItemConfigs) && raw.salaryItemConfigs.length > 0
      ? raw.salaryItemConfigs
      : defaults.salaryItemConfigs;

  const migratedConfigs: SalaryItemConfig[] = rawConfigs.map((cfg) => {
    const defCfg = defaults.salaryItemConfigs.find((d) => d.code === cfg.code);
    const activeVal = typeof cfg.isActive === 'boolean' ? cfg.isActive : (defCfg?.isActive ?? true);
    const showVal = typeof cfg.showInPayslip === 'boolean' ? cfg.showInPayslip : activeVal;
    return {
      ...cfg,
      isActive: showVal,
      showInPayslip: showVal,
      category: cfg.category || defCfg?.category || 'earning',
      unit: cfg.unit || defCfg?.unit || 'تومان',
      isStatutory:
        typeof cfg.isStatutory === 'boolean' ? cfg.isStatutory : Boolean(defCfg?.isStatutory),
      applyPartTimeCoefficient:
        typeof cfg.applyPartTimeCoefficient === 'boolean'
          ? cfg.applyPartTimeCoefficient
          : defCfg
          ? defCfg.applyPartTimeCoefficient
          : cfg.code === 'base_salary',
      applyMonthlyWorkCoefficient:
        typeof cfg.applyMonthlyWorkCoefficient === 'boolean'
          ? cfg.applyMonthlyWorkCoefficient
          : typeof cfg.applyWorkCoefficient === 'boolean'
          ? cfg.applyWorkCoefficient
          : defCfg?.applyMonthlyWorkCoefficient ?? true,
    };
  });

  // مهاجرت پرسنل به ساختار متصل به قرارداد (با پشتیبانی کامل از پرسنل بدون قرارداد و بدون کارگاه)
  const migratedEmployees: Employee[] = rawEmployeesSource.map((emp) => {
    const inferredSeed =
      typeof emp.isSeedData === 'boolean' ? emp.isSeedData : KNOWN_SEED_EMPLOYEE_IDS.has(emp.id);

    const hasExplicitEmptyWorkshop = emp.workshopId === '';
    let resolvedWorkshopId = emp.workshopId;
    if (
      resolvedWorkshopId === 'ws-parsian-2' &&
      !workshops.some((w) => w.id === 'ws-parsian-2')
    ) {
      resolvedWorkshopId = emp.id === 'emp-1028' ? 'ws-parsian-3' : workshops[0]?.id || 'ws-parsian-1';
    }
    const ws = hasExplicitEmptyWorkshop
      ? undefined
      : workshops.find((w) => w.id === resolvedWorkshopId) || (inferredSeed ? workshops[0] : undefined);

    const hasExplicitEmptyContract =
      emp.currentContractId === '' &&
      emp.agreedBaseMonthly === undefined &&
      (!Array.isArray(emp.contractHistory) || emp.contractHistory.length === 0);

    const assignedContractId = hasExplicitEmptyContract
      ? ''
      : emp.currentContractId && contracts.some((c) => c.id === emp.currentContractId)
      ? emp.currentContractId
      : emp.agreedBaseMonthly === 38000000
      ? 'cnt-custom-manager'
      : emp.agreedBaseMonthly === 30000000
      ? 'cnt-custom-tech-senior'
      : emp.currentContractId === ''
      ? ''
      : contracts.find(c => !c.archivedAt)?.id || '';

    const assignedContract = assignedContractId
      ? contracts.find((c) => c.id === assignedContractId)
      : undefined;
    const start = assignedContract
      ? emp.contractStartDate || assignedContract.validFrom || emp.startDate || '1404/01/01'
      : '';
    const end = assignedContract ? emp.contractEndDate || assignedContract.validTo || '1404/12/29' : '';

    const rawHistory =
      Array.isArray(emp.contractHistory) && emp.contractHistory.length > 0
        ? emp.contractHistory.map((h) => {
            if (inferredSeed && h.workshopName === 'داروخانه و کلینیک شبانه‌روزی مهر پارسیان') {
              return { ...h, workshopName: 'داروخانه دکتر شبنم قلندر' };
            }
            if (
              inferredSeed &&
              h.workshopId === 'ws-parsian-2' &&
              ws &&
              !workshops.some((w) => w.id === 'ws-parsian-2')
            ) {
              return { ...h, workshopId: ws.id, workshopName: ws.name };
            }
            return h;
          })
        : assignedContract
        ? [
            {
              id: `hist-migrated-${emp.id}`,
              contractId: assignedContract.id,
              contractTitle: assignedContract.title,
              contractCode: assignedContract.code,
              workshopId: ws?.id || '',
              workshopName: ws?.name || 'تعیین‌نشده',
              startDate: start,
              endDate: end,
              status: emp.isActive ? ('active' as const) : ('terminated' as const),
              baseMonthlySnapshot: emp.agreedBaseMonthly ?? assignedContract.baseMonthlySalary,
              weeklyWorkHoursSnapshot: assignedContract.weeklyWorkHours,
              dailyWorkHoursSnapshot: assignedContract.dailyWorkHours,
              workingDaysPerWeekSnapshot: assignedContract.workingDaysPerWeek,
              workingDaysListSnapshot: assignedContract.workingDaysList,
              partTimeCoefficientSnapshot: assignedContract.partTimeCoefficient,
              shiftRotationSnapshot: assignedContract.shiftRotationType,
              note: 'تبدیل خودکار و امن از نسخه قبلی',
              assignedAt: start,
            },
          ]
        : [];

    const history = rawHistory.map((h) => {
      const cnt = contracts.find((c) => c.id === h.contractId) || assignedContract;
      const histWs = workshops.find((w) => w.id === h.workshopId) || ws;
      return {
        ...h,
        methodSnapshot: h.methodSnapshot ?? cnt?.method,
        contractTypeSnapshot: h.contractTypeSnapshot ?? cnt?.contractType,
        referenceYearSnapshot: h.referenceYearSnapshot ?? cnt?.referenceYear,
        hourlyRateSnapshot: h.hourlyRateSnapshot ?? cnt?.hourlyRate,
        seniorityMonthlySnapshot: h.seniorityMonthlySnapshot ?? cnt?.seniorityMonthlySalary,
        housingSnapshot: h.housingSnapshot ?? cnt?.housingOverride,
        grocerySnapshot: h.grocerySnapshot ?? cnt?.groceryOverride,
        marriageSnapshot: h.marriageSnapshot ?? cnt?.marriageOverride,
        workingDaysPerWeekSnapshot: h.workingDaysPerWeekSnapshot ?? cnt?.workingDaysPerWeek,
        workingDaysListSnapshot: h.workingDaysListSnapshot ?? cnt?.workingDaysList,
        partTimeCoefficientSnapshot:
          h.partTimeCoefficientSnapshot ??
          Number(calculateContractPartTimeCoefficient(h.weeklyWorkHoursSnapshot || cnt?.weeklyWorkHours || 44).toFixed(4)),
        specialConditionsSnapshot: h.specialConditionsSnapshot ?? cnt?.specialConditions,
        contractBodyTextSnapshot: h.contractBodyTextSnapshot ?? cnt?.contractBodyText,
        employeeFullNameSnapshot: h.employeeFullNameSnapshot ?? emp.fullName,
        fatherNameSnapshot: h.fatherNameSnapshot ?? emp.fatherName,
        nationalCodeSnapshot: h.nationalCodeSnapshot ?? emp.nationalCode,
        idNumberSnapshot: h.idNumberSnapshot ?? emp.idNumber,
        birthDateSnapshot: h.birthDateSnapshot ?? emp.birthDate,
        personnelCodeSnapshot: h.personnelCodeSnapshot ?? emp.personnelCode,
        jobTitleSnapshot: h.jobTitleSnapshot ?? emp.jobTitle,
        departmentSnapshot: h.departmentSnapshot ?? emp.department,
        maritalStatusSnapshot: h.maritalStatusSnapshot ?? emp.maritalStatus,
        childrenCountSnapshot: h.childrenCountSnapshot ?? emp.childrenCount,
        employerNameSnapshot: h.employerNameSnapshot ?? histWs?.employerName,
        workshopSocialSecurityCodeSnapshot:
          h.workshopSocialSecurityCodeSnapshot ?? histWs?.socialSecurityCode,
        workshopNationalIdSnapshot: h.workshopNationalIdSnapshot ?? histWs?.nationalId,
        workshopAddressSnapshot: h.workshopAddressSnapshot ?? histWs?.address,
        workshopPhoneSnapshot: h.workshopPhoneSnapshot ?? histWs?.phone,
      };
    });

    const splitName = splitPersianFullName(emp);

    let migratedWorkHoursConfig = emp.workHoursConfig;
    if (migratedWorkHoursConfig) {
      const cfg = migratedWorkHoursConfig;
      const inferredPercent =
        cfg.overtimeRatePercent != null
          ? Number(cfg.overtimeRatePercent)
          : cfg.overtimeMultiplier != null && cfg.overtimeMultiplier > 0
          ? Number(((cfg.overtimeMultiplier - 1) * 100).toFixed(2))
          : undefined;
      const inferredMult =
        cfg.overtimeMultiplier != null && cfg.overtimeMultiplier > 0
          ? cfg.overtimeMultiplier
          : inferredPercent != null
          ? Number((1 + inferredPercent / 100).toFixed(4))
          : undefined;
      const inferredEntryMode: 'percent' | 'direct_rate' =
        cfg.overtimeRateEntryMode === 'direct_rate' || cfg.overtimeRateEntryMode === 'percent'
          ? cfg.overtimeRateEntryMode
          : cfg.mode === 'manual' &&
            cfg.normalHourlyRate != null &&
            cfg.normalHourlyRate > 0 &&
            cfg.overtimeHourlyRate != null &&
            cfg.overtimeHourlyRate > 0 &&
            inferredMult != null &&
            Math.abs(Math.round(cfg.overtimeHourlyRate) - Math.round(cfg.normalHourlyRate * inferredMult)) > 2
          ? 'direct_rate'
          : 'percent';
      migratedWorkHoursConfig = {
        ...cfg,
        ...(inferredPercent !== undefined ? { overtimeRatePercent: inferredPercent } : {}),
        ...(inferredMult !== undefined ? { overtimeMultiplier: inferredMult } : {}),
        overtimeRateEntryMode: inferredEntryMode,
      };
    }

    const normalizedGroupId =
      typeof emp.groupId === 'string' && emp.groupId.trim() ? emp.groupId.trim() : undefined;

    return {
      ...emp,
      firstName: splitName.firstName,
      lastName: splitName.lastName,
      workshopId: hasExplicitEmptyWorkshop ? '' : ws?.id || emp.workshopId || '',
      ...(normalizedGroupId ? { groupId: normalizedGroupId } : { groupId: undefined }),
      currentContractId: assignedContract?.id || '',
      contractStartDate: start,
      contractEndDate: end,
      contractHistory: history,
      ...(migratedWorkHoursConfig ? { workHoursConfig: migratedWorkHoursConfig } : {}),
      isSeedData: inferredSeed,
    };
  });

  // مهاجرت گروه‌های پرسنلی تعریف‌شده توسط کاربر (با حفظ کامل شناسه‌ها و جلوگیری از نام‌های تکراری)
  const rawEmployeeGroups = Array.isArray(raw.employeeGroups) ? raw.employeeGroups : [];
  const seenGroupIds = new Set<string>();
  const seenGroupNames = new Set<string>();
  const migratedEmployeeGroups: EmployeeGroup[] = [];
  for (const grp of rawEmployeeGroups) {
    if (!grp || typeof grp !== 'object') continue;
    const trimmedName = typeof grp.name === 'string' ? grp.name.trim() : '';
    const trimmedId = typeof grp.id === 'string' ? grp.id.trim() : '';
    if (!trimmedName || !trimmedId) continue;
    const normalizedNameKey = trimmedName.replace(/\s+/g, ' ').toLowerCase();
    if (seenGroupIds.has(trimmedId) || seenGroupNames.has(normalizedNameKey)) continue;
    seenGroupIds.add(trimmedId);
    seenGroupNames.add(normalizedNameKey);
    migratedEmployeeGroups.push({
      id: trimmedId,
      name: trimmedName,
      createdAt:
        typeof grp.createdAt === 'string' && grp.createdAt.trim()
          ? grp.createdAt.trim()
          : new Date().toISOString(),
      ...(typeof grp.updatedAt === 'string' && grp.updatedAt.trim()
        ? { updatedAt: grp.updatedAt.trim() }
        : {}),
    });
  }

  // پاک‌سازی ارجاعات گروه پرسنلی نامعتبر (دیتای یتیم در بکاپ‌های قدیمی یا ویرایش‌شده)
  for (let i = 0; i < migratedEmployees.length; i++) {
    const gid = migratedEmployees[i].groupId;
    if (gid && !seenGroupIds.has(gid)) {
      migratedEmployees[i] = { ...migratedEmployees[i], groupId: undefined };
    }
  }

  // مهاجرت سال‌های مالی (حفظ تمام سال‌های موجود و پشتیبانی از افزودن سال‌های جدید مانند ۱۴۰۶)
  const rawAnnualLaws = raw.annualLaws
    ? { ...defaults.annualLaws, ...raw.annualLaws }
    : defaults.annualLaws;
  // همگام‌سازی خودکار نرخ ساعتی ۱۴۰۵ از ۷۵٬۵۷۰ به ۷۵٬۵۷۱ و پایه سنوات عمومی ۱۴۰۵ (روزانه ۱۶٬۶۶۷ تومان و ماهانه ۳۰ روزه ۵۰۰٬۰۰۰ تومان) بدون دست‌زدن به ویرایش‌های سفارشی کاربر
  const annualLaws: Record<number, AnnualLaw> = { ...rawAnnualLaws };
  if (annualLaws[1405]) {
    let next1405 = { ...annualLaws[1405] };
    if (next1405.minDailyWage === 554185 && next1405.hourlyWage === 75570) {
      next1405.hourlyWage = 75571;
    }
    const isManualSeverance =
      next1405.itemMeta?.dailySeveranceBase?.status === 'manual_entry' ||
      next1405.itemMeta?.monthlySeveranceBase?.status === 'manual_entry';
    if (
      !isManualSeverance &&
      next1405.dailySeveranceBase === 12500 &&
      next1405.monthlySeveranceBase === 375000
    ) {
      next1405 = {
        ...next1405,
        dailySeveranceBase: 16667,
        monthlySeveranceBase: 500000,
      };
    }
    annualLaws[1405] = next1405;
  }

  const rawFiscalYears: FiscalYearRecord[] =
    Array.isArray(raw.fiscalYears) && raw.fiscalYears.length > 0
      ? raw.fiscalYears
      : defaults.fiscalYears;

  const isPre170 = !raw.version || compareSemver(raw.version, '1.7.0') < 0;
  const has1405 = rawFiscalYears.some((fy) => fy.year === 1405 && fy.isActive);
  const currentDefault = rawFiscalYears.find((fy) => fy.isDefault);
  const fiscalYears: FiscalYearRecord[] =
    isPre170 && has1405 && (!currentDefault || currentDefault.year === 1404)
      ? rawFiscalYears.map((fy) => ({
          ...fy,
          isDefault: fy.year === 1405,
        }))
      : rawFiscalYears;

  const sanitizedRawAttendance = Array.isArray(raw.attendanceRecords)
    ? raw.attendanceRecords.filter((a): a is AttendanceRecord => Boolean(a && typeof a === 'object' && typeof a.employeeId === 'string'))
    : [];
  const rawAttendance = Array.isArray(raw.attendanceRecords)
    ? sanitizedRawAttendance
    : defaults.attendanceRecords;

  const attendanceRecords: AttendanceRecord[] = rawAttendance.map((a) => ({
    ...a,
    status: a.status ?? (a.isSubmitted ? 'final' : 'draft'),
    isSeedData: typeof a.isSeedData === 'boolean' ? a.isSeedData : KNOWN_SEED_ATTENDANCE_IDS.has(a.id),
  }));

  const rawLoans = Array.isArray(raw.loans)
    ? raw.loans.filter((l): l is EmployeeLoan => Boolean(l && typeof l === 'object' && typeof l.id === 'string'))
    : defaults.loans;
  const loans: EmployeeLoan[] = rawLoans.map((l) =>
    normalizeLegacyLoanRecord(
      {
        ...l,
        isSeedData: typeof l.isSeedData === 'boolean' ? l.isSeedData : KNOWN_SEED_LOAN_IDS.has(l.id),
      },
      migratedEmployees
    )
  );

  const rawSettlements = Array.isArray(raw.settlements)
    ? raw.settlements.filter((s): s is EndOfServiceSettlement => Boolean(s && typeof s === 'object' && typeof s.id === 'string'))
    : defaults.settlements;
  const settlements: EndOfServiceSettlement[] = rawSettlements.map((s) => ({
    ...s,
    isSeedData:
      typeof s.isSeedData === 'boolean' ? s.isSeedData : KNOWN_SEED_SETTLEMENT_IDS.has(s.id),
  }));

  const salaryItemConfigsByYear: Record<number, SalaryItemConfig[]> = {
    ...(raw.salaryItemConfigsByYear || {}),
  };
  for (const yrStr of Object.keys(annualLaws)) {
    const yr = Number(yrStr);
    if (!Number.isFinite(yr)) continue;
    if (!Array.isArray(salaryItemConfigsByYear[yr]) || salaryItemConfigsByYear[yr].length === 0) {
      salaryItemConfigsByYear[yr] = syncSalaryItemConfigsFromAnnualLaw(
        migratedConfigs,
        annualLaws[yr]
      );
    } else if (yr === 1405 && annualLaws[1405]?.monthlySeveranceBase === 500000) {
      salaryItemConfigsByYear[1405] = salaryItemConfigsByYear[1405].map((cfg) =>
        cfg.code === 'seniority_base' &&
        !cfg.useCustomAmountOverride &&
        cfg.defaultAmount === 375000
          ? { ...cfg, defaultAmount: 500000, syncedLawYear: 1405 }
          : cfg
      );
    }
  }

  return {
    version: BUILD_APP_VERSION,
    exportedAt: raw.exportedAt || new Date().toISOString(),
    demoDataCleared: isCleared,
    fiscalYears,
    workshops,
    contracts,
    employees: migratedEmployees,
    employeeGroups: migratedEmployeeGroups,
    annualLaws,
    salaryItemConfigs: migratedConfigs,
    salaryItemConfigsByYear,
    salaryItemOverrides: Array.isArray(raw.salaryItemOverrides) ? raw.salaryItemOverrides : [],
    employeeSalaryChangeHistory: Array.isArray(raw.employeeSalaryChangeHistory)
      ? raw.employeeSalaryChangeHistory.filter(
          (entry): entry is EmployeeSalaryChangeHistoryEntry =>
            Boolean(
              entry &&
                typeof entry === 'object' &&
                typeof entry.id === 'string' &&
                typeof entry.employeeId === 'string' &&
                typeof entry.changeDescription === 'string' &&
                entry.changeDescription.trim().length > 0
            )
        )
      : [],
    salarySettingsAuditLogs: Array.isArray(raw.salarySettingsAuditLogs)
      ? raw.salarySettingsAuditLogs
      : [],
    attendanceDeletionAuditLogs: Array.isArray(raw.attendanceDeletionAuditLogs)
      ? raw.attendanceDeletionAuditLogs
      : [],
    attendanceRecords,
    loans,
    deletedLoans: Array.isArray(raw.deletedLoans) ? raw.deletedLoans : [],
    settlements,
    finalizedPayslips: Array.isArray(raw.finalizedPayslips)
      ? raw.finalizedPayslips
          .filter((fp): fp is FinalizedPayslipRecord => Boolean(fp && typeof fp === 'object' && typeof fp.id === 'string'))
          .map((fp) => ({
            ...fp,
            payment: fp.payment
              ? {
                  ...fp.payment,
                  status: fp.payment.status === 'paid' ? 'paid' : 'unpaid',
                  revisionHistory: Array.isArray(fp.payment.revisionHistory)
                    ? fp.payment.revisionHistory
                    : [],
                }
              : undefined,
          }))
      : [],
    smsSettings: (() => {
      const defSms = getDefaultSmsSettings();
      const rawSms = (raw.smsSettings || {}) as Partial<SmsSettingsConfig>;
      const validProviderId: SmsProviderId =
        rawSms.providerId && rawSms.providerId in SMS_PROVIDERS
          ? rawSms.providerId
          : 'faraz_sms';
      const activeProviderDef = SMS_PROVIDERS[validProviderId];

      const sanitizedConfigs: Partial<Record<SmsProviderId, SmsProviderProfileConfig>> = {};
      if (rawSms.providerConfigs && typeof rawSms.providerConfigs === 'object') {
        for (const [k, prof] of Object.entries(rawSms.providerConfigs)) {
          if (!(k in SMS_PROVIDERS) || !prof || typeof prof !== 'object') continue;
          const pid = k as SmsProviderId;
          const defProf = createDefaultProviderProfile(pid);
          sanitizedConfigs[pid] = {
            providerId: pid,
            customProviderTitle:
              typeof prof.customProviderTitle === 'string' ? prof.customProviderTitle : defProf.customProviderTitle,
            adapterType: prof.adapterType || defProf.adapterType,
            apiBaseUrl:
              typeof prof.apiBaseUrl === 'string' && prof.apiBaseUrl.trim()
                ? prof.apiBaseUrl.trim()
                : defProf.apiBaseUrl,
            username: typeof prof.username === 'string' ? prof.username : '',
            senderNumber: typeof prof.senderNumber === 'string' ? prof.senderNumber : '',
            authHeaderName:
              typeof prof.authHeaderName === 'string' ? prof.authHeaderName : defProf.authHeaderName,
            sendPath: typeof prof.sendPath === 'string' ? prof.sendPath : defProf.sendPath,
            creditPath: typeof prof.creditPath === 'string' ? prof.creditPath : defProf.creditPath,
            deliveryPath:
              typeof prof.deliveryPath === 'string' ? prof.deliveryPath : defProf.deliveryPath,
            supportsDeliveryCheck:
              typeof prof.supportsDeliveryCheck === 'boolean'
                ? prof.supportsDeliveryCheck
                : defProf.supportsDeliveryCheck,
            lastTestAt: prof.lastTestAt,
            lastTestSuccess: prof.lastTestSuccess,
            lastTestMessage: prof.lastTestMessage,
            lastTestCredit: prof.lastTestCredit,
          };
        }
      }

      const resolvedBaseUrl =
        typeof rawSms.apiBaseUrl === 'string' && rawSms.apiBaseUrl.trim()
          ? rawSms.apiBaseUrl.trim()
          : sanitizedConfigs[validProviderId]?.apiBaseUrl || activeProviderDef.defaultBaseUrl;

      const activeDefProf = createDefaultProviderProfile(validProviderId);
      sanitizedConfigs[validProviderId] = {
        ...activeDefProf,
        ...(sanitizedConfigs[validProviderId] || {}),
        providerId: validProviderId,
        customProviderTitle:
          typeof rawSms.customProviderTitle === 'string'
            ? rawSms.customProviderTitle
            : sanitizedConfigs[validProviderId]?.customProviderTitle,
        adapterType:
          rawSms.adapterType ||
          sanitizedConfigs[validProviderId]?.adapterType ||
          activeDefProf.adapterType,
        apiBaseUrl: resolvedBaseUrl,
        username:
          typeof rawSms.username === 'string'
            ? rawSms.username
            : sanitizedConfigs[validProviderId]?.username || '',
        senderNumber:
          typeof rawSms.senderNumber === 'string'
            ? rawSms.senderNumber
            : sanitizedConfigs[validProviderId]?.senderNumber || '',
        authHeaderName:
          typeof rawSms.authHeaderName === 'string'
            ? rawSms.authHeaderName
            : sanitizedConfigs[validProviderId]?.authHeaderName || activeDefProf.authHeaderName,
        sendPath:
          typeof rawSms.sendPath === 'string'
            ? rawSms.sendPath
            : sanitizedConfigs[validProviderId]?.sendPath || activeDefProf.sendPath,
        creditPath:
          typeof rawSms.creditPath === 'string'
            ? rawSms.creditPath
            : sanitizedConfigs[validProviderId]?.creditPath || activeDefProf.creditPath,
        deliveryPath:
          typeof rawSms.deliveryPath === 'string'
            ? rawSms.deliveryPath
            : sanitizedConfigs[validProviderId]?.deliveryPath || activeDefProf.deliveryPath,
        supportsDeliveryCheck:
          typeof rawSms.supportsDeliveryCheck === 'boolean'
            ? rawSms.supportsDeliveryCheck
            : sanitizedConfigs[validProviderId]?.supportsDeliveryCheck ??
              activeDefProf.supportsDeliveryCheck,
        lastTestAt: rawSms.lastTestAt ?? sanitizedConfigs[validProviderId]?.lastTestAt,
        lastTestSuccess:
          rawSms.lastTestSuccess ?? sanitizedConfigs[validProviderId]?.lastTestSuccess,
        lastTestMessage:
          rawSms.lastTestMessage ?? sanitizedConfigs[validProviderId]?.lastTestMessage,
        lastTestCredit: rawSms.lastTestCredit ?? sanitizedConfigs[validProviderId]?.lastTestCredit,
      };

      // تنها فیلدهای مجاز و غیرمحرمانه ذخیره و بازیابی می‌شوند (حذف کامل هرگونه کلید یا رمز احتمالی)
      return {
        enabled: Boolean(rawSms.enabled),
        providerId: validProviderId,
        customProviderTitle: sanitizedConfigs[validProviderId]?.customProviderTitle,
        adapterType: sanitizedConfigs[validProviderId]?.adapterType,
        apiBaseUrl: resolvedBaseUrl,
        username: sanitizedConfigs[validProviderId]?.username || '',
        senderNumber: sanitizedConfigs[validProviderId]?.senderNumber || '',
        authHeaderName: sanitizedConfigs[validProviderId]?.authHeaderName,
        sendPath: sanitizedConfigs[validProviderId]?.sendPath,
        creditPath: sanitizedConfigs[validProviderId]?.creditPath,
        deliveryPath: sanitizedConfigs[validProviderId]?.deliveryPath,
        supportsDeliveryCheck: sanitizedConfigs[validProviderId]?.supportsDeliveryCheck,
        templateText:
          typeof rawSms.templateText === 'string' && rawSms.templateText.trim()
            ? rawSms.templateText
            : defSms.templateText,
        autoPromptAfterPayment:
          typeof rawSms.autoPromptAfterPayment === 'boolean'
            ? rawSms.autoPromptAfterPayment
            : true,
        providerConfigs: sanitizedConfigs,
        lastTestAt: rawSms.lastTestAt,
        lastTestSuccess: rawSms.lastTestSuccess,
        lastTestMessage: rawSms.lastTestMessage,
        lastTestCredit: rawSms.lastTestCredit,
      };
    })(),
    smsHistory: Array.isArray(raw.smsHistory) ? raw.smsHistory : [],
  };
}

/**
 * مقایسه عددی Semantic Versioning (X.Y.Z) — جلوگیری از خطای مقایسه رشته‌ای مانند '1.29.0' < '1.7.0'
 */
export function compareSemver(a?: string, b?: string): number {
  const parse = (v?: string): [number, number, number] => {
    const cleaned = String(v || '0.0.0').replace(/^v/i, '').split('-')[0];
    const parts = cleaned.split('.').map((p) => {
      const n = Number.parseInt(p, 10);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    });
    return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
  };
  const [aMaj, aMin, aPat] = parse(a);
  const [bMaj, bMin, bPat] = parse(b);
  if (aMaj !== bMaj) return aMaj > bMaj ? 1 : -1;
  if (aMin !== bMin) return aMin > bMin ? 1 : -1;
  if (aPat !== bPat) return aPat > bPat ? 1 : -1;
  return 0;
}

const LOCAL_STORAGE_FALLBACK_KEY = 'parsian_payroll_snapshot_fallback_v1';
const PENDING_SAVE_KEY = LOCAL_STORAGE_FALLBACK_KEY + '_pending';
const LOCAL_STORAGE_MAX_CHARS = 3_800_000;

let cachedDbPromise: Promise<IDBDatabase> | null = null;

function openIndexedDB(): Promise<IDBDatabase> {
  if (cachedDbPromise) {
    return cachedDbPromise;
  }

  cachedDbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      cachedDbPromise = null;
      reject(new Error('IndexedDB در این مرورگر پشتیبانی نمی‌شود.'));
      return;
    }

    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onclose = () => {
          cachedDbPromise = null;
        };
        db.onversionchange = () => {
          db.close();
          cachedDbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        cachedDbPromise = null;
        reject(request.error);
      };
      request.onblocked = () => {
        cachedDbPromise = null;
        reject(new Error('IndexedDB blocked'));
      };
    } catch (err) {
      cachedDbPromise = null;
      reject(err);
    }
  });

  return cachedDbPromise;
}

// Validate before migration: defaults must never replace unreadable payroll records.
export function readPayrollSnapshot(raw: unknown): PayrollDatabaseSnapshot {
  if (!raw || typeof raw !== 'object') throw new Error('Invalid payroll snapshot');
  const data = raw as Partial<PayrollDatabaseSnapshot>;
  for (const key of ['employees', 'workshops', 'contracts', 'attendanceRecords', 'loans',
    'settlements', 'finalizedPayslips', 'salaryItemOverrides'] as const) {
    const rows = data[key];
    if (rows === undefined && key !== 'employees' && key !== 'workshops' &&
        key !== 'contracts' && key !== 'attendanceRecords' && data.version !== BUILD_APP_VERSION) continue;
    if (!Array.isArray(rows) || rows.some(row => !row || typeof row !== 'object' || Array.isArray(row))) {
      throw new Error('Invalid payroll collection: ' + key);
    }
    if (key !== 'attendanceRecords' &&
        rows.some(row => typeof row.id !== 'string' || !row.id.trim())) {
      throw new Error('Missing payroll record ID');
    }
  }
  if (data.attendanceRecords?.some(row => !row.employeeId || typeof row.employeeId !== 'string') ||
      data.finalizedPayslips?.some(row => !row.snapshot?.employee || !row.snapshot.attendance)) {
    throw new Error('Incomplete payroll history');
  }
  const result = runSafeDatabaseMigration({ ...data, loans: data.loans ?? [], settlements: data.settlements ?? [] });
  if (!result.ok) throw new Error('Payroll migration failed');
  return result.snapshot;
}

function saveToLocalStorageFallback(snapshot: PayrollDatabaseSnapshot): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const serialized = JSON.stringify(snapshot);
    if (serialized.length > LOCAL_STORAGE_MAX_CHARS) {
      // دیتای حجیم (مثلاً دارای تصاویر/مهرها) در IndexedDB ذخیره می‌شود تا QuotaExceeded باعث کندی UI نشود
      return false;
    }
    window.localStorage.setItem(LOCAL_STORAGE_FALLBACK_KEY, serialized);
    if (window.indexedDB) window.localStorage.setItem(PENDING_SAVE_KEY, snapshot.exportedAt);
    return true;
  } catch {
    return false;
  }
}

const PRE_MIGRATION_BACKUP_KEY = 'payroll_pre_migration_safety_snapshot_v1';

export interface PreMigrationBackupMeta {
  savedAtIso: string;
  fromVersion: string;
  toVersion: string;
  employeesCount: number;
  workshopsCount: number;
  payslipsCount: number;
}

interface StoredPreMigrationEnvelope {
  meta: PreMigrationBackupMeta;
  rawSnapshot: Partial<PayrollDatabaseSnapshot>;
}

export async function savePreMigrationSafetySnapshot(
  rawSnapshot: Partial<PayrollDatabaseSnapshot>,
  fromVersion?: string
): Promise<PreMigrationBackupMeta | null> {
  const meta: PreMigrationBackupMeta = {
    savedAtIso: new Date().toISOString(),
    fromVersion: String(fromVersion || rawSnapshot.version || 'نامشخص'),
    toVersion: BUILD_APP_VERSION,
    employeesCount: Array.isArray(rawSnapshot.employees) ? rawSnapshot.employees.length : 0,
    workshopsCount: Array.isArray(rawSnapshot.workshops) ? rawSnapshot.workshops.length : 0,
    payslipsCount: Array.isArray(rawSnapshot.finalizedPayslips)
      ? rawSnapshot.finalizedPayslips.length
      : 0,
  };
  const envelope: StoredPreMigrationEnvelope = { meta, rawSnapshot };
  try {
    const db = await openIndexedDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(envelope, PRE_MIGRATION_BACKUP_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('Failed to write pre-migration backup'));
      tx.onabort = () => reject(tx.error || new Error('Pre-migration backup transaction aborted'));
    });
    return meta;
  } catch {
    return null;
  }
}

export async function getPreMigrationSafetyBackupMeta(): Promise<PreMigrationBackupMeta | null> {
  try {
    const db = await openIndexedDB();
    return await new Promise<PreMigrationBackupMeta | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(PRE_MIGRATION_BACKUP_KEY);
      req.onsuccess = () => {
        const env = req.result as StoredPreMigrationEnvelope | undefined;
        resolve(env?.meta || null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function restorePreMigrationSafetySnapshot(): Promise<PayrollDatabaseSnapshot | null> {
  try {
    const db = await openIndexedDB();
    const env = await new Promise<StoredPreMigrationEnvelope | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(PRE_MIGRATION_BACKUP_KEY);
      req.onsuccess = () => resolve((req.result as StoredPreMigrationEnvelope) || null);
      req.onerror = () => resolve(null);
    });
    if (!env || !env.rawSnapshot) return null;
    const restored = readPayrollSnapshot(env.rawSnapshot);
    await savePayrollDatabase(restored);
    return restored;
  } catch {
    return null;
  }
}

/**
 * اجرای مهاجرت ایمن دیتابیس با پشتیبانی از بازگشت خودکار در صورت بروز خطای غیرمنتظره
 */
export function runSafeDatabaseMigration(raw: Partial<PayrollDatabaseSnapshot>): {
  ok: boolean;
  snapshot: PayrollDatabaseSnapshot;
  migratedFromVersion: string | null;
  error?: string;
} {
  const fromVer = typeof raw?.version === 'string' ? raw.version : null;
  try {
    const migrated = migrateDatabaseSnapshot(raw);
    if (!Array.isArray(migrated.employees) || !Array.isArray(migrated.workshops)) {
      throw new Error('ساختار خروجی مهاجرت پایگاه داده نامعتبر است.');
    }
    return {
      ok: true,
      snapshot: migrated,
      migratedFromVersion: fromVer && fromVer !== BUILD_APP_VERSION ? fromVer : null,
    };
  } catch (err) {
    return {
      ok: false,
      snapshot: getDefaultSnapshot(),
      migratedFromVersion: fromVer,
      error: err instanceof Error ? err.message : 'خطا در مهاجرت پایگاه داده',
    };
  }
}

async function legacySource(strict = false): Promise<Partial<PayrollDatabaseSnapshot> | null> {
  const local = () => {
    const text = window.localStorage.getItem(LOCAL_STORAGE_FALLBACK_KEY);
    if (text === null) return null;
    const value = JSON.parse(text);
    if (!value || typeof value !== 'object') throw new Error('Invalid local recovery data');
    return value;
  };
  if (!window.indexedDB) {
    if (strict) throw new Error('Cannot verify legacy storage');
    return local();
  }
  const db = await openIndexedDB();
  const raw = await new Promise<Partial<PayrollDatabaseSnapshot> | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const request = tx.objectStore(STORE_NAME).get(SNAPSHOT_KEY);
    tx.oncomplete = () => resolve(request.result);
    tx.onerror = () => reject(tx.error || new Error('IndexedDB read failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB read aborted'));
  });
  // Only an absent key is a clean install. On errors leave both copies untouched.
  if (raw === undefined) {
    const recovery = local();
    const pending = strict && window.localStorage.getItem(PENDING_SAVE_KEY);
    if (pending && recovery?.exportedAt !== pending) throw new Error('Pending recovery unavailable');
    return recovery;
  }
  let pending: string | null = null;
  try { pending = window.localStorage.getItem(PENDING_SAVE_KEY); }
  catch (error) { if (strict) throw error; }
  if (pending && (!raw?.exportedAt || pending > raw.exportedAt)) {
    const recovery = local();
    if (recovery?.exportedAt === pending) return recovery;
    if (strict) throw new Error('Missing pending save');
  }
  if (!raw) throw new Error('Invalid stored data');
  return raw;
}

export async function loadDatabaseFromIndexedDB(): Promise<PayrollDatabaseSnapshot> {
  if (typeof window === 'undefined') return getDefaultSnapshot();
  const raw = await legacySource();
  if (!raw) return getDefaultSnapshot();
  const snapshot = readPayrollSnapshot(raw);
  if (raw.version && raw.version !== BUILD_APP_VERSION) {
    await savePreMigrationSafetySnapshot(raw, raw.version);
  }
  return snapshot;
}

let sqlite: SQLiteSession | undefined;
let opening: Promise<PayrollDatabaseSnapshot> | undefined;

export async function loadPayrollDatabase(): Promise<PayrollDatabaseSnapshot> {
  if (!nativePlatform()) return loadDatabaseFromIndexedDB();
  if (opening) return opening;
  opening = (async () => {
    const session = new SQLiteSession(await connectNativeStore());
    const loaded = await session.load(window.localStorage, () => legacySource(true), getDefaultSnapshot, readPayrollSnapshot);
    sqlite = session;
    return loaded;
  })();
  try { return await opening; } finally { opening = undefined; }
}

let activeWrite: Promise<void> | undefined;
let pendingQueuedSnapshot: PayrollDatabaseSnapshot | null = null;
let debounceTimerId: ReturnType<typeof setTimeout> | null = null;
let debouncedSnapshot: PayrollDatabaseSnapshot | null = null;

async function commitSingleSnapshot(
  snapshot: PayrollDatabaseSnapshot
): Promise<void> {
  const updated: PayrollDatabaseSnapshot = {
    ...snapshot,
    version: BUILD_APP_VERSION,
    exportedAt: new Date().toISOString(),
  };
  if (sqlite) return sqlite.save(updated);
  if (nativePlatform()) throw new Error('SQLite not ready');
  const fallbackSaved = saveToLocalStorageFallback(updated);
  if (!window.indexedDB && fallbackSaved) return;
  try {
    const db = await openIndexedDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(updated, SNAPSHOT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB write error'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB write aborted'));
    });
    try {
      if (window.localStorage.getItem(PENDING_SAVE_KEY) === updated.exportedAt)
        window.localStorage.removeItem(PENDING_SAVE_KEY);
    } catch { /* The primary transaction already committed. */ }
  } catch (error) {
    cachedDbPromise = null;
    throw error;
  }
}

/**
 * ذخیره ایمن و ترتیبی (Serialized + Coalesced) در پایگاه داده فعال
 * - از هم‌پوشانی و بازنویسی داده جدید با داده قدیمی (Write Race Condition) جلوگیری می‌کند
 * - پیش از اتمام کامل تراکنش (tx.oncomplete) وضعیت ذخیره را پایان‌یافته تلقی نمی‌کند
 */
export function savePayrollDatabase(snapshot: PayrollDatabaseSnapshot): Promise<void> {
  pendingQueuedSnapshot = snapshot;
  if (!activeWrite) activeWrite = drainWrites();
  return activeWrite;
}

/** @deprecated Call savePayrollDatabase to use the active store. */
export const saveDatabaseToIndexedDB = savePayrollDatabase;

async function drainWrites(): Promise<void> {
  try {
    while (pendingQueuedSnapshot) {
      const next = pendingQueuedSnapshot;
      pendingQueuedSnapshot = null;
      try {
        await commitSingleSnapshot(next);
      } catch (error) {
        // A newer full snapshot supersedes this one, including after a write error.
        if (!pendingQueuedSnapshot) throw error;
      }
    }
  } finally {
    activeWrite = undefined;
  }
}

let reportWriteFailure: ((failed: boolean) => void) | undefined;

/**
 * زمان‌بندی ذخیره با Debounce کوتاه جهت جلوگیری از فریز شدن رابط کاربری در ویرایش‌های پی‌درپی
 */
export function scheduleDatabaseSave(
  snapshot: PayrollDatabaseSnapshot,
  delayMs = 180,
  onFailureChange?: (failed: boolean) => void
): void {
  reportWriteFailure = onFailureChange;
  debouncedSnapshot = snapshot;
  if (debounceTimerId !== null) {
    clearTimeout(debounceTimerId);
  }
  if (sqlite) flushDatabaseSave();
  else debounceTimerId = setTimeout(flushDatabaseSave, delayMs);
}

/**
 * تخلیه و ذخیره فوری تغییرات در صف (هنگام بستن صفحه یا خروج از تب مرورگر)
 */
export function flushDatabaseSave(): void {
  if (debounceTimerId !== null) {
    clearTimeout(debounceTimerId);
    debounceTimerId = null;
  }
  if (debouncedSnapshot) {
    const snap = debouncedSnapshot;
    debouncedSnapshot = null;
    const report = reportWriteFailure;
    reportWriteFailure = undefined;
    void savePayrollDatabase(snap).then(() => report?.(false), () => report?.(true));
  }
}

export function hasPendingNativeWrite() { return !!sqlite && !!activeWrite; }
