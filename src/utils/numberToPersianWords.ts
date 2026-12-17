const ONES = ['', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه'];
const TEENS = ['ده', 'یازده', 'دوازده', 'سیزده', 'چهارده', 'پانزده', 'شانزده', 'هفده', 'هجده', 'نوزده'];
const TENS = ['', '', 'بیست', 'سی', 'چهل', 'پنجاه', 'شصت', 'هفتاد', 'هشتاد', 'نود'];
const HUNDREDS = ['', 'یکصد', 'دویست', 'سیصد', 'چهارصد', 'پانصد', 'ششصد', 'هفتصد', 'هشتصد', 'نهصد'];
const SCALES = ['', 'هزار', 'میلیون', 'میلیارد', 'تریلیون'];

function threeDigitsToWords(num: number): string {
  if (num === 0) return '';
  const h = Math.floor(num / 100);
  const rem = num % 100;
  const parts: string[] = [];

  if (h > 0) {
    parts.push(HUNDREDS[h]);
  }

  if (rem > 0) {
    if (rem < 10) {
      parts.push(ONES[rem]);
    } else if (rem < 20) {
      parts.push(TEENS[rem - 10]);
    } else {
      const t = Math.floor(rem / 10);
      const o = rem % 10;
      if (t > 0) parts.push(TENS[t]);
      if (o > 0) parts.push(ONES[o]);
    }
  }

  return parts.join(' و ');
}

export function numberToPersianWords(amount: number, unit: string = 'تومان'): string {
  if (!Number.isFinite(amount)) return `صفر ${unit}`;
  const clean = Math.round(Math.abs(amount));
  if (clean === 0) return `صفر ${unit}`;

  const chunks: number[] = [];
  let temp = clean;
  while (temp > 0) {
    chunks.push(temp % 1000);
    temp = Math.floor(temp / 1000);
  }

  const wordParts: string[] = [];
  for (let i = chunks.length - 1; i >= 0; i--) {
    const chunk = chunks[i];
    if (chunk === 0) continue;
    const chunkText = threeDigitsToWords(chunk);
    const scale = SCALES[i] || '';
    wordParts.push(scale ? `${chunkText} ${scale}` : chunkText);
  }

  const prefix = amount < 0 ? 'منفی ' : '';
  return `${prefix}${wordParts.join(' و ')} ${unit}`.trim();
}

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

export function toPersianDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

export function formatToman(amount: number, usePersianDigits: boolean = true): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const formatted = Math.round(safeAmount).toLocaleString('en-US');
  return usePersianDigits ? toPersianDigits(formatted) : formatted;
}

export const PERSIAN_MONTHS = [
  { id: 1, name: 'فروردین', days: 31 },
  { id: 2, name: 'اردیبهشت', days: 31 },
  { id: 3, name: 'خرداد', days: 31 },
  { id: 4, name: 'تیر', days: 31 },
  { id: 5, name: 'مرداد', days: 31 },
  { id: 6, name: 'شهریور', days: 31 },
  { id: 7, name: 'مهر', days: 30 },
  { id: 8, name: 'آبان', days: 30 },
  { id: 9, name: 'آذر', days: 30 },
  { id: 10, name: 'دی', days: 30 },
  { id: 11, name: 'بهمن', days: 30 },
  { id: 12, name: 'اسفند', days: 29 },
];

export function getMonthName(month: number): string {
  return PERSIAN_MONTHS.find((m) => m.id === month)?.name || 'آبان';
}
