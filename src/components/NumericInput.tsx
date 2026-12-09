import React, { useEffect, useState } from 'react';
import { toPersianDigits } from '../utils/numberToPersianWords';
import { resolveZeroReplacementInput } from './SmartNumberInput';

export interface NumericInputProps {
  id?: string;
  value: number;
  onChange: (value: number) => void;
  className?: string;
  disabled?: boolean;
  placeholder?: string;
  min?: number;
  max?: number;
  allowDecimal?: boolean;
  ariaLabel?: string;
}

export const NumericInput: React.FC<NumericInputProps> = ({
  id,
  value,
  onChange,
  className = '',
  disabled = false,
  placeholder = '',
  min = 0,
  max,
  allowDecimal = true,
  ariaLabel,
}) => {
  const [focused, setFocused] = useState(false);
  const [rawText, setRawText] = useState<string>(String(Number.isFinite(value) ? value : 0));

  useEffect(() => {
    if (!focused) {
      setRawText(String(Number.isFinite(value) ? value : 0));
    }
  }, [value, focused]);

  const clampValue = (num: number): number => {
    let clamped = Number.isFinite(num) ? num : 0;
    if (typeof min === 'number' && clamped < min) clamped = min;
    if (typeof max === 'number' && clamped > max) clamped = max;
    return clamped;
  };

  const formatDisplay = (num: number): string => {
    if (!Number.isFinite(num)) return toPersianDigits('0');
    const isInt = Number.isInteger(num);
    if (isInt) {
      return toPersianDigits(num.toLocaleString('en-US'));
    }
    return toPersianDigits(String(num));
  };

  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    setFocused(true);
    const current = Number.isFinite(value) ? value : 0;
    setRawText(String(current));
    if (current === 0) {
      const target = e.currentTarget;
      requestAnimationFrame(() => {
        try {
          target.select();
        } catch {
          // ignore
        }
      });
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const incoming = e.target.value.replace(/,/g, '');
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
    if (Number.isFinite(parsed)) {
      const clamped = clampValue(parsed);
      if (typeof max === 'number' && parsed > max) {
        setRawText(String(clamped));
      }
      onChange(clamped);
    }
  };

  const handleBlur = () => {
    setFocused(false);
    if (rawText.trim() === '' || rawText === '.' || rawText === '0.') {
      const fallback = clampValue(0);
      setRawText(String(fallback));
      if (value !== fallback) onChange(fallback);
      return;
    }
    const parsed = Number(rawText);
    const finalVal = clampValue(Number.isFinite(parsed) ? parsed : 0);
    setRawText(String(finalVal));
    if (value !== finalVal) onChange(finalVal);
  };

  return (
    <input
      id={id}
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      dir="ltr"
      aria-label={ariaLabel}
      disabled={disabled}
      placeholder={placeholder}
      value={focused ? toPersianDigits(rawText) : formatDisplay(Number(value) || 0)}
      onFocus={handleFocus}
      onBlur={handleBlur}
      onChange={handleChange}
      className={`text-right ${className}`}
    />
  );
};
