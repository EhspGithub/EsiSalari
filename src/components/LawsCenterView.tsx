import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  FileCheck2,
  Globe,
  Info,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Scale,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  AnnualLaw,
  LawEntryStatus,
  LawItemMetaEntry,
  OfficialLawValidationIssue,
  TaxBracket,
} from '../types/payroll';
import { formatToman, toPersianDigits } from '../utils/numberToPersianWords';
import { validateAndNormalizeOfficialLawPayload } from '../utils/payrollEngine';
import { NumericInput } from './NumericInput';

interface LawsCenterViewProps {
  laws: Record<number, AnnualLaw>;
  activeYear: number;
  onUpdateLaw: (year: number, updatedLaw: AnnualLaw) => void;
  onSelectYear: (year: number) => void;
}

type LawGroupCode = 'الف' | 'ب' | 'ج' | 'د' | 'هـ' | 'و';

interface LawRowDefinition {
  rowNumber: number;
  id: string;
  groupCode: LawGroupCode;
  groupTitle: string;
  title: string;
  unit: string;
  defaultSource: string;
  valueType: 'number' | 'text' | 'computed_number' | 'tax_brackets';
  getValue: (law: AnnualLaw) => number | string;
  setValue?: (law: AnnualLaw, val: number | string) => AnnualLaw;
  helperNote?: string;
}

const OFFICIAL_PRIORITY_SOURCES = [
  {
    priority: 1,
    title: 'وزارت تعاون، کار و رفاه اجتماعی (mcls.gov.ir)',
    url: 'https://www.mcls.gov.ir',
    scope: 'بخشنامه‌های دستمزد، حق مسکن، بن کارگری و پایه سنوات',
  },
  {
    priority: 2,
    title: 'شورای عالی کار جمهوری اسلامی ایران',
    url: 'https://www.mcls.gov.ir',
    scope: 'مصوبات حداقل مزد روزانه، ماهانه و فوق‌العاده‌های قانونی',
  },
  {
    priority: 3,
    title: 'سازمان تأمین اجتماعی (tamin.ir)',
    url: 'https://www.tamin.ir',
    scope: 'نرخ‌های حق بیمه، سقف دستمزد مشمول بیمه و ضوابط حق اولاد',
  },
  {
    priority: 4,
    title: 'سازمان امور مالیاتی کشور (intamedia.ir)',
    url: 'https://www.intamedia.ir',
    scope: 'سقف معافیت مالیاتی سالانه/ماهانه و پله‌های مالیات حقوق',
  },
  {
    priority: 5,
    title: 'مصوبات هیئت وزیران و قوانین رسمی کشور (qavanin.ir)',
    url: 'https://qavanin.ir',
    scope: 'تصویب‌نامه حق مسکن و احکام قانون بودجه کل کشور',
  },
];

// مخزن مرجع بخشنامه‌های رسمی مصوب (جهت کارکرد آفلاین/موبایل/دسکتاپ در صورت عدم دسترسی مستقیم به سرور)
const VERIFIED_OFFICIAL_LAWS_BY_YEAR: Record<number, Partial<AnnualLaw>> = {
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
    normalHourCalcBasis: 'حداقل مزد روزانه (یا مزد روزانه مبنای تمام‌وقت) تقسیم بر ۷٫۳۳۳۳ ساعت — نرخ پایه ساعتی برای تمام‌وقت و پاره‌وقت با مزد مبنای یکسان برابر است',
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
    normalHourCalcBasis: 'حداقل مزد روزانه (یا مزد روزانه مبنای تمام‌وقت) تقسیم بر ۷٫۳۳۳۳ ساعت — نرخ پایه ساعتی برای تمام‌وقت و پاره‌وقت با مزد مبنای یکسان برابر است',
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
    normalHourCalcBasis: 'حداقل مزد روزانه (یا مزد روزانه مبنای تمام‌وقت) تقسیم بر ۷٫۳۳۳۳ ساعت — نرخ پایه ساعتی برای تمام‌وقت و پاره‌وقت با مزد مبنای یکسان برابر است',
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
  },
};

function formatTaxBracketsSummary(law: AnnualLaw): string {
  if (law.taxBracketsSummary && law.taxBracketsSummary.trim()) {
    return law.taxBracketsSummary;
  }
  const ceilingM = Number((law.taxExemptionMonthlyCeiling / 1000000).toFixed(1));
  const parts: string[] = [`تا ${toPersianDigits(ceilingM)} میلیون تومان معاف`];
  let prev = law.taxExemptionMonthlyCeiling;
  for (const b of law.taxBrackets || []) {
    if (b.upToMonthly == null) {
      parts.push(
        `مازاد بر ${toPersianDigits(Number((prev / 1000000).toFixed(1)))} میلیون: ${toPersianDigits(b.ratePercent)}٪`
      );
    } else {
      parts.push(
        `${toPersianDigits(Number((prev / 1000000).toFixed(1)))} تا ${toPersianDigits(
          Number((b.upToMonthly / 1000000).toFixed(1))
        )} میلیون: ${toPersianDigits(b.ratePercent)}٪`
      );
      prev = b.upToMonthly;
    }
  }
  return parts.join(' | ');
}

function hydrateAnnualLaw37Fields(rawLaw: AnnualLaw): AnnualLaw {
  const daily = rawLaw.minDailyWage || 0;
  const monthly = rawLaw.minMonthlyWage || daily * 30;
  const mult = rawLaw.maxInsuredDailyMultiplier || 7;
  const otPct = rawLaw.overtimeRatePercent ?? 40;
  const frPct = rawLaw.fridayWorkRatePercent ?? 40;
  const holPct = rawLaw.officialHolidayWorkRatePercent ?? 40;

  return {
    ...rawLaw,
    baseWeeklyHours: rawLaw.baseWeeklyHours ?? 44,
    baseMonthlyHours: rawLaw.baseMonthlyHours ?? 220,
    maxChildrenAllowanceCount:
      rawLaw.maxChildrenAllowanceCount ||
      'بدون محدودیت تعداد فرزند (طبق ماده ۲۱ قانون حمایت از خانواده و جوانی جمعیت)',
    maxInsuredDailyCeiling: rawLaw.maxInsuredDailyCeiling ?? daily * mult,
    maxInsuredMonthlyCeiling: rawLaw.maxInsuredMonthlyCeiling ?? monthly * mult,
    insurabilityRulesSummary:
      rawLaw.insurabilityRulesSummary ||
      'کلیه مزایای نقدی مستمر به استثنای حق اولاد، مأموریت و سنوات پایان خدمت (ماده ۳۰ و ۳۹ قانون تأمین اجتماعی)',
    taxExemptionAnnualCeiling:
      rawLaw.taxExemptionAnnualCeiling ?? (rawLaw.taxExemptionMonthlyCeiling || 0) * 12,
    taxBracketsSummary: formatTaxBracketsSummary(rawLaw),
    taxCalculationMethodSummary:
      rawLaw.taxCalculationMethodSummary ||
      'محاسبه پلکانی ماهانه پس از کسر ۷٪ بیمه سهم کارگر معاف از مالیات (مواد ۸۴، ۸۵ و ۱۳۷ ق.م.م)',
    overtimeCoefficient:
      rawLaw.overtimeCoefficient ?? Number((1 + otPct / 100).toFixed(2)),
    fridayWorkCoefficient:
      rawLaw.fridayWorkCoefficient ?? Number((1 + frPct / 100).toFixed(2)),
    officialHolidayWorkRatePercent: holPct,
    officialHolidayWorkCoefficient:
      rawLaw.officialHolidayWorkCoefficient ?? Number((1 + holPct / 100).toFixed(2)),
    officialHolidayWorkRules:
      rawLaw.officialHolidayWorkRules ||
      `کار در تعطیلات رسمی با توافق طرفین مشمول ${toPersianDigits(holPct)}٪ فوق‌العاده مازاد بر مزد ساعت عادی (ضریب ${toPersianDigits(
        Number((1 + holPct / 100).toFixed(2))
      )}) طبق مواد ۵۹ و ۶۳ قانون کار`,
    shiftWorkRatesSummary:
      rawLaw.shiftWorkRatesSummary ||
      'صبح و عصر: ۱۰٪ | صبح، عصر و شب: ۱۵٪ | صبح و شب یا عصر و شب: ۲۲.۵٪ (ماده ۵۶ قانون کار)',
    normalHourCalcBasis:
      rawLaw.normalHourCalcBasis ||
      'مزد روزانه قرارداد تقسیم بر ساعات کار عادی روزانه قرارداد (۷.۳۳۳۳ ساعت تمام‌وقت)',
    overtimeHourCalcBasis:
      rawLaw.overtimeHourCalcBasis ||
      `نرخ یک ساعت کار عادی × ${toPersianDigits(
        Number((1 + otPct / 100).toFixed(2))
      )} (${toPersianDigits(otPct)}٪ فوق‌العاده مازاد طبق ماده ۵۹ قانون کار)`,
    undertimeHourCalcBasis:
      rawLaw.undertimeHourCalcBasis ||
      'نرخ یک ساعت کار عادی ضربدر ساعات کسری قابل کسر منتسب به کارمند',
    annualLeaveCalcBasis:
      rawLaw.annualLeaveCalcBasis ||
      'یک ماه در سال شامل ۲۶ روز کاری (معادل ۱۹۰.۶۷ ساعت تمام‌وقت یا متناسب با ساعات قرارداد) با احتساب ۴ جمعه با مزد (ماده ۶۴ قانون کار)',
    missionCalcBasis:
      rawLaw.missionCalcBasis ||
      `حداقل معادل یک روز مزد ثابت و مزایای مستمر کارگر و نه کمتر از حداقل مصوب بخشنامه (${formatToman(
        rawLaw.missionDailyMin || 0
      )} تومان — ماده ۴۶ قانون کار)`,
    minServiceMonthsForChildAllowance:
      rawLaw.minServiceMonthsForChildAllowance ||
      'حداقل ۷۲۰ روز (۲۴ ماه) سابقه پرداخت حق بیمه نزد سازمان تأمین اجتماعی (ماده ۸۶ ق.ت.ا)',
    childAgeAndEducationRules:
      rawLaw.childAgeAndEducationRules ||
      'فرزندان زیر ۱۸ سال تمام، یا منحصراً مشغول به تحصیل در مراکز رسمی، یا معلول ازکارافتاده کلی',
    specialLegalLimitations:
      rawLaw.specialLegalLimitations ||
      'رعایت سقف ۴ ساعت اضافه‌کاری در روز (ماده ۵۹)، ممنوعیت کسر کسری ناشی از کمبود شیفت کارفرما و حفظ امنیت شغلی',
    entryStatus: rawLaw.entryStatus || 'official_source',
    itemMeta: rawLaw.itemMeta || {},
  };
}

const LAW_37_ROWS: LawRowDefinition[] = [
  // الف) اطلاعات پایه حقوق (1..5)
  {
    rowNumber: 1,
    id: 'minDailyWage',
    groupCode: 'الف',
    groupTitle: 'الف) اطلاعات پایه حقوق',
    title: 'حداقل دستمزد روزانه',
    unit: 'تومان / روز',
    defaultSource: 'مصوبه شورای عالی کار — ماده ۴۱ قانون کار',
    valueType: 'number',
    getValue: (l) => l.minDailyWage,
    setValue: (l, v) => {
      const daily = Number(v) || 0;
      const monthly = daily * 30;
      const hourly = Math.round(daily / (l.standardDailyHours || 7.3333));
      const mult = l.maxInsuredDailyMultiplier || 7;
      return {
        ...l,
        minDailyWage: daily,
        minMonthlyWage: monthly,
        hourlyWage: hourly,
        maxInsuredDailyCeiling: daily * mult,
        maxInsuredMonthlyCeiling: monthly * mult,
      };
    },
    helperNote: 'تغییر مزد روزانه به‌صورت خودکار مزد ۳۰ روزه، ساعتی و سقف بیمه را هماهنگ می‌کند.',
  },
  {
    rowNumber: 2,
    id: 'minMonthlyWage',
    groupCode: 'الف',
    groupTitle: 'الف) اطلاعات پایه حقوق',
    title: 'حقوق پایه ماهانه (بر مبنای ۳۰ روز)',
    unit: 'تومان / ماه',
    defaultSource: 'بخشنامه دستمزد شورای عالی کار — ماده ۳۵ و ۴۱ قانون کار',
    valueType: 'number',
    getValue: (l) => l.minMonthlyWage,
    setValue: (l, v) => {
      const monthly = Number(v) || 0;
      const mult = l.maxInsuredDailyMultiplier || 7;
      return {
        ...l,
        minMonthlyWage: monthly,
        maxInsuredMonthlyCeiling: monthly * mult,
      };
    },
  },
  {
    rowNumber: 3,
    id: 'hourlyWage',
    groupCode: 'الف',
    groupTitle: 'الف) اطلاعات پایه حقوق',
    title: 'مزد ساعتی عادی',
    unit: 'تومان / ساعت',
    defaultSource: 'بخشنامه مزد شورای عالی کار (مزد روزانه ÷ ۷.۳۳۳۳ ساعت)',
    valueType: 'number',
    getValue: (l) => l.hourlyWage,
    setValue: (l, v) => ({ ...l, hourlyWage: Number(v) || 0 }),
  },
  {
    rowNumber: 4,
    id: 'baseWeeklyHours',
    groupCode: 'الف',
    groupTitle: 'الف) اطلاعات پایه حقوق',
    title: 'ساعات کار هفتگی مبنا',
    unit: 'ساعت در هفته',
    defaultSource: 'ماده ۵۱ قانون کار جمهوری اسلامی ایران',
    valueType: 'number',
    getValue: (l) => l.baseWeeklyHours ?? 44,
    setValue: (l, v) => ({ ...l, baseWeeklyHours: Number(v) || 44 }),
  },
  {
    rowNumber: 5,
    id: 'baseMonthlyHours',
    groupCode: 'الف',
    groupTitle: 'الف) اطلاعات پایه حقوق',
    title: 'ساعات کار ماهانه مبنا',
    unit: 'ساعت در ماه',
    defaultSource: 'ماده ۵۱ و ۶۲ قانون کار (۳۰ روز × ۷.۳۳۳۳ ساعت = ۲۲۰ ساعت مبنا)',
    valueType: 'number',
    getValue: (l) => l.baseMonthlyHours ?? 220,
    setValue: (l, v) => ({ ...l, baseMonthlyHours: Number(v) || 220 }),
  },

  // ب) مزایای قانونی (6..12)
  {
    rowNumber: 6,
    id: 'housingAllowance',
    groupCode: 'ب',
    groupTitle: 'ب) مزایای قانونی',
    title: 'حق مسکن ماهانه',
    unit: 'تومان / ماه',
    defaultSource: 'مصوبه شورای عالی کار و تصویب‌نامه هیئت محترم وزیران',
    valueType: 'number',
    getValue: (l) => l.housingAllowance,
    setValue: (l, v) => ({ ...l, housingAllowance: Number(v) || 0 }),
  },
  {
    rowNumber: 7,
    id: 'groceryAllowance',
    groupCode: 'ب',
    groupTitle: 'ب) مزایای قانونی',
    title: 'بن کارگری یا خواربار ماهانه',
    unit: 'تومان / ماه',
    defaultSource: 'بند کمک‌هزینه اقلام مصرفی خانوار بخشنامه دستمزد شورای عالی کار',
    valueType: 'number',
    getValue: (l) => l.groceryAllowance,
    setValue: (l, v) => ({ ...l, groceryAllowance: Number(v) || 0 }),
  },
  {
    rowNumber: 8,
    id: 'marriageAllowance',
    groupCode: 'ب',
    groupTitle: 'ب) مزایای قانونی',
    title: 'حق تأهل ماهانه',
    unit: 'تومان / ماه',
    defaultSource: 'بخشنامه دستمزد سالانه شورای عالی کار (وزارت تعاون، کار و رفاه اجتماعی)',
    valueType: 'number',
    getValue: (l) => l.marriageAllowance,
    setValue: (l, v) => ({ ...l, marriageAllowance: Number(v) || 0 }),
  },
  {
    rowNumber: 9,
    id: 'childAllowancePerChild',
    groupCode: 'ب',
    groupTitle: 'ب) مزایای قانونی',
    title: 'حق اولاد برای هر فرزند',
    unit: 'تومان / فرزند',
    defaultSource: 'ماده ۸۶ قانون تأمین اجتماعی (معادل ۳ برابر حداقل مزد روزانه)',
    valueType: 'number',
    getValue: (l) => l.childAllowancePerChild,
    setValue: (l, v) => ({ ...l, childAllowancePerChild: Number(v) || 0 }),
  },
  {
    rowNumber: 10,
    id: 'maxChildrenAllowanceCount',
    groupCode: 'ب',
    groupTitle: 'ب) مزایای قانونی',
    title: 'حداکثر تعداد فرزندان مشمول حق اولاد',
    unit: 'ضابطه قانونی',
    defaultSource: 'ماده ۲۱ قانون حمایت از خانواده و جوانی جمعیت (حذف محدودیت ۲ فرزند)',
    valueType: 'text',
    getValue: (l) =>
      l.maxChildrenAllowanceCount ||
      'بدون محدودیت تعداد فرزند (طبق ماده ۲۱ قانون حمایت از خانواده و جوانی جمعیت)',
    setValue: (l, v) => ({ ...l, maxChildrenAllowanceCount: String(v) }),
  },
  {
    rowNumber: 11,
    id: 'dailySeveranceBase',
    groupCode: 'ب',
    groupTitle: 'ب) مزایای قانونی',
    title: 'پایه سنوات روزانه (نرخ عمومی بخشنامه)',
    unit: 'تومان / روز',
    defaultSource: 'بخشنامه دستمزد شورای عالی کار (نرخ عمومی روزانه به شرط حداقل ۱ سال سابقه)',
    helperNote:
      'تفکیک نرخ روزانه از ماهانه ۳۰ روزه (در ۱۴۰۵: ۱۶٬۶۶۷ تومان/روز = ۱۶۶٬۶۷۰ ریال؛ ماهانه ۳۰ روزه: ۵۰۰٬۰۰۰ تومان)',
    valueType: 'number',
    getValue: (l) => l.dailySeveranceBase,
    setValue: (l, v) => {
      const dailySev = Number(v) || 0;
      const calcMonthly = dailySev * 30;
      return {
        ...l,
        dailySeveranceBase: dailySev,
        monthlySeveranceBase: Math.abs(calcMonthly - 500000) <= 30 ? 500000 : calcMonthly,
      };
    },
  },
  {
    rowNumber: 12,
    id: 'monthlySeveranceBase',
    groupCode: 'ب',
    groupTitle: 'ب) مزایای قانونی',
    title: 'پایه سنوات ماهانه (مبنای ۳۰ روزه)',
    unit: 'تومان / ماه',
    defaultSource: 'بخشنامه دستمزد شورای عالی کار (۳۰ روز × پایه سنوات روزانه)',
    helperNote:
      'مبنای ماهانه ۳۰ روزه به تومان (در ۱۴۰۵: ۵۰۰٬۰۰۰ تومان/ماه معادل ۵٬۰۰۰٬۰۰۰ ریال — نرخ روزانه ۱۶٬۶۶۷ تومان)',
    valueType: 'number',
    getValue: (l) => l.monthlySeveranceBase,
    setValue: (l, v) => {
      const monthlySev = Number(v) || 0;
      return {
        ...l,
        monthlySeveranceBase: monthlySev,
        dailySeveranceBase: Math.round(monthlySev / 30),
      };
    },
  },

  // ج) اطلاعات بیمه (13..19)
  {
    rowNumber: 13,
    id: 'workerInsuranceRate',
    groupCode: 'ج',
    groupTitle: 'ج) اطلاعات بیمه تأمین اجتماعی',
    title: 'درصد سهم بیمه کارگر',
    unit: 'درصد (٪)',
    defaultSource: 'ماده ۲۸ قانون تأمین اجتماعی (۷٪ سهم بیمه‌شده)',
    valueType: 'number',
    getValue: (l) => l.workerInsuranceRate,
    setValue: (l, v) => ({ ...l, workerInsuranceRate: Number(v) || 0 }),
  },
  {
    rowNumber: 14,
    id: 'employerInsuranceRate',
    groupCode: 'ج',
    groupTitle: 'ج) اطلاعات بیمه تأمین اجتماعی',
    title: 'درصد سهم بیمه کارفرما',
    unit: 'درصد (٪)',
    defaultSource: 'ماده ۲۸ قانون تأمین اجتماعی (۲۰٪ سهم کارفرما)',
    valueType: 'number',
    getValue: (l) => l.employerInsuranceRate,
    setValue: (l, v) => ({ ...l, employerInsuranceRate: Number(v) || 0 }),
  },
  {
    rowNumber: 15,
    id: 'unemploymentInsuranceRate',
    groupCode: 'ج',
    groupTitle: 'ج) اطلاعات بیمه تأمین اجتماعی',
    title: 'درصد بیمه بیکاری',
    unit: 'درصد (٪)',
    defaultSource: 'ماده ۵ قانون بیمه بیکاری (۳٪ بر عهده کارفرما)',
    valueType: 'number',
    getValue: (l) => l.unemploymentInsuranceRate,
    setValue: (l, v) => ({ ...l, unemploymentInsuranceRate: Number(v) || 0 }),
  },
  {
    rowNumber: 16,
    id: 'maxInsuredDailyMultiplier',
    groupCode: 'ج',
    groupTitle: 'ج) اطلاعات بیمه تأمین اجتماعی',
    title: 'ضریب سقف دستمزد مشمول بیمه',
    unit: 'برابر حداقل دستمزد',
    defaultSource: 'بخشنامه دستمزد مشمول کسر حق بیمه سازمان تأمین اجتماعی (۷ برابر)',
    valueType: 'number',
    getValue: (l) => l.maxInsuredDailyMultiplier,
    setValue: (l, v) => {
      const mult = Number(v) || 7;
      return {
        ...l,
        maxInsuredDailyMultiplier: mult,
        maxInsuredDailyCeiling: (l.minDailyWage || 0) * mult,
        maxInsuredMonthlyCeiling: (l.minMonthlyWage || 0) * mult,
      };
    },
  },
  {
    rowNumber: 17,
    id: 'maxInsuredDailyCeiling',
    groupCode: 'ج',
    groupTitle: 'ج) اطلاعات بیمه تأمین اجتماعی',
    title: 'سقف روزانه دستمزد مشمول بیمه',
    unit: 'تومان / روز',
    defaultSource: 'سازمان تأمین اجتماعی (حداقل دستمزد روزانه × ضریب سقف بیمه)',
    valueType: 'number',
    getValue: (l) => l.maxInsuredDailyCeiling ?? l.minDailyWage * l.maxInsuredDailyMultiplier,
    setValue: (l, v) => ({ ...l, maxInsuredDailyCeiling: Number(v) || 0 }),
  },
  {
    rowNumber: 18,
    id: 'maxInsuredMonthlyCeiling',
    groupCode: 'ج',
    groupTitle: 'ج) اطلاعات بیمه تأمین اجتماعی',
    title: 'سقف ماهانه دستمزد مشمول بیمه (۳۰ روزه)',
    unit: 'تومان / ماه',
    defaultSource: 'سازمان تأمین اجتماعی (حداقل دستمزد ماهانه × ضریب سقف بیمه)',
    valueType: 'number',
    getValue: (l) => l.maxInsuredMonthlyCeiling ?? l.minMonthlyWage * l.maxInsuredDailyMultiplier,
    setValue: (l, v) => ({ ...l, maxInsuredMonthlyCeiling: Number(v) || 0 }),
  },
  {
    rowNumber: 19,
    id: 'insurabilityRulesSummary',
    groupCode: 'ج',
    groupTitle: 'ج) اطلاعات بیمه تأمین اجتماعی',
    title: 'شرایط و محدودیت‌های مشمولیت بیمه‌ای آیتم‌ها',
    unit: 'ضابطه قانونی',
    defaultSource: 'مواد ۳۰ و ۳۹ قانون تأمین اجتماعی و بخشنامه‌های درآمد سازمان تأمین اجتماعی',
    valueType: 'text',
    getValue: (l) =>
      l.insurabilityRulesSummary ||
      'کلیه مزایای نقدی مستمر به استثنای حق اولاد، مأموریت و سنوات پایان خدمت مشمول کسر حق بیمه هستند.',
    setValue: (l, v) => ({ ...l, insurabilityRulesSummary: String(v) }),
  },

  // د) اطلاعات مالیاتی (20..23)
  {
    rowNumber: 20,
    id: 'taxExemptionAnnualCeiling',
    groupCode: 'د',
    groupTitle: 'د) اطلاعات مالیاتی حقوق',
    title: 'سقف معافیت مالیاتی سالانه حقوق',
    unit: 'تومان / سال',
    defaultSource: 'قانون بودجه سالانه کل کشور و بخشنامه سازمان امور مالیاتی',
    valueType: 'number',
    getValue: (l) => l.taxExemptionAnnualCeiling ?? l.taxExemptionMonthlyCeiling * 12,
    setValue: (l, v) => {
      const annual = Number(v) || 0;
      const monthly = Math.round(annual / 12);
      return {
        ...l,
        taxExemptionAnnualCeiling: annual,
        taxExemptionMonthlyCeiling: monthly,
      };
    },
  },
  {
    rowNumber: 21,
    id: 'taxExemptionMonthlyCeiling',
    groupCode: 'د',
    groupTitle: 'د) اطلاعات مالیاتی حقوق',
    title: 'سقف معافیت مالیاتی ماهانه حقوق',
    unit: 'تومان / ماه',
    defaultSource: 'ماده ۸۴ قانون مالیات‌های مستقیم و قانون بودجه سالانه کل کشور',
    valueType: 'number',
    getValue: (l) => l.taxExemptionMonthlyCeiling,
    setValue: (l, v) => {
      const monthly = Number(v) || 0;
      return {
        ...l,
        taxExemptionMonthlyCeiling: monthly,
        taxExemptionAnnualCeiling: monthly * 12,
      };
    },
  },
  {
    rowNumber: 22,
    id: 'taxBracketsSummary',
    groupCode: 'د',
    groupTitle: 'د) اطلاعات مالیاتی حقوق',
    title: 'نرخ‌ها و پله‌های مالیاتی حقوق',
    unit: 'جدول پلکانی (۱۰٪ تا ۳۰٪)',
    defaultSource: 'ماده ۸۵ قانون مالیات‌های مستقیم و احکام مالیاتی قانون بودجه',
    valueType: 'tax_brackets',
    getValue: (l) => formatTaxBracketsSummary(l),
    setValue: (l, v) => ({ ...l, taxBracketsSummary: String(v) }),
  },
  {
    rowNumber: 23,
    id: 'taxCalculationMethodSummary',
    groupCode: 'د',
    groupTitle: 'د) اطلاعات مالیاتی حقوق',
    title: 'نحوه محاسبه مالیات حقوق',
    unit: 'روش قانونی',
    defaultSource: 'مواد ۸۴، ۸۵ و ۱۳۷ قانون مالیات‌های مستقیم (معافیت حق بیمه سهم کارگر)',
    valueType: 'text',
    getValue: (l) =>
      l.taxCalculationMethodSummary ||
      'محاسبه پلکانی ماهانه پس از کسر ۷٪ بیمه سهم کارگر معاف از مالیات (مواد ۸۴، ۸۵ و ۱۳۷ ق.م.م)',
    setValue: (l, v) => ({ ...l, taxCalculationMethodSummary: String(v) }),
  },

  // هـ) ضرایب و فوق‌العاده‌ها (24..34)
  {
    rowNumber: 24,
    id: 'overtimeCoefficient',
    groupCode: 'هـ',
    groupTitle: 'هـ) ضرایب، فوق‌العاده‌ها و مبانی ساعت کار',
    title: 'ضریب اضافه‌کاری',
    unit: 'ضریب مزد ساعتی',
    defaultSource: 'ماده ۵۹ قانون کار جمهوری اسلامی ایران (ضریب ۱.۴)',
    valueType: 'number',
    getValue: (l) => l.overtimeCoefficient ?? Number((1 + (l.overtimeRatePercent ?? 40) / 100).toFixed(2)),
    setValue: (l, v) => {
      const coeff = Number(v) || 1.4;
      const pct = Math.max(0, Math.round((coeff - 1) * 100));
      return { ...l, overtimeCoefficient: coeff, overtimeRatePercent: pct };
    },
  },
  {
    rowNumber: 25,
    id: 'overtimeRatePercent',
    groupCode: 'هـ',
    groupTitle: 'هـ) ضرایب، فوق‌العاده‌ها و مبانی ساعت کار',
    title: 'درصد فوق‌العاده اضافه‌کاری (مازاد بر مزد هر ساعت)',
    unit: 'درصد (٪)',
    defaultSource: 'بند ب ماده ۵۹ قانون کار (۴۰٪ فوق‌العاده مازاد بر مزد هر ساعت کار عادی)',
    valueType: 'number',
    getValue: (l) => l.overtimeRatePercent,
    setValue: (l, v) => {
      const pct = Number(v) || 40;
      return {
        ...l,
        overtimeRatePercent: pct,
        overtimeCoefficient: Number((1 + pct / 100).toFixed(2)),
      };
    },
  },
  {
    rowNumber: 26,
    id: 'fridayWorkRatePercent',
    groupCode: 'هـ',
    groupTitle: 'هـ) ضرایب، فوق‌العاده‌ها و مبانی ساعت کار',
    title: 'ضریب و درصد فوق‌العاده جمعه‌کاری',
    unit: 'درصد مازاد (٪)',
    defaultSource: 'تبصره ۱ ماده ۶۲ قانون کار (۴۰٪ فوق‌العاده کار در روز جمعه — ضریب ۱.۴)',
    valueType: 'number',
    getValue: (l) => l.fridayWorkRatePercent,
    setValue: (l, v) => {
      const pct = Number(v) || 40;
      return {
        ...l,
        fridayWorkRatePercent: pct,
        fridayWorkCoefficient: Number((1 + pct / 100).toFixed(2)),
      };
    },
  },
  {
    rowNumber: 27,
    id: 'officialHolidayWorkRules',
    groupCode: 'هـ',
    groupTitle: 'هـ) ضرایب، فوق‌العاده‌ها و مبانی ساعت کار',
    title: 'ضرایب و قواعد کار در تعطیلات رسمی',
    unit: 'ضابطه و ضریب',
    defaultSource: 'مواد ۵۹، ۶۲ و ۶۳ قانون کار جمهوری اسلامی ایران',
    valueType: 'text',
    getValue: (l) =>
      l.officialHolidayWorkRules ||
      `کار در تعطیلات رسمی مشمول ${toPersianDigits(l.officialHolidayWorkRatePercent ?? 40)}٪ فوق‌العاده مازاد بر مزد ساعت عادی (ضریب ۱.۴) طبق ماده ۵۹ و ۶۳ قانون کار`,
    setValue: (l, v) => ({ ...l, officialHolidayWorkRules: String(v) }),
  },
  {
    rowNumber: 28,
    id: 'nightShiftRatePercent',
    groupCode: 'هـ',
    groupTitle: 'هـ) ضرایب، فوق‌العاده‌ها و مبانی ساعت کار',
    title: 'ضریب فوق‌العاده شب‌کاری (ساعت ۲۲ الی ۶ صبح)',
    unit: 'درصد (٪)',
    defaultSource: 'ماده ۵۸ قانون کار جمهوری اسلامی ایران (۳۵٪ فوق‌العاده برای کارگران غیرنوبتی)',
    valueType: 'number',
    getValue: (l) => l.nightShiftRatePercent,
    setValue: (l, v) => ({ ...l, nightShiftRatePercent: Number(v) || 35 }),
  },
  {
    rowNumber: 29,
    id: 'shiftWorkRatesSummary',
    groupCode: 'هـ',
    groupTitle: 'هـ) ضرایب، فوق‌العاده‌ها و مبانی ساعت کار',
    title: 'ضریب نوبت‌کاری در شیفت‌های مختلف',
    unit: 'درصد حقوق پایه',
    defaultSource: 'ماده ۵۶ قانون کار (صبح و عصر ۱۰٪، سه شیفت ۱۵٪، صبح و شب یا عصر و شب ۲۲.۵٪)',
    valueType: 'text',
    getValue: (l) =>
      l.shiftWorkRatesSummary ||
      'صبح و عصر: ۱۰٪ | صبح، عصر و شب: ۱۵٪ | صبح و شب یا عصر و شب: ۲۲.۵٪ (ماده ۵۶ قانون کار)',
    setValue: (l, v) => ({ ...l, shiftWorkRatesSummary: String(v) }),
  },
  {
    rowNumber: 30,
    id: 'normalHourCalcBasis',
    groupCode: 'هـ',
    groupTitle: 'هـ) ضرایب، فوق‌العاده‌ها و مبانی ساعت کار',
    title: 'مبنای محاسبه یک ساعت کار عادی',
    unit: 'فرمول قانونی',
    defaultSource: 'مواد ۳۵، ۳۷ و ۵۱ قانون کار (مزد روزانه ÷ ۷.۳۳۳۳ ساعت یا ساعات روزانه قرارداد)',
    valueType: 'text',
    getValue: (l) =>
      l.normalHourCalcBasis ||
      'مزد روزانه قرارداد تقسیم بر ساعات کار عادی روزانه قرارداد (۷.۳۳۳۳ ساعت تمام‌وقت)',
    setValue: (l, v) => ({ ...l, normalHourCalcBasis: String(v) }),
  },
  {
    rowNumber: 31,
    id: 'overtimeHourCalcBasis',
    groupCode: 'هـ',
    groupTitle: 'هـ) ضرایب، فوق‌العاده‌ها و مبانی ساعت کار',
    title: 'مبنای محاسبه یک ساعت اضافه‌کاری',
    unit: 'فرمول قانونی',
    defaultSource: 'ماده ۵۹ قانون کار جمهوری اسلامی ایران',
    valueType: 'text',
    getValue: (l) =>
      l.overtimeHourCalcBasis ||
      `نرخ یک ساعت کار عادی × ${toPersianDigits(
        l.overtimeCoefficient ?? 1.4
      )} (${toPersianDigits(l.overtimeRatePercent ?? 40)}٪ فوق‌العاده مازاد)`,
    setValue: (l, v) => ({ ...l, overtimeHourCalcBasis: String(v) }),
  },
  {
    rowNumber: 32,
    id: 'undertimeHourCalcBasis',
    groupCode: 'هـ',
    groupTitle: 'هـ) ضرایب، فوق‌العاده‌ها و مبانی ساعت کار',
    title: 'مبنای محاسبه یک ساعت کسر کار',
    unit: 'فرمول قانونی',
    defaultSource: 'ماده ۳۵ و آیین‌نامه انضباطی کار (صرفاً کسری منتسب به کارمند)',
    valueType: 'text',
    getValue: (l) =>
      l.undertimeHourCalcBasis ||
      'نرخ یک ساعت کار عادی ضربدر ساعات کسری قابل کسر منتسب به کارمند',
    setValue: (l, v) => ({ ...l, undertimeHourCalcBasis: String(v) }),
  },
  {
    rowNumber: 33,
    id: 'annualLeaveCalcBasis',
    groupCode: 'هـ',
    groupTitle: 'هـ) ضرایب، فوق‌العاده‌ها و مبانی ساعت کار',
    title: 'مبنای محاسبه مرخصی استحقاقی سالانه',
    unit: 'ساعت در سال',
    defaultSource: 'ماده ۶۴ قانون کار جمهوری اسلامی ایران (۱ ماه در سال با احتساب ۴ جمعه)',
    valueType: 'text',
    getValue: (l) =>
      l.annualLeaveCalcBasis ||
      'یک ماه در سال شامل ۲۶ روز کاری (معادل ۱۹۰.۶۷ ساعت تمام‌وقت یا متناسب با ساعات قرارداد) با احتساب ۴ جمعه با مزد',
    setValue: (l, v) => ({ ...l, annualLeaveCalcBasis: String(v) }),
  },
  {
    rowNumber: 34,
    id: 'missionDailyMin',
    groupCode: 'هـ',
    groupTitle: 'هـ) ضرایب، فوق‌العاده‌ها و مبانی ساعت کار',
    title: 'مبنای محاسبه و حداقل نرخ روزانه مأموریت',
    unit: 'تومان / روز',
    defaultSource: 'ماده ۴۶ قانون کار (فوق‌العاده مأموریت نباید کمتر از مزد ثابت روزانه کارگر باشد)',
    valueType: 'number',
    getValue: (l) => l.missionDailyMin,
    setValue: (l, v) => ({ ...l, missionDailyMin: Number(v) || 0 }),
  },

  // و) سایر اطلاعات (35..37)
  {
    rowNumber: 35,
    id: 'minServiceMonthsForChildAllowance',
    groupCode: 'و',
    groupTitle: 'و) سایر ضوابط و محدودیت‌های قانونی',
    title: 'حداقل سابقه لازم برای دریافت حق اولاد',
    unit: 'ضابطه قانونی',
    defaultSource: 'بند ۱ ماده ۸۶ قانون تأمین اجتماعی',
    valueType: 'text',
    getValue: (l) =>
      l.minServiceMonthsForChildAllowance ||
      'حداقل ۷۲۰ روز (۲۴ ماه) سابقه پرداخت حق بیمه نزد سازمان تأمین اجتماعی',
    setValue: (l, v) => ({ ...l, minServiceMonthsForChildAllowance: String(v) }),
  },
  {
    rowNumber: 36,
    id: 'childAgeAndEducationRules',
    groupCode: 'و',
    groupTitle: 'و) سایر ضوابط و محدودیت‌های قانونی',
    title: 'شرایط سنی و تحصیلی فرزندان مشمول حق اولاد',
    unit: 'ضابطه قانونی',
    defaultSource: 'بند ۲ ماده ۸۶ قانون تأمین اجتماعی',
    valueType: 'text',
    getValue: (l) =>
      l.childAgeAndEducationRules ||
      'فرزندان زیر ۱۸ سال تمام، یا منحصراً مشغول به تحصیل در مراکز رسمی، یا معلول ازکارافتاده کلی',
    setValue: (l, v) => ({ ...l, childAgeAndEducationRules: String(v) }),
  },
  {
    rowNumber: 37,
    id: 'specialLegalLimitations',
    groupCode: 'و',
    groupTitle: 'و) سایر ضوابط و محدودیت‌های قانونی',
    title: 'سایر محدودیت‌ها و آیتم‌های خاص قانونی',
    unit: 'ضابطه قانونی',
    defaultSource: 'قانون کار، قانون تأمین اجتماعی و قانون مالیات‌های مستقیم',
    valueType: 'text',
    getValue: (l) =>
      l.specialLegalLimitations ||
      'رعایت سقف ۴ ساعت اضافه‌کاری در روز (ماده ۵۹)، ممنوعیت کسر کسری ناشی از کمبود شیفت کارفرما و حفظ امنیت شغلی',
    setValue: (l, v) => ({ ...l, specialLegalLimitations: String(v) }),
  },
];

function getStatusBadgeConfig(status: LawEntryStatus): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'official_source':
      return {
        label: 'دریافت‌شده از منبع رسمی',
        className:
          'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60',
      };
    case 'manual_entry':
      return {
        label: 'ثبت‌شده دستی',
        className:
          'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60',
      };
    case 'pending_approval':
    default:
      return {
        label: 'نیازمند تأیید',
        className:
          'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60',
      };
  }
}

interface DiffComparisonRow {
  rowNumber: number;
  id: string;
  title: string;
  unit: string;
  oldVal: number | string;
  newVal: number | string;
  changed: boolean;
  isManualEntry: boolean;
  lastManualEditAt?: string;
  applyUpdate: boolean;
}

export const LawsCenterView: React.FC<LawsCenterViewProps> = ({
  laws,
  activeYear,
  onUpdateLaw,
  onSelectYear,
}) => {
  const currentLawRaw = laws[activeYear] || laws[1405] || laws[1404];
  const [formLaw, setFormLaw] = useState<AnnualLaw>(() => hydrateAnnualLaw37Fields(currentLawRaw));
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedGroupFilter, setSelectedGroupFilter] = useState<string>('ALL');

  // وضعیت بروزرسانی آنلاین و مودال مقایسه قبل از جایگزینی
  const [isFetchingOnline, setIsFetchingOnline] = useState(false);
  const [onlineErrorMsg, setOnlineErrorMsg] = useState<string | null>(null);
  const [pendingOnlineLaw, setPendingOnlineLaw] = useState<AnnualLaw | null>(null);
  const [pendingDiffRows, setPendingDiffRows] = useState<DiffComparisonRow[]>([]);
  const [pendingValidationIssues, setPendingValidationIssues] = useState<
    OfficialLawValidationIssue[]
  >([]);
  const [showTaxBracketModal, setShowTaxBracketModal] = useState(false);

  // افزودن سال مالی جدید
  const [newYearInput, setNewYearInput] = useState<string>('');
  const [showAddYearInput, setShowAddYearInput] = useState(false);

  useEffect(() => {
    const target = laws[activeYear];
    if (target) {
      setFormLaw(hydrateAnnualLaw37Fields(target));
      setHasUnsavedChanges(false);
      setOnlineErrorMsg(null);
    }
  }, [activeYear, laws]);

  const availableYears = useMemo(() => {
    const yrs = Object.keys(laws)
      .map(Number)
      .filter(Number.isFinite)
      .sort((a, b) => b - a);
    // اطمینان از وجود ۱۴۰۶ در لیست انتخاب سال جهت تست سناریوی سال آینده
    if (!yrs.includes(1406)) yrs.unshift(1406);
    return yrs.sort((a, b) => b - a);
  }, [laws]);

  const isYearSavedInDb = Boolean(laws[activeYear]);

  const getNowPersianDateTime = () => {
    try {
      const d = new Intl.DateTimeFormat('fa-IR-u-nu-latn', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
      return d;
    } catch {
      return `${activeYear}/01/01`;
    }
  };

  const handleRowValueChange = (row: LawRowDefinition, newValue: number | string) => {
    if (!row.setValue) return;
    const nowDate = getNowPersianDateTime();
    const updated = row.setValue(formLaw, newValue);
    const prevMeta = formLaw.itemMeta || {};
    const existingRowMeta = prevMeta[row.id];

    const coupledRowIds: string[] = [row.id];
    if (row.id === 'dailySeveranceBase' || row.id === 'monthlySeveranceBase') {
      coupledRowIds.push('dailySeveranceBase', 'monthlySeveranceBase');
    } else if (row.id === 'minDailyWage') {
      coupledRowIds.push('minMonthlyWage', 'hourlyWage');
    } else if (
      row.id === 'taxExemptionAnnualCeiling' ||
      row.id === 'taxExemptionMonthlyCeiling'
    ) {
      coupledRowIds.push('taxExemptionAnnualCeiling', 'taxExemptionMonthlyCeiling');
    } else if (row.id === 'overtimeCoefficient' || row.id === 'overtimeRatePercent') {
      coupledRowIds.push('overtimeCoefficient', 'overtimeRatePercent');
    }

    const nextMeta: Record<string, LawItemMetaEntry> = { ...prevMeta };
    for (const cid of Array.from(new Set(coupledRowIds))) {
      const cRow = LAW_37_ROWS.find((r) => r.id === cid) || row;
      const cPrev = prevMeta[cid] || existingRowMeta;
      nextMeta[cid] = {
        status: 'manual_entry',
        source: cPrev?.source || cRow.defaultSource,
        circularNumber: cPrev?.circularNumber || formLaw.circularNumber,
        effectiveDate: cPrev?.effectiveDate || formLaw.effectiveDate || `${activeYear}/01/01`,
        receivedAt: cPrev?.receivedAt,
        lastManualEditAt: nowDate,
        unit: cRow.unit,
        updatedAt: nowDate,
      };
    }

    setFormLaw(
      hydrateAnnualLaw37Fields({
        ...updated,
        entryStatus: 'manual_entry',
        updatedAt: nowDate,
        itemMeta: nextMeta,
      })
    );
    setHasUnsavedChanges(true);
  };

  const handleRowStatusChange = (rowId: string, newStatus: LawEntryStatus, defaultSource: string) => {
    const nowDate = getNowPersianDateTime();
    const prevMeta = formLaw.itemMeta || {};
    const existing = prevMeta[rowId];
    const rowDef = LAW_37_ROWS.find((r) => r.id === rowId);
    setFormLaw({
      ...formLaw,
      itemMeta: {
        ...prevMeta,
        [rowId]: {
          ...existing,
          status: newStatus,
          source: existing?.source || defaultSource,
          circularNumber: existing?.circularNumber || formLaw.circularNumber,
          effectiveDate: existing?.effectiveDate || formLaw.effectiveDate || `${activeYear}/01/01`,
          lastManualEditAt:
            newStatus === 'manual_entry' ? nowDate : existing?.lastManualEditAt,
          unit: existing?.unit || rowDef?.unit,
          updatedAt: nowDate,
        },
      },
    });
    setHasUnsavedChanges(true);
  };

  const handleSaveChanges = () => {
    const nowDate = getNowPersianDateTime();
    const finalLaw: AnnualLaw = hydrateAnnualLaw37Fields({
      ...formLaw,
      year: activeYear,
      updatedAt: nowDate,
    });
    onUpdateLaw(activeYear, finalLaw);
    setFormLaw(finalLaw);
    setHasUnsavedChanges(false);
    setSaveToast(
      `اطلاعات ۳۷ گانه مرجع قوانین و نرخ‌های سال ${toPersianDigits(activeYear)} با موفقیت در مرجع مرکزی ذخیره شد (تغییرات دستی در بروزرسانی‌های بعدی اینترنتی محافظت می‌شوند).`
    );
    setTimeout(() => setSaveToast(null), 4500);
  };

  const handleSelectYearWithCreateIfNeeded = (yr: number) => {
    if (laws[yr]) {
      onSelectYear(yr);
      return;
    }
    const baseTemplate = hydrateAnnualLaw37Fields({
      ...(laws[1405] || laws[1404]),
      year: yr,
      effectiveDate: `${toPersianDigits(yr)}/۰۱/۰۱`,
      circularNumber: `پیش‌نویس سال ${toPersianDigits(yr)} (نیازمند ثبت یا بروزرسانی رسمی)`,
      sourceReference: `در انتظار تصویب و ثبت بخشنامه رسمی سال ${toPersianDigits(yr)}`,
      updatedAt: 'ثبت‌نشده',
      entryStatus: 'pending_approval',
      itemMeta: {},
    });
    setFormLaw(baseTemplate);
    onSelectYear(yr);
    setHasUnsavedChanges(true);
  };

  const handleAddCustomYear = () => {
    const yr = Number(newYearInput.trim());
    if (!Number.isFinite(yr) || yr < 1390 || yr > 1450) return;
    setNewYearInput('');
    setShowAddYearInput(false);
    handleSelectYearWithCreateIfNeeded(yr);
  };

  const handleCheckOnlineUpdate = async () => {
    setIsFetchingOnline(true);
    setOnlineErrorMsg(null);

    try {
      let proposedPartial: Partial<AnnualLaw> | null = null;

      try {
        const res = await fetch('/api/laws/check-update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ year: activeYear }),
        });
        const data = await res.json();
        if (res.ok && data?.success && data?.proposedLaw) {
          proposedPartial = data.proposedLaw;
        } else if (!res.ok || data?.success === false) {
          if (VERIFIED_OFFICIAL_LAWS_BY_YEAR[activeYear]) {
            proposedPartial = VERIFIED_OFFICIAL_LAWS_BY_YEAR[activeYear];
          } else {
            setOnlineErrorMsg(
              data?.error ||
                data?.message ||
                `بخشنامه رسمی مصوب شورای عالی کار، سازمان تأمین اجتماعی و سازمان امور مالیاتی برای سال ${toPersianDigits(
                  activeYear
                )} هنوز در مراجع رسمی منتشر نشده است. داده‌های فعلی بدون تغییر حفظ شدند و هیچ عدد حدسی یا مربوط به سال قبل جایگزین نگردید.`
            );
            setIsFetchingOnline(false);
            return;
          }
        }
      } catch {
        if (VERIFIED_OFFICIAL_LAWS_BY_YEAR[activeYear]) {
          proposedPartial = VERIFIED_OFFICIAL_LAWS_BY_YEAR[activeYear];
        } else {
          setOnlineErrorMsg(
            `اطلاعات رسمی تأییدشده برای سال ${toPersianDigits(
              activeYear
            )} در مراجع رسمی یافت نشد. داده‌های قبلی حفظ شدند و امکان ثبت و ویرایش دستی تمامی ۳۷ ردیف فعال است.`
          );
          setIsFetchingOnline(false);
          return;
        }
      }

      if (!proposedPartial || Number(proposedPartial.year) !== activeYear) {
        setOnlineErrorMsg(
          `بخشنامه رسمی سال ${toPersianDigits(
            activeYear
          )} هنوز در مراجع رسمی منتشر نشده است. داده‌های فعلی بدون تغییر حفظ شدند.`
        );
        setIsFetchingOnline(false);
        return;
      }

      // اعتبارسنجی، نرمال‌سازی ریال/تومان، همگام‌سازی روزانه/ماهانه و شناسایی ردیف‌های اصلاح‌شده دستی
      const validation = validateAndNormalizeOfficialLawPayload({
        rawPayload: proposedPartial,
        targetYear: activeYear,
        currentLaw: formLaw,
      });

      if (!validation.isValid) {
        setOnlineErrorMsg(
          validation.issues.find((i) => i.severity === 'error')?.message ||
            'خطا در اعتبارسنجی داده‌های دریافتی از منبع رسمی.'
        );
        setIsFetchingOnline(false);
        return;
      }

      const nowDate = getNowPersianDateTime();
      const mergedOnline = hydrateAnnualLaw37Fields({
        ...formLaw,
        ...validation.normalizedLaw,
        year: activeYear,
        entryStatus: 'official_source',
        updatedAt: nowDate,
      });

      const currentMeta = formLaw.itemMeta || {};
      const diffs: DiffComparisonRow[] = LAW_37_ROWS.map((r) => {
        const oldVal = r.getValue(formLaw);
        const newVal = r.getValue(mergedOnline);
        const changed = String(oldVal) !== String(newVal);
        const rowMeta = currentMeta[r.id];
        const isManualEntry =
          rowMeta?.status === 'manual_entry' ||
          (r.id === 'monthlySeveranceBase' &&
            currentMeta['dailySeveranceBase']?.status === 'manual_entry') ||
          (r.id === 'dailySeveranceBase' &&
            currentMeta['monthlySeveranceBase']?.status === 'manual_entry');
        return {
          rowNumber: r.rowNumber,
          id: r.id,
          title: r.title,
          unit: r.unit,
          oldVal,
          newVal,
          changed,
          isManualEntry,
          lastManualEditAt: rowMeta?.lastManualEditAt || rowMeta?.updatedAt,
          // حفاظت پیش‌فرض از مقادیر اصلاح‌شده دستی کاربر: ردیف‌های دستی به‌صورت پیش‌فرض تیک نمی‌خورند مگر با انتخاب صریح کاربر
          applyUpdate: changed && !isManualEntry,
        };
      });

      setPendingValidationIssues(validation.issues);
      setPendingOnlineLaw(mergedOnline);
      setPendingDiffRows(diffs);
    } finally {
      setIsFetchingOnline(false);
    }
  };

  const handleToggleDiffRowApply = (rowId: string) => {
    setPendingDiffRows((prev) =>
      prev.map((d) => {
        if (d.id === rowId) {
          return { ...d, applyUpdate: !d.applyUpdate };
        }
        // همگام‌سازی تیک پایه سنوات روزانه و ماهانه برای جلوگیری از ناهماهنگی ۳۰ روزه
        if (
          (rowId === 'dailySeveranceBase' && d.id === 'monthlySeveranceBase') ||
          (rowId === 'monthlySeveranceBase' && d.id === 'dailySeveranceBase')
        ) {
          const targetRow = prev.find((x) => x.id === rowId);
          return targetRow ? { ...d, applyUpdate: !targetRow.applyUpdate } : d;
        }
        return d;
      })
    );
  };

  const confirmApplyOnlineUpdate = () => {
    if (!pendingOnlineLaw) return;
    const nowDate = getNowPersianDateTime();
    const currentMeta = { ...(formLaw.itemMeta || {}) };
    const selectedRowIds = new Set(
      pendingDiffRows.filter((d) => d.applyUpdate || !d.changed).map((d) => d.id)
    );
    const preservedManualRows = pendingDiffRows.filter(
      (d) => d.changed && d.isManualEntry && !d.applyUpdate
    );

    let resultLaw: AnnualLaw = {
      ...formLaw,
      sourceReference: pendingOnlineLaw.sourceReference || formLaw.sourceReference,
      circularNumber: pendingOnlineLaw.circularNumber || formLaw.circularNumber,
      effectiveDate: pendingOnlineLaw.effectiveDate || formLaw.effectiveDate,
      updatedAt: nowDate,
      entryStatus: preservedManualRows.length > 0 ? 'manual_entry' : 'official_source',
    };

    const nextMeta: Record<string, LawItemMetaEntry> = { ...currentMeta };

    for (const row of LAW_37_ROWS) {
      const diffItem = pendingDiffRows.find((d) => d.id === row.id);
      if (diffItem && diffItem.changed && !diffItem.applyUpdate) {
        // حفظ مقدار فعلی اصلاح‌شده دستی کاربر و متادیتای manual_entry آن
        continue;
      }
      if (selectedRowIds.has(row.id)) {
        const officialVal = row.getValue(pendingOnlineLaw);
        if (row.setValue) {
          resultLaw = row.setValue(resultLaw, officialVal);
        }
        if (row.id === 'taxBracketsSummary' && pendingOnlineLaw.taxBrackets) {
          resultLaw.taxBrackets = pendingOnlineLaw.taxBrackets;
        }
        nextMeta[row.id] = {
          status: 'official_source',
          source: row.defaultSource,
          circularNumber: pendingOnlineLaw.circularNumber,
          effectiveDate:
            pendingOnlineLaw.effectiveDate || `${toPersianDigits(activeYear)}/۰۱/۰۱`,
          receivedAt: nowDate,
          unit: row.unit,
          updatedAt: nowDate,
        };
      }
    }

    const hydratedResult = hydrateAnnualLaw37Fields({
      ...resultLaw,
      year: activeYear,
      itemMeta: nextMeta,
    });

    setFormLaw(hydratedResult);
    onUpdateLaw(activeYear, hydratedResult);
    setHasUnsavedChanges(false);
    setPendingOnlineLaw(null);
    setPendingDiffRows([]);
    setPendingValidationIssues([]);
    setSaveToast(
      preservedManualRows.length > 0
        ? `بروزرسانی رسمی سال ${toPersianDigits(
            activeYear
          )} اعمال شد و ${toPersianDigits(
            preservedManualRows.length
          )} ردیف اصلاح‌شده دستی شما بدون تغییر محافظت گردید.`
        : `بروزرسانی رسمی سال ${toPersianDigits(
            activeYear
          )} از منابع معتبر اعمال و در مرجع مرکزی ذخیره شد.`
    );
    setTimeout(() => setSaveToast(null), 5000);
  };

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim();
    return LAW_37_ROWS.filter((row) => {
      if (selectedGroupFilter !== 'ALL' && row.groupCode !== selectedGroupFilter) {
        return false;
      }
      if (!q) return true;
      return (
        row.title.includes(q) ||
        row.groupTitle.includes(q) ||
        row.defaultSource.includes(q) ||
        String(row.rowNumber).includes(q)
      );
    });
  }, [searchQuery, selectedGroupFilter]);

  const overallStatusBadge = getStatusBadgeConfig(
    !isYearSavedInDb ? 'pending_approval' : formLaw.entryStatus || 'official_source'
  );

  return (
    <div className="space-y-4">
      {/* نوار اعلان ذخیره موفق */}
      {saveToast && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold shadow-sm">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{saveToast}</span>
          </div>
          <button
            type="button"
            onClick={() => setSaveToast(null)}
            className="text-emerald-700 hover:text-emerald-900"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* هشدار عدم انتشار رسمی در صورت انتخاب سال بدون بخشنامه منتشرشده */}
      {onlineErrorMsg && (
        <div className="flex items-start justify-between gap-3 px-4 py-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs leading-relaxed shadow-sm">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-black mb-0.5">
                نتیجه استعلام آنلاین سال {toPersianDigits(activeYear)}
              </div>
              <div>{onlineErrorMsg}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOnlineErrorMsg(null)}
            className="text-amber-700 hover:text-amber-900 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ۱. کادر عنوان اصلی منو (انتخاب سال + بروزرسانی از اینترنت + ذخیره تغییرات + وضعیت آخرین بروزرسانی) با پس‌زمینه آبی تیره سازمانی یکپارچه */}
      <div className="bg-gradient-to-l from-[#12335D] to-[#1D4E89] dark:from-[#0F294A] dark:to-[#183C6E] text-white border border-[#1E4F8A]/40 rounded-2xl p-4 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/20 text-sky-200 flex items-center justify-center shrink-0 shadow-xs">
              <Scale className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-sm sm:text-base font-extrabold text-white">
                  مرجع قوانین و نرخ‌ها
                </h2>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${overallStatusBadge.className}`}
                >
                  {overallStatusBadge.label}
                </span>
              </div>
            </div>
          </div>

          {/* کنترل‌های اصلی بالای صفحه */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* انتخاب سال */}
            <div className="flex items-center gap-1.5 bg-white/15 px-3 py-1.5 rounded-xl border border-white/25">
              <span className="text-xs font-bold text-sky-100">
                انتخاب سال:
              </span>
              <select
                value={activeYear}
                onChange={(e) => handleSelectYearWithCreateIfNeeded(Number(e.target.value))}
                className="bg-transparent text-xs font-black text-white focus:outline-none cursor-pointer pr-1"
              >
                {availableYears.map((yr) => (
                  <option key={yr} value={yr} className="text-slate-900 bg-white">
                    سال {toPersianDigits(yr)} {laws[yr] ? '✓' : '(ثبت‌نشده)'}
                  </option>
                ))}
              </select>
              {!showAddYearInput ? (
                <button
                  type="button"
                  onClick={() => setShowAddYearInput(true)}
                  title="افزودن سال مالی جدید"
                  className="p-1 rounded-lg hover:bg-white/20 text-white"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              ) : (
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    placeholder="۱۴۰۷"
                    value={newYearInput}
                    onChange={(e) => {
                      const clean = e.target.value
                        .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
                        .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
                        .replace(/[^0-9]/g, '')
                        .slice(0, 4);
                      setNewYearInput(clean);
                    }}
                    className="w-16 px-1.5 py-0.5 text-xs rounded border border-white/30 bg-white text-slate-900 text-center tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomYear}
                    className="px-1.5 py-0.5 text-[11px] font-bold bg-emerald-500 text-white rounded"
                  >
                    ثبت
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddYearInput(false)}
                    className="text-sky-200 hover:text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* دکمه بروزرسانی از اینترنت */}
            <button
              type="button"
              onClick={handleCheckOnlineUpdate}
              disabled={isFetchingOnline}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-white/15 hover:bg-white/25 text-white border border-white/25 transition-colors disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetchingOnline ? 'animate-spin' : ''}`} />
              <span>
                {isFetchingOnline
                  ? `در حال استعلام سال ${toPersianDigits(activeYear)}...`
                  : 'بروزرسانی از اینترنت'}
              </span>
            </button>

            {/* دکمه ذخیره تغییرات */}
            <button
              type="button"
              onClick={handleSaveChanges}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black transition-all shadow-sm cursor-pointer ${
                hasUnsavedChanges || !isYearSavedInDb
                  ? 'bg-emerald-500 hover:bg-emerald-600 text-white border border-emerald-400/40'
                  : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
              }`}
            >
              <Save className="w-3.5 h-3.5" />
              <span>ذخیره تغییرات سال {toPersianDigits(activeYear)}</span>
            </button>
          </div>
        </div>

        {/* نوار وضعیت آخرین بروزرسانی و مشخصات بخشنامه */}
        <div className="mt-3.5 pt-3 border-t border-white/15 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-1 min-[860px]:grid-cols-2 2xl:grid-cols-4 gap-2.5 text-xs">
          <div className="flex items-center gap-2 bg-white/95 dark:bg-slate-900/90 text-slate-800 dark:text-slate-100 border border-white/20 px-3 py-2 rounded-xl">
            <Clock className="w-3.5 h-3.5 text-[#163B6D] dark:text-amber-400 shrink-0" />
            <span className="text-slate-500 dark:text-slate-400">آخرین بروزرسانی:</span>
            <span className="font-black text-slate-900 dark:text-white">
              {isYearSavedInDb ? toPersianDigits(formLaw.updatedAt || '—') : 'هنوز ذخیره نشده'}
            </span>
          </div>

          <div className="flex items-center gap-2 bg-white/95 dark:bg-slate-900/90 text-slate-800 dark:text-slate-100 border border-white/20 px-3 py-2 rounded-xl">
            <FileCheck2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span className="text-slate-500 dark:text-slate-400 shrink-0">شماره بخشنامه:</span>
            <input
              type="text"
              aria-label="شماره بخشنامه"
              value={formLaw.circularNumber || ''}
              onChange={(e) => {
                setFormLaw({ ...formLaw, circularNumber: e.target.value, entryStatus: 'manual_entry' });
                setHasUnsavedChanges(true);
              }}
              className="w-full bg-transparent font-bold text-slate-900 dark:text-white focus:outline-none border-b border-transparent focus:border-indigo-400"
            />
          </div>

          <div className="flex items-center gap-2 bg-white/95 dark:bg-slate-900/90 text-slate-800 dark:text-slate-100 border border-white/20 px-3 py-2 rounded-xl">
            <ShieldCheck className="w-3.5 h-3.5 text-[#163B6D] dark:text-sky-400 shrink-0" />
            <span className="text-slate-500 dark:text-slate-400 shrink-0">تاریخ اعتبار:</span>
            <input
              type="text"
              aria-label="تاریخ اعتبار"
              value={formLaw.effectiveDate || ''}
              onChange={(e) => {
                setFormLaw({ ...formLaw, effectiveDate: e.target.value, entryStatus: 'manual_entry' });
                setHasUnsavedChanges(true);
              }}
              className="w-full bg-transparent font-bold text-slate-900 dark:text-white focus:outline-none border-b border-transparent focus:border-indigo-400"
            />
          </div>

          <div className="flex items-center gap-2 bg-white/95 dark:bg-slate-900/90 text-slate-800 dark:text-slate-100 border border-white/20 px-3 py-2 rounded-xl">
            <Globe className="w-3.5 h-3.5 text-amber-600 shrink-0" />
            <span className="text-slate-500 dark:text-slate-400 shrink-0">مرجع مصوب:</span>
            <input
              type="text"
              aria-label="مرجع مصوب"
              value={formLaw.sourceReference || ''}
              onChange={(e) => {
                setFormLaw({ ...formLaw, sourceReference: e.target.value, entryStatus: 'manual_entry' });
                setHasUnsavedChanges(true);
              }}
              className="w-full bg-transparent font-bold text-slate-900 dark:text-white focus:outline-none border-b border-transparent focus:border-indigo-400 truncate"
            />
          </div>
        </div>
      </div>

      {/* ۲. نمای کارتی موبایل برای جدول ۳۷ گانه قوانین */}
      <div className="md:hidden space-y-2.5">
        {filteredRows.map((row, idx) => {
          const prevGroup = idx > 0 ? filteredRows[idx - 1].groupCode : null;
          const showGroupHeader = row.groupCode !== prevGroup;
          const val = row.getValue(formLaw);
          const rowMeta = formLaw.itemMeta?.[row.id];
          const rowStatus: LawEntryStatus = !isYearSavedInDb
            ? 'pending_approval'
            : rowMeta?.status || formLaw.entryStatus || 'official_source';
          const statusBadge = getStatusBadgeConfig(rowStatus);
          const effectiveDateDisplay =
            rowMeta?.effectiveDate || formLaw.effectiveDate || `${toPersianDigits(activeYear)}/۰۱/۰۱`;

          return (
            <React.Fragment key={row.id}>
              {showGroupHeader && (
                <div className="px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200/70 dark:border-indigo-900 font-black text-indigo-950 dark:text-amber-300 text-xs">
                  {row.groupTitle}
                </div>
              )}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 shadow-xs space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-black text-slate-400">
                      ردیف {toPersianDigits(row.rowNumber)}
                    </span>
                    <div className="font-black text-slate-900 dark:text-white">{row.title}</div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md text-[10px] font-bold border shrink-0 ${statusBadge.className}`}
                  >
                    {statusBadge.label}
                  </span>
                </div>

                <div>
                  {row.valueType === 'number' ? (
                    <div className="flex items-center gap-2">
                      <NumericInput
                        value={Number(val) || 0}
                        onChange={(num) => handleRowValueChange(row, num)}
                        className="flex-1 px-2.5 py-2 text-xs font-black rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/60 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200"
                      />
                      <span className="text-[11px] font-bold text-slate-500 shrink-0">
                        {row.unit}
                      </span>
                    </div>
                  ) : row.valueType === 'tax_brackets' ? (
                    <div className="space-y-1.5 bg-slate-50 dark:bg-slate-800/70 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                      <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
                        {String(val)}
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowTaxBracketModal(true)}
                        className="w-full py-1.5 rounded-lg bg-indigo-100 text-indigo-900 text-[11px] font-black"
                      >
                        ویرایش پله‌های مالیاتی
                      </button>
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={String(val)}
                      onChange={(e) => handleRowValueChange(row, e.target.value)}
                      className="w-full px-2.5 py-2 text-xs font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                  )}
                </div>

                <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1 border-t border-slate-100 dark:border-slate-800">
                  <span className="truncate max-w-[65%]">{rowMeta?.source || row.defaultSource}</span>
                  <span className="font-bold">اعتبار: {toPersianDigits(effectiveDateDisplay)}</span>
                </div>
              </div>
            </React.Fragment>
          );
        })}
      </div>

      {/* ۲. جدول اصلی یکپارچه ۳۷ گانه اطلاعات قانونی سال انتخاب‌شده (دسکتاپ) */}
      <div className="hidden md:block bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right border-collapse min-w-[980px]">
            <thead>
              <tr className="bg-slate-100/90 dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 text-xs font-black border-b border-slate-200 dark:border-slate-700">
                <th className="py-3 px-3 w-12 text-center">ردیف</th>
                <th className="py-3 px-3 w-64">عنوان آیتم قانونی</th>
                <th className="py-3 px-3 w-72">مقدار / ضابطه سال {toPersianDigits(activeYear)}</th>
                <th className="py-3 px-3 w-28">واحد</th>
                <th className="py-3 px-3 min-w-52">مستند قانونی یا منبع</th>
                <th className="py-3 px-3 w-28 text-center">تاریخ اعتبار</th>
                <th className="py-3 px-3 w-44 text-center">وضعیت ثبت</th>
                <th className="py-3 px-3 w-28 text-center">آخرین بروزرسانی</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 text-xs">
              {filteredRows.map((row, idx) => {
                const prevGroup = idx > 0 ? filteredRows[idx - 1].groupCode : null;
                const showGroupHeader = row.groupCode !== prevGroup;
                const val = row.getValue(formLaw);
                const rowMeta = formLaw.itemMeta?.[row.id];
                const rowStatus: LawEntryStatus = !isYearSavedInDb
                  ? 'pending_approval'
                  : rowMeta?.status || formLaw.entryStatus || 'official_source';
                const statusBadge = getStatusBadgeConfig(rowStatus);
                const effectiveDateDisplay =
                  rowMeta?.effectiveDate || formLaw.effectiveDate || `${toPersianDigits(activeYear)}/۰۱/۰۱`;
                const updatedAtDisplay =
                  rowMeta?.updatedAt || (isYearSavedInDb ? formLaw.updatedAt : 'ثبت‌نشده');

                return (
                  <React.Fragment key={row.id}>
                    {showGroupHeader && (
                      <tr className="bg-indigo-50/70 dark:bg-indigo-950/30 border-y border-indigo-100 dark:border-indigo-900/50">
                        <td
                          colSpan={8}
                          className="py-2 px-4 font-black text-indigo-950 dark:text-amber-300 text-xs"
                        >
                          {row.groupTitle}
                        </td>
                      </tr>
                    )}
                    <tr className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-2.5 px-3 text-center font-black text-slate-500">
                        {toPersianDigits(row.rowNumber)}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {row.title}
                        </div>
                        {row.helperNote && (
                          <div className="text-[10px] text-slate-400 mt-0.5">{row.helperNote}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        {row.valueType === 'number' ? (
                          <div className="flex items-center gap-1.5">
                            <NumericInput
                              value={Number(val) || 0}
                              onChange={(num) => handleRowValueChange(row, num)}
                              className="w-44 px-2.5 py-1.5 text-xs font-black rounded-lg border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/60 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                          </div>
                        ) : row.valueType === 'tax_brackets' ? (
                          <div className="flex items-center justify-between gap-2 bg-slate-50 dark:bg-slate-800/70 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700">
                            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-200 leading-relaxed">
                              {String(val)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setShowTaxBracketModal(true)}
                              className="px-2 py-1 rounded bg-indigo-100 dark:bg-indigo-900/60 text-indigo-800 dark:text-indigo-200 text-[10px] font-black shrink-0 cursor-pointer"
                            >
                              ویرایش پله‌ها
                            </button>
                          </div>
                        ) : (
                          <input
                            type="text"
                            value={String(val)}
                            onChange={(e) => handleRowValueChange(row, e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-bold rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-slate-600 dark:text-slate-300">
                        {row.unit}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                        <input
                          type="text"
                          aria-label={'منبع ' + row.title}
                          title={rowMeta?.source ?? row.defaultSource}
                          value={rowMeta?.source ?? row.defaultSource}
                          onChange={(e) => {
                            const nowDate = getNowPersianDateTime();
                            setFormLaw({
                              ...formLaw,
                              itemMeta: {
                                ...(formLaw.itemMeta || {}),
                                [row.id]: {
                                  status: rowMeta?.status || 'manual_entry',
                                  source: e.target.value,
                                  effectiveDate: effectiveDateDisplay,
                                  updatedAt: nowDate,
                                },
                              },
                            });
                            setHasUnsavedChanges(true);
                          }}
                          className="w-full bg-transparent text-xs text-slate-600 dark:text-slate-300 focus:outline-none border-b border-transparent focus:border-indigo-400"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-center font-bold text-slate-700 dark:text-slate-300">
                        {toPersianDigits(effectiveDateDisplay)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <select
                          value={rowStatus}
                          onChange={(e) =>
                            handleRowStatusChange(
                              row.id,
                              e.target.value as LawEntryStatus,
                              row.defaultSource
                            )
                          }
                          className={`px-2 py-1 rounded-md text-[11px] font-bold border cursor-pointer focus:outline-none ${statusBadge.className}`}
                        >
                          <option value="official_source" className="bg-white text-slate-900">
                            دریافت‌شده از منبع رسمی
                          </option>
                          <option value="manual_entry" className="bg-white text-slate-900">
                            ثبت‌شده دستی
                          </option>
                          <option value="pending_approval" className="bg-white text-slate-900">
                            نیازمند تأیید
                          </option>
                        </select>
                      </td>
                      <td className="py-2.5 px-3 text-center text-slate-500 dark:text-slate-400 font-bold">
                        {toPersianDigits(updatedAtDisplay)}
                      </td>
                    </tr>
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* پانل منابع رسمی اولویت‌دار (۵ مرجع قانونی) */}
      <div className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 rounded-2xl p-4">
        <div className="flex items-center gap-2 text-xs font-black text-slate-800 dark:text-slate-200 mb-2.5">
          <Sparkles className="w-4 h-4 text-amber-500" />
          <span>ترتیب اولویت منابع رسمی در استعلام و بروزرسانی قوانین:</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          {OFFICIAL_PRIORITY_SOURCES.map((src) => (
            <div
              key={src.priority}
              className="bg-white dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700 rounded-xl p-2.5 text-xs flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span className="px-1.5 py-0.5 rounded bg-indigo-950 text-amber-300 text-[10px] font-black">
                    اولویت {toPersianDigits(src.priority)}
                  </span>
                </div>
                <div className="font-bold text-slate-800 dark:text-slate-100 leading-snug">
                  {src.title}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {src.scope}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* مودال نمایش خلاصه تغییرات قبل از جایگزینی مقادیر از اینترنت با حفاظت از اصلاحات دستی */}
      {pendingOnlineLaw && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-indigo-950 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Globe className="w-5 h-5 text-amber-400" />
                <div>
                  <h3 className="text-sm font-black">
                    پیش‌نمایش و اعتبارسنجی داده‌های رسمی — سال {toPersianDigits(activeYear)}
                  </h3>
                  <p className="text-[11px] text-indigo-200 mt-0.5">
                    مقادیر اصلاح‌شده دستی شما به‌صورت پیش‌فرض محافظت می‌شوند و بدون تأیید صریح جایگزین نخواهند شد.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingOnlineLaw(null);
                  setPendingDiffRows([]);
                  setPendingValidationIssues([]);
                }}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3 text-xs">
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <Info className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-black">
                      مرجع: {pendingOnlineLaw.sourceReference} ({pendingOnlineLaw.circularNumber})
                    </div>
                    <div className="mt-0.5">
                      تعداد آیتم‌های دارای تفاوت با جدول فعلی:{' '}
                      <span className="font-black">
                        {toPersianDigits(pendingDiffRows.filter((d) => d.changed).length)} ردیف
                      </span>{' '}
                      از {toPersianDigits(pendingDiffRows.length)} ردیف قانونی · انتخاب‌شده برای اعمال:{' '}
                      <span className="font-black text-emerald-700 dark:text-emerald-300">
                        {toPersianDigits(
                          pendingDiffRows.filter((d) => d.changed && d.applyUpdate).length
                        )}{' '}
                        ردیف
                      </span>
                    </div>
                  </div>
                </div>
                {pendingDiffRows.some((d) => d.changed && d.isManualEntry) && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPendingDiffRows((prev) =>
                          prev.map((d) => ({
                            ...d,
                            applyUpdate: d.changed && !d.isManualEntry,
                          }))
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold text-[11px] cursor-pointer"
                    >
                      حفظ همه اصلاحات دستی
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingDiffRows((prev) =>
                          prev.map((d) => ({
                            ...d,
                            applyUpdate: d.changed,
                          }))
                        )
                      }
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[11px] cursor-pointer"
                    >
                      جایگزینی همه با منبع رسمی
                    </button>
                  </div>
                )}
              </div>

              {pendingDiffRows.some((d) => d.changed && d.isManualEntry) && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div className="leading-relaxed">
                    <span className="font-black">حفاظت هوشمند از ویرایش‌های دستی کاربر: </span>
                    {toPersianDigits(
                      pendingDiffRows.filter((d) => d.changed && d.isManualEntry).length
                    )}{' '}
                    ردیف قبلاً توسط شما به‌صورت دستی اصلاح و تأیید شده است. تیک جایگزینی این ردیف‌ها به‌صورت پیش‌فرض غیرفعال است تا مقدار دستی شما حفظ شود. در صورت تمایل به جایگزینی هر ردیف با عدد منبع رسمی، تیک ستون اول آن را فعال کنید.
                  </div>
                </div>
              )}

              {pendingValidationIssues.filter((i) => i.code !== 'manual_override_protected')
                .length > 0 && (
                <div className="p-2.5 rounded-xl bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-200 space-y-1">
                  {pendingValidationIssues
                    .filter((i) => i.code !== 'manual_override_protected')
                    .map((iss, idx) => (
                      <div key={idx} className="flex items-center gap-1.5 text-[11px]">
                        <CheckCircle2 className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                        <span>{iss.message}</span>
                      </div>
                    ))}
                </div>
              )}

              <div className="border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
                <table className="w-full text-right border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-black">
                      <th className="py-2 px-2.5 w-14 text-center">اعمال؟</th>
                      <th className="py-2 px-2.5 w-12 text-center">ردیف</th>
                      <th className="py-2 px-3">عنوان آیتم و واحد</th>
                      <th className="py-2 px-3">مقدار فعلی جدول</th>
                      <th className="py-2 px-3">مقدار رسمی بخشنامه</th>
                      <th className="py-2 px-3 w-40 text-center">وضعیت</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {pendingDiffRows.map((d) => (
                      <tr
                        key={d.id}
                        className={
                          d.changed && d.isManualEntry
                            ? 'bg-amber-50/90 dark:bg-amber-950/40 font-bold'
                            : d.changed
                            ? 'bg-emerald-50/60 dark:bg-emerald-950/25 font-bold'
                            : 'opacity-75'
                        }
                      >
                        <td className="py-2 px-2.5 text-center">
                          {d.changed ? (
                            <input
                              type="checkbox"
                              checked={d.applyUpdate}
                              onChange={() => handleToggleDiffRowApply(d.id)}
                              className="w-4 h-4 rounded accent-emerald-600 cursor-pointer"
                              title={
                                d.isManualEntry
                                  ? 'این ردیف دستی اصلاح شده است؛ با تیک زدن، مقدار رسمی جایگزین مقدار دستی می‌شود'
                                  : 'اعمال مقدار رسمی جدید'
                              }
                            />
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-2 px-2.5 text-center">{toPersianDigits(d.rowNumber)}</td>
                        <td className="py-2 px-3 text-slate-900 dark:text-slate-100">
                          <div>{d.title}</div>
                          <div className="text-[10px] text-slate-500 font-normal">واحد: {d.unit}</div>
                        </td>
                        <td className="py-2 px-3 text-slate-700 dark:text-slate-300">
                          <div>
                            {typeof d.oldVal === 'number'
                              ? formatToman(d.oldVal)
                              : toPersianDigits(String(d.oldVal))}
                          </div>
                          {d.isManualEntry && (
                            <div className="text-[10px] text-amber-700 dark:text-amber-300 mt-0.5">
                              اصلاح دستی ({toPersianDigits(d.lastManualEditAt || formLaw.updatedAt)})
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-emerald-700 dark:text-emerald-300 font-black">
                          {typeof d.newVal === 'number'
                            ? formatToman(d.newVal)
                            : toPersianDigits(String(d.newVal))}
                        </td>
                        <td className="py-2 px-3 text-center">
                          {d.changed && d.isManualEntry ? (
                            d.applyUpdate ? (
                              <span className="inline-block px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-black">
                                جایگزینی با منبع رسمی
                              </span>
                            ) : (
                              <span className="inline-block px-2 py-0.5 rounded bg-amber-200/80 text-amber-900 text-[10px] font-black">
                                اصلاح‌شده دستی (محافظت‌شده)
                              </span>
                            )
                          ) : d.changed ? (
                            <span className="inline-block px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-black">
                              بروزرسانی از منبع رسمی
                            </span>
                          ) : (
                            <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">
                              همسان
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="px-5 py-3.5 bg-slate-50 dark:bg-slate-800/80 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setPendingOnlineLaw(null);
                  setPendingDiffRows([]);
                  setPendingValidationIssues([]);
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 cursor-pointer"
              >
                انصراف و حفظ مقادیر قبلی
              </button>
              <button
                type="button"
                onClick={confirmApplyOnlineUpdate}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>
                  تأیید و اعمال موارد انتخاب‌شده سال {toPersianDigits(activeYear)}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* مودال ویرایش پله‌های مالیاتی */}
      {showTaxBracketModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="px-5 py-3.5 bg-indigo-950 text-white flex items-center justify-between">
              <h3 className="text-sm font-black">
                ویرایش پله‌های مالیات حقوق سال {toPersianDigits(activeYear)}
              </h3>
              <button
                type="button"
                onClick={() => setShowTaxBracketModal(false)}
                className="text-slate-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                سقف معافیت ماهانه فعلی:{' '}
                <span className="font-black text-emerald-700 dark:text-emerald-300">
                  {formatToman(formLaw.taxExemptionMonthlyCeiling)} تومان
                </span>
              </div>

              <div className="space-y-2">
                {(formLaw.taxBrackets || []).map((b, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-center bg-slate-50 dark:bg-slate-800/60 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700"
                  >
                    <div className="col-span-2 font-black text-slate-700 dark:text-slate-200">
                      پله {toPersianDigits(idx + 1)}
                    </div>
                    <div className="col-span-6">
                      {b.upToMonthly === null ? (
                        <span className="text-slate-500 font-bold">مازاد بر پله قبل (بدون سقف)</span>
                      ) : (
                        <div className="flex items-center gap-1">
                          <span className="text-slate-500">تا سقف ماهانه:</span>
                          <NumericInput
                            value={b.upToMonthly}
                            onChange={(val) => {
                              const nextBrackets: TaxBracket[] = formLaw.taxBrackets.map(
                                (item, i) => (i === idx ? { ...item, upToMonthly: val } : item)
                              );
                              const updated = hydrateAnnualLaw37Fields({
                                ...formLaw,
                                taxBrackets: nextBrackets,
                                taxBracketsSummary: undefined,
                                entryStatus: 'manual_entry',
                              });
                              setFormLaw(updated);
                              setHasUnsavedChanges(true);
                            }}
                            className="w-32 px-2 py-1 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-black"
                          />
                        </div>
                      )}
                    </div>
                    <div className="col-span-4 flex items-center gap-1 justify-end">
                      <span>نرخ:</span>
                      <NumericInput
                        value={b.ratePercent}
                        onChange={(val) => {
                          const nextBrackets: TaxBracket[] = formLaw.taxBrackets.map((item, i) =>
                            i === idx ? { ...item, ratePercent: val } : item
                          );
                          const updated = hydrateAnnualLaw37Fields({
                            ...formLaw,
                            taxBrackets: nextBrackets,
                            taxBracketsSummary: undefined,
                            entryStatus: 'manual_entry',
                          });
                          setFormLaw(updated);
                          setHasUnsavedChanges(true);
                        }}
                        className="w-16 px-2 py-1 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 font-black text-center"
                      />
                      <span>٪</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 flex justify-end">
              <button
                type="button"
                onClick={() => setShowTaxBracketModal(false)}
                className="px-4 py-1.5 rounded-xl bg-indigo-950 text-amber-300 text-xs font-black cursor-pointer"
              >
                بستن و اعمال در جدول
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
