import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { PERSIAN_MONTHS, toPersianDigits } from '../utils/numberToPersianWords';

const PERSIAN_WEEKDAYS_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];

/**
 * الگوریتم دقیق نجومی تقویم رسمی هجری شمسی ایران (Borkowski / jalaali-js)
 * مطابق با تقویم رسمی کشور (کبیسه ۱۴۰۳، عادی ۱۴۰۴، کبیسه ۱۴۰۸ و ...)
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

/**
 * تشخیص دقیق سال کبیسه شمسی مطابق تقویم رسمی ایران
 */
export function isJalaliLeapYear(jy: number): boolean {
  return jalCal(jy).leap === 0;
}

export function getJalaliMonthLength(jy: number, jm: number): number {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  return isJalaliLeapYear(jy) ? 30 : 29;
}

/**
 * تبدیل تاریخ میلادی به عدد روز ژولین (JDN)
 */
function gregorianToJdn(gy: number, gm: number, gd: number): number {
  let d =
    div((gy + div(gm - 8, 6) + 100100) * 1461, 4) +
    div(153 * mod(gm + 9, 12) + 2, 5) +
    gd -
    34840408;
  d = d - div(div(gy + 100100 + div(gm - 8, 6), 100) * 3, 4) + 752;
  return d;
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
 * تبدیل تاریخ شمسی به عدد روز ژولین (JDN)
 */
export function jalaliToJdn(jy: number, jm: number, jd: number): number {
  const r = jalCal(jy);
  return gregorianToJdn(r.gy, 3, r.march) + (jm - 1) * 31 - div(jm, 7) * (jm - 7) + jd - 1;
}

/**
 * تبدیل عدد روز ژولین (JDN) به تاریخ شمسی (سال، ماه، روز)
 */
export function jdnToJalali(jdn: number): { year: number; month: number; day: number } {
  const gy = jdnToGregorian(jdn).gy;
  let jy = gy - 621;
  const r = jalCal(jy);
  const jdn1f = gregorianToJdn(gy, 3, r.march);
  let k = jdn - jdn1f;
  let jm: number;
  let jd: number;
  if (k >= 0) {
    if (k <= 185) {
      jm = 1 + div(k, 31);
      jd = mod(k, 31) + 1;
      return { year: jy, month: jm, day: jd };
    }
    k -= 186;
  } else {
    jy -= 1;
    k += 179;
    if (r.leap === 1) k += 1;
  }
  jm = 7 + div(k, 30);
  jd = mod(k, 30) + 1;
  return { year: jy, month: jm, day: jd };
}

export function getTodayJalali(): { year: number; month: number; day: number } {
  const now = new Date();
  const jdn = gregorianToJdn(now.getFullYear(), now.getMonth() + 1, now.getDate());
  return jdnToJalali(jdn);
}

/**
 * روز هفته شمسی: 0 = شنبه، 1 = یکشنبه، ...، 6 = جمعه
 */
export function getPersianWeekdayIndex(jy: number, jm: number, jd: number): number {
  const jdn = jalaliToJdn(jy, jm, jd);
  return (((jdn + 2) % 7) + 7) % 7;
}

export function toEnglishDigits(raw: string): string {
  return String(raw || '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
}

export function formatJalaliString(year: number, month: number, day: number): string {
  const m = String(Math.min(12, Math.max(1, month))).padStart(2, '0');
  const maxD = getJalaliMonthLength(year, Number(m));
  const d = String(Math.min(maxD, Math.max(1, day))).padStart(2, '0');
  return `${year}/${m}/${d}`;
}

export function parseJalaliDateString(
  raw: string
): { year: number; month: number; day: number } | null {
  const clean = toEnglishDigits(raw || '').trim().replace(/[-.\s]+/g, '/');
  const match = clean.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
  if (!match) return null;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  if (year < 1300 || year > 1500 || month < 1 || month > 12) return null;
  const maxD = getJalaliMonthLength(year, month);
  if (day < 1 || day > maxD) return null;
  return { year, month, day };
}

export interface PersianDatePickerProps {
  value: string;
  onChange: (nextDate: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  inputClassName?: string;
  minYear?: number;
  maxYear?: number;
  align?: 'right' | 'left';
  ariaLabel?: string;
  required?: boolean;
}

export const PersianDatePicker: React.FC<PersianDatePickerProps> = ({
  value,
  onChange,
  placeholder = '1405/01/01',
  disabled = false,
  className = '',
  inputClassName = '',
  minYear = 1330,
  maxYear = 1425,
  align = 'right',
  ariaLabel = 'انتخاب تاریخ شمسی',
  required = false,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [popoverPos, setPopoverPos] = useState<{ top: number; left: number } | null>(null);

  const today = useMemo(() => getTodayJalali(), []);
  const parsedValue = useMemo(() => parseJalaliDateString(value), [value]);
  const fallbackAnchor = useMemo(
    () => parsedValue || parseJalaliDateString(placeholder) || today,
    [parsedValue, placeholder, today]
  );

  const [viewYear, setViewYear] = useState<number>(fallbackAnchor.year);
  const [viewMonth, setViewMonth] = useState<number>(fallbackAnchor.month);

  const computePopoverCoordinates = useCallback(() => {
    if (!containerRef.current || typeof window === 'undefined') return null;
    const rect = containerRef.current.getBoundingClientRect();
    const viewportW = document.documentElement.clientWidth || window.innerWidth;
    const viewportH = window.innerHeight;
    const calendarWidth = 272;
    const calendarHeight = 324;
    const margin = 12;

    // محاسبه افقی با حفظ کامل تقویم داخل عرض صفحه بدون ایجاد اسکرول افقی
    let left = align === 'left' ? rect.left : rect.right - calendarWidth;
    if (left + calendarWidth > viewportW - margin) {
      left = viewportW - calendarWidth - margin;
    }
    if (left < margin) {
      left = margin;
    }

    // محاسبه عمودی: باز شدن در پایین یا بالا بسته به فضای آزاد صفحه
    const spaceBelow = viewportH - rect.bottom;
    const spaceAbove = rect.top;
    let top = rect.bottom + 6;
    if (spaceBelow < calendarHeight + margin && spaceAbove > spaceBelow) {
      top = Math.max(margin, rect.top - calendarHeight - 6);
    } else if (top + calendarHeight > viewportH - margin) {
      top = Math.max(margin, viewportH - calendarHeight - margin);
    }

    // Keep the popup visible even if its anchor moves outside the scroll area.
    top = Math.max(margin, Math.min(top, viewportH - calendarHeight - margin));
    return { top: Math.round(top), left: Math.round(left) };
  }, [align]);

  const updatePopoverPosition = useCallback(() => {
    const coords = computePopoverCoordinates();
    if (coords) {
      setPopoverPos(coords);
    }
  }, [computePopoverCoordinates]);

  const openCalendarPopup = useCallback(() => {
    if (disabled) return;
    const anchor = parseJalaliDateString(value) || parseJalaliDateString(placeholder) || today;
    setViewYear(anchor.year);
    setViewMonth(anchor.month);
    const coords = computePopoverCoordinates();
    if (coords) {
      setPopoverPos(coords);
    }
    setOpen(true);
  }, [disabled, value, placeholder, today, computePopoverCoordinates]);

  useEffect(() => {
    if (open) {
      updatePopoverPosition();
    }
  }, [open, updatePopoverPosition]);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (ev: MouseEvent) => {
      const target = ev.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!popupRef.current || !popupRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setOpen(false);
      }
    };
    const handleReposition = () => {
      updatePopoverPosition();
    };
    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, updatePopoverPosition]);

  const yearsList = useMemo(() => {
    const start = Math.min(minYear, viewYear - 5);
    const end = Math.max(maxYear, viewYear + 5);
    const arr: number[] = [];
    for (let y = end; y >= start; y--) {
      arr.push(y);
    }
    return arr;
  }, [minYear, maxYear, viewYear]);

  const calendarCells = useMemo(() => {
    const daysCount = getJalaliMonthLength(viewYear, viewMonth);
    const firstWeekday = getPersianWeekdayIndex(viewYear, viewMonth, 1);
    const cells: Array<number | null> = [];
    for (let i = 0; i < firstWeekday; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= daysCount; d++) {
      cells.push(d);
    }
    return cells;
  }, [viewYear, viewMonth]);

  const handlePrevMonth = () => {
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((y) => Math.max(1300, y - 1));
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((y) => Math.min(1500, y + 1));
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDay = (day: number) => {
    onChange(formatJalaliString(viewYear, viewMonth, day));
    setOpen(false);
  };

  const handleSelectToday = () => {
    const formatted = formatJalaliString(today.year, today.month, today.day);
    setViewYear(today.year);
    setViewMonth(today.month);
    onChange(formatted);
    setOpen(false);
  };

  const handleBlurInput = () => {
    if (!value.trim()) return;
    const parsed = parseJalaliDateString(value);
    if (parsed) {
      const normalized = formatJalaliString(parsed.year, parsed.month, parsed.day);
      if (normalized !== value) {
        onChange(normalized);
      }
    }
  };

  const calendarBody = (
    <div
      dir="rtl"
      className="w-[272px] max-h-[calc(100dvh-2rem)] overflow-y-auto bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-x-hidden select-none"
    >
      {/* هدر تقویم با گرادیان آبی تیره هماهنگ با اپلیکیشن نسیم */}
      <div className="bg-gradient-to-b from-[#0E284D] via-[#153D73] to-[#235898] text-white px-3 py-2.5 flex items-center justify-between gap-1.5">
        <button
          type="button"
          onClick={handlePrevMonth}
          title="ماه قبل"
          className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-1 min-w-0">
          <select
            aria-label="انتخاب ماه"
            value={viewMonth}
            onChange={(e) => setViewMonth(Number(e.target.value))}
            className="bg-white/15 hover:bg-white/25 text-white text-xs font-extrabold rounded-lg px-1.5 py-1 focus:outline-none cursor-pointer"
          >
            {PERSIAN_MONTHS.map((m) => (
              <option key={m.id} value={m.id} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                {m.name}
              </option>
            ))}
          </select>

          <select
            aria-label="انتخاب سال"
            value={viewYear}
            onChange={(e) => setViewYear(Number(e.target.value))}
            className="bg-white/15 hover:bg-white/25 text-white text-xs font-extrabold rounded-lg px-1.5 py-1 focus:outline-none tabular-nums cursor-pointer"
          >
            {yearsList.map((y) => (
              <option key={y} value={y} className="bg-white dark:bg-slate-900 text-slate-900 dark:text-white">
                {toPersianDigits(y)}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={handleNextMonth}
          title="ماه بعد"
          className="w-7 h-7 rounded-lg bg-white/15 hover:bg-white/25 flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
      </div>

      {/* روزهای هفته */}
      <div className="grid grid-cols-7 gap-0.5 px-2.5 pt-2.5 pb-1 text-center">
        {PERSIAN_WEEKDAYS_SHORT.map((dayName, idx) => (
          <div
            key={dayName}
            className={`text-[10.5px] font-extrabold py-1 ${
              idx === 6
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {dayName}
          </div>
        ))}
      </div>

      {/* شبکه روزهای ماه */}
      <div className="grid grid-cols-7 gap-0.5 px-2.5 pb-2.5">
        {calendarCells.map((dayNum, idx) => {
          if (dayNum === null) {
            return <div key={`empty-${idx}`} className="h-8" />;
          }
          const isSelected =
            parsedValue?.year === viewYear &&
            parsedValue?.month === viewMonth &&
            parsedValue?.day === dayNum;
          const isToday =
            today.year === viewYear && today.month === viewMonth && today.day === dayNum;
          const isFriday = idx % 7 === 6;

          return (
            <button
              key={dayNum}
              type="button"
              onClick={() => handleSelectDay(dayNum)}
              className={`h-8 rounded-lg text-xs font-bold tabular-nums transition-colors cursor-pointer flex items-center justify-center ${
                isSelected
                  ? 'bg-[#163B6D] text-white shadow-xs font-extrabold'
                  : isToday
                  ? 'bg-sky-100 dark:bg-sky-950/70 text-[#163B6D] dark:text-sky-300 ring-1 ring-[#163B6D]/40 font-extrabold'
                  : isFriday
                  ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                  : 'text-slate-800 dark:text-slate-200 hover:bg-blue-50 dark:hover:bg-slate-800'
              }`}
            >
              {toPersianDigits(dayNum)}
            </button>
          );
        })}
      </div>

      {/* پاورقی سریع: امروز و بستن */}
      <div className="px-2.5 py-2 bg-slate-50 dark:bg-slate-800/70 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 text-[11px]">
        <button
          type="button"
          onClick={handleSelectToday}
          className="px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 hover:bg-blue-100 dark:hover:bg-blue-900/50 text-[#163B6D] dark:text-sky-300 font-extrabold cursor-pointer"
        >
          امروز ({toPersianDigits(formatJalaliString(today.year, today.month, today.day))})
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700 font-bold cursor-pointer"
        >
          <X className="w-3 h-3" />
          <span>بستن</span>
        </button>
      </div>
    </div>
  );

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative flex items-center">
        <input
          type="text"
          dir="ltr"
          disabled={disabled}
          required={required}
          aria-label={ariaLabel}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={handleBlurInput}
          onClick={() => {
            if (!disabled) openCalendarPopup();
          }}
          placeholder={placeholder}
          className={`w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold tabular-nums text-center focus:outline-none focus:ring-2 focus:ring-[#163B6D]/40 disabled:opacity-60 ${inputClassName}`}
        />
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            if (!disabled) {
              if (open) {
                setOpen(false);
              } else {
                openCalendarPopup();
              }
            }
          }}
          title="باز کردن تقویم شمسی"
          aria-label="باز کردن تقویم شمسی"
          className="absolute left-1.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#163B6D] dark:text-sky-400 hover:bg-blue-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
        >
          <Calendar className="w-3.5 h-3.5" />
        </button>
      </div>

      {open &&
        !disabled &&
        typeof document !== 'undefined' &&
        createPortal(
          <div ref={popupRef}>
            {/* نمایش مودال مرکزی در موبایل برای جلوگیری از بریده شدن تقویم در صفحات کوچک */}
            <div
              className="sm:hidden fixed inset-0 z-[120] bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4"
              onClick={() => setOpen(false)}
            >
              <div onClick={(e) => e.stopPropagation()}>{calendarBody}</div>
            </div>

            {/* نمایش پاپ‌اور شناور در دسکتاپ با مختصات محاسبه‌شده و محافظت در برابر لبه‌های صفحه */}
            {popoverPos && (
              <div
                className="hidden sm:block fixed z-[120]"
                style={{ top: `${popoverPos.top}px`, left: `${popoverPos.left}px` }}
              >
                {calendarBody}
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
