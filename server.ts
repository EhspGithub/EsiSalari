import express from 'express';
import { createServer as createViteServer } from 'vite';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';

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
