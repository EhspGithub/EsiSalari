import React, { useEffect, useState } from 'react';
import { toPersianDigits } from '../utils/numberToPersianWords';

const toEnglishDigits = (str: string): string => {
  return String(str || '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
};

export interface NumericInputProps {
  value: number;
  onChange: (value: number) => void;
  className?: string;
  disabled?: boolean;
  placeholder?: string;
  min?: number;
  max?: number;
}

export const NumericInput: React.FC<NumericInputProps> = ({
  value,
  onChange,
  className = '',
  disabled = false,
  placeholder = '',
  min,
  max,
}) => {
  const [focused, setFocused] = useState(false);
  const [rawText, setRawText] = useState<string>(String(value ?? 0));

  useEffect(() => {
    if (!focused) {
      setRawText(String(value ?? 0));
    }
  }, [value, focused]);

  const formatDisplay = (num: number): string => {
    if (!Number.isFinite(num)) return toPersianDigits('0');
    const isInt = Number.isInteger(num);
    if (isInt) {
      return toPersianDigits(num.toLocaleString('en-US'));
    }
    return toPersianDigits(String(num));
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const normalized = toEnglishDigits(e.target.value).replace(/,/g, '').trim();
    setRawText(normalized);

    if (normalized === '' || normalized === '-' || normalized === '.') {
      onChange(0);
      return;
    }

    const parsed = Number(normalized);
    if (!Number.isNaN(parsed)) {
      let clamped = parsed;
      if (typeof min === 'number' && clamped < min) clamped = min;
      if (typeof max === 'number' && clamped > max) clamped = max;
      onChange(clamped);
    }
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      dir="ltr"
      disabled={disabled}
      placeholder={placeholder}
      value={focused ? toPersianDigits(rawText) : formatDisplay(Number(value) || 0)}
      onFocus={() => {
        setFocused(true);
        setRawText(String(value ?? 0));
      }}
      onBlur={() => {
        setFocused(false);
      }}
      onChange={handleChange}
      className={`text-right ${className}`}
    />
  );
};
