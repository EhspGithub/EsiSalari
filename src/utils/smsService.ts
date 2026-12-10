import {
  CalculatedPayrollResult,
  SmsAdapterType,
  SmsDeliveryStatus,
  SmsDispatchLog,
  SmsProviderId,
  SmsProviderProfileConfig,
  SmsSendStatus,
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

export type SmsAuthMode =
  | 'authorization_header'
  | 'x_api_key_header'
  | 'body_password'
  | 'custom_header';

export interface SmsProviderDefinition {
  id: SmsProviderId;
  name: string;
  shortName: string;
  adapterType: SmsAdapterType;
  authMode: SmsAuthMode;
  requiresUsername: boolean;
  usernameLabel?: string;
  secretLabel: string;
  secretPlaceholder: string;
  senderPlaceholder: string;
  defaultBaseUrl: string;
  supportsDeliveryCheck: boolean;
  supportsCreditCheck: boolean;
  implementationStatus: 'implemented_adapter' | 'configurable_adapter';
  architectureNote: string;
  docsHint: string;
  allowedHosts: string[];
}

export const ALL_ALLOWED_SMS_HOSTS: string[] = [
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

/**
 * رجیستری جامع ۸ سرویس‌دهنده پیامک مبتنی بر الگوی Adapter/Provider
 */
export const SMS_PROVIDERS: Record<SmsProviderId, SmsProviderDefinition> = {
  faraz_sms: {
    id: 'faraz_sms',
    name: '۱. فراز اس‌ام‌اس (Faraz SMS / IPPanel Edge)',
    shortName: 'فراز اس‌ام‌اس',
    adapterType: 'ippanel_edge',
    authMode: 'authorization_header',
    requiresUsername: false,
    usernameLabel: 'نام کاربری پنل (اختیاری - صرفاً جهت یادداشت)',
    secretLabel: 'کلید دسترسی وب‌سرویس (API Key)',
    secretPlaceholder: 'مثال: YTA1... (کلید دریافتی از پنل فراز اس‌ام‌اس)',
    senderPlaceholder: '+983000505 یا 3000505',
    defaultBaseUrl: 'https://edge.ippanel.com/v1',
    supportsDeliveryCheck: true,
    supportsCreditCheck: true,
    implementationStatus: 'implemented_adapter',
    architectureNote: 'پیاده‌سازی کامل آداپتور رسمی IPPanel Edge (ارسال، استعلام اعتبار و استعلام گزارش گیرندگان)',
    docsHint:
      'کلید دسترسی (API Key) را از پنل فراز اس‌ام‌اس ← توسعه‌دهندگان ← کلیدهای دسترسی دریافت کنید. آدرس استاندارد: https://edge.ippanel.com/v1',
    allowedHosts: ALL_ALLOWED_SMS_HOSTS,
  },
  idehpardazan: {
    id: 'idehpardazan',
    name: '۲. شرکت ایده‌پردازان (SMS.ir)',
    shortName: 'ایده‌پردازان (SMS.ir)',
    adapterType: 'sms_ir_v1',
    authMode: 'x_api_key_header',
    requiresUsername: false,
    usernameLabel: 'نام کاربری پنل SMS.ir (اختیاری)',
    secretLabel: 'کلید وب‌سرویس ایده‌پردازان (X-API-KEY)',
    secretPlaceholder: 'کلید ۶۴ کاراکتری X-API-KEY از پنل SMS.ir',
    senderPlaceholder: '30007732000000',
    defaultBaseUrl: 'https://api.sms.ir/v1',
    supportsDeliveryCheck: true,
    supportsCreditCheck: true,
    implementationStatus: 'implemented_adapter',
    architectureNote: 'پیاده‌سازی کامل آداپتور REST v1 ایده‌پردازان با هدر X-API-KEY (/send/bulk، /credit و /send/{id})',
    docsHint:
      'در پنل ایده‌پردازان (app.sms.ir) از منوی برنامه‌نویسان ← کلید وب‌سرویس، مقدار X-API-KEY را کپی کنید. آدرس پایه: https://api.sms.ir/v1',
    allowedHosts: ALL_ALLOWED_SMS_HOSTS,
  },
  melipayamak: {
    id: 'melipayamak',
    name: '۳. ملی پیامک (MeliPayamak)',
    shortName: 'ملی پیامک',
    adapterType: 'melipayamak_rest',
    authMode: 'body_password',
    requiresUsername: true,
    usernameLabel: 'نام کاربری پنل ملی پیامک (الزامی)',
    secretLabel: 'رمز عبور وب‌سرویس / API Key ملی پیامک',
    secretPlaceholder: 'رمز عبور وب‌سرویس یا توکن API ملی پیامک',
    senderPlaceholder: '5000400000',
    defaultBaseUrl: 'https://rest.payamak-panel.com/api/SendSMS',
    supportsDeliveryCheck: true,
    supportsCreditCheck: true,
    implementationStatus: 'implemented_adapter',
    architectureNote: 'پیاده‌سازی کامل آداپتور REST ملی پیامک (/SendSMS، /GetCredit و /GetDeliveries2 با احراز هویت نام کاربری و رمز وب‌سرویس)',
    docsHint:
      'در پنل ملی پیامک، نام کاربری پنل و رمز وب‌سرویس (یا کلید API) را وارد نمایید. آدرس استاندارد: https://rest.payamak-panel.com/api/SendSMS',
    allowedHosts: ALL_ALLOWED_SMS_HOSTS,
  },
  ippanel: {
    id: 'ippanel',
    name: '۴. آی‌پی‌پنل (IPPanel)',
    shortName: 'IPPanel',
    adapterType: 'ippanel_edge',
    authMode: 'authorization_header',
    requiresUsername: false,
    usernameLabel: 'نام کاربری پنل (اختیاری)',
    secretLabel: 'کلید دسترسی (API Key)',
    secretPlaceholder: 'کلید دسترسی دریافتی از پنل IPPanel',
    senderPlaceholder: '+983000505 یا 5000125475',
    defaultBaseUrl: 'https://edge.ippanel.com/v1',
    supportsDeliveryCheck: true,
    supportsCreditCheck: true,
    implementationStatus: 'implemented_adapter',
    architectureNote: 'پیاده‌سازی کامل بر پایه هسته مرکزی IPPanel Edge API (مشترک با فراز اس‌ام‌اس)',
    docsHint:
      'کلید دسترسی (API Key) را از پنل IPPanel ← کلیدهای دسترسی ایجاد کنید. آدرس استاندارد: https://edge.ippanel.com/v1',
    allowedHosts: ALL_ALLOWED_SMS_HOSTS,
  },
  modirpayamak: {
    id: 'modirpayamak',
    name: '۵. مدیر پیامک (ModirPayamak)',
    shortName: 'مدیر پیامک',
    adapterType: 'ippanel_edge',
    authMode: 'authorization_header',
    requiresUsername: false,
    usernameLabel: 'نام کاربری پنل مدیر پیامک (اختیاری)',
    secretLabel: 'کلید دسترسی وب‌سرویس (API Key)',
    secretPlaceholder: 'کلید API دریافتی از پنل مدیر پیامک',
    senderPlaceholder: '+983000505 یا 3000505',
    defaultBaseUrl: 'https://edge.ippanel.com/v1',
    supportsDeliveryCheck: true,
    supportsCreditCheck: true,
    implementationStatus: 'implemented_adapter',
    architectureNote: 'پیاده‌سازی کامل بر پایه آداپتور استاندارد IPPanel Edge (زیرساخت وب‌سرویس مدیر پیامک)',
    docsHint:
      'مدیر پیامک از زیرساخت وب‌سرویس IPPanel Edge استفاده می‌کند. کلید دسترسی (API Key) را از بخش توسعه‌دهندگان پنل دریافت کنید.',
    allowedHosts: ALL_ALLOWED_SMS_HOSTS,
  },
  tabannegar: {
    id: 'tabannegar',
    name: '۶. تابان نگار / تابان اس‌ام‌اس (TabanNegar)',
    shortName: 'تابان نگار',
    adapterType: 'ippanel_edge',
    authMode: 'authorization_header',
    requiresUsername: false,
    usernameLabel: 'نام کاربری پنل تابان نگار (اختیاری)',
    secretLabel: 'کلید دسترسی وب‌سرویس (API Key)',
    secretPlaceholder: 'کلید API دریافتی از پنل تابان نگار',
    senderPlaceholder: '+983000505 یا 3000505',
    defaultBaseUrl: 'https://edge.ippanel.com/v1',
    supportsDeliveryCheck: true,
    supportsCreditCheck: true,
    implementationStatus: 'implemented_adapter',
    architectureNote: 'پیاده‌سازی کامل بر پایه آداپتور سازگار با IPPanel Edge (زیرساخت وب‌سرویس تابان اس‌ام‌اس)',
    docsHint:
      'تابان اس‌ام‌اس از وب‌سرویس استاندارد IPPanel پشتیبانی می‌کند. کلید API را از پنل کاربری دریافت و آدرس https://edge.ippanel.com/v1 را حفظ نمایید.',
    allowedHosts: ALL_ALLOWED_SMS_HOSTS,
  },
  custom_rest: {
    id: 'custom_rest',
    name: '۷. سایر سرویس‌های سازگار با API استاندارد',
    shortName: 'سرویس سازگار REST',
    adapterType: 'generic_rest_json',
    authMode: 'authorization_header',
    requiresUsername: false,
    usernameLabel: 'نام کاربری (در صورت نیاز درگاه)',
    secretLabel: 'کلید دسترسی (API Key / Token)',
    secretPlaceholder: 'کلید دسترسی یا توکن احراز هویت REST',
    senderPlaceholder: 'شماره خط اختصاصی یا خدماتی',
    defaultBaseUrl: 'https://edge.ippanel.com/v1',
    supportsDeliveryCheck: true,
    supportsCreditCheck: true,
    implementationStatus: 'configurable_adapter',
    architectureNote: 'آداپتور عمومی قابل تنظیم برای سرویس‌های سازگار با REST JSON (امکان انتخاب پروتکل IPPanel، SMS.ir یا ملی پیامک)',
    docsHint:
      'برای اتصال به درگاه‌های سازگار با استاندارد REST JSON؛ می‌توانید الگوی پروتکل و مسیرهای API را سفارشی کنید.',
    allowedHosts: ALL_ALLOWED_SMS_HOSTS,
  },
  other_provider: {
    id: 'other_provider',
    name: '۸. سایر سرویس‌دهندگان (قالب قابل توسعه)',
    shortName: 'سایر سرویس‌دهندگان',
    adapterType: 'generic_rest_json',
    authMode: 'authorization_header',
    requiresUsername: false,
    usernameLabel: 'نام کاربری سرویس‌دهنده (اختیاری)',
    secretLabel: 'کلید دسترسی / رمز عبور وب‌سرویس',
    secretPlaceholder: 'کلید API یا رمز وب‌سرویس سرویس‌دهنده',
    senderPlaceholder: 'شماره خط ارسال‌کننده',
    defaultBaseUrl: 'https://edge.ippanel.com/v1',
    supportsDeliveryCheck: false,
    supportsCreditCheck: true,
    implementationStatus: 'configurable_adapter',
    architectureNote: 'قالب آماده توسعه برای تعریف سرویس‌دهندگان سازمانی جدید با عنوان دلخواه، هدر احراز هویت و مسیرهای اختصاصی',
    docsHint:
      'در این حالت می‌توانید نام سرویس‌دهنده، آدرس پایه API، نوع احراز هویت و مسیرهای ارسال/اعتبار را متناسب با مستندات درگاه خود تنظیم کنید.',
    allowedHosts: ALL_ALLOWED_SMS_HOSTS,
  },
};

export const SMS_PROVIDER_LIST: SmsProviderDefinition[] = [
  SMS_PROVIDERS.faraz_sms,
  SMS_PROVIDERS.idehpardazan,
  SMS_PROVIDERS.melipayamak,
  SMS_PROVIDERS.ippanel,
  SMS_PROVIDERS.modirpayamak,
  SMS_PROVIDERS.tabannegar,
  SMS_PROVIDERS.custom_rest,
  SMS_PROVIDERS.other_provider,
];

export function createDefaultProviderProfile(providerId: SmsProviderId): SmsProviderProfileConfig {
  const def = SMS_PROVIDERS[providerId] || SMS_PROVIDERS.faraz_sms;
  return {
    providerId: def.id,
    customProviderTitle: def.id === 'other_provider' ? 'سرویس پیامکی اختصاصی' : '',
    adapterType: def.adapterType,
    apiBaseUrl: def.defaultBaseUrl,
    username: '',
    senderNumber: '',
    authHeaderName: def.authMode === 'x_api_key_header' ? 'X-API-KEY' : 'Authorization',
    sendPath:
      def.adapterType === 'sms_ir_v1'
        ? '/send/bulk'
        : def.adapterType === 'melipayamak_rest'
        ? '/SendSMS'
        : '/api/send',
    creditPath:
      def.adapterType === 'sms_ir_v1'
        ? '/credit'
        : def.adapterType === 'melipayamak_rest'
        ? '/GetCredit'
        : '/api/payment/credit/mine',
    deliveryPath:
      def.adapterType === 'sms_ir_v1'
        ? '/send/{id}'
        : def.adapterType === 'melipayamak_rest'
        ? '/GetDeliveries2'
        : '/api/report/recipients',
    supportsDeliveryCheck: def.supportsDeliveryCheck,
  };
}

export function getDefaultSmsSettings(): SmsSettingsConfig {
  const farazProfile = createDefaultProviderProfile('faraz_sms');
  return {
    enabled: false,
    providerId: 'faraz_sms',
    apiBaseUrl: farazProfile.apiBaseUrl,
    username: '',
    senderNumber: '',
    templateText: DEFAULT_SMS_TEMPLATE_TEXT,
    autoPromptAfterPayment: true,
    adapterType: farazProfile.adapterType,
    authHeaderName: farazProfile.authHeaderName,
    sendPath: farazProfile.sendPath,
    creditPath: farazProfile.creditPath,
    deliveryPath: farazProfile.deliveryPath,
    supportsDeliveryCheck: farazProfile.supportsDeliveryCheck,
    providerConfigs: {
      faraz_sms: farazProfile,
    },
  };
}

/**
 * استخراج پروفایل ایزوله یک سرویس‌دهنده بدون تداخل با سایر سرویس‌دهندگان
 */
export function resolveProviderProfile(
  settings: SmsSettingsConfig,
  targetProviderId?: SmsProviderId
): SmsProviderProfileConfig {
  const pid = targetProviderId && SMS_PROVIDERS[targetProviderId] ? targetProviderId : settings.providerId;
  const defaults = createDefaultProviderProfile(pid);
  const stored = settings.providerConfigs?.[pid];

  if (stored) {
    return {
      ...defaults,
      ...stored,
      providerId: pid,
      apiBaseUrl: stored.apiBaseUrl || defaults.apiBaseUrl,
    };
  }

  // اگر پروفایل فعلی همان providerId فعال است، مقادیر سطح بالای settings را بخوان
  if (pid === settings.providerId) {
    return {
      ...defaults,
      providerId: pid,
      customProviderTitle: settings.customProviderTitle ?? defaults.customProviderTitle,
      adapterType: settings.adapterType || defaults.adapterType,
      apiBaseUrl: settings.apiBaseUrl || defaults.apiBaseUrl,
      username: settings.username ?? '',
      senderNumber: settings.senderNumber ?? '',
      authHeaderName: settings.authHeaderName || defaults.authHeaderName,
      sendPath: settings.sendPath || defaults.sendPath,
      creditPath: settings.creditPath || defaults.creditPath,
      deliveryPath: settings.deliveryPath || defaults.deliveryPath,
      supportsDeliveryCheck:
        typeof settings.supportsDeliveryCheck === 'boolean'
          ? settings.supportsDeliveryCheck
          : defaults.supportsDeliveryCheck,
      lastTestAt: settings.lastTestAt,
      lastTestSuccess: settings.lastTestSuccess,
      lastTestMessage: settings.lastTestMessage,
      lastTestCredit: settings.lastTestCredit,
    };
  }

  return defaults;
}

/**
 * همگام‌سازی تغییرات فیلدهای سرویس‌دهنده فعال در پروفایل اختصاصی خودش و تغییر امن سرویس‌دهنده بدون تداخل
 */
export function syncActiveProviderProfile(settings: SmsSettingsConfig): SmsSettingsConfig {
  const pid = settings.providerId && SMS_PROVIDERS[settings.providerId] ? settings.providerId : 'faraz_sms';
  const currentProfile = resolveProviderProfile(settings, pid);
  const updatedProfile: SmsProviderProfileConfig = {
    ...currentProfile,
    providerId: pid,
    customProviderTitle: settings.customProviderTitle ?? currentProfile.customProviderTitle,
    adapterType: settings.adapterType || currentProfile.adapterType,
    apiBaseUrl: settings.apiBaseUrl || currentProfile.apiBaseUrl,
    username: settings.username ?? '',
    senderNumber: settings.senderNumber ?? '',
    authHeaderName: settings.authHeaderName || currentProfile.authHeaderName,
    sendPath: settings.sendPath || currentProfile.sendPath,
    creditPath: settings.creditPath || currentProfile.creditPath,
    deliveryPath: settings.deliveryPath || currentProfile.deliveryPath,
    supportsDeliveryCheck:
      typeof settings.supportsDeliveryCheck === 'boolean'
        ? settings.supportsDeliveryCheck
        : currentProfile.supportsDeliveryCheck,
    lastTestAt: settings.lastTestAt,
    lastTestSuccess: settings.lastTestSuccess,
    lastTestMessage: settings.lastTestMessage,
    lastTestCredit: settings.lastTestCredit,
  };

  return {
    ...settings,
    providerId: pid,
    providerConfigs: {
      ...(settings.providerConfigs || {}),
      [pid]: updatedProfile,
    },
  };
}

/**
 * تغییر سرویس‌دهنده فعال با حفظ کامل تنظیمات قبلی در پروفایل خودش و بارگذاری پروفایل ایزوله سرویس‌دهنده جدید
 */
export function switchSmsProviderInSettings(
  settings: SmsSettingsConfig,
  nextProviderId: SmsProviderId
): SmsSettingsConfig {
  const syncedCurrent = syncActiveProviderProfile(settings);
  const nextProfile = resolveProviderProfile(syncedCurrent, nextProviderId);
  return {
    ...syncedCurrent,
    providerId: nextProviderId,
    customProviderTitle: nextProfile.customProviderTitle,
    adapterType: nextProfile.adapterType,
    apiBaseUrl: nextProfile.apiBaseUrl,
    username: nextProfile.username || '',
    senderNumber: nextProfile.senderNumber || '',
    authHeaderName: nextProfile.authHeaderName,
    sendPath: nextProfile.sendPath,
    creditPath: nextProfile.creditPath,
    deliveryPath: nextProfile.deliveryPath,
    supportsDeliveryCheck: nextProfile.supportsDeliveryCheck,
    lastTestAt: nextProfile.lastTestAt,
    lastTestSuccess: nextProfile.lastTestSuccess,
    lastTestMessage: nextProfile.lastTestMessage,
    lastTestCredit: nextProfile.lastTestCredit,
    providerConfigs: {
      ...(syncedCurrent.providerConfigs || {}),
      [nextProviderId]: nextProfile,
    },
  };
}

function toAsciiDigits(raw: string): string {
  return String(raw || '')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
}

/**
 * نرمال‌سازی و اعتبارسنجی شماره موبایل ایران به فرمت بین‌المللی +989XXXXXXXXX و فرمت داخلی 09XXXXXXXXX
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
      localDisplay: String(raw || '').trim(),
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
 * نرمال‌سازی شماره خط ارسال‌کننده پیامک متناسب با آداپتور سرویس‌دهنده
 */
export function normalizeSenderNumber(raw: string, adapterType: SmsAdapterType = 'ippanel_edge'): string {
  const cleaned = toAsciiDigits(raw).replace(/[\s\-()]/g, '').trim();
  if (!cleaned) return '';

  // ایده‌پردازان (SMS.ir) و ملی پیامک شماره خط بدون +98 (مثلاً 3000... یا 5000...) می‌پذیرند
  if (adapterType === 'sms_ir_v1' || adapterType === 'melipayamak_rest') {
    if (cleaned.startsWith('+98')) return cleaned.slice(3);
    if (cleaned.startsWith('0098')) return cleaned.slice(4);
    if (cleaned.startsWith('98') && cleaned.length > 10) return cleaned.slice(2);
    return cleaned;
  }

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
  if (secretToScrub && secretToScrub.length >= 5) {
    clean = clean.split(secretToScrub).join('[***]');
  }
  clean = clean.replace(
    /(Bearer\s+|AccessKey\s+|Authorization[:=]\s*|X-API-KEY[:=]\s*)[^\s"',;]+/gi,
    '$1[***]'
  );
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
    const isAllowed = ALL_ALLOWED_SMS_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
    if (!isAllowed) {
      return {
        valid: false,
        normalizedUrl: '',
        error: `دامنه «${host}» در فهرست درگاه‌های پیامکی مجاز نیست (مثال‌های معتبر: edge.ippanel.com، api.sms.ir، rest.payamak-panel.com).`,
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

/**
 * توصیف دقیق و تفکیک‌شده وضعیت ارسال (Send Status) و وضعیت تحویل (Delivery Status) پیامک
 */
export interface SmsStatusPresentation {
  sendStatus: SmsSendStatus;
  sendLabel: string;
  sendBadgeClass: string;
  deliveryStatus: SmsDeliveryStatus;
  deliveryLabel: string;
  deliveryBadgeClass: string;
  unifiedLabel: string;
  unifiedShortLabel: string;
  unifiedBadgeClass: string;
  isSendSuccess: boolean;
}

export function describeSmsLogStatuses(
  status: SmsDeliveryStatus,
  explicitSendStatus?: SmsSendStatus
): SmsStatusPresentation {
  switch (status) {
    case 'not_sent':
      return {
        sendStatus: 'not_sent',
        sendLabel: 'ارسال نشده',
        sendBadgeClass: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
        deliveryStatus: 'not_sent',
        deliveryLabel: 'ارسال نشده',
        deliveryBadgeClass: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
        unifiedLabel: 'پیامک: ارسال نشده',
        unifiedShortLabel: 'ارسال نشده',
        unifiedBadgeClass: 'bg-slate-500/15 text-slate-300 border-slate-500/30',
        isSendSuccess: false,
      };
    case 'sending':
      return {
        sendStatus: 'sending',
        sendLabel: 'در حال ارسال...',
        sendBadgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
        deliveryStatus: 'sending',
        deliveryLabel: 'در حال ارسال به درگاه',
        deliveryBadgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
        unifiedLabel: 'پیامک: در حال ارسال',
        unifiedShortLabel: 'در حال ارسال',
        unifiedBadgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
        isSendSuccess: false,
      };
    case 'delivered':
      return {
        sendStatus: 'sent',
        sendLabel: 'ارسال موفق به درگاه',
        sendBadgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        deliveryStatus: 'delivered',
        deliveryLabel: 'تحویل داده شده به گیرنده',
        deliveryBadgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        unifiedLabel: 'پیامک: تحویل داده شده به گیرنده',
        unifiedShortLabel: 'تحویل داده شده',
        unifiedBadgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        isSendSuccess: true,
      };
    case 'delivery_failed':
      return {
        sendStatus: explicitSendStatus || 'sent',
        sendLabel: 'ارسال موفق به درگاه',
        sendBadgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        deliveryStatus: 'delivery_failed',
        deliveryLabel: 'تحویل ناموفق به گوشی',
        deliveryBadgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
        unifiedLabel: 'پیامک: تحویل ناموفق به گوشی',
        unifiedShortLabel: 'تحویل ناموفق',
        unifiedBadgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
        isSendSuccess: true,
      };
    case 'failed':
      return {
        sendStatus: 'failed',
        sendLabel: 'ارسال ناموفق',
        sendBadgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
        deliveryStatus: 'failed',
        deliveryLabel: 'عدم ارسال به درگاه',
        deliveryBadgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
        unifiedLabel: 'پیامک: ارسال ناموفق',
        unifiedShortLabel: 'ارسال ناموفق',
        unifiedBadgeClass: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
        isSendSuccess: false,
      };
    case 'delivery_unknown':
      return {
        sendStatus: 'sent',
        sendLabel: 'ارسال موفق به درگاه',
        sendBadgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        deliveryStatus: 'delivery_unknown',
        deliveryLabel: 'ارسال موفق؛ وضعیت تحویل نامشخص',
        deliveryBadgeClass: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
        unifiedLabel: 'پیامک: ارسال موفق (وضعیت تحویل نامشخص)',
        unifiedShortLabel: 'ارسال موفق؛ تحویل نامشخص',
        unifiedBadgeClass: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
        isSendSuccess: true,
      };
    case 'accepted_by_provider':
    case 'sent_to_provider':
      return {
        sendStatus: 'sent',
        sendLabel: 'پذیرفته‌شده توسط سرویس پیامکی',
        sendBadgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        deliveryStatus: 'accepted_by_provider',
        deliveryLabel: 'پذیرفته‌شده توسط سرویس پیامکی',
        deliveryBadgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
        unifiedLabel: 'پیامک: ارسال موفق به سرویس پیامکی',
        unifiedShortLabel: 'ارسال موفق به سرویس پیامکی',
        unifiedBadgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        isSendSuccess: true,
      };
    case 'sent_to_operator':
    case 'pending_delivery':
    default:
      return {
        sendStatus: 'sent',
        sendLabel: 'ارسال موفق به اپراتور',
        sendBadgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        deliveryStatus: 'sent_to_operator',
        deliveryLabel: 'ارسال شده به اپراتور (قابل استعلام تحویل)',
        deliveryBadgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
        unifiedLabel: 'پیامک: ارسال موفق به سرویس پیامکی',
        unifiedShortLabel: 'ارسال موفق به اپراتور',
        unifiedBadgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
        isSendSuccess: true,
      };
  }
}

/**
 * نمایش استاندارد و شفاف وضعیت پیامک مرتبط با پرداخت حقوق:
 * - در صورت ارسال موفق: فقط عبارت «پیامک ارسال موفق» (بدون نمایش عبارت «وضعیت تحویل نامشخص»)
 * - در صورت بروز خطا و عدم ارسال: عبارت «پیامک ارسال ناموفق» با رنگ قرمز
 */
export function getPaymentSmsDisplayStatus(
  status: SmsDeliveryStatus,
  explicitSendStatus?: SmsSendStatus
): {
  label: string;
  isError: boolean;
  badgeClass: string;
} {
  if (status === 'failed' || status === 'delivery_failed' || explicitSendStatus === 'failed') {
    return {
      label: 'پیامک ارسال ناموفق',
      isError: true,
      badgeClass:
        'bg-rose-100 text-rose-700 border-rose-300 dark:bg-rose-950/70 dark:text-rose-300 dark:border-rose-800',
    };
  }
  if (status === 'sending') {
    return {
      label: 'پیامک در حال ارسال...',
      isError: false,
      badgeClass:
        'bg-sky-100 text-sky-800 border-sky-300 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
    };
  }
  if (status === 'not_sent') {
    return {
      label: 'پیامک ارسال نشده',
      isError: false,
      badgeClass:
        'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    };
  }
  return {
    label: 'پیامک ارسال موفق',
    isError: false,
    badgeClass:
      'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  };
}

export function canQuerySmsLogDelivery(
  log: Pick<SmsDispatchLog, 'providerId' | 'providerMessageId' | 'status'>,
  settings?: SmsSettingsConfig
): boolean {
  if (!log.providerMessageId || log.status === 'failed' || log.status === 'not_sent') {
    return false;
  }
  const providerDef = SMS_PROVIDERS[log.providerId] || SMS_PROVIDERS.faraz_sms;
  if (settings && settings.providerId === log.providerId && typeof settings.supportsDeliveryCheck === 'boolean') {
    return settings.supportsDeliveryCheck;
  }
  const profile = settings?.providerConfigs?.[log.providerId];
  if (profile && typeof profile.supportsDeliveryCheck === 'boolean') {
    return profile.supportsDeliveryCheck;
  }
  return providerDef.supportsDeliveryCheck;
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
      return 'نسخه وب با پراکسی سرور (نگهداری امن کلیدهای هر سرویس‌دهنده در سرور)';
    case 'standalone_browser':
      return 'نسخه مستقل آفلاین HTML (نگهداری کلید صرفاً در حافظه نشست جاری؛ در صورت محدودیت CORS مرورگر، از نسخه دسکتاپ یا سرور استفاده کنید)';
  }
}

// حافظه موقت صرفاً در RAM نشست جاری به تفکیک providerId برای حالت HTML مستقل (هرگز در localStorage، IndexedDB یا فایل پشتیبان ذخیره نمی‌شود)
const ephemeralBrowserApiKeysByProvider: Partial<Record<SmsProviderId, string>> = {};

interface ElectronSmsBridge {
  smsSaveSecret?: (
    apiKey: string,
    providerId?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  smsHasSecret?: (
    providerId?: string
  ) => Promise<{ hasCredential: boolean; source?: string }>;
  smsClearSecret?: (providerId?: string) => Promise<{ ok: boolean }>;
  smsHttpRequest?: (payload: {
    providerId?: string;
    url: string;
    method: 'GET' | 'POST';
    authMode?: SmsAuthMode;
    customHeaderName?: string;
    username?: string;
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
  providerId: SmsProviderId;
  hasCredential: boolean;
  source: 'env' | 'server_memory' | 'os_encrypted' | 'app_vault' | 'session_memory' | 'none';
  runtime: SmsRuntimeMode;
  envConfigured?: boolean;
}

export async function getSmsCredentialStatus(
  providerId: SmsProviderId = 'faraz_sms'
): Promise<SmsCredentialStatus> {
  const runtime = detectSmsRuntimeMode();
  try {
    if (runtime === 'electron') {
      const bridge = (window as unknown as { electronAPI?: ElectronSmsBridge }).electronAPI;
      const res = await bridge?.smsHasSecret?.(providerId);
      return {
        providerId,
        hasCredential: Boolean(res?.hasCredential),
        source: res?.hasCredential ? 'os_encrypted' : 'none',
        runtime,
      };
    }
    if (runtime === 'tauri') {
      const hasCred = await invokeTauriCommand<boolean>('has_sms_credential', {
        providerId,
      });
      return {
        providerId,
        hasCredential: Boolean(hasCred),
        source: hasCred ? 'app_vault' : 'none',
        runtime,
      };
    }
    if (runtime === 'web_server') {
      const res = await fetch(`/api/sms/status?providerId=${encodeURIComponent(providerId)}`, {
        method: 'GET',
      });
      if (res.ok) {
        const data = (await res.json()) as {
          hasCredential?: boolean;
          source?: SmsCredentialStatus['source'];
          envConfigured?: boolean;
        };
        return {
          providerId,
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
  const sessionKey = String(ephemeralBrowserApiKeysByProvider[providerId] || '').trim();
  return {
    providerId,
    hasCredential: sessionKey.length > 0,
    source: sessionKey.length > 0 ? 'session_memory' : 'none',
    runtime,
  };
}

export async function saveSmsCredentialSecurely(
  apiKey: string,
  providerId: SmsProviderId = 'faraz_sms'
): Promise<{ ok: boolean; error?: string; source?: SmsCredentialStatus['source'] }> {
  const cleaned = String(apiKey || '').trim();
  if (cleaned.length < 6) {
    return { ok: false, error: 'کلید دسترسی / رمز وب‌سرویس معتبر نیست و باید حداقل ۶ کاراکتر باشد.' };
  }
  const runtime = detectSmsRuntimeMode();
  try {
    if (runtime === 'electron') {
      const bridge = (window as unknown as { electronAPI?: ElectronSmsBridge }).electronAPI;
      const res = await bridge?.smsSaveSecret?.(cleaned, providerId);
      if (res?.ok) return { ok: true, source: 'os_encrypted' };
      return { ok: false, error: res?.error || 'خطا در ذخیره رمزنگاری‌شده کلید پیامک.' };
    }
    if (runtime === 'tauri') {
      await invokeTauriCommand<boolean>('save_sms_credential', {
        apiKey: cleaned,
        providerId,
      });
      return { ok: true, source: 'app_vault' };
    }
    if (runtime === 'web_server') {
      const res = await fetch('/api/sms/credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerId, apiKey: cleaned }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        source?: SmsCredentialStatus['source'];
      };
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

  ephemeralBrowserApiKeysByProvider[providerId] = cleaned;
  return { ok: true, source: 'session_memory' };
}

export async function clearSmsCredentialSecurely(
  providerId: SmsProviderId = 'faraz_sms'
): Promise<{ ok: boolean }> {
  const runtime = detectSmsRuntimeMode();
  delete ephemeralBrowserApiKeysByProvider[providerId];
  try {
    if (runtime === 'electron') {
      const bridge = (window as unknown as { electronAPI?: ElectronSmsBridge }).electronAPI;
      await bridge?.smsClearSecret?.(providerId);
      return { ok: true };
    }
    if (runtime === 'tauri') {
      await invokeTauriCommand<boolean>('clear_sms_credential', { providerId });
      return { ok: true };
    }
    if (runtime === 'web_server') {
      await fetch(`/api/sms/credentials?providerId=${encodeURIComponent(providerId)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerId }),
      });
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
  sendStatus: SmsSendStatus;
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

function resolveActiveAdapterType(settings: SmsSettingsConfig): SmsAdapterType {
  const providerDef = SMS_PROVIDERS[settings.providerId] || SMS_PROVIDERS.faraz_sms;
  if (
    (settings.providerId === 'custom_rest' || settings.providerId === 'other_provider') &&
    settings.adapterType
  ) {
    return settings.adapterType;
  }
  return providerDef.adapterType;
}

function resolveActiveAuthMode(settings: SmsSettingsConfig, adapter: SmsAdapterType): SmsAuthMode {
  if (adapter === 'sms_ir_v1') return 'x_api_key_header';
  if (adapter === 'melipayamak_rest') return 'body_password';
  if (
    (settings.providerId === 'custom_rest' || settings.providerId === 'other_provider') &&
    settings.authHeaderName &&
    settings.authHeaderName.trim().toLowerCase() !== 'authorization'
  ) {
    return settings.authHeaderName.trim().toUpperCase() === 'X-API-KEY'
      ? 'x_api_key_header'
      : 'custom_header';
  }
  return 'authorization_header';
}

async function performUnifiedSmsHttpRequest(params: {
  providerId: SmsProviderId;
  url: string;
  method: 'GET' | 'POST';
  authMode: SmsAuthMode;
  customHeaderName?: string;
  username?: string;
  body?: Record<string, unknown>;
}): Promise<{ ok: boolean; status: number; data?: unknown; error?: string }> {
  const runtime = detectSmsRuntimeMode();

  if (runtime === 'web_server') {
    const res = await fetch('/api/sms/proxy-request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    });
    const payload = (await res.json()) as {
      ok?: boolean;
      status?: number;
      data?: unknown;
      error?: string;
    };
    return {
      ok: Boolean(payload.ok),
      status: payload.status ?? res.status,
      data: payload.data,
      error: payload.error,
    };
  }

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
      providerId: params.providerId,
      authMode: params.authMode,
      customHeaderName: params.customHeaderName || null,
      username: params.username || null,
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

  // Standalone browser fallback (file://)
  const sessionSecret = String(
    ephemeralBrowserApiKeysByProvider[params.providerId] ||
      ephemeralBrowserApiKeysByProvider.faraz_sms ||
      ''
  ).trim();
  if (!sessionSecret) {
    return {
      ok: false,
      status: 401,
      error: 'کلید دسترسی (API Key) یا رمز وب‌سرویس در نشست جاری ثبت نشده است. ابتدا در تنظیمات پیامک آن را وارد نمایید.',
    };
  }

  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (params.authMode === 'x_api_key_header') {
      headers['X-API-KEY'] = sessionSecret;
    } else if (params.authMode === 'custom_header' && params.customHeaderName) {
      headers[params.customHeaderName] = sessionSecret;
    } else if (params.authMode !== 'body_password') {
      headers.Authorization = sessionSecret;
    }

    let bodyStr: string | undefined;
    if (params.method === 'POST') {
      headers['Content-Type'] = 'application/json';
      const bodyObj: Record<string, unknown> = params.body ? { ...params.body } : {};
      if (params.authMode === 'body_password') {
        if (params.username) bodyObj.username = params.username;
        bodyObj.password = sessionSecret;
      }
      bodyStr = JSON.stringify(bodyObj);
    }

    const response = await fetch(params.url, {
      method: params.method,
      headers,
      body: bodyStr,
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

// ============================================================================
// Adapter Parsers: 1) IPPanel Edge (Faraz SMS, IPPanel, ModirPayamak, TabanNegar)
//                  2) IdehPardazan (SMS.ir v1)
//                  3) MeliPayamak REST
//                  4) Generic REST JSON
// ============================================================================

function parseIppanelCreditResponse(
  data: unknown,
  providerShortName: string
): SmsTestConnectionResult {
  const obj = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const meta = (obj.meta && typeof obj.meta === 'object' ? obj.meta : {}) as Record<string, unknown>;
  const inner = (obj.data && typeof obj.data === 'object' ? obj.data : obj) as Record<string, unknown>;

  if (meta.status === false) {
    return {
      ok: false,
      message: String(meta.message || `احراز هویت یا اتصال به ${providerShortName} ناموفق بود.`),
    };
  }

  const rawCredit = inner.credit ?? inner.balance ?? inner.amount ?? obj.credit;
  if (rawCredit !== undefined && rawCredit !== null && !Number.isNaN(Number(rawCredit))) {
    const num = Math.round(Number(rawCredit));
    const creditText = `${toPersianDigits(num.toLocaleString('en-US'))} ریال`;
    return {
      ok: true,
      creditText,
      message: `اتصال به ${providerShortName} با موفقیت برقرار شد. اعتبار حساب: ${creditText}`,
    };
  }

  if (meta.status === true || Object.keys(inner).length > 0) {
    return {
      ok: true,
      message: `اتصال به ${providerShortName} با موفقیت برقرار شد و کلید دسترسی معتبر است.`,
    };
  }

  return {
    ok: false,
    message: 'پاسخ معتبری از سرویس پیامکی دریافت نشد. لطفاً کلید دسترسی و آدرس API را بررسی کنید.',
  };
}

function parseSmsIrCreditResponse(data: unknown): SmsTestConnectionResult {
  const obj = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const status = Number(obj.status);
  if (status === 1 || obj.data !== undefined) {
    const creditVal = Number(obj.data);
    const creditText = !Number.isNaN(creditVal)
      ? `${toPersianDigits(Math.round(creditVal).toLocaleString('en-US'))} پیامک / واحد`
      : undefined;
    return {
      ok: true,
      creditText,
      message: creditText
        ? `اتصال به ایده‌پردازان (SMS.ir) برقرار شد. اعتبار فعلی: ${creditText}`
        : 'اتصال به وب‌سرویس ایده‌پردازان (SMS.ir) با موفقیت برقرار شد.',
    };
  }
  return {
    ok: false,
    message: String(obj.message || 'کلید وب‌سرویس (X-API-KEY) ایده‌پردازان معتبر نیست.'),
  };
}

function parseMelipayamakCreditResponse(data: unknown): SmsTestConnectionResult {
  const obj = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const retStatus = Number(obj.RetStatus);
  const strRetStatus = String(obj.StrRetStatus || '');
  if (retStatus === 1 || strRetStatus.toLowerCase() === 'ok') {
    const val = Number(obj.Value);
    const creditText = !Number.isNaN(val)
      ? `${toPersianDigits(Math.round(val).toLocaleString('en-US'))} پیامک / ریال`
      : String(obj.Value || '');
    return {
      ok: true,
      creditText: creditText || undefined,
      message: creditText
        ? `اتصال به ملی پیامک برقرار شد. موجودی حساب: ${creditText}`
        : 'اتصال به وب‌سرویس ملی پیامک با موفقیت برقرار شد.',
    };
  }
  return {
    ok: false,
    message: sanitizeSmsErrorMessage(
      String(obj.StrRetStatus || 'نام کاربری یا رمز وب‌سرویس ملی پیامک معتبر نیست.')
    ),
  };
}

function parseIppanelSendResponse(data: unknown, providerShortName: string): SmsDispatchResult {
  const obj = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const meta = (obj.meta && typeof obj.meta === 'object' ? obj.meta : {}) as Record<string, unknown>;
  const inner = (obj.data && typeof obj.data === 'object' ? obj.data : obj) as Record<string, unknown>;

  if (meta.status === false) {
    return {
      ok: false,
      status: 'failed',
      sendStatus: 'failed',
      errorMessage: sanitizeSmsErrorMessage(
        String(meta.message || `درخواست ارسال پیامک توسط ${providerShortName} رد شد.`)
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
      status: 'sent_to_operator',
      sendStatus: 'sent',
      providerMessageId: messageId || undefined,
      providerResultMessage: String(
        meta.message ||
          `پیامک با موفقیت توسط ${providerShortName} پذیرفته و به صف اپراتور مخابرات ارسال شد.`
      ),
    };
  }

  return {
    ok: false,
    status: 'failed',
    sendStatus: 'failed',
    errorMessage: 'پاسخ نامعتبر از سرویس پیامک دریافت شد.',
  };
}

function parseSmsIrSendResponse(data: unknown): SmsDispatchResult {
  const obj = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const status = Number(obj.status);
  const inner = (obj.data && typeof obj.data === 'object' ? obj.data : {}) as Record<string, unknown>;

  if (status === 1) {
    const ids = Array.isArray(inner.messageIds) ? inner.messageIds : [];
    const messageId = ids.length > 0 ? String(ids[0]) : inner.packId ? String(inner.packId) : '';
    return {
      ok: true,
      status: 'sent_to_operator',
      sendStatus: 'sent',
      providerMessageId: messageId || undefined,
      providerResultMessage: String(
        obj.message || 'پیامک با موفقیت توسط ایده‌پردازان (SMS.ir) پذیرفته و به اپراتور ارسال شد.'
      ),
    };
  }

  return {
    ok: false,
    status: 'failed',
    sendStatus: 'failed',
    errorMessage: sanitizeSmsErrorMessage(
      String(obj.message || 'ارسال پیامک در درگاه ایده‌پردازان (SMS.ir) ناموفق بود.')
    ),
  };
}

function parseMelipayamakSendResponse(data: unknown): SmsDispatchResult {
  const obj = (data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
  const retStatus = Number(obj.RetStatus);
  const strRetStatus = String(obj.StrRetStatus || '');
  const rawVal = String(obj.Value ?? '').trim();

  // در ملی پیامک RetStatus === 1 و Value بزرگ‌تر از ۱۰۰ نشان‌دهنده RecId موفق است
  if (retStatus === 1 && rawVal && rawVal.length >= 3) {
    return {
      ok: true,
      status: 'sent_to_operator',
      sendStatus: 'sent',
      providerMessageId: rawVal,
      providerResultMessage: `پیامک با موفقیت در ملی پیامک ثبت و به صف اپراتور ارسال شد (شناسه: ${rawVal}).`,
    };
  }

  return {
    ok: false,
    status: 'failed',
    sendStatus: 'failed',
    errorMessage: sanitizeSmsErrorMessage(
      strRetStatus && strRetStatus.toLowerCase() !== 'ok'
        ? `خطای ملی پیامک: ${strRetStatus} (کد ${rawVal || retStatus})`
        : `ارسال پیامک توسط ملی پیامک رد شد (کد برگشتی: ${rawVal || retStatus || 'نامشخص'}).`
    ),
  };
}

/**
 * تست اتصال به سامانه پیامکی انتخاب‌شده (بررسی اعتبار کلید و موجودی حساب با آداپتور اختصاصی)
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

  const providerDef = SMS_PROVIDERS[settings.providerId] || SMS_PROVIDERS.faraz_sms;
  const adapter = resolveActiveAdapterType(settings);
  const authMode = resolveActiveAuthMode(settings, adapter);
  const providerTitle =
    settings.providerId === 'other_provider' && settings.customProviderTitle?.trim()
      ? settings.customProviderTitle.trim()
      : providerDef.shortName;

  if (adapter === 'melipayamak_rest' && !String(settings.username || '').trim()) {
    return {
      ok: false,
      message: 'برای اتصال به ملی پیامک، وارد کردن «نام کاربری پنل» الزامی است.',
    };
  }

  try {
    let creditUrl = `${urlCheck.normalizedUrl}/api/payment/credit/mine`;
    let method: 'GET' | 'POST' = 'GET';
    let body: Record<string, unknown> | undefined = undefined;

    if (adapter === 'sms_ir_v1') {
      const path = settings.creditPath?.trim() || '/credit';
      creditUrl = `${urlCheck.normalizedUrl}${path.startsWith('/') ? path : `/${path}`}`;
      method = 'GET';
    } else if (adapter === 'melipayamak_rest') {
      const path = settings.creditPath?.trim() || '/GetCredit';
      creditUrl = `${urlCheck.normalizedUrl}${path.startsWith('/') ? path : `/${path}`}`;
      method = 'POST';
      body = { username: String(settings.username || '').trim() };
    } else if (adapter === 'generic_rest_json' && settings.creditPath?.trim()) {
      const path = settings.creditPath.trim();
      creditUrl = `${urlCheck.normalizedUrl}${path.startsWith('/') ? path : `/${path}`}`;
    }

    const res = await performUnifiedSmsHttpRequest({
      providerId: settings.providerId,
      url: creditUrl,
      method,
      authMode,
      customHeaderName: settings.authHeaderName,
      username: settings.username,
      body,
    });

    if (!res.ok) {
      const errDetail =
        res.data && typeof res.data === 'object'
          ? String(
              (res.data as Record<string, any>)?.meta?.message ||
                (res.data as Record<string, any>)?.message ||
                (res.data as Record<string, any>)?.StrRetStatus ||
                ''
            )
          : '';
      return {
        ok: false,
        message: sanitizeSmsErrorMessage(
          errDetail || res.error || `اتصال به ${providerTitle} ناموفق بود (کد وضعیت ${res.status || 'شبکه'}).`
        ),
      };
    }

    if (adapter === 'sms_ir_v1') {
      return parseSmsIrCreditResponse(res.data);
    }
    if (adapter === 'melipayamak_rest') {
      return parseMelipayamakCreditResponse(res.data);
    }
    return parseIppanelCreditResponse(res.data, providerTitle);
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
 * ارسال واقعی پیامک از طریق آداپتور سرویس‌دهنده انتخاب‌شده
 */
export async function dispatchSmsViaGateway(
  settings: SmsSettingsConfig,
  payload: { mobile: string; message: string }
): Promise<SmsDispatchResult> {
  if (!settings.enabled) {
    return {
      ok: false,
      status: 'failed',
      sendStatus: 'failed',
      errorMessage: 'سرویس ارسال پیامک در تنظیمات غیرفعال است. ابتدا آن را فعال کنید.',
    };
  }

  const mobileInfo = normalizeIranianMobile(payload.mobile);
  if (!mobileInfo.valid) {
    return {
      ok: false,
      status: 'failed',
      sendStatus: 'failed',
      errorMessage: mobileInfo.error || 'شماره موبایل مقصد نامعتبر است.',
    };
  }

  const messageText = String(payload.message || '').trim();
  if (!messageText) {
    return {
      ok: false,
      status: 'failed',
      sendStatus: 'failed',
      errorMessage: 'متن پیامک خالی است.',
    };
  }

  const adapter = resolveActiveAdapterType(settings);
  const authMode = resolveActiveAuthMode(settings, adapter);
  const providerDef = SMS_PROVIDERS[settings.providerId] || SMS_PROVIDERS.faraz_sms;
  const providerTitle =
    settings.providerId === 'other_provider' && settings.customProviderTitle?.trim()
      ? settings.customProviderTitle.trim()
      : providerDef.shortName;

  const sender = normalizeSenderNumber(settings.senderNumber, adapter);
  if (!sender) {
    return {
      ok: false,
      status: 'failed',
      sendStatus: 'failed',
      errorMessage: 'شماره خط ارسال‌کننده پیامک در تنظیمات وارد نشده است.',
    };
  }

  if (adapter === 'melipayamak_rest' && !String(settings.username || '').trim()) {
    return {
      ok: false,
      status: 'failed',
      sendStatus: 'failed',
      errorMessage: 'نام کاربری پنل ملی پیامک در تنظیمات پیامک وارد نشده است.',
    };
  }

  const urlCheck = validateSmsApiBaseUrl(settings.apiBaseUrl);
  if (!urlCheck.valid) {
    return {
      ok: false,
      status: 'failed',
      sendStatus: 'failed',
      errorMessage: urlCheck.error || 'آدرس API نامعتبر است.',
    };
  }

  if (isBrowserOffline()) {
    return {
      ok: false,
      offline: true,
      status: 'failed',
      sendStatus: 'failed',
      errorMessage:
        'اتصال اینترنت برقرار نیست. پیامک در وضعیت ارسال‌نشده ثبت شد و پس از اتصال به اینترنت می‌توانید مجدداً ارسال کنید.',
    };
  }

  try {
    let sendUrl = `${urlCheck.normalizedUrl}/api/send`;
    let body: Record<string, unknown> = {
      sending_type: 'webservice',
      from_number: sender,
      message: messageText,
      params: {
        recipients: [mobileInfo.e164],
      },
    };

    if (adapter === 'sms_ir_v1') {
      const path = settings.sendPath?.trim() || '/send/bulk';
      sendUrl = `${urlCheck.normalizedUrl}${path.startsWith('/') ? path : `/${path}`}`;
      body = {
        lineNumber: Number.isNaN(Number(sender)) ? sender : Number(sender),
        messageText,
        mobiles: [mobileInfo.localDisplay],
      };
    } else if (adapter === 'melipayamak_rest') {
      const path = settings.sendPath?.trim() || '/SendSMS';
      sendUrl = `${urlCheck.normalizedUrl}${path.startsWith('/') ? path : `/${path}`}`;
      body = {
        username: String(settings.username || '').trim(),
        to: mobileInfo.localDisplay,
        from: sender,
        text: messageText,
        isFlash: false,
      };
    } else if (adapter === 'generic_rest_json' && settings.sendPath?.trim()) {
      const path = settings.sendPath.trim();
      sendUrl = `${urlCheck.normalizedUrl}${path.startsWith('/') ? path : `/${path}`}`;
    }

    const res = await performUnifiedSmsHttpRequest({
      providerId: settings.providerId,
      url: sendUrl,
      method: 'POST',
      authMode,
      customHeaderName: settings.authHeaderName,
      username: settings.username,
      body,
    });

    if (!res.ok) {
      const serverMsg =
        res.data && typeof res.data === 'object'
          ? String(
              (res.data as Record<string, any>)?.meta?.message ||
                (res.data as Record<string, any>)?.message ||
                (res.data as Record<string, any>)?.StrRetStatus ||
                ''
            )
          : '';
      return {
        ok: false,
        status: 'failed',
        sendStatus: 'failed',
        errorMessage: sanitizeSmsErrorMessage(
          serverMsg || res.error || `ارسال پیامک از طریق ${providerTitle} ناموفق بود (کد HTTP ${res.status || 'شبکه'}).`
        ),
      };
    }

    if (adapter === 'sms_ir_v1') {
      return parseSmsIrSendResponse(res.data);
    }
    if (adapter === 'melipayamak_rest') {
      return parseMelipayamakSendResponse(res.data);
    }
    return parseIppanelSendResponse(res.data, providerTitle);
  } catch (err) {
    return {
      ok: false,
      status: 'failed',
      sendStatus: 'failed',
      errorMessage: sanitizeSmsErrorMessage(
        err instanceof Error ? err.message : 'خطای ارتباطی هنگام ارسال پیامک.'
      ),
    };
  }
}

/**
 * استعلام فقط‌خواندنی (Read-Only) وضعیت تحویل پیامک از درگاه بدون ارسال مجدد پیامک
 */
export async function checkSmsDeliveryStatus(
  settings: SmsSettingsConfig,
  providerMessageId: string,
  logProviderId?: SmsProviderId
): Promise<SmsDeliveryCheckResult> {
  const effectiveProviderId = logProviderId || settings.providerId;
  const profile = resolveProviderProfile(settings, effectiveProviderId);
  const providerDef = SMS_PROVIDERS[effectiveProviderId] || SMS_PROVIDERS.faraz_sms;

  if (!providerDef.supportsDeliveryCheck || profile.supportsDeliveryCheck === false) {
    return {
      ok: true,
      status: 'delivery_unknown',
      deliveryStatusText: `سرویس‌دهنده «${providerDef.shortName}» از استعلام وب‌سرویس تحویل گوشی (DLR) پشتیبانی نمی‌کند؛ ارسال پیامک به درگاه موفق بوده است.`,
    };
  }

  if (!providerMessageId) {
    return {
      ok: true,
      status: 'delivery_unknown',
      deliveryStatusText: 'شناسه رهگیری پیامک از سرویس‌دهنده دریافت نشده است؛ ارسال اولیه موفق بوده است.',
    };
  }

  if (isBrowserOffline()) {
    return {
      ok: false,
      status: 'sent_to_operator',
      deliveryStatusText: 'دستگاه آفلاین است؛ بررسی وضعیت تحویل پس از اتصال به اینترنت ممکن است.',
    };
  }

  const urlCheck = validateSmsApiBaseUrl(profile.apiBaseUrl || settings.apiBaseUrl);
  if (!urlCheck.valid) {
    return {
      ok: false,
      status: 'sent_to_operator',
      deliveryStatusText: urlCheck.error || 'آدرس API نامعتبر است.',
    };
  }

  const adapter = profile.adapterType || providerDef.adapterType;
  const authMode = resolveActiveAuthMode(
    { ...settings, providerId: effectiveProviderId, adapterType: adapter, authHeaderName: profile.authHeaderName },
    adapter
  );

  try {
    if (adapter === 'sms_ir_v1') {
      const reportUrl = `${urlCheck.normalizedUrl}/send/${encodeURIComponent(providerMessageId)}`;
      const res = await performUnifiedSmsHttpRequest({
        providerId: effectiveProviderId,
        url: reportUrl,
        method: 'GET',
        authMode,
      });
      if (!res.ok) {
        return {
          ok: true,
          status: 'delivery_unknown',
          deliveryStatusText:
            'ارسال به درگاه ایده‌پردازان موفق بوده است؛ گزارش تحویل نهایی گوشی برای این شناسه از وب‌سرویس دریافت نشد.',
        };
      }
      const obj = (res.data && typeof res.data === 'object' ? res.data : {}) as Record<string, any>;
      const dlState = Number(obj?.data?.deliveryState ?? obj?.deliveryState);
      if (dlState === 1) {
        return {
          ok: true,
          status: 'delivered',
          deliveryStatusText: 'تحویل به گوشی گیرنده توسط اپراتور تأیید شد (کد ۱ ایده‌پردازان).',
        };
      }
      if (dlState === 2 || dlState === 6 || dlState === 7) {
        return {
          ok: true,
          status: 'delivery_failed',
          deliveryStatusText: 'عدم تحویل به گوشی گیرنده (نرسیده به گوشی / لیست سیاه مخابرات).',
        };
      }
      return {
        ok: true,
        status: 'sent_to_operator',
        deliveryStatusText: 'پیامک به مخابرات تحویل شده و در صف ارسال به گوشی گیرنده است.',
      };
    }

    if (adapter === 'melipayamak_rest') {
      const reportUrl = `${urlCheck.normalizedUrl}/GetDeliveries2`;
      const res = await performUnifiedSmsHttpRequest({
        providerId: effectiveProviderId,
        url: reportUrl,
        method: 'POST',
        authMode: 'body_password',
        username: profile.username || settings.username,
        body: {
          username: String(profile.username || settings.username || '').trim(),
          recId: Number(providerMessageId) || providerMessageId,
        },
      });
      if (!res.ok) {
        return {
          ok: true,
          status: 'delivery_unknown',
          deliveryStatusText:
            'ارسال به ملی پیامک موفق بوده است؛ گزارش تحویل نهایی گوشی در حال حاضر از وب‌سرویس برنگشت.',
        };
      }
      const obj = (res.data && typeof res.data === 'object' ? res.data : {}) as Record<string, any>;
      const dlCode = Number(obj.Value);
      if (dlCode === 1) {
        return {
          ok: true,
          status: 'delivered',
          deliveryStatusText: 'تحویل به گوشی گیرنده توسط ملی پیامک تأیید شد (کد ۱: رسیده به گوشی).',
        };
      }
      if ([2, 3, 5, 16, 35].includes(dlCode)) {
        return {
          ok: true,
          status: 'delivery_failed',
          deliveryStatusText: `تحویل به گوشی انجام نشد (کد وضعیت مخابرات: ${toPersianDigits(dlCode)}).`,
        };
      }
      if (dlCode === 0 || dlCode === 8) {
        return {
          ok: true,
          status: 'sent_to_operator',
          deliveryStatusText: 'پیامک به مخابرات رسیده و در انتظار پاسخ نهایی تحویل گوشی است.',
        };
      }
      return {
        ok: true,
        status: 'delivery_unknown',
        deliveryStatusText: 'ارسال به ملی پیامک موفق بوده است؛ وضعیت تحویل نهایی نامشخص گزارش شد.',
      };
    }

    // IPPanel Edge / Faraz SMS / ModirPayamak / TabanNegar
    const reportUrl = `${urlCheck.normalizedUrl}/api/report/recipients?bulk_id=${encodeURIComponent(
      providerMessageId
    )}&page=1&per_page=10`;
    const res = await performUnifiedSmsHttpRequest({
      providerId: effectiveProviderId,
      url: reportUrl,
      method: 'GET',
      authMode,
    });

    if (!res.ok) {
      return {
        ok: true,
        status: 'delivery_unknown',
        deliveryStatusText:
          'ارسال پیامک به درگاه موفق بوده است؛ وب‌سرویس این درگاه برای این شناسه، وضعیت تحویل نهایی گوشی (DLR) را ارائه نکرد (وضعیت تحویل نامشخص).',
      };
    }

    const rawStr = JSON.stringify(res.data || {}).toLowerCase();
    if (
      rawStr.includes('"delivered"') ||
      rawStr.includes('تحویل به گوشی') ||
      rawStr.includes('"status":2') ||
      rawStr.includes('"delivery_state":"delivered"')
    ) {
      return {
        ok: true,
        status: 'delivered',
        deliveryStatusText: 'تحویل به گوشی گیرنده توسط اپراتور تأیید شد.',
      };
    }
    if (
      rawStr.includes('"undelivered"') ||
      rawStr.includes('"failed"') ||
      rawStr.includes('black') ||
      rawStr.includes('"status":3') ||
      rawStr.includes('"status":4')
    ) {
      return {
        ok: true,
        status: 'delivery_failed',
        deliveryStatusText: 'عدم تحویل به گوشی گیرنده (احتمال مسدودی پیامک تبلیغاتی یا خطای اپراتور).',
      };
    }
    return {
      ok: true,
      status: 'delivery_unknown',
      deliveryStatusText:
        'ارسال پیامک به اپراتور موفق بوده است؛ درگاه پیامکی وضعیت تحویل نهایی به گوشی را نامشخص گزارش کرد.',
    };
  } catch (err) {
    return {
      ok: false,
      status: 'sent_to_operator',
      deliveryStatusText: 'خطای ارتباطی هنگام استعلام وضعیت تحویل.',
      errorMessage: sanitizeSmsErrorMessage(err instanceof Error ? err.message : ''),
    };
  }
}
