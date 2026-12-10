import { toPersianDigits } from './numberToPersianWords';

/**
 * نام استاندارد روزهای هفته در تقویم رسمی ایران
 * اندیس ۰ = شنبه ... اندیس ۵ = پنجشنبه، اندیس ۶ = جمعه
 */
export const PERSIAN_WEEKDAY_NAMES = [
  'شنبه',
  'یکشنبه',
  'دوشنبه',
  'سه‌شنبه',
  'چهارشنبه',
  'پنجشنبه',
  'جمعه',
] as const;

export type PersianWeekdayName = (typeof PERSIAN_WEEKDAY_NAMES)[number];

/**
 * الگوریتم دقیق نجومی تقویم رسمی هجری شمسی ایران (Borkowski / jalaali-js)
 * سازگار با سال‌های کبیسه رسمی ایران (۱۴۰۳ کبیسه، ۱۴۰۴ و ۱۴۰۵ عادی، ۱۴۰۸ کبیسه و ...)
 */
const JALALI_BREAKS = [
  -61, 9, 38, 199, 426, 686, 756, 818, 1111, 1181, 1210, 1635, 2060, 2097, 2192, 2262, 2324, 2394,
  2456, 3178,
];

function div(a: number, b: number): number {
  return ~~(a / b);
}

function mod(a: number, b: number): number {
  return a - ~~(a / b) * b;
}

function jalCal(jy: number): { leap: number; gy: number; march: number } {
  const bl = JALALI_BREAKS.length;
  const gy = jy + 621;
  let leapJ = -14;
  let jp = JALALI_BREAKS[0];
  let jump = 0;

  for (let i = 1; i < bl; i += 1) {
    const jm = JALALI_BREAKS[i];
    jump = jm - jp;
    if (jy < jm) break;
    leapJ = leapJ + div(jump, 33) * 8 + div(mod(jump, 33), 4);
    jp = jm;
  }

  let n = jy - jp;
  leapJ = leapJ + div(n, 33) * 8 + div(mod(n, 33) + 3, 4);
  if (mod(jump, 33) === 4 && jump - n === 4) {
    leapJ += 1;
  }

  const leapG = div(gy, 4) - div((div(gy, 100) + 1) * 3, 4) - 150;
  const march = 20 + leapJ - leapG;

  if (jump - n < 6) {
    n = n - jump + div(jump + 4, 33) * 33;
  }
  let leap = mod(mod(n + 1, 33) - 1, 4);
  if (leap === -1) leap = 4;

  return { leap, gy, march };
}

function gregorianToJdn(gy: number, gm: number, gd: number): number {
  let d =
    div((gy + div(gm - 8, 6) + 100100) * 1461, 4) +
    div(153 * mod(gm + 9, 12) + 2, 5) +
    gd -
    34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
}

export function isJalaliLeapYear(jy: number): boolean {
  return jalCal(jy).leap === 0;
}

export function getJalaliMonthLength(jy: number, jm: number): number {
  const safeMonth = Math.min(12, Math.max(1, Math.round(jm)));
  if (safeMonth <= 6) return 31;
  if (safeMonth <= 11) return 30;
  return isJalaliLeapYear(jy) ? 30 : 29;
}

export function jalaliToJdn(jy: number, jm: number, jd: number): number {
  const r = jalCal(jy);
  return gregorianToJdn(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}

function jdnToGregorian(jdn: number): { gy: number; gm: number; gd: number } {
  let j = 4 * jdn + 139361631;
  j = j + div(div(4 * jdn + 183187720, 146097) * 3, 4) * 4 - 3908;
  const i = div(mod(j, 1461), 4) * 5 + 308;
  const gd = div(mod(i, 153), 5) + 1;
  const gm = mod(div(i, 153), 12) + 1;
  const gy = div(j, 1461) - 100100 + div(8 - gm, 6);
  return { gy, gm, gd };
}

/**
 * تبدیل دقیق تاریخ میلادی به هجری شمسی رسمی ایران (الگوریتم نجومی Borkowski)
 */
export function gregorianToJalali(
  gy: number,
  gm: number,
  gd: number
): { jy: number; jm: number; jd: number } {
  const jdn = gregorianToJdn(gy, gm, gd);
  const g = jdnToGregorian(jdn);
  let jy = g.gy - 621;
  const r = jalCal(jy);
  const jdn1f = gregorianToJdn(g.gy, 3, r.march);
  let k = jdn - jdn1f;
  if (k >= 0) {
    if (k <= 185) {
      const jm = 1 + div(k, 31);
      const jd = mod(k, 31) + 1;
      return { jy, jm, jd };
    }
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }
  const jm = 7 + div(k, 30);
  const jd = mod(k, 30) + 1;
  return { jy, jm, jd };
}

/**
 * تاریخ امروز به تقویم هجری شمسی در قالب استاندارد YYYY/MM/DD (ارقام انگلیسی برای ذخیره‌سازی یکپارچه)
 */
export function getTodayJalaliDateString(now: Date = new Date()): string {
  const { jy, jm, jd } = gregorianToJalali(
    now.getFullYear(),
    now.getMonth() + 1,
    now.getDate()
  );
  return `${jy}/${String(jm).padStart(2, '0')}/${String(jd).padStart(2, '0')}`;
}

/**
 * اندیس روز هفته در تقویم ایران:
 * 0 = شنبه، 1 = یکشنبه، 2 = دوشنبه، 3 = سه‌شنبه، 4 = چهارشنبه، 5 = پنجشنبه، 6 = جمعه
 */
export function getJalaliWeekdayIndex(jy: number, jm: number, jd: number): number {
  const jdn = jalaliToJdn(jy, jm, jd);
  return (((jdn + 2) % 7) + 7) % 7;
}

function toEnglishDigitsLocal(raw: string): string {
  return String(raw || '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
}

export function parseJalaliYmd(
  raw?: string | null
): { year: number; month: number; day: number } | null {
  if (!raw) return null;
  const clean = toEnglishDigitsLocal(raw).trim().replace(/[-.\s]+/g, '/');
  const match = clean.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1300 || year > 1500 || month < 1 || month > 12) return null;
  const maxDay = getJalaliMonthLength(year, month);
  if (day < 1 || day > maxDay) return null;
  return { year, month, day };
}

/**
 * نگاشت انعطاف‌پذیر نام روز هفته فارسی به اندیس ۰ تا ۶
 */
export function normalizePersianWeekdayIndex(raw: string): number {
  const clean = String(raw || '')
    .trim()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u200c\s]+/g, '');

  if (clean === 'شنبه') return 0;
  if (clean === 'یکشنبه') return 1;
  if (clean === 'دوشنبه') return 2;
  if (clean === 'سهشنبه') return 3;
  if (clean === 'چهارشنبه') return 4;
  if (clean === 'پنجشنبه') return 5;
  if (clean === 'جمعه') return 6;
  return -1;
}

export function normalizeWorkingDaysList(
  workingDaysList?: string[],
  workingDaysPerWeek?: number
): PersianWeekdayName[] {
  if (Array.isArray(workingDaysList) && workingDaysList.length > 0) {
    const indexSet = new Set<number>();
    for (const item of workingDaysList) {
      const idx = normalizePersianWeekdayIndex(item);
      if (idx >= 0 && idx <= 6) {
        indexSet.add(idx);
      }
    }
    if (indexSet.size > 0) {
      return Array.from(indexSet)
        .sort((a, b) => a - b)
        .map((idx) => PERSIAN_WEEKDAY_NAMES[idx]);
    }
  }

  const safeCount = Math.min(7, Math.max(1, Math.round(workingDaysPerWeek || 6)));
  return PERSIAN_WEEKDAY_NAMES.slice(0, safeCount);
}

export interface JalaliMonthCalendarBreakdown {
  year: number;
  month: number;
  monthDays: number;
  employedStartDay: number;
  employedEndDay: number;
  employedDays: number;
  workingDaysList: PersianWeekdayName[];
  workingDaysPerWeek: number;
  dailyWorkHours: number;
  weekdayCounts: [number, number, number, number, number, number, number];
  /** تعداد واقعی جمعه‌ها در بازه اشتغال طبق تقویم شمسی */
  calendarFridaysCount: number;
  /** تعداد جمعه‌های مؤثر در محاسبه (تقویم یا مقدار اصلاح‌شده کاربر) */
  effectiveFridaysCount: number;
  /** تعداد کل پنجشنبه‌ها در بازه اشتغال طبق تقویم */
  thursdaysCount: number;
  /** تعداد پنجشنبه‌های غیرکاری (صفر اگر پنجشنبه جزو روزهای کاری قرارداد باشد) */
  nonWorkingThursdaysCount: number;
  /** مجموع روزهای غیرکاری قراردادی (به جز جمعه) */
  nonWorkingContractDaysCount: number;
  /** نام روزهای غیرکاری قراردادی (مثلاً ['پنجشنبه']) */
  nonWorkingContractDayNames: PersianWeekdayName[];
  /** شرح کوتاه روزهای غیرکاری قراردادی (مثلاً «۴ پنجشنبه») */
  nonWorkingContractDaysSummary: string;
  /** تعداد روزهای کاری تقاطع قرارداد و تقویم قبل از کسر تعطیلات رسمی */
  contractualWorkingDaysRaw: number;
  /** تعداد تعطیلات رسمی واقع‌شده در روزهای کاری قرارداد */
  officialHolidayDaysDeducted: number;
  /** تعداد خالص روزهای کاری قابل احتساب قرارداد در ماه */
  netWorkingDays: number;
  /** ساعت موظفی ماهانه دقیق (خالص روزهای کاری × ساعت کار روزانه) */
  monthlyDutyHours: number;
  /** توضیح شفاف فرمول تقویمی برای نمایش در رابط کاربری */
  formulaText: string;
}

/**
 * محاسبه دقیق و پویای روزهای کاری قرارداد و ساعت موظفی ماهانه
 * بر اساس تقاطع واقعی تقویم رسمی هجری شمسی (۲۹/۳۰/۳۱ روز و کبیسه) با روزهای کاری قرارداد فعال.
 */
export function getJalaliMonthCalendarBreakdown(params: {
  year: number;
  month: number;
  workingDaysList?: string[];
  workingDaysPerWeek?: number;
  dailyWorkHours?: number;
  calendarEmploymentDays?: number;
  weeklyPaidFridaysOverride?: number;
  officialHolidayDays?: number;
  contractStartDate?: string;
  contractEndDate?: string;
  hireDate?: string;
  dailyHoursByWeekday?: Partial<Record<PersianWeekdayName, number>>;
}): JalaliMonthCalendarBreakdown {
  const {
    year,
    month,
    workingDaysList,
    workingDaysPerWeek,
    dailyWorkHours = 0,
    calendarEmploymentDays,
    weeklyPaidFridaysOverride,
    officialHolidayDays = 0,
    contractStartDate,
    contractEndDate,
    hireDate,
    dailyHoursByWeekday,
  } = params;

  const monthDays = getJalaliMonthLength(year, month);
  const canonicalWorkingDays = normalizeWorkingDaysList(workingDaysList, workingDaysPerWeek);
  const workingWeekdaySet = new Set<number>(
    canonicalWorkingDays.map((name) => PERSIAN_WEEKDAY_NAMES.indexOf(name))
  );

  // تعیین بازه روزهای اشتغال تقویمی در ماه با لحاظ تاریخ شروع/پایان قرارداد یا استخدام
  let startDay = 1;
  let endDay = monthDays;
  let hasEmptyOverlap = false;

  const parsedStart = parseJalaliYmd(contractStartDate) || parseJalaliYmd(hireDate);
  const parsedEnd = parseJalaliYmd(contractEndDate);

  if (parsedStart) {
    if (parsedStart.year > year || (parsedStart.year === year && parsedStart.month > month)) {
      hasEmptyOverlap = true;
    } else if (parsedStart.year === year && parsedStart.month === month) {
      startDay = Math.max(1, parsedStart.day);
    }
  }

  if (parsedEnd) {
    if (parsedEnd.year < year || (parsedEnd.year === year && parsedEnd.month < month)) {
      hasEmptyOverlap = true;
    } else if (parsedEnd.year === year && parsedEnd.month === month) {
      endDay = Math.min(monthDays, parsedEnd.day);
    }
  }

  if (endDay < startDay) {
    hasEmptyOverlap = true;
  }

  // تطبیق با مقدار روزهای اشتغال تقویمی واردشده در فرم کارکرد (در صورت وجود)
  if (calendarEmploymentDays !== undefined) {
    const targetDays = Math.min(monthDays, Math.max(0, Math.round(calendarEmploymentDays)));
    if (targetDays === 0) {
      hasEmptyOverlap = true;
      startDay = 1;
      endDay = 0;
    } else {
      hasEmptyOverlap = false;
      const overlapLen = endDay >= startDay ? endDay - startDay + 1 : 0;
      if (overlapLen !== targetDays) {
        if (startDay > 1 && startDay + targetDays - 1 <= monthDays) {
          endDay = startDay + targetDays - 1;
        } else if (endDay < monthDays && endDay - targetDays + 1 >= 1) {
          startDay = endDay - targetDays + 1;
        } else {
          startDay = 1;
          endDay = targetDays;
        }
      }
    }
  }

  const weekdayCounts: [number, number, number, number, number, number, number] = [0, 0, 0, 0, 0, 0, 0];
  let contractualWorkingDaysRaw = 0;
  let contractualWorkingHoursRaw = 0;

  if (!hasEmptyOverlap && endDay >= startDay) {
    for (let day = startDay; day <= endDay; day += 1) {
      const wd = getJalaliWeekdayIndex(year, month, day);
      weekdayCounts[wd] += 1;
      if (workingWeekdaySet.has(wd)) {
        contractualWorkingDaysRaw += 1;
        const dayName = PERSIAN_WEEKDAY_NAMES[wd];
        const h =
          dailyHoursByWeekday && dailyHoursByWeekday[dayName] !== undefined
            ? Math.max(0, Number(dailyHoursByWeekday[dayName]))
            : Math.max(0, dailyWorkHours);
        contractualWorkingHoursRaw += h;
      }
    }
  }

  const employedDays = hasEmptyOverlap || endDay < startDay ? 0 : endDay - startDay + 1;
  const calendarFridaysCount = weekdayCounts[6];
  const isFridayWorkingDay = workingWeekdaySet.has(6);

  const nonWorkingContractDayNames: PersianWeekdayName[] = [];
  const nonWorkingSummaryParts: string[] = [];
  let nonWorkingContractDaysCount = 0;

  for (let wd = 0; wd <= 5; wd += 1) {
    if (!workingWeekdaySet.has(wd)) {
      nonWorkingContractDayNames.push(PERSIAN_WEEKDAY_NAMES[wd]);
      nonWorkingContractDaysCount += weekdayCounts[wd];
      if (weekdayCounts[wd] > 0) {
        nonWorkingSummaryParts.push(`${toPersianDigits(weekdayCounts[wd])} ${PERSIAN_WEEKDAY_NAMES[wd]}`);
      }
    }
  }

  const effectiveFridaysCount =
    weeklyPaidFridaysOverride !== undefined
      ? Math.max(0, Math.round(weeklyPaidFridaysOverride))
      : calendarFridaysCount;

  // اگر کاربر در فرم عدد جمعه‌ها را با تقویم یکسان نگه دارد delta صفر است و خروجی ۱۰۰٪ تقویمی خواهد بود.
  // در صورت اصلاح دستی تعداد جمعه‌ها توسط کاربر (یا رکوردهای قدیمی/تست‌های خاص)، تفاوت بدون اثر بر تعداد پنجشنبه‌های واقعی تقویم اعمال می‌شود.
  const fridayDelta =
    !isFridayWorkingDay && weeklyPaidFridaysOverride !== undefined
      ? effectiveFridaysCount - calendarFridaysCount
      : 0;

  const workingDaysBeforeHolidays = Math.max(
    0,
    Math.min(employedDays, contractualWorkingDaysRaw - fridayDelta)
  );
  const officialHolidayDaysDeducted = Math.min(
    workingDaysBeforeHolidays,
    Math.max(0, Math.round(officialHolidayDays))
  );
  const netWorkingDays = Math.max(0, workingDaysBeforeHolidays - officialHolidayDaysDeducted);

  let monthlyDutyHours: number;
  if (dailyHoursByWeekday && Object.keys(dailyHoursByWeekday).length > 0 && contractualWorkingDaysRaw > 0) {
    const avgDaily = contractualWorkingHoursRaw / contractualWorkingDaysRaw;
    const adjustedHours =
      contractualWorkingHoursRaw - (fridayDelta + officialHolidayDaysDeducted) * avgDaily;
    monthlyDutyHours = Number(Math.max(0, adjustedHours).toFixed(2));
  } else {
    monthlyDutyHours = Number((netWorkingDays * Math.max(0, dailyWorkHours)).toFixed(2));
  }

  const thursdaysCount = weekdayCounts[5];
  const nonWorkingThursdaysCount = workingWeekdaySet.has(5) ? 0 : thursdaysCount;
  const nonWorkingContractDaysSummary =
    nonWorkingSummaryParts.length > 0 ? nonWorkingSummaryParts.join('، ') : 'ندارد';

  const formulaParts: string[] = [`${toPersianDigits(employedDays)} روز اشتغال`];
  if (!isFridayWorkingDay) {
    formulaParts.push(`${toPersianDigits(effectiveFridaysCount)} جمعه`);
  }
  if (nonWorkingContractDaysCount > 0) {
    formulaParts.push(`${nonWorkingContractDaysSummary} غیرکاری`);
  }
  if (officialHolidayDaysDeducted > 0) {
    formulaParts.push(`${toPersianDigits(officialHolidayDaysDeducted)} تعطیل رسمی`);
  }
  const formulaText = `${formulaParts.join(' − ')} = ${toPersianDigits(netWorkingDays)} روز کاری × ${toPersianDigits(Number(dailyWorkHours.toFixed(2)))} ساعت = ${toPersianDigits(monthlyDutyHours)} ساعت`;

  return {
    year,
    month,
    monthDays,
    employedStartDay: hasEmptyOverlap ? 0 : startDay,
    employedEndDay: hasEmptyOverlap ? 0 : endDay,
    employedDays,
    workingDaysList: canonicalWorkingDays,
    workingDaysPerWeek: canonicalWorkingDays.length,
    dailyWorkHours,
    weekdayCounts,
    calendarFridaysCount,
    effectiveFridaysCount,
    thursdaysCount,
    nonWorkingThursdaysCount,
    nonWorkingContractDaysCount,
    nonWorkingContractDayNames,
    nonWorkingContractDaysSummary,
    contractualWorkingDaysRaw,
    officialHolidayDaysDeducted,
    netWorkingDays,
    monthlyDutyHours,
    formulaText,
  };
}
