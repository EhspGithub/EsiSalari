import {
  CalculatedPayrollResult,
  SmsDeliveryStatus,
  SmsProviderId,
  SmsSettingsConfig,
} from '../types/payroll';
import { formatToman, getMonthName, toPersianDigits } from './numberToPersianWords';
import { splitPersianFullName } from './payrollEngine';

export interface SmsTemplateVariableOption {
  token: string;
  label: string;
  description: string;
}

/**
 * فهرست کامل متغیرهای فارسی قابل درج در متن پیامک اطلاع‌رسانی پرداخت حقوق
 */
export const SMS_TEMPLATE_VARIABLES: SmsTemplateVariableOption[] = [
  { token: '{نام}', label: 'نام', description: 'نام کوچک پرسنل' },
  { token: '{نام خانوادگی}', label: 'نام خانوادگی', description: 'نام خانوادگی پرسنل' },
  { token: '{نام کامل پرسنل}', label: 'نام کامل پرسنل', description: 'نام و نام خانوادگی کامل' },
  { token: '{ماه}', label: 'ماه حقوق', description: 'نام ماه شمسی دوره حقوق' },
  { token: '{سال}', label: 'سال حقوق', description: 'سال شمسی دوره حقوق' },
  { token: '{حقوق پایه}', label: 'حقوق پایه', description: 'مبلغ حقوق پایه قابل پرداخت (تومان)' },
  { token: '{مجموع مزایا}', label: 'مجموع مزایا', description: 'جمع حقوق و مزایای ناخالص (تومان)' },
  { token: '{مجموع کسورات}', label: 'مجموع کسورات', description: 'جمع کل کسورات فیش (تومان)' },
  { token: '{خالص پرداختی}', label: 'مبلغ خالص قابل پرداخت', description: 'خالص واریزی به حساب (تومان)' },
  { token: '{تاریخ صدور فیش}', label: 'تاریخ صدور فیش', description: 'تاریخ صدور فیش حقوقی (شمسی)' },
  { token: '{تاریخ پرداخت}', label: 'تاریخ پرداخت', description: 'تاریخ واقعی واریز حقوق (شمسی)' },
];

export const DEFAULT_SMS_TEMPLATE_TEXT = `پرسنل محترم {نام کامل پرسنل}
حقوق مربوط به ماه {ماه} سال {سال} به مبلغ {خالص پرداختی} تومان در تاریخ {تاریخ پرداخت} به حساب شما واریز گردید.
با تشکر
سامانه حقوق و دستمزد نسیم`;

export interface SmsProviderDefinition {
  id: SmsProviderId;
  name: string;
  shortName: string;
  defaultBaseUrl: string;
  supportsDeliveryCheck: boolean;
  supportsCreditCheck: boolean;
  docsHint: string;
  allowedHosts: string[];
}

/**
 * رجیستری سرویس‌دهندگان پیامک (معماری قابل توسعه برای افزودن سرویس‌های دیگر بدون تغییر ساختار)
 */
export const SMS_PROVIDERS: Record<SmsProviderId, SmsProviderDefinition> = {
  faraz_sms: {
    id: 'faraz_sms',
    name: 'فراز اس‌ام‌اس (Faraz SMS / IPPanel Edge)',
    shortName: 'فراز اس‌ام‌اس',
    defaultBaseUrl: 'https://edge.ippanel.com/v1',
    supportsDeliveryCheck: true,
    supportsCreditCheck: true,
    docsHint:
      'کلید دسترسی (API Key) را از پنل فراز اس‌ام‌اس ← بخش توسعه‌دهندگان ← کلیدهای دسترسی دریافت کنید. آدرس استاندارد: https://edge.ippanel.com/v1',
    allowedHosts: ['edge.ippanel.com', 'api2.ippanel.com', 'rest.ippanel.com', 'ippanel.com'],
  },
  custom_rest: {
    id: 'custom_rest',
    name: 'سایر سرویس‌های سازگار با API استاندارد (قابل توسعه)',
    shortName: 'سرویس سازگار REST',
    defaultBaseUrl: 'https://edge.ippanel.com/v1',
    supportsDeliveryCheck: true,
    supportsCreditCheck: true,
    docsHint:
      'برای اتصال سرویس‌های سازگار با الگوی REST JSON (مانند پنل‌های مبتنی بر IPPanel). آدرس باید با HTTPS معتبر باشد.',
    allowedHosts: [
      'edge.ippanel.com',
      'api2.ippanel.com',
      'rest.ippanel.com',
      'ippanel.com',
      'api.kavenegar.com',
      'api.sms.ir',
      'rest.payamak-panel.com',
    ],
  },
};

export function getDefaultSmsSettings(): SmsSettingsConfig {
  return {
    enabled: false,
    providerId: 'faraz_sms',
    apiBaseUrl: SMS_PROVIDERS.faraz_sms.defaultBaseUrl,
    username: '',
    senderNumber: '',
    templateText: DEFAULT_SMS_TEMPLATE_TEXT,
    autoPromptAfterPayment: true,
  };
}

function toAsciiDigits(raw: string): string {
  return String(raw || '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
}

/**
 * نرمال‌سازی و اعتبارسنجی شماره موبایل ایران به فرمت بین‌المللی +989XXXXXXXXX
 */
export function normalizeIranianMobile(raw: string): {
  valid: boolean;
  e164: string;
  localDisplay: string;
  error?: string;
} {
  const digits = toAsciiDigits(raw).replace(/[^\d+]/g, '');
  let core = digits;
  if (core.startsWith('+98')) {
    core = core.slice(3);
  } else if (core.startsWith('0098')) {
    core = core.slice(4);
  } else if (core.startsWith('98') && core.length === 12) {
    core = core.slice(2);
  } else if (core.startsWith('0')) {
    core = core.slice(1);
  }

  if (!/^9\d{9}$/.test(core)) {
    return {
      valid: false,
      e164: '',
      localDisplay: raw.trim(),
      error: 'شماره موبایل معتبر نیست. لطفاً شماره ۱۱ رقمی با شروع ۰۹ (مثلاً ۰۹۱۲۳۴۵۶۷۸۹) وارد کنید.',
    };
  }

  return {
    valid: true,
    e164: `+98${core}`,
    localDisplay: `0${core}`,
  };
}

/**
 * نرمال‌سازی شماره خط ارسال‌کننده پیامک برای API فراز اس‌ام‌اس
 */
export function normalizeSenderNumber(raw: string): string {
  const cleaned = toAsciiDigits(raw).replace(/[\s\-()]/g, '').trim();
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) return cleaned;
  if (cleaned.startsWith('0098')) return `+${cleaned.slice(2)}`;
  if (cleaned.startsWith('98') && cleaned.length >= 9) return `+${cleaned}`;
  if (/^\d{4,15}$/.test(cleaned)) return `+98${cleaned}`;
  return cleaned;
}

/**
 * محاسبه دقیق تعداد کاراکترها و تعداد بخش پیامک (استاندارد یونیکد فارسی ۷۰/۶۷ و لاتین ۱۶۰/۱۵۳)
 */
export function calculateSmsSegments(text: string): {
  charCount: number;
  segmentCount: number;
  isUnicode: boolean;
  maxSingleChars: number;
  perPartChars: number;
} {
  const content = String(text || '');
  const charCount = content.length;
  // هر کاراکتر خارج از محدوده ASCII ساده (از جمله حروف و ارقام فارسی) پیامک را در حالت UCS-2 (یونیکد) قرار می‌دهد
  const isUnicode = /[^\x20-\x7E\r\n]/.test(content);
  const maxSingleChars = isUnicode ? 70 : 160;
  const perPartChars = isUnicode ? 67 : 153;

  if (charCount === 0) {
    return { charCount: 0, segmentCount: 0, isUnicode, maxSingleChars, perPartChars };
  }
  const segmentCount =
    charCount <= maxSingleChars ? 1 : Math.ceil(charCount / perPartChars);

  return {
    charCount,
    segmentCount,
    isUnicode,
    maxSingleChars,
    perPartChars,
  };
}

/**
 * جایگزینی کامل و خوانای متغیرهای فارسی متن پیامک با داده‌های واقعی فیش حقوقی
 */
export function renderPayrollSmsTemplate(
  template: string,
  payroll: CalculatedPayrollResult,
  paidAtJalali?: string
): string {
  const { firstName, lastName } = splitPersianFullName(payroll.employee);
  const baseSalaryItem = payroll.earnings.find(
    (e) => e.code === 'base_salary' || e.code === 'BASE_WAGE'
  );
  const baseSalaryAmount = baseSalaryItem?.amount ?? payroll.payableBaseSalary ?? 0;

  const monthName = getMonthName(payroll.attendance.month);
  const yearFa = toPersianDigits(payroll.attendance.year);
  const baseSalaryFa = formatToman(baseSalaryAmount);
  const grossFa = formatToman(payroll.grossSalary);
  const deductionsFa = formatToman(payroll.totalDeductions);
  const netPayableFa = formatToman(payroll.netPayable);
  const issueDateFa = toPersianDigits(payroll.issueDate || '—');
  const paidDateFa = toPersianDigits(paidAtJalali || '—');

  const replacements: Record<string, string> = {
    '{نام}': firstName || payroll.employee.fullName,
    '{نام خانوادگی}': lastName || payroll.employee.fullName,
    '{نام کامل پرسنل}': payroll.employee.fullName,
    '{ماه}': monthName,
    '{ماه حقوق}': monthName,
    '{سال}': yearFa,
    '{سال حقوق}': yearFa,
    '{حقوق پایه}': baseSalaryFa,
    '{مجموع مزایا}': grossFa,
    '{مجموع کسورات}': deductionsFa,
    '{خالص پرداختی}': netPayableFa,
    '{مبلغ خالص قابل پرداخت}': netPayableFa,
    '{تاریخ صدور فیش}': issueDateFa,
    '{تاریخ پرداخت}': paidDateFa,
  };

  let output = String(template || DEFAULT_SMS_TEMPLATE_TEXT);
  for (const [token, value] of Object.entries(replacements)) {
    output = output.split(token).join(value);
  }
  return output;
}

/**
 * پاک‌سازی و حذف احتمالی کلیدهای حساس از پیام‌های خطا پیش از نمایش یا ثبت در تاریخچه
 */
export function sanitizeSmsErrorMessage(message: string, secretToScrub?: string): string {
  let clean = String(message || '').trim();
  if (secretToScrub && secretToScrub.length >= 6) {
    clean = clean.split(secretToScrub).join('[***]');
  }
  clean = clean.replace(/(Bearer\s+|AccessKey\s+|Authorization[:=]\s*)[^\s"',;]+/gi, '$1[***]');
  return clean.slice(0, 320);
}

/**
 * اعتبارسنجی آدرس API سرویس‌دهنده پیامک (فقط HTTPS معتبر و دامنه‌های مجاز)
 */
export function validateSmsApiBaseUrl(rawUrl: string): {
  valid: boolean;
  normalizedUrl: string;
  error?: string;
} {
  const trimmed = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    return {
      valid: false,
      normalizedUrl: '',
      error: 'آدرس API سرویس پیامکی وارد نشده است.',
    };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return {
        valid: false,
        normalizedUrl: '',
        error: 'آدرس API سرویس پیامکی باید حتماً با پروتکل امن HTTPS شروع شود.',
      };
    }
    const host = parsed.hostname.toLowerCase();
    const isPrivateOrLocal =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);
    if (isPrivateOrLocal) {
      return {
        valid: false,
        normalizedUrl: '',
        error: 'آدرس‌های محلی یا شبکه داخلی برای درگاه پیامک مجاز نیستند.',
      };
    }
    const allowedHosts = SMS_PROVIDERS.custom_rest.allowedHosts;
    const isAllowed = allowedHosts.some((h) => host === h || host.endsWith(`.${h}`));
    if (!isAllowed) {
      return {
        valid: false,
        normalizedUrl: '',
        error: `دامنه «${host}» در فهرست درگاه‌های پیامکی مجاز نیست (دامنه استاندارد فراز اس‌ام‌اس: edge.ippanel.com).`,
      };
    }
    return {
      valid: true,
      normalizedUrl: `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, ''),
    };
  } catch {
    return {
      valid: false,
      normalizedUrl: '',
      error: 'فرمت آدرس API معتبر نیست (مثال صحیح: https://edge.ippanel.com/v1).',
    };
  }
}

export type SmsRuntimeMode = 'electron' | 'tauri' | 'web_server' | 'standalone_browser';

export function detectSmsRuntimeMode(): SmsRuntimeMode {
  if (typeof window === 'undefined') return 'web_server';
  const w = window as unknown as {
    electronAPI?: { smsHttpRequest?: unknown };
    __TAURI__?: { core?: { invoke?: unknown } };
    __TAURI_INTERNALS__?: unknown;
  };
  if (w.electronAPI && typeof w.electronAPI.smsHttpRequest === 'function') {
    return 'electron';
  }
  if (w.__TAURI__?.core?.invoke || w.__TAURI_INTERNALS__) {
    return 'tauri';
  }
  if (window.location?.protocol === 'file:') {
    return 'standalone_browser';
  }
  return 'web_server';
}

export function getSmsRuntimeLabel(mode: SmsRuntimeMode): string {
  switch (mode) {
    case 'electron':
      return 'نسخه دسکتاپ Electron (رمزنگاری امن سیستم‌عامل + اتصال مستقیم بدون محدودیت مرورگر)';
    case 'tauri':
      return 'نسخه دسکتاپ Tauri 2 (مخزن ایزوله سیستم‌عامل + اتصال بومی مستقیم)';
    case 'web_server':
      return 'نسخه وب با پراکسی سرور (نگهداری امن کلید API در سرور)';
    case 'standalone_browser':
      return 'نسخه مستقل آفلاین HTML (نگهداری کلید صرفاً در حافظه نشست جاری؛ در صورت محدودیت CORS مرورگر، از نسخه دسکتاپ یا سرور استفاده کنید)';
  }
}

// حافظه موقت صرفاً در RAM نشست جاری برای حالت HTML مستقل (هرگز در localStorage، IndexedDB یا فایل پشتیبان ذخیره نمی‌شود)
let ephemeralBrowserApiKey = '';

interface ElectronSmsBridge {
  smsSaveSecret?: (apiKey: string) => Promise<{ ok: boolean; error?: string }>;
  smsHasSecret?: () => Promise<{ hasCredential: boolean; source?: string }>;
  smsClearSecret?: () => Promise<{ ok: boolean }>;
  smsHttpRequest?: (payload: {
    url: string;
    method: 'GET' | 'POST';
    body?: unknown;
  }) => Promise<{ ok: boolean; status: number; data?: unknown; error?: string }>;
}

async function invokeTauriCommand<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  const w = window as unknown as {
    __TAURI__?: { core?: { invoke: (cmd: string, args?: Record<string, unknown>) => Promise<T> } };
  };
  if (!w.__TAURI__?.core?.invoke) {
    throw new Error('رابط بومی Tauri در دسترس نیست.');
  }
  return w.__TAURI__.core.invoke(command, args);
}

export interface SmsCredentialStatus {
  hasCredential: boolean;
  source: 'env' | 'server_memory' | 'os_encrypted' | 'app_vault' | 'session_memory' | 'none';
  runtime: SmsRuntimeMode;
  envConfigured?: boolean;
}

export async function getSmsCredentialStatus(): Promise<SmsCredentialStatus> {
  const runtime = detectSmsRuntimeMode();
  try {
    if (runtime === 'electron') {
      const bridge = (window as unknown as { electronAPI?: ElectronSmsBridge }).electronAPI;
      const res = await bridge?.smsHasSecret?.();
      return {
        hasCredential: Boolean(res?.hasCredential),
        source: res?.hasCredential ? 'os_encrypted' : 'none',
        runtime,
      };
    }
    if (runtime === 'tauri') {
      const hasCred = await invokeTauriCommand<boolean>('has_sms_credential');
      return {
        hasCredential: Boolean(hasCred),
        source: hasCred ? 'app_vault' : 'none',
        runtime,
      };
    }
    if (runtime === 'web_server') {
      const res = await fetch('/api/sms/status', { method: 'GET' });
      if (res.ok) {
        const data = (await res.json()) as {
          hasCredential?: boolean;
          source?: SmsCredentialStatus['source'];
          envConfigured?: boolean;
        };
        return {
          hasCredential: Boolean(data.hasCredential),
          source: data.source || 'none',
          runtime,
          envConfigured: Boolean(data.envConfigured),
        };
      }
    }
  } catch {
    // fallback below
  }
  return {
    hasCredential: ephemeralBrowserApiKey.length > 0,
    source: ephemeralBrowserApiKey.length > 0 ? 'session_memory' : 'none',
    runtime,
  };
}

export async function saveSmsCredentialSecurely(
  apiKey: string
): Promise<{ ok: boolean; error?: string; source?: SmsCredentialStatus['source'] }> {
  const cleaned = String(apiKey || '').trim();
  if (cleaned.length < 8) {
    return { ok: false, error: 'کلید دسترسی (API Key) معتبر نیست و باید حداقل ۸ کاراکتر باشد.' };
  }
  const runtime = detectSmsRuntimeMode();
  try {
    if (runtime === 'electron') {
      const bridge = (window as unknown as { electronAPI?: ElectronSmsBridge }).electronAPI;
      const res = await bridge?.smsSaveSecret?.(cleaned);
      if (res?.ok) return { ok: true, source: 'os_encrypted' };
      return { ok: false, error: res?.error || 'خطا در ذخیره رمزنگاری‌شده کلید پیامک.' };
    }
    if (runtime === 'tauri') {
      await invokeTauriCommand<boolean>('save_sms_credential', { apiKey: cleaned });
      return { ok: true, source: 'app_vault' };
    }
    if (runtime === 'web_server') {
      const res = await fetch('/api/sms/credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ apiKey: cleaned }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; source?: SmsCredentialStatus['source'] };
      if (res.ok && data.ok) {
        return { ok: true, source: data.source || 'server_memory' };
      }
      return { ok: false, error: data.error || 'خطا در ثبت امن کلید در سرور.' };
    }
  } catch (err) {
    return {
      ok: false,
      error: sanitizeSmsErrorMessage(
        err instanceof Error ? err.message : 'خطا در ذخیره‌سازی امن کلید دسترسی.',
        cleaned
      ),
    };
  }

  ephemeralBrowserApiKey = cleaned;
  return { ok: true, source: 'session_memory' };
}

export async function clearSmsCredentialSecurely(): Promise<{ ok: boolean }> {
  const runtime = detectSmsRuntimeMode();
  ephemeralBrowserApiKey = '';
  try {
    if (runtime === 'electron') {
      const bridge = (window as unknown as { electronAPI?: ElectronSmsBridge }).electronAPI;
      await bridge?.smsClearSecret?.();
      return { ok: true };
    }
    if (runtime === 'tauri') {
      await invokeTauriCommand<boolean>('clear_sms_credential');
      return { ok: true };
    }
    if (runtime === 'web_server') {
      await fetch('/api/sms/credentials', { method: 'DELETE' });
      return { ok: true };
    }
  } catch {
    // ignore
  }
  return { ok: true };
}

export interface SmsTestConnectionResult {
  ok: boolean;
  offline?: boolean;
  message: string;
  creditText?: string;
}

export interface SmsDispatchResult {
  ok: boolean;
  offline?: boolean;
  status: SmsDeliveryStatus;
  providerMessageId?: string;
  providerResultMessage?: string;
  errorMessage?: string;
}

export interface SmsDeliveryCheckResult {
  ok: boolean;
  status: SmsDeliveryStatus;
  deliveryStatusText: string;
  errorMessage?: string;
}

function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

function parseFarazCreditResponse(data: unknown): { ok: boolean; creditText?: string; message: string } {
  const obj = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const meta = (obj.meta && typeof obj.meta === 'object' ? obj.meta : {}) as Record<string, unknown>;
  const inner = (obj.data && typeof obj.data === 'object' ? obj.data : obj) as Record<string, unknown>;

  if (meta.status === false) {
    return {
      ok: false,
      message: String(meta.message || 'احراز هویت یا اتصال به فراز اس‌ام‌اس ناموفق بود.'),
    };
  }

  const rawCredit = inner.credit ?? inner.balance ?? inner.amount ?? obj.credit;
  if (rawCredit !== undefined && rawCredit !== null && !Number.isNaN(Number(rawCredit))) {
    const num = Math.round(Number(rawCredit));
    return {
      ok: true,
      creditText: `${toPersianDigits(num.toLocaleString('en-US'))} ریال`,
      message: `اتصال به فراز اس‌ام‌اس با موفقیت برقرار شد. اعتبار حساب: ${toPersianDigits(num.toLocaleString('en-US'))} ریال`,
    };
  }

  if (meta.status === true || Object.keys(inner).length > 0) {
    return {
      ok: true,
      message: 'اتصال به درگاه پیامک با موفقیت برقرار شد و کلید دسترسی معتبر است.',
    };
  }

  return {
    ok: false,
    message: 'پاسخ معتبری از سرویس پیامکی دریافت نشد. لطفاً کلید دسترسی و آدرس API را بررسی کنید.',
  };
}

function parseFarazSendResponse(data: unknown): SmsDispatchResult {
  const obj = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const meta = (obj.meta && typeof obj.meta === 'object' ? obj.meta : {}) as Record<string, unknown>;
  const inner = (obj.data && typeof obj.data === 'object' ? obj.data : obj) as Record<string, unknown>;

  if (meta.status === false) {
    return {
      ok: false,
      status: 'failed',
      errorMessage: sanitizeSmsErrorMessage(
        String(meta.message || 'درخواست ارسال پیامک توسط درگاه رد شد.')
      ),
    };
  }

  let messageId = '';
  if (Array.isArray(inner.message_outbox_ids) && inner.message_outbox_ids.length > 0) {
    messageId = String(inner.message_outbox_ids[0]);
  } else if (inner.message_id !== undefined && inner.message_id !== null) {
    messageId = String(inner.message_id);
  } else if (inner.bulk_id !== undefined && inner.bulk_id !== null) {
    messageId = String(inner.bulk_id);
  } else if (obj.bulk_id !== undefined && obj.bulk_id !== null) {
    messageId = String(obj.bulk_id);
  }

  if (meta.status === true || messageId) {
    return {
      ok: true,
      status: messageId ? 'pending_delivery' : 'sent_to_provider',
      providerMessageId: messageId || undefined,
      providerResultMessage: String(
        meta.message || 'پیامک با موفقیت تحویل سرویس‌دهنده پیامک شد (در انتظار بررسی تحویل به گوشی).'
      ),
    };
  }

  return {
    ok: false,
    status: 'failed',
    errorMessage: 'پاسخ نامعتبر از سرویس پیامک دریافت شد.',
  };
}

async function performNativeOrDirectSmsRequest(params: {
  url: string;
  method: 'GET' | 'POST';
  body?: unknown;
}): Promise<{ ok: boolean; status: number; data?: unknown; error?: string }> {
  const runtime = detectSmsRuntimeMode();

  if (runtime === 'electron') {
    const bridge = (window as unknown as { electronAPI?: ElectronSmsBridge }).electronAPI;
    if (!bridge?.smsHttpRequest) {
      return { ok: false, status: 0, error: 'پل ارتباطی پیامک دسکتاپ در دسترس نیست.' };
    }
    return bridge.smsHttpRequest(params);
  }

  if (runtime === 'tauri') {
    const raw = await invokeTauriCommand<{
      ok: boolean;
      status: number;
      bodyText: string;
      error?: string;
    }>('sms_http_request', {
      url: params.url,
      method: params.method,
      bodyJson: params.body !== undefined ? JSON.stringify(params.body) : null,
    });
    let parsed: unknown = undefined;
    try {
      parsed = raw.bodyText ? JSON.parse(raw.bodyText) : undefined;
    } catch {
      parsed = { raw: raw.bodyText };
    }
    return {
      ok: raw.ok,
      status: raw.status,
      data: parsed,
      error: raw.error,
    };
  }

  // Standalone browser fallback (file://) — requires ephemeral session API key
  if (!ephemeralBrowserApiKey) {
    return {
      ok: false,
      status: 401,
      error: 'کلید دسترسی (API Key) در نشست جاری ثبت نشده است. ابتدا در تنظیمات پیامک آن را وارد نمایید.',
    };
  }

  try {
    const response = await fetch(params.url, {
      method: params.method,
      headers: {
        Authorization: ephemeralBrowserApiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: params.method === 'POST' && params.body ? JSON.stringify(params.body) : undefined,
    });
    const text = await response.text();
    let parsed: unknown = undefined;
    try {
      parsed = text ? JSON.parse(text) : undefined;
    } catch {
      parsed = { raw: text };
    }
    return {
      ok: response.ok,
      status: response.status,
      data: parsed,
      error: response.ok ? undefined : `خطای HTTP ${response.status} از درگاه پیامک`,
    };
  } catch {
    return {
      ok: false,
      status: 0,
      error:
        'در نسخه مستقل HTML، مرورگر ممکن است اتصال مستقیم به API پیامکی را به دلیل محدودیت CORS مسدود کند. برای ارسال مستقیم و امن، از نسخه دسکتاپ (ویندوز) یا نسخه وب متصل به سرور استفاده نمایید.',
    };
  }
}

/**
 * تست اتصال به سامانه پیامکی (بررسی اعتبار کلید و موجودی حساب)
 */
export async function testSmsGatewayConnection(
  settings: SmsSettingsConfig
): Promise<SmsTestConnectionResult> {
  if (isBrowserOffline()) {
    return {
      ok: false,
      offline: true,
      message: 'دستگاه در حالت آفلاین است. برای تست اتصال به سامانه پیامکی، اتصال اینترنت را بررسی کنید.',
    };
  }

  const urlCheck = validateSmsApiBaseUrl(settings.apiBaseUrl);
  if (!urlCheck.valid) {
    return { ok: false, message: urlCheck.error || 'آدرس API نامعتبر است.' };
  }

  const runtime = detectSmsRuntimeMode();
  try {
    if (runtime === 'web_server') {
      const res = await fetch('/api/sms/test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerId: settings.providerId,
          apiBaseUrl: urlCheck.normalizedUrl,
        }),
      });
      const data = (await res.json()) as SmsTestConnectionResult;
      return {
        ok: Boolean(data.ok),
        message: sanitizeSmsErrorMessage(data.message || 'نتیجه تست اتصال دریافت نشد.'),
        creditText: data.creditText,
      };
    }

    const creditUrl = `${urlCheck.normalizedUrl}/api/payment/credit/mine`;
    const res = await performNativeOrDirectSmsRequest({ url: creditUrl, method: 'GET' });
    if (!res.ok) {
      return {
        ok: false,
        message: sanitizeSmsErrorMessage(
          res.error || `اتصال ناموفق بود (کد وضعیت ${res.status || 'شبکه'}).`
        ),
      };
    }
    return parseFarazCreditResponse(res.data);
  } catch (err) {
    return {
      ok: false,
      message: sanitizeSmsErrorMessage(
        err instanceof Error ? err.message : 'خطا در برقراری ارتباط با سرویس پیامکی.'
      ),
    };
  }
}

/**
 * ارسال واقعی پیامک از طریق درگاه انتخاب‌شده (فراز اس‌ام‌اس / IPPanel Edge)
 */
export async function dispatchSmsViaGateway(
  settings: SmsSettingsConfig,
  payload: { mobile: string; message: string }
): Promise<SmsDispatchResult> {
  if (!settings.enabled) {
    return {
      ok: false,
      status: 'failed',
      errorMessage: 'سرویس ارسال پیامک در تنظیمات غیرفعال است. ابتدا آن را فعال کنید.',
    };
  }

  const mobileInfo = normalizeIranianMobile(payload.mobile);
  if (!mobileInfo.valid) {
    return {
      ok: false,
      status: 'failed',
      errorMessage: mobileInfo.error || 'شماره موبایل مقصد نامعتبر است.',
    };
  }

  const messageText = String(payload.message || '').trim();
  if (!messageText) {
    return {
      ok: false,
      status: 'failed',
      errorMessage: 'متن پیامک خالی است.',
    };
  }

  const sender = normalizeSenderNumber(settings.senderNumber);
  if (!sender) {
    return {
      ok: false,
      status: 'failed',
      errorMessage: 'شماره خط ارسال‌کننده پیامک در تنظیمات وارد نشده است.',
    };
  }

  const urlCheck = validateSmsApiBaseUrl(settings.apiBaseUrl);
  if (!urlCheck.valid) {
    return {
      ok: false,
      status: 'failed',
      errorMessage: urlCheck.error || 'آدرس API نامعتبر است.',
    };
  }

  if (isBrowserOffline()) {
    return {
      ok: false,
      offline: true,
      status: 'failed',
      errorMessage:
        'اتصال اینترنت برقرار نیست. پیامک در وضعیت ارسال‌نشده ثبت شد و پس از اتصال به اینترنت می‌توانید مجدداً ارسال کنید.',
    };
  }

  const runtime = detectSmsRuntimeMode();
  try {
    if (runtime === 'web_server') {
      const res = await fetch('/api/sms/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerId: settings.providerId,
          apiBaseUrl: urlCheck.normalizedUrl,
          senderNumber: sender,
          mobile: mobileInfo.e164,
          message: messageText,
        }),
      });
      const data = (await res.json()) as SmsDispatchResult;
      return {
        ok: Boolean(data.ok),
        status: data.status || (data.ok ? 'pending_delivery' : 'failed'),
        providerMessageId: data.providerMessageId,
        providerResultMessage: data.providerResultMessage
          ? sanitizeSmsErrorMessage(data.providerResultMessage)
          : undefined,
        errorMessage: data.errorMessage ? sanitizeSmsErrorMessage(data.errorMessage) : undefined,
      };
    }

    const sendUrl = `${urlCheck.normalizedUrl}/api/send`;
    const body = {
      sending_type: 'webservice',
      from_number: sender,
      message: messageText,
      params: {
        recipients: [mobileInfo.e164],
      },
    };
    const res = await performNativeOrDirectSmsRequest({
      url: sendUrl,
      method: 'POST',
      body,
    });
    if (!res.ok) {
      const serverMsg =
        res.data && typeof res.data === 'object' && 'meta' in res.data
          ? String((res.data as { meta?: { message?: string } }).meta?.message || '')
          : '';
      return {
        ok: false,
        status: 'failed',
        errorMessage: sanitizeSmsErrorMessage(
          serverMsg || res.error || `ارسال ناموفق بود (کد HTTP ${res.status || 'شبکه'}).`
        ),
      };
    }
    return parseFarazSendResponse(res.data);
  } catch (err) {
    return {
      ok: false,
      status: 'failed',
      errorMessage: sanitizeSmsErrorMessage(
        err instanceof Error ? err.message : 'خطای ارتباطی هنگام ارسال پیامک.'
      ),
    };
  }
}

/**
 * استعلام وضعیت تحویل پیامک از درگاه (در صورت پشتیبانی سرویس‌دهنده و وجود شناسه پیامک)
 */
export async function checkSmsDeliveryStatus(
  settings: SmsSettingsConfig,
  providerMessageId: string
): Promise<SmsDeliveryCheckResult> {
  if (!providerMessageId) {
    return {
      ok: false,
      status: 'sent_to_provider',
      deliveryStatusText: 'شناسه رهگیری پیامک از سرویس‌دهنده ثبت نشده است.',
    };
  }

  if (isBrowserOffline()) {
    return {
      ok: false,
      status: 'pending_delivery',
      deliveryStatusText: 'دستگاه آفلاین است؛ بررسی وضعیت تحویل پس از اتصال به اینترنت ممکن است.',
    };
  }

  const urlCheck = validateSmsApiBaseUrl(settings.apiBaseUrl);
  if (!urlCheck.valid) {
    return {
      ok: false,
      status: 'pending_delivery',
      deliveryStatusText: urlCheck.error || 'آدرس API نامعتبر است.',
    };
  }

  const runtime = detectSmsRuntimeMode();
  try {
    if (runtime === 'web_server') {
      const res = await fetch('/api/sms/delivery-status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerId: settings.providerId,
          apiBaseUrl: urlCheck.normalizedUrl,
          providerMessageId,
        }),
      });
      const data = (await res.json()) as SmsDeliveryCheckResult;
      return {
        ok: Boolean(data.ok),
        status: data.status || 'pending_delivery',
        deliveryStatusText: sanitizeSmsErrorMessage(
          data.deliveryStatusText || 'در انتظار بررسی وضعیت تحویل توسط اپراتور.'
        ),
        errorMessage: data.errorMessage ? sanitizeSmsErrorMessage(data.errorMessage) : undefined,
      };
    }

    const reportUrl = `${urlCheck.normalizedUrl}/api/report/new-list?message_outbox_id=${encodeURIComponent(
      providerMessageId
    )}`;
    const res = await performNativeOrDirectSmsRequest({ url: reportUrl, method: 'GET' });
    if (!res.ok) {
      return {
        ok: false,
        status: 'pending_delivery',
        deliveryStatusText: 'استعلام وضعیت تحویل از اپراتور هنوز در دسترس نیست (پیامک در صف بررسی باقی ماند).',
        errorMessage: sanitizeSmsErrorMessage(res.error || ''),
      };
    }

    const rawStr = JSON.stringify(res.data || {}).toLowerCase();
    if (rawStr.includes('delivered') || rawStr.includes('تحویل به گوشی')) {
      return {
        ok: true,
        status: 'delivered',
        deliveryStatusText: 'تحویل به گوشی گیرنده تأیید شد.',
      };
    }
    if (rawStr.includes('failed') || rawStr.includes('undelivered') || rawStr.includes('black')) {
      return {
        ok: true,
        status: 'failed',
        deliveryStatusText: 'عدم تحویل به گوشی گیرنده (احتمال مسدودی پیامک تبلیغاتی یا خطای اپراتور).',
      };
    }
    return {
      ok: true,
      status: 'pending_delivery',
      deliveryStatusText: 'پیامک نزد اپراتور در حال ارسال / در انتظار تأیید تحویل است.',
    };
  } catch (err) {
    return {
      ok: false,
      status: 'pending_delivery',
      deliveryStatusText: 'خطا در استعلام وضعیت تحویل.',
      errorMessage: sanitizeSmsErrorMessage(err instanceof Error ? err.message : ''),
    };
  }
}
