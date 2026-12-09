import React, { useEffect, useState } from 'react';

interface SmartNumberInputProps {
  id?: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  allowDecimal?: boolean;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
}

/**
 * تبدیل ارقام فارسی و عربی به لاتین و نرمال‌سازی جداکننده اعشار
 */
export function normalizeNumericText(raw: string, allowDecimal = true): string {
  let text = String(raw || '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[٫،/]/g, '.')
    .replace(/\s+/g, '');

  if (!allowDecimal) {
    text = text.replace(/[^0-9]/g, '');
  } else {
    text = text.replace(/[^0-9.]/g, '');
    const firstDot = text.indexOf('.');
    if (firstDot !== -1) {
      text = text.slice(0, firstDot + 1) + text.slice(firstDot + 1).replace(/\./g, '');
    }
  }

  // حذف صفرهای اضافی ابتدای عدد صحیح (مثلاً «05» -> «5» و «00.5» -> «0.5» و «50» بدون تغییر)
  if (text.length > 1 && text.startsWith('0') && text[1] !== '.') {
    text = text.replace(/^0+(?=\d)/, '');
    if (text === '') text = '0';
  }

  // اگر کاربر مستقیماً با نقطه شروع کرد (مثلاً «.5» -> «0.5»)
  if (allowDecimal && text.startsWith('.')) {
    text = `0${text}`;
  }

  return text;
}

/**
 * جایگزینی هوشمند مقدار صفر اولیه هنگام تایپ اولین رقم جدید
 * مثلاً اگر مقدار قبلی «0» بود و کاربر «5» تایپ کند (چه قبل چه بعد از صفر: «05» یا «50»)،
 * به‌صورت خودکار صرفاً «5» ثبت می‌شود و صفر اولیه حذف می‌گردد.
 */
export function resolveZeroReplacementInput(
  prevRaw: string,
  nextRaw: string,
  allowDecimal = true
): string {
  const cleanedNext = normalizeNumericText(nextRaw, allowDecimal);
  if (prevRaw === '0') {
    // اگر کاربر پس از صفر رقم جدید وارد کرده («05» -> normalizeNumericText خودش «5» می‌دهد)
    // اما اگر مکان‌نما قبل از صفر بوده و خروجی «50» شده، باید صفر اولیه حذف شود و فقط «5» بماند!
    if (/^[1-9]0$/.test(cleanedNext) && nextRaw.length === 2) {
      return cleanedNext[0];
    }
  }
  return cleanedNext;
}

function formatNumericValue(num: number): string {
  if (!Number.isFinite(num)) return '0';
  return String(num);
}

/**
 * فیلد عددی هوشمند بدون دکمه‌های افزایش/کاهش (Spinner):
 * - با اولین ورود رقم جدید روی مقدار صفر، صفر اولیه خودکار جایگزین می‌شود.
 * - ورود اعداد صحیح و اعشاری (با ارقام فارسی یا انگلیسی و ممیز) بدون خطا پشتیبانی می‌شود.
 * - پاک کردن موقت مقدار هنگام تایپ بدون بروز NaN یا اختلال در محاسبات زنده انجام می‌گیرد.
 */
export const SmartNumberInput: React.FC<SmartNumberInputProps> = ({
  id,
  value,
  onChange,
  min = 0,
  max,
  allowDecimal = true,
  disabled = false,
  required = false,
  className = '',
  placeholder = '0',
  ariaLabel,
}) => {
  const [isFocused, setIsFocused] = useState(false);
  const [rawText, setRawText] = useState<string>(() => formatNumericValue(value));

  useEffect(() => {
    if (!isFocused) {
      setRawText(formatNumericValue(value));
    }
  }, [value, isFocused]);

  const clampValue = (n: number): number => {
    let result = Number.isFinite(n) ? n : 0;
    if (min !== undefined && result < min) result = min;
    if (max !== undefined && result > max) result = max;
    return result;
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setIsFocused(true);
    setRawText(formatNumericValue(value));
    // در صورت صفر بودن مقدار، انتخاب خودکار باعث می‌شود اولین رقم تایپ‌شده بی‌درنگ جایگزین صفر شود
    if (value === 0) {
      const target = e.currentTarget;
      requestAnimationFrame(() => {
        try {
          target.select();
        } catch {
          // ignore on unsupported inputs
        }
      });
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const incoming = e.target.value;
    if (incoming.trim() === '') {
      setRawText('');
      onChange(clampValue(0));
      return;
    }

    const normalized = resolveZeroReplacementInput(rawText, incoming, allowDecimal);
    setRawText(normalized);

    if (normalized === '' || normalized === '.' || normalized === '0.') {
      onChange(clampValue(0));
      return;
    }

    const parsed = Number(normalized);
    if (!Number.isFinite(parsed)) return;

    const clamped = clampValue(parsed);
    if (max !== undefined && parsed > max) {
      setRawText(formatNumericValue(clamped));
    }
    onChange(clamped);
  };

  const handleBlur = () => {
    setIsFocused(false);
    if (rawText.trim() === '' || rawText === '.' || rawText === '0.') {
      const fallback = clampValue(0);
      setRawText(formatNumericValue(fallback));
      if (value !== fallback) {
        onChange(fallback);
      }
      return;
    }
    const parsed = Number(rawText);
    const finalVal = clampValue(Number.isFinite(parsed) ? parsed : 0);
    setRawText(formatNumericValue(finalVal));
    if (value !== finalVal) {
      onChange(finalVal);
    }
  };

  return (
    <input
      id={id}
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      dir="ltr"
      aria-label={ariaLabel}
      disabled={disabled}
      required={required}
      placeholder={placeholder}
      value={isFocused ? rawText : formatNumericValue(value)}
      onFocus={handleFocus}
      onChange={handleChange}
      onBlur={handleBlur}
      className={`text-right ${className}`}
    />
  );
};
