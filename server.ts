import { parseSeniorityTable, senioritySource } from './src/utils/seniorityOnline';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '15mb' }));

const OFFICIAL_PRIORITY_SOURCES = [
  { priority: 1, title: 'وزارت تعاون، کار و رفاه اجتماعی (mcls.gov.ir)', url: 'https://www.mcls.gov.ir', role: 'بخشنامه‌های دستمزد، حق مسکن، بن کارگری و پایه سنوات' },
  { priority: 2, title: 'شورای عالی کار جمهوری اسلامی ایران', url: 'https://www.mcls.gov.ir', role: 'مصوبات حداقل دستمزد روزانه، ماهانه و فوق‌العاده‌های قانونی' },
  { priority: 3, title: 'سازمان تأمین اجتماعی (tamin.ir)', url: 'https://www.tamin.ir', role: 'نرخ‌های حق بیمه، سقف دستمزد مشمول کسر حق بیمه و ضوابط حق اولاد' },
  { priority: 4, title: 'سازمان امور مالیاتی کشور (intamedia.ir)', url: 'https://www.intamedia.ir', role: 'سقف معافیت مالیاتی سالانه/ماهانه و جدول پلکانی مالیات حقوق' },
  { priority: 5, title: 'مصوبات هیئت وزیران و سامانه ملی قوانین (qavanin.ir)', url: 'https://qavanin.ir', role: 'تصویب‌نامه کمک‌هزینه مسکن و قانون بودجه کل کشور' },
];

// Official reference circulars baseline (strictly per year, never mixing years)
const OFFICIAL_CIRCULARS: Record<number, Record<string, any>> = {
  1403: {
    year: 1403,
    minDailyWage: 238872,
    minMonthlyWage: 7166184,
    hourlyWage: 32573,
    baseWeeklyHours: 44,
    baseMonthlyHours: 220,
    housingAllowance: 900000,
    groceryAllowance: 1400000,
    marriageAllowance: 500000,
    childAllowancePerChild: 716618,
    maxChildrenAllowanceCount: 'بدون محدودیت تعداد فرزند (ماده ۲۱ قانون حمایت از خانواده و جوانی جمعیت)',
    dailySeveranceBase: 7000,
    monthlySeveranceBase: 210000,
    workerInsuranceRate: 7,
    employerInsuranceRate: 20,
    unemploymentInsuranceRate: 3,
    maxInsuredDailyMultiplier: 7,
    maxInsuredDailyCeiling: 238872 * 7,
    maxInsuredMonthlyCeiling: 7166184 * 7,
    insurabilityRulesSummary: 'کلیه مزایای نقدی مستمر به استثنای حق اولاد، مأموریت و سنوات پایان خدمت (ماده ۳۰ و ۳۹ قانون تأمین اجتماعی)',
    taxExemptionAnnualCeiling: 144000000,
    taxExemptionMonthlyCeiling: 12000000,
    taxBrackets: [
      { upToMonthly: 16500000, ratePercent: 10 },
      { upToMonthly: 27000000, ratePercent: 15 },
      { upToMonthly: 40000000, ratePercent: 20 },
      { upToMonthly: null, ratePercent: 30 },
    ],
    taxBracketsSummary: 'تا ۱۲ میلیون معاف | ۱۲ تا ۱۶.۵ میلیون: ۱۰٪ | ۱۶.۵ تا ۲۷ میلیون: ۱۵٪ | ۲۷ تا ۴۰ میلیون: ۲۰٪ | مازاد بر ۴۰ میلیون: ۳۰٪',
    taxCalculationMethodSummary: 'محاسبه پلکانی ماهانه پس از کسر ۷٪ بیمه سهم کارگر معاف از مالیات (مواد ۸۴، ۸۵ و ۱۳۷ ق.م.م)',
    overtimeCoefficient: 1.4,
    overtimeRatePercent: 40,
    fridayWorkCoefficient: 1.4,
    fridayWorkRatePercent: 40,
    officialHolidayWorkRatePercent: 40,
    officialHolidayWorkCoefficient: 1.4,
    officialHolidayWorkRules: 'کار در تعطیلات رسمی با توافق طرفین مشمول ۴۰٪ فوق‌العاده مازاد بر مزد ساعت عادی (ضریب ۱.۴) طبق مواد ۵۹ و ۶۳ قانون کار',
    nightShiftRatePercent: 35,
    shiftWorkRatePercent: 15,
    shiftWorkRatesSummary: 'صبح و عصر: ۱۰٪ | صبح، عصر و شب: ۱۵٪ | صبح و شب یا عصر و شب: ۲۲.۵٪ (ماده ۵۶ قانون کار)',
    normalHourCalcBasis: 'مزد روزانه تقسیم بر ۷.۳۳۳۳ ساعت (یا مزد ماهانه تقسیم بر ۲۲۰ ساعت مبنا)',
    overtimeHourCalcBasis: 'نرخ یک ساعت کار عادی × ۱.۴ (۴۰٪ فوق‌العاده مازاد طبق ماده ۵۹ قانون کار)',
    undertimeHourCalcBasis: 'نرخ یک ساعت کار عادی ضربدر ساعات کسری قابل کسر منتسب به کارمند',
    annualLeaveCalcBasis: 'یک ماه در سال شامل ۲۶ روز کاری (معادل ۱۹۰.۶۷ ساعت تمام‌وقت) با احتساب ۴ جمعه با مزد (ماده ۶۴ قانون کار)',
    missionCalcBasis: 'حداقل معادل یک روز مزد ثابت و مزایای مستمر کارگر و نه کمتر از حداقل مصوب بخشنامه (ماده ۴۶ قانون کار)',
    missionDailyMin: 250000,
    minServiceMonthsForChildAllowance: 'حداقل ۷۲۰ روز (۲۴ ماه) سابقه پرداخت حق بیمه نزد سازمان تأمین اجتماعی (ماده ۸۶ ق.ت.ا)',
    childAgeAndEducationRules: 'فرزندان زیر ۱۸ سال تمام، یا منحصراً مشغول به تحصیل در مراکز رسمی، یا معلول ازکارافتاده کلی',
    specialLegalLimitations: 'رعایت سقف ۴ ساعت اضافه‌کاری در روز (ماده ۵۹)، ممنوعیت کسر کسری ناشی از کمبود شیفت کارفرما و حفظ امنیت شغلی',
    standardDailyHours: 7.3333,
    entryStatus: 'official_source',
    sourceReference: 'وزارت تعاون، کار و رفاه اجتماعی — مصوبه شورای عالی کار، سازمان تأمین اجتماعی و سازمان امور مالیاتی (۱۴۰۳)',
    circularNumber: 'بخشنامه مزد ۱۴۰۳ / شماره ۲۳۵۹۸۱',
    effectiveDate: '۱۴۰۳/۰۱/۰۱',
    summaryText: 'بخشنامه رسمی مزد ۱۴۰۳ شورای عالی کار و جدول معافیت مالیاتی قانون بودجه ۱۴۰۳.'
  },
  1404: {
    year: 1404,
    minDailyWage: 346365,
    minMonthlyWage: 10390968,
    hourlyWage: 47231,
    baseWeeklyHours: 44,
    baseMonthlyHours: 220,
    housingAllowance: 9000000,
    groceryAllowance: 12000000,
    marriageAllowance: 500000,
    childAllowancePerChild: 3000000,
    maxChildrenAllowanceCount: 'بدون محدودیت تعداد فرزند (ماده ۲۱ قانون حمایت از خانواده و جوانی جمعیت)',
    dailySeveranceBase: 100000,
    monthlySeveranceBase: 3000000,
    workerInsuranceRate: 7,
    employerInsuranceRate: 20,
    unemploymentInsuranceRate: 3,
    maxInsuredDailyMultiplier: 7,
    maxInsuredDailyCeiling: 346365 * 7,
    maxInsuredMonthlyCeiling: 10390968 * 7,
    insurabilityRulesSummary: 'کلیه مزایای نقدی مستمر به استثنای حق اولاد، مأموریت و سنوات پایان خدمت (ماده ۳۰ و ۳۹ قانون تأمین اجتماعی)',
    taxExemptionAnnualCeiling: 370800000,
    taxExemptionMonthlyCeiling: 30900000,
    taxBrackets: [
      { upToMonthly: 55000000, ratePercent: 10 },
      { upToMonthly: 75000000, ratePercent: 15 },
      { upToMonthly: 100000000, ratePercent: 20 },
      { upToMonthly: null, ratePercent: 30 },
    ],
    taxBracketsSummary: 'تا ۳۰.۹ میلیون معاف | ۳۰.۹ تا ۵۵ میلیون: ۱۰٪ | ۵۵ تا ۷۵ میلیون: ۱۵٪ | ۷۵ تا ۱۰۰ میلیون: ۲۰٪ | مازاد بر ۱۰۰ میلیون: ۳۰٪',
    taxCalculationMethodSummary: 'محاسبه پلکانی ماهانه پس از کسر ۷٪ بیمه سهم کارگر معاف از مالیات (مواد ۸۴، ۸۵ و ۱۳۷ ق.م.م)',
    overtimeCoefficient: 1.4,
    overtimeRatePercent: 40,
    fridayWorkCoefficient: 1.4,
    fridayWorkRatePercent: 40,
    officialHolidayWorkRatePercent: 40,
    officialHolidayWorkCoefficient: 1.4,
    officialHolidayWorkRules: 'کار در تعطیلات رسمی با توافق طرفین مشمول ۴۰٪ فوق‌العاده مازاد بر مزد ساعت عادی (ضریب ۱.۴) طبق مواد ۵۹ و ۶۳ قانون کار',
    nightShiftRatePercent: 35,
    shiftWorkRatePercent: 15,
    shiftWorkRatesSummary: 'صبح و عصر: ۱۰٪ | صبح، عصر و شب: ۱۵٪ | صبح و شب یا عصر و شب: ۲۲.۵٪ (ماده ۵۶ قانون کار)',
    normalHourCalcBasis: 'مزد روزانه قرارداد تقسیم بر ساعات کار عادی روزانه قرارداد (۷.۳۳۳۳ ساعت تمام‌وقت)',
    overtimeHourCalcBasis: 'نرخ یک ساعت کار عادی × ۱.۴ (۴۰٪ فوق‌العاده مازاد طبق ماده ۵۹ قانون کار)',
    undertimeHourCalcBasis: 'نرخ یک ساعت کار عادی ضربدر ساعات کسری قابل کسر منتسب به کارمند',
    annualLeaveCalcBasis: 'یک ماه در سال شامل ۲۶ روز کاری (معادل ۱۹۰.۶۷ ساعت تمام‌وقت) با احتساب ۴ جمعه با مزد (ماده ۶۴ قانون کار)',
    missionCalcBasis: 'حداقل معادل یک روز مزد ثابت و مزایای مستمر کارگر و نه کمتر از حداقل مصوب بخشنامه (ماده ۴۶ قانون کار)',
    missionDailyMin: 350000,
    minServiceMonthsForChildAllowance: 'حداقل ۷۲۰ روز (۲۴ ماه) سابقه پرداخت حق بیمه نزد سازمان تأمین اجتماعی (ماده ۸۶ ق.ت.ا)',
    childAgeAndEducationRules: 'فرزندان زیر ۱۸ سال تمام، یا منحصراً مشغول به تحصیل در مراکز رسمی، یا معلول ازکارافتاده کلی',
    specialLegalLimitations: 'رعایت سقف ۴ ساعت اضافه‌کاری در روز (ماده ۵۹)، ممنوعیت کسر کسری ناشی از کمبود شیفت کارفرما و حفظ امنیت شغلی',
    standardDailyHours: 7.3333,
    entryStatus: 'official_source',
    sourceReference: 'وزارت تعاون، کار و رفاه اجتماعی — مصوبه شورای عالی کار، سازمان تأمین اجتماعی و سازمان امور مالیاتی (۱۴۰۴)',
    circularNumber: 'بخشنامه مزد ۱۴۰۴ / شماره ۲۴۸۹۱۵',
    effectiveDate: '۱۴۰۴/۰۱/۰۱',
    summaryText: 'بخشنامه رسمی مزد ۱۴۰۴ شورای عالی کار، ضوابط حق بیمه سازمان تأمین اجتماعی و سقف معافیت مالیاتی سال ۱۴۰۴.'
  },
  1405: {
    year: 1405,
    minDailyWage: 554185,
    minMonthlyWage: 16625550,
    hourlyWage: 75571,
    baseWeeklyHours: 44,
    baseMonthlyHours: 220,
    housingAllowance: 3000000,
    groceryAllowance: 2200000,
    marriageAllowance: 1000000,
    childAllowancePerChild: 1662555,
    maxChildrenAllowanceCount: 'بدون محدودیت تعداد فرزند (ماده ۲۱ قانون حمایت از خانواده و جوانی جمعیت)',
    dailySeveranceBase: 16667,
    monthlySeveranceBase: 500000,
    workerInsuranceRate: 7,
    employerInsuranceRate: 20,
    unemploymentInsuranceRate: 3,
    maxInsuredDailyMultiplier: 7,
    maxInsuredDailyCeiling: 554185 * 7,
    maxInsuredMonthlyCeiling: 16625550 * 7,
    insurabilityRulesSummary: 'کلیه مزایای نقدی مستمر به استثنای حق اولاد، مأموریت و سنوات پایان خدمت (ماده ۳۰ و ۳۹ قانون تأمین اجتماعی)',
    taxExemptionAnnualCeiling: 432000000,
    taxExemptionMonthlyCeiling: 36000000,
    taxBrackets: [
      { upToMonthly: 65000000, ratePercent: 10 },
      { upToMonthly: 90000000, ratePercent: 15 },
      { upToMonthly: 120000000, ratePercent: 20 },
      { upToMonthly: null, ratePercent: 30 },
    ],
    taxBracketsSummary: 'تا ۳۶ میلیون معاف | ۳۶ تا ۶۵ میلیون: ۱۰٪ | ۶۵ تا ۹۰ میلیون: ۱۵٪ | ۹۰ تا ۱۲۰ میلیون: ۲۰٪ | مازاد بر ۱۲۰ میلیون: ۳۰٪',
    taxCalculationMethodSummary: 'محاسبه پلکانی ماهانه پس از کسر ۷٪ بیمه سهم کارگر معاف از مالیات (مواد ۸۴، ۸۵ و ۱۳۷ ق.م.م)',
    overtimeCoefficient: 1.4,
    overtimeRatePercent: 40,
    fridayWorkCoefficient: 1.4,
    fridayWorkRatePercent: 40,
    officialHolidayWorkRatePercent: 40,
    officialHolidayWorkCoefficient: 1.4,
    officialHolidayWorkRules: 'کار در تعطیلات رسمی با توافق طرفین مشمول ۴۰٪ فوق‌العاده مازاد بر مزد ساعت عادی (ضریب ۱.۴) طبق مواد ۵۹ و ۶۳ قانون کار',
    nightShiftRatePercent: 35,
    shiftWorkRatePercent: 10,
    shiftWorkRatesSummary: 'صبح و عصر: ۱۰٪ | صبح، عصر و شب: ۱۵٪ | صبح و شب یا عصر و شب: ۲۲.۵٪ (ماده ۵۶ قانون کار)',
    normalHourCalcBasis: 'مزد روزانه قرارداد تقسیم بر ساعات کار عادی روزانه قرارداد (۷.۳۳۳۳ ساعت تمام‌وقت)',
    overtimeHourCalcBasis: 'نرخ یک ساعت کار عادی × ۱.۴ (۴۰٪ فوق‌العاده مازاد طبق ماده ۵۹ قانون کار)',
    undertimeHourCalcBasis: 'نرخ یک ساعت کار عادی ضربدر ساعات کسری قابل کسر منتسب به کارمند',
    annualLeaveCalcBasis: 'یک ماه در سال شامل ۲۶ روز کاری (معادل ۱۹۰.۶۷ ساعت تمام‌وقت) با احتساب ۴ جمعه با مزد (ماده ۶۴ قانون کار)',
    missionCalcBasis: 'حداقل معادل یک روز مزد ثابت و مزایای مستمر کارگر و نه کمتر از حداقل مصوب بخشنامه (ماده ۴۶ قانون کار)',
    missionDailyMin: 450000,
    minServiceMonthsForChildAllowance: 'حداقل ۷۲۰ روز (۲۴ ماه) سابقه پرداخت حق بیمه نزد سازمان تأمین اجتماعی (ماده ۸۶ ق.ت.ا)',
    childAgeAndEducationRules: 'فرزندان زیر ۱۸ سال تمام، یا منحصراً مشغول به تحصیل در مراکز رسمی، یا معلول ازکارافتاده کلی',
    specialLegalLimitations: 'رعایت سقف ۴ ساعت اضافه‌کاری در روز (ماده ۵۹)، ممنوعیت کسر کسری ناشی از کمبود شیفت کارفرما و حفظ امنیت شغلی',
    standardDailyHours: 7.3333,
    entryStatus: 'official_source',
    sourceReference: 'وزارت تعاون، کار و رفاه اجتماعی — مصوبه شورای عالی کار، سازمان تأمین اجتماعی و سازمان امور مالیاتی (۱۴۰۵)',
    circularNumber: 'بخشنامه مزد ۱۴۰۵ / شماره ۳۱۰۴۵۲',
    effectiveDate: '۱۴۰۵/۰۱/۰۱',
    summaryText: 'دریافت کامل ۳۷ ردیف قانونی سال ۱۴۰۵ از مراجع رسمی (حداقل مزد روزانه ۵۵۴,۱۸۵ تومان، مزد ماهانه ۱۶,۶۲۵,۵۵۰ تومان، پایه سنوات روزانه ۱۶,۶۶۷ تومان و ماهانه ۳۰ روزه ۵۰۰,۰۰۰ تومان، حق مسکن ۳,۰۰۰,۰۰۰ تومان، بن کارگری ۲,۲۰۰,۰۰۰ تومان، حق تأهل ۱,۰۰۰,۰۰۰ تومان و سقف معافیت مالیاتی ماهانه ۳۶,۰۰۰,۰۰۰ تومان).'
  }
};

app.get('/api/seniority/:year', async (req, res) => {
  if (!/^(1404|1405)$/.test(req.params.year)) return res.sendStatus(400);
  try {
    const source = await fetch(senioritySource, { signal: AbortSignal.timeout(15000), redirect:'error' });
    if (!source.ok) throw new Error();
    res.set('Cache-Control','no-store').json(parseSeniorityTable(await source.text(), Number(req.params.year)));
  } catch {
    res.status(502).json({error:'دریافت جدول معتبر امکان‌پذیر نشد.'});
  }
});

// API 1: Check and extract latest annual labor law updates for the selected year
app.post('/api/laws/check-update', async (req, res) => {
  const targetYear = Number(req.body?.year) || 1405;
  const officialRecord = OFFICIAL_CIRCULARS[targetYear];

  if (!officialRecord) {
    return res.status(404).json({
      success: false,
      mode: 'not_published_yet',
      year: targetYear,
      error: `بخشنامه رسمی مصوب شورای عالی کار، سازمان تأمین اجتماعی و سازمان امور مالیاتی برای سال مالی ${targetYear} هنوز از سوی مراجع رسمی منتشر نشده است. داده‌های فعلی بدون تغییر حفظ شدند و هیچ عدد حدسی یا مربوط به سال قبل جایگزین نگردید.`,
      officialLinks: OFFICIAL_PRIORITY_SOURCES,
    });
  }

  return res.json({
    success: true,
    mode: 'official_registry',
    year: targetYear,
    proposedLaw: officialRecord,
    officialLinks: OFFICIAL_PRIORITY_SOURCES,
  });
});

app.get('/api/laws/check-update', async (req, res) => {
  const targetYear = Number(req.query.year) || 1405;
  const officialRecord = OFFICIAL_CIRCULARS[targetYear];

  if (!officialRecord) {
    return res.status(404).json({
      success: false,
      mode: 'not_published_yet',
      year: targetYear,
      error: `بخشنامه رسمی مصوب شورای عالی کار، سازمان تأمین اجتماعی و سازمان امور مالیاتی برای سال مالی ${targetYear} هنوز از سوی مراجع رسمی منتشر نشده است. داده‌های فعلی بدون تغییر حفظ شدند.`,
      officialLinks: OFFICIAL_PRIORITY_SOURCES,
    });
  }

  return res.json({
    success: true,
    mode: 'official_registry',
    year: targetYear,
    proposedLaw: officialRecord,
    officialLinks: OFFICIAL_PRIORITY_SOURCES,
  });
});

// ============================================================================
// API 2: Secure SMS Gateway Proxy (Multi-Provider Adapter & Scoped Credentials)
// Secrets stay exclusively on the server (process.env.SMS_API_KEY or server RAM)
// ============================================================================
const ALLOWED_SMS_HOSTS = [
  'edge.ippanel.com',
  'api2.ippanel.com',
  'rest.ippanel.com',
  'ippanel.com',
  'farazsms.com',
  'api.farazsms.com',
  'modirpayamak.com',
  'api.modirpayamak.com',
  'tabansms.com',
  'api.tabansms.com',
  'api.sms.ir',
  'ws.sms.ir',
  'sms.ir',
  'rest.payamak-panel.com',
  'api.payamak-panel.com',
  'console.melipayamak.com',
  'melipayamak.com',
  'api.kavenegar.com',
];

const runtimeSmsCredentialsByProvider: Record<string, string> = {};

function normalizeProviderKey(raw?: unknown): string {
  const id = String(raw || 'faraz_sms').trim().toLowerCase();
  return /^[a-z0-9_-]{2,32}$/.test(id) ? id : 'faraz_sms';
}

function resolveServerSmsApiKey(providerIdRaw?: unknown): {
  key: string;
  source: 'env' | 'server_memory' | 'none';
} {
  const providerId = normalizeProviderKey(providerIdRaw);
  const specificKey = String(runtimeSmsCredentialsByProvider[providerId] || '').trim();
  if (specificKey.length >= 6) {
    return { key: specificKey, source: 'server_memory' };
  }
  const envKey = String(process.env.SMS_API_KEY || '').trim();
  if (envKey.length >= 6 && (providerId === 'faraz_sms' || providerId === 'ippanel')) {
    return { key: envKey, source: 'env' };
  }
  // Backward-compatible fallback for default faraz_sms key if shared IPPanel family
  if (
    (providerId === 'ippanel' || providerId === 'modirpayamak' || providerId === 'tabannegar') &&
    String(runtimeSmsCredentialsByProvider.faraz_sms || '').trim().length >= 6
  ) {
    return { key: String(runtimeSmsCredentialsByProvider.faraz_sms).trim(), source: 'server_memory' };
  }
  return { key: '', source: 'none' };
}

function scrubSecretFromText(raw: string, secret: string): string {
  let clean = String(raw || '').trim();
  if (secret && secret.length >= 5) {
    clean = clean.split(secret).join('[***]');
  }
  clean = clean.replace(/(Bearer\s+|AccessKey\s+|Authorization[:=]\s*|X-API-KEY[:=]\s*)[^\s"',;]+/gi, '$1[***]');
  return clean.slice(0, 320);
}

function validateOutboundSmsUrl(rawUrl: string): { valid: boolean; normalizedUrl: string; error?: string } {
  const candidate = String(rawUrl || process.env.SMS_API_BASE_URL || 'https://edge.ippanel.com/v1')
    .trim()
    .replace(/\/+$/, '');
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') {
      return { valid: false, normalizedUrl: '', error: 'آدرس درگاه پیامک باید با پروتکل امن HTTPS باشد.' };
    }
    if (parsed.username || parsed.password) {
      return { valid: false, normalizedUrl: '', error: 'قرار دادن اطلاعات احراز هویت در آدرس URL مجاز نیست.' };
    }
    if (parsed.port && parsed.port !== '443') {
      return { valid: false, normalizedUrl: '', error: 'تنها پورت استاندارد HTTPS (443) برای درگاه پیامک مجاز است.' };
    }
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    const isBlockedLocal =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '::' ||
      host.startsWith('10.') ||
      host.startsWith('127.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80:') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);
    if (isBlockedLocal) {
      return { valid: false, normalizedUrl: '', error: 'آدرس شبکه داخلی برای ارسال پیامک مجاز نیست.' };
    }
    const allowed = ALLOWED_SMS_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
    if (!allowed) {
      return { valid: false, normalizedUrl: '', error: `دامنه «${host}» در فهرست درگاه‌های مجاز پیامک نیست.` };
    }
    return {
      valid: true,
      normalizedUrl: `${parsed.origin}${parsed.pathname}${parsed.search}`.replace(/\/+$/, ''),
    };
  } catch {
    return { valid: false, normalizedUrl: '', error: 'فرمت آدرس API سرویس پیامکی معتبر نیست.' };
  }
}

app.get('/api/sms/status', (req, res) => {
  const providerId = normalizeProviderKey(req.query?.providerId);
  const resolved = resolveServerSmsApiKey(providerId);
  return res.json({
    providerId,
    hasCredential: resolved.source !== 'none',
    source: resolved.source,
    envConfigured: resolved.source === 'env',
  });
});

app.post('/api/sms/credentials', (req, res) => {
  const providerId = normalizeProviderKey(req.body?.providerId);
  const apiKey = String(req.body?.apiKey || '').trim();
  if (apiKey.length < 6 || apiKey.length > 512) {
    return res.status(400).json({
      ok: false,
      error: 'کلید دسترسی / رمز وب‌سرویس باید بین ۶ تا ۵۱۲ کاراکتر باشد.',
    });
  }
  runtimeSmsCredentialsByProvider[providerId] = apiKey;
  const resolved = resolveServerSmsApiKey(providerId);
  return res.json({
    ok: true,
    providerId,
    hasCredential: true,
    source: resolved.source,
  });
});

app.delete('/api/sms/credentials', (req, res) => {
  const providerId = normalizeProviderKey(req.body?.providerId || req.query?.providerId);
  delete runtimeSmsCredentialsByProvider[providerId];
  const resolved = resolveServerSmsApiKey(providerId);
  return res.json({
    ok: true,
    providerId,
    hasCredential: resolved.source !== 'none',
    source: resolved.source,
  });
});

// Unified multi-provider outbound proxy: injects secret server-side without ever exposing it to the client
app.post('/api/sms/proxy-request', async (req, res) => {
  const providerId = normalizeProviderKey(req.body?.providerId);
  const resolved = resolveServerSmsApiKey(providerId);
  if (!resolved.key) {
    return res.status(400).json({
      ok: false,
      status: 401,
      error: 'کلید دسترسی (API Key) یا رمز وب‌سرویس برای این سرویس‌دهنده ثبت نشده است.',
    });
  }

  const urlCheck = validateOutboundSmsUrl(req.body?.url);
  if (!urlCheck.valid) {
    return res.status(400).json({ ok: false, status: 400, error: urlCheck.error });
  }

  const method = String(req.body?.method || 'GET').toUpperCase() === 'POST' ? 'POST' : 'GET';
  const authMode = String(req.body?.authMode || 'authorization_header');
  const customHeaderName = String(req.body?.customHeaderName || '').trim();
  const username = String(req.body?.username || '').trim();

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (authMode === 'x_api_key_header') {
    headers['X-API-KEY'] = resolved.key;
  } else if (authMode === 'custom_header' && /^[A-Za-z0-9-]{2,40}$/.test(customHeaderName)) {
    headers[customHeaderName] = resolved.key;
  } else if (authMode !== 'body_password') {
    headers.Authorization = resolved.key;
  }

  let bodyStr: string | undefined;
  if (method === 'POST') {
    headers['Content-Type'] = 'application/json';
    const rawBody =
      req.body?.body && typeof req.body.body === 'object' ? { ...req.body.body } : {};
    if (authMode === 'body_password') {
      if (username) rawBody.username = username;
      rawBody.password = resolved.key;
    }
    bodyStr = JSON.stringify(rawBody);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const upstream = await fetch(urlCheck.normalizedUrl, {
      method,
      headers,
      body: bodyStr,
      signal: controller.signal,
    });

    const rawText = await upstream.text();
    const safeRawText =
      resolved.key.length >= 5 ? rawText.split(resolved.key).join('[***]') : rawText;
    let parsedData: any = undefined;
    try {
      parsedData = safeRawText ? JSON.parse(safeRawText) : undefined;
    } catch {
      parsedData = { raw: scrubSecretFromText(safeRawText, resolved.key) };
    }

    return res.json({
      ok: upstream.ok,
      status: upstream.status,
      data: parsedData,
      error: upstream.ok
        ? undefined
        : scrubSecretFromText(`خطای HTTP ${upstream.status} از درگاه پیامک`, resolved.key),
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      status: 0,
      error: scrubSecretFromText(
        err instanceof Error ? `خطا در ارتباط با درگاه پیامک: ${err.message}` : 'خطای ارتباطی با درگاه پیامک.',
        resolved.key
      ),
    });
  } finally {
    clearTimeout(timeout);
  }
});

app.post('/api/sms/test-connection', async (req, res) => {
  const providerId = normalizeProviderKey(req.body?.providerId);
  const resolved = resolveServerSmsApiKey(providerId);
  if (!resolved.key) {
    return res.status(400).json({
      ok: false,
      message: 'کلید دسترسی (API Key) سرویس پیامکی ثبت نشده است.',
    });
  }
  const urlCheck = validateOutboundSmsUrl(req.body?.apiBaseUrl);
  if (!urlCheck.valid) {
    return res.status(400).json({ ok: false, message: urlCheck.error });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const upstream = await fetch(`${urlCheck.normalizedUrl}/api/payment/credit/mine`, {
      method: 'GET',
      headers: {
        Authorization: resolved.key,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });

    const text = await upstream.text();
    let data: Record<string, any> = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = {};
    }

    const meta = data?.meta || {};
    const inner = data?.data || data;

    if (!upstream.ok || meta.status === false) {
      return res.status(upstream.ok ? 400 : upstream.status).json({
        ok: false,
        message: scrubSecretFromText(
          String(meta.message || `خطا در احراز هویت درگاه پیامک (کد ${upstream.status})`),
          resolved.key
        ),
      });
    }

    const rawCredit = inner?.credit ?? inner?.balance ?? inner?.amount ?? data?.credit;
    const creditText =
      rawCredit !== undefined && rawCredit !== null && !Number.isNaN(Number(rawCredit))
        ? `${Math.round(Number(rawCredit)).toLocaleString('fa-IR')} ریال`
        : undefined;

    return res.json({
      ok: true,
      creditText,
      message: creditText
        ? `اتصال به سرویس پیامکی برقرار شد. اعتبار فعلی حساب: ${creditText}`
        : 'اتصال به درگاه پیامک با موفقیت برقرار شد و کلید دسترسی معتبر است.',
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      message: scrubSecretFromText(
        err instanceof Error ? `خطا در ارتباط با درگاه پیامک: ${err.message}` : 'خطای ارتباطی با درگاه پیامک.',
        resolved.key
      ),
    });
  } finally {
    clearTimeout(timeout);
  }
});

app.post('/api/sms/send', async (req, res) => {
  const providerId = normalizeProviderKey(req.body?.providerId);
  const resolved = resolveServerSmsApiKey(providerId);
  if (!resolved.key) {
    return res.status(400).json({
      ok: false,
      status: 'failed',
      sendStatus: 'failed',
      errorMessage: 'کلید دسترسی (API Key) سرویس پیامکی ثبت نشده است.',
    });
  }

  const urlCheck = validateOutboundSmsUrl(req.body?.apiBaseUrl);
  if (!urlCheck.valid) {
    return res.status(400).json({ ok: false, status: 'failed', sendStatus: 'failed', errorMessage: urlCheck.error });
  }

  const senderNumber = String(req.body?.senderNumber || process.env.SMS_SENDER_NUMBER || '').trim();
  const mobile = String(req.body?.mobile || '').trim();
  const message = String(req.body?.message || '').trim();

  if (!senderNumber || !/^\+989\d{9}$/.test(mobile) || !message || message.length > 1500) {
    return res.status(400).json({
      ok: false,
      status: 'failed',
      sendStatus: 'failed',
      errorMessage: 'شماره خط ارسال‌کننده، شماره موبایل گیرنده یا متن پیامک معتبر نیست.',
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const upstream = await fetch(`${urlCheck.normalizedUrl}/api/send`, {
      method: 'POST',
      headers: {
        Authorization: resolved.key,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sending_type: 'webservice',
        from_number: senderNumber,
        message,
        params: {
          recipients: [mobile],
        },
      }),
      signal: controller.signal,
    });

    const text = await upstream.text();
    let data: Record<string, any> = {};
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = {};
    }

    const meta = data?.meta || {};
    const inner = data?.data || data;

    if (!upstream.ok || meta.status === false) {
      return res.status(upstream.ok ? 400 : upstream.status).json({
        ok: false,
        status: 'failed',
        sendStatus: 'failed',
        errorMessage: scrubSecretFromText(
          String(meta.message || `درگاه پیامک درخواست را رد کرد (کد ${upstream.status})`),
          resolved.key
        ),
      });
    }

    let messageId = '';
    if (Array.isArray(inner?.message_outbox_ids) && inner.message_outbox_ids.length > 0) {
      messageId = String(inner.message_outbox_ids[0]);
    } else if (inner?.message_id != null) {
      messageId = String(inner.message_id);
    } else if (inner?.bulk_id != null) {
      messageId = String(inner.bulk_id);
    }

    return res.json({
      ok: true,
      status: 'sent_to_operator',
      sendStatus: 'sent',
      providerMessageId: messageId || undefined,
      providerResultMessage: scrubSecretFromText(
        String(meta.message || 'پیامک با موفقیت توسط سرویس پیامکی پذیرفته و به صف اپراتور ارسال شد.'),
        resolved.key
      ),
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      status: 'failed',
      sendStatus: 'failed',
      errorMessage: scrubSecretFromText(
        err instanceof Error ? `خطای شبکه هنگام ارسال پیامک: ${err.message}` : 'خطای شبکه هنگام ارسال پیامک.',
        resolved.key
      ),
    });
  } finally {
    clearTimeout(timeout);
  }
});

app.post('/api/sms/delivery-status', async (req, res) => {
  const providerId = normalizeProviderKey(req.body?.providerId);
  const resolved = resolveServerSmsApiKey(providerId);
  if (!resolved.key) {
    return res.status(400).json({
      ok: false,
      status: 'sent_to_operator',
      deliveryStatusText: 'کلید دسترسی سرویس پیامکی ثبت نشده است.',
    });
  }
  const urlCheck = validateOutboundSmsUrl(req.body?.apiBaseUrl);
  const providerMessageId = String(req.body?.providerMessageId || '').trim();
  if (!urlCheck.valid || !/^[A-Za-z0-9_-]{1,64}$/.test(providerMessageId)) {
    return res.status(400).json({
      ok: false,
      status: 'sent_to_operator',
      deliveryStatusText: 'شناسه پیامک یا آدرس درگاه معتبر نیست.',
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const upstream = await fetch(
      `${urlCheck.normalizedUrl}/api/report/recipients?bulk_id=${encodeURIComponent(
        providerMessageId
      )}&page=1&per_page=10`,
      {
        method: 'GET',
        headers: {
          Authorization: resolved.key,
          Accept: 'application/json',
        },
        signal: controller.signal,
      }
    );

    const text = await upstream.text();
    const lower = text.toLowerCase();
    if (!upstream.ok) {
      return res.json({
        ok: true,
        status: 'delivery_unknown',
        deliveryStatusText:
          'ارسال به درگاه موفق بوده است؛ این سرویس‌دهنده گزارش تحویل نهایی گوشی (DLR) را برای این شناسه از طریق وب‌سرویس ارائه نکرد.',
      });
    }
    if (lower.includes('"delivered"') || lower.includes('تحویل به گوشی') || lower.includes('"status":2')) {
      return res.json({
        ok: true,
        status: 'delivered',
        deliveryStatusText: 'تحویل به گوشی گیرنده توسط اپراتور تأیید شد.',
      });
    }
    if (
      lower.includes('"undelivered"') ||
      lower.includes('"failed"') ||
      lower.includes('black') ||
      lower.includes('"status":3') ||
      lower.includes('"status":4')
    ) {
      return res.json({
        ok: true,
        status: 'delivery_failed',
        deliveryStatusText: 'عدم تحویل به گوشی گیرنده (خطای مخابراتی یا مسدودی پیامک تبلیغاتی/خدماتی).',
      });
    }
    return res.json({
      ok: true,
      status: 'delivery_unknown',
      deliveryStatusText:
        'ارسال پیامک به اپراتور موفق بوده است؛ وضعیت تحویل نهایی به گوشی از طرف درگاه نامشخص گزارش شد.',
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      status: 'sent_to_operator',
      deliveryStatusText: scrubSecretFromText(
        err instanceof Error ? `خطا در استعلام تحویل: ${err.message}` : 'خطا در استعلام وضعیت تحویل.',
        resolved.key
      ),
    });
  } finally {
    clearTimeout(timeout);
  }
});

// ============================================================================
// API 3: Official Software Auto-Update Check (Fixed Official Repository Only)
// ============================================================================
const OFFICIAL_RELEASE_API_URL = 'https://api.github.com/repos/EhspGithub/EsiSalari/releases/latest';

app.get('/api/updates/check', async (_req, res) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const upstream = await fetch(OFFICIAL_RELEASE_API_URL, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': 'NasimPayroll-AutoUpdater',
      },
      signal: controller.signal,
    });
    if (!upstream.ok) {
      return res.status(upstream.status === 404 ? 404 : 502).json({
        ok: false,
        error: `خطا در استعلام آخرین نسخه رسمی (کد ${upstream.status})`,
      });
    }
    const release = await upstream.json();
    return res.json({
      ok: true,
      release,
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error:
        err instanceof Error
          ? `خطا در ارتباط با سرور رسمی بروزرسانی: ${err.message}`
          : 'خطا در ارتباط با سرور رسمی بروزرسانی.',
    });
  } finally {
    clearTimeout(timeout);
  }
});

app.get('/api/updates/download', async (req, res) => {
  const tag = String(req.query?.tag || '').trim();
  const file = String(req.query?.file || '').trim();
  if (!/^v\d+\.\d+\.\d+$/.test(tag) || !/^NasimPayroll-[A-Za-z0-9._-]+\.(?:html|apk|exe|zip)$/.test(file)) {
    return res.status(400).json({
      ok: false,
      error: 'مشخصات فایل بروزرسانی معتبر نیست.',
    });
  }

  const officialDownloadUrl = `https://github.com/EhspGithub/EsiSalari/releases/download/${tag}/${file}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 120000);
  try {
    const upstream = await fetch(officialDownloadUrl, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent': 'NasimPayroll-AutoUpdater',
      },
      signal: controller.signal,
    });
    if (!upstream.ok) {
      return res.status(upstream.status === 404 ? 404 : 502).json({
        ok: false,
        error: `دریافت فایل بروزرسانی ناموفق بود (کد ${upstream.status}).`,
      });
    }
    const contentLength = upstream.headers.get('content-length');
    const contentType = file.endsWith('.html')
      ? 'text/html; charset=utf-8'
      : 'application/octet-stream';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
    if (contentLength) {
      res.setHeader('Content-Length', contentLength);
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    return res.send(buf);
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error:
        err instanceof Error
          ? `خطا در دریافت فایل بروزرسانی: ${err.message}`
          : 'خطا در دریافت فایل بروزرسانی.',
    });
  } finally {
    clearTimeout(timeout);
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Parsian Payroll System running on http://localhost:${PORT}`);
  });
}

startServer();
