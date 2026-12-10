import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  MessageSquare,
  ShieldCheck,
  KeyRound,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Send,
  RotateCcw,
  Save,
  Sparkles,
  History,
  Search,
  Trash2,
  Eye,
  EyeOff,
  Loader2,
  WifiOff,
  Clock,
  Phone,
  FileText,
  X,
  Server,
} from 'lucide-react';
import {
  CalculatedPayrollResult,
  SmsAdapterType,
  SmsDeliveryStatus,
  SmsDispatchLog,
  SmsProviderId,
  SmsSettingsConfig,
} from '../types/payroll';
import {
  calculateSmsSegments,
  canQuerySmsLogDelivery,
  clearSmsCredentialSecurely,
  DEFAULT_SMS_TEMPLATE_TEXT,
  describeSmsLogStatuses,
  getDefaultSmsSettings,
  getSmsCredentialStatus,
  getSmsRuntimeLabel,
  normalizeIranianMobile,
  renderPayrollSmsTemplate,
  saveSmsCredentialSecurely,
  SMS_PROVIDER_LIST,
  SMS_PROVIDERS,
  SMS_TEMPLATE_VARIABLES,
  SmsCredentialStatus,
  switchSmsProviderInSettings,
  syncActiveProviderProfile,
  testSmsGatewayConnection,
  validateSmsApiBaseUrl,
} from '../utils/smsService';
import { getTodayJalaliDateString } from '../utils/jalaliCalendar';
import { getMonthName, toPersianDigits } from '../utils/numberToPersianWords';

interface SmsSettingsViewProps {
  smsSettings: SmsSettingsConfig;
  smsHistory: SmsDispatchLog[];
  samplePayrolls: CalculatedPayrollResult[];
  onUpdateSmsSettings: (next: SmsSettingsConfig) => void;
  onSendTestSms: (params: {
    mobile: string;
    message: string;
    employeeName: string;
  }) => Promise<{ ok: boolean; message: string }>;
  onResendSmsLog: (log: SmsDispatchLog) => Promise<{ ok: boolean; message: string }>;
  onCheckDeliveryStatus: (log: SmsDispatchLog) => Promise<{ ok: boolean; message: string }>;
}

const formatIsoToPersianDateTime = (iso: string): string => {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return toPersianDigits(iso);
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return toPersianDigits(iso);
  }
};

export const getSmsStatusMeta = (
  status: SmsDeliveryStatus
): { label: string; badgeClass: string } => {
  switch (status) {
    case 'delivered':
      return {
        label: 'تحویل داده شده به گیرنده',
        badgeClass:
          'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
      };
    case 'delivery_unknown':
      return {
        label: 'ارسال موفق؛ وضعیت تحویل نامشخص',
        badgeClass:
          'bg-teal-100 text-teal-800 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800',
      };
    case 'delivery_failed':
      return {
        label: 'تحویل ناموفق به گوشی',
        badgeClass:
          'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
      };
    case 'accepted_by_provider':
    case 'sent_to_provider':
    case 'sent_to_operator':
    case 'pending_delivery':
      return {
        label: 'ارسال موفق به سرویس پیامکی',
        badgeClass:
          'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
      };
    case 'sending':
      return {
        label: 'در حال ارسال',
        badgeClass:
          'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
      };
    case 'not_sent':
      return {
        label: 'ارسال نشده',
        badgeClass:
          'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
      };
    case 'failed':
    default:
      return {
        label: 'ارسال ناموفق',
        badgeClass:
          'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
      };
  }
};

const getCredentialSourceLabel = (source: SmsCredentialStatus['source']): string => {
  switch (source) {
    case 'env':
      return 'تنظیم‌شده در متغیر محیطی سرور (SMS_API_KEY)';
    case 'server_memory':
      return 'ثبت‌شده در حافظه امن سمت سرور (ایزوله برای این سرویس‌دهنده)';
    case 'os_encrypted':
      return 'ذخیره‌شده با رمزنگاری سیستم‌عامل (Electron SafeStorage)';
    case 'app_vault':
      return 'ذخیره‌شده در مخزن ایزوله برنامه دسکتاپ';
    case 'session_memory':
      return 'ثبت‌شده به‌صورت موقت در نشست جاری (RAM)';
    case 'none':
    default:
      return 'کلید دسترسی / رمز این سرویس‌دهنده ثبت نشده است';
  }
};

export const SmsSettingsView: React.FC<SmsSettingsViewProps> = ({
  smsSettings,
  smsHistory,
  samplePayrolls,
  onUpdateSmsSettings,
  onSendTestSms,
  onResendSmsLog,
  onCheckDeliveryStatus,
}) => {
  const [innerTab, setInnerTab] = useState<'connection' | 'template' | 'test' | 'history'>(
    'connection'
  );
  const [draft, setDraft] = useState<SmsSettingsConfig>(() =>
    syncActiveProviderProfile({
      ...getDefaultSmsSettings(),
      ...smsSettings,
    })
  );
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [credStatus, setCredStatus] = useState<SmsCredentialStatus>({
    providerId: smsSettings.providerId || 'faraz_sms',
    hasCredential: false,
    source: 'none',
    runtime: 'web_server',
  });
  const [savingKey, setSavingKey] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [notice, setNotice] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(
    null
  );

  // پیش‌نمایش و پیامک آزمایشی
  const [previewPayrollKey, setPreviewPayrollKey] = useState<string>('');
  const [testMobile, setTestMobile] = useState<string>('');
  const [customTestMessage, setCustomTestMessage] = useState<string>('');
  const [useCustomTestText, setUseCustomTestText] = useState<boolean>(false);
  const [sendingTest, setSendingTest] = useState<boolean>(false);

  // تاریخچه پیامک‌ها
  const [historySearch, setHistorySearch] = useState<string>('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState<
    'all' | 'sent_success' | 'delivered' | 'delivery_unknown' | 'failed'
  >('all');
  const [busyLogId, setBusyLogId] = useState<string | null>(null);
  const [confirmResendLog, setConfirmResendLog] = useState<SmsDispatchLog | null>(null);
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  const templateTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setDraft(
      syncActiveProviderProfile({
        ...getDefaultSmsSettings(),
        ...smsSettings,
      })
    );
  }, [smsSettings]);

  const activeProviderDef = SMS_PROVIDERS[draft.providerId] || SMS_PROVIDERS.faraz_sms;

  const refreshCredentialStatus = async (providerId: SmsProviderId = draft.providerId) => {
    const status = await getSmsCredentialStatus(providerId);
    setCredStatus(status);
  };

  useEffect(() => {
    refreshCredentialStatus(draft.providerId).catch(() => {});
  }, [draft.providerId]);

  useEffect(() => {
    if (samplePayrolls.length > 0 && !previewPayrollKey) {
      const first = samplePayrolls[0];
      setPreviewPayrollKey(`${first.employee.id}-${first.attendance.year}-${first.attendance.month}`);
    }
  }, [samplePayrolls, previewPayrollKey]);

  const showNotice = (text: string, type: 'success' | 'error' | 'info' = 'success') => {
    setNotice({ type, text });
  };

  const selectedPreviewPayroll = useMemo<CalculatedPayrollResult | null>(() => {
    if (samplePayrolls.length === 0) return null;
    const found = samplePayrolls.find(
      (p) => `${p.employee.id}-${p.attendance.year}-${p.attendance.month}` === previewPayrollKey
    );
    return found || samplePayrolls[0];
  }, [samplePayrolls, previewPayrollKey]);

  const todayJalali = useMemo(() => getTodayJalaliDateString(), []);

  const renderedPreviewText = useMemo(() => {
    if (selectedPreviewPayroll) {
      return renderPayrollSmsTemplate(
        draft.templateText || DEFAULT_SMS_TEMPLATE_TEXT,
        selectedPreviewPayroll,
        todayJalali
      );
    }
    return (draft.templateText || DEFAULT_SMS_TEMPLATE_TEXT)
      .split('{نام}')
      .join('مهدی')
      .split('{نام خانوادگی}')
      .join('رضایی')
      .split('{نام کامل پرسنل}')
      .join('مهدی رضایی')
      .split('{ماه}')
      .join('آبان')
      .split('{سال}')
      .join('۱۴۰۵')
      .split('{حقوق پایه}')
      .join('۱۴,۵۰۰,۰۰۰')
      .split('{مجموع مزایا}')
      .join('۲۱,۴۵۰,۰۰۰')
      .split('{مجموع کسورات}')
      .join('۲,۱۵۰,۰۰۰')
      .split('{خالص پرداختی}')
      .join('۱۹,۳۰۰,۰۰۰')
      .split('{تاریخ صدور فیش}')
      .join('۱۴۰۵/۰۸/۳۰')
      .split('{تاریخ پرداخت}')
      .join(toPersianDigits(todayJalali));
  }, [draft.templateText, selectedPreviewPayroll, todayJalali]);

  const previewSegments = useMemo(
    () => calculateSmsSegments(renderedPreviewText),
    [renderedPreviewText]
  );

  const effectiveTestMessage = useCustomTestText ? customTestMessage : renderedPreviewText;
  const testMessageSegments = useMemo(
    () => calculateSmsSegments(effectiveTestMessage),
    [effectiveTestMessage]
  );

  const handleProviderChange = (nextProvider: SmsProviderId) => {
    setApiKeyInput('');
    setShowApiKey(false);
    setDraft((prev) => switchSmsProviderInSettings(prev, nextProvider));
  };

  const handleSaveSettings = () => {
    const urlCheck = validateSmsApiBaseUrl(draft.apiBaseUrl);
    if (!urlCheck.valid) {
      showNotice(urlCheck.error || 'آدرس API معتبر نیست.', 'error');
      return;
    }
    if (activeProviderDef.requiresUsername && !String(draft.username || '').trim()) {
      showNotice(
        `برای سرویس‌دهنده «${activeProviderDef.shortName}»، وارد کردن نام کاربری پنل الزامی است.`,
        'error'
      );
      return;
    }
    const cleaned = syncActiveProviderProfile({
      ...draft,
      apiBaseUrl: urlCheck.normalizedUrl,
      username: (draft.username || '').trim(),
      senderNumber: (draft.senderNumber || '').trim(),
      templateText: draft.templateText.trim() || DEFAULT_SMS_TEMPLATE_TEXT,
    });
    setDraft(cleaned);
    onUpdateSmsSettings(cleaned);
    showNotice(`تنظیمات سرویس‌دهنده «${activeProviderDef.shortName}» با موفقیت ذخیره شد.`);
  };

  const handleSaveApiKey = async () => {
    const trimmed = apiKeyInput.trim();
    if (!trimmed) {
      showNotice(`لطفاً ${activeProviderDef.secretLabel} را وارد کنید.`, 'error');
      return;
    }
    setSavingKey(true);
    try {
      const res = await saveSmsCredentialSecurely(trimmed, draft.providerId);
      if (res.ok) {
        setApiKeyInput('');
        setShowApiKey(false);
        await refreshCredentialStatus(draft.providerId);
        showNotice(
          `${activeProviderDef.secretLabel} برای «${activeProviderDef.shortName}» با امنیت کامل ذخیره شد (در فایل پشتیبان و کد برنامه ذخیره نمی‌شود).`
        );
      } else {
        showNotice(res.error || 'ذخیره‌سازی کلید دسترسی ناموفق بود.', 'error');
      }
    } finally {
      setSavingKey(false);
    }
  };

  const handleClearApiKey = async () => {
    setSavingKey(true);
    try {
      await clearSmsCredentialSecurely(draft.providerId);
      await refreshCredentialStatus(draft.providerId);
      showNotice(`کلید دسترسی ذخیره‌شده برای «${activeProviderDef.shortName}» پاک شد.`, 'info');
    } finally {
      setSavingKey(false);
    }
  };

  const handleTestConnection = async () => {
    const urlCheck = validateSmsApiBaseUrl(draft.apiBaseUrl);
    if (!urlCheck.valid) {
      showNotice(urlCheck.error || 'آدرس API معتبر نیست.', 'error');
      return;
    }
    if (activeProviderDef.requiresUsername && !String(draft.username || '').trim()) {
      showNotice(
        `برای تست اتصال به «${activeProviderDef.shortName}»، ابتدا نام کاربری پنل را وارد کنید.`,
        'error'
      );
      return;
    }

    const nextDraft = syncActiveProviderProfile({
      ...draft,
      apiBaseUrl: urlCheck.normalizedUrl,
      senderNumber: draft.senderNumber.trim(),
      username: (draft.username || '').trim(),
    });
    setDraft(nextDraft);
    onUpdateSmsSettings(nextDraft);

    setTestingConnection(true);
    setNotice(null);
    try {
      const result = await testSmsGatewayConnection(nextDraft);
      const updated = syncActiveProviderProfile({
        ...nextDraft,
        lastTestAt: new Date().toISOString(),
        lastTestSuccess: result.ok,
        lastTestMessage: result.message,
        lastTestCredit: result.creditText,
      });
      setDraft(updated);
      onUpdateSmsSettings(updated);
      showNotice(result.message, result.ok ? 'success' : 'error');
    } finally {
      setTestingConnection(false);
    }
  };

  const handleInsertVariableAtCursor = (token: string) => {
    const el = templateTextareaRef.current;
    const currentText = draft.templateText || '';
    if (!el) {
      setDraft((prev) => ({
        ...prev,
        templateText: `${currentText}${currentText.endsWith(' ') || !currentText ? '' : ' '}${token}`,
      }));
      return;
    }
    const start = el.selectionStart ?? currentText.length;
    const end = el.selectionEnd ?? currentText.length;
    const updatedText = `${currentText.slice(0, start)}${token}${currentText.slice(end)}`;
    setDraft((prev) => ({ ...prev, templateText: updatedText }));
    requestAnimationFrame(() => {
      el.focus();
      const caret = start + token.length;
      el.setSelectionRange(caret, caret);
    });
  };

  const handleSendTestClick = async () => {
    const mobileCheck = normalizeIranianMobile(testMobile);
    if (!mobileCheck.valid) {
      showNotice(mobileCheck.error || 'شماره موبایل آزمایشی معتبر نیست.', 'error');
      return;
    }
    if (!effectiveTestMessage.trim()) {
      showNotice('متن پیامک آزمایشی نباید خالی باشد.', 'error');
      return;
    }
    const urlCheck = validateSmsApiBaseUrl(draft.apiBaseUrl);
    if (urlCheck.valid) {
      onUpdateSmsSettings(
        syncActiveProviderProfile({
          ...draft,
          apiBaseUrl: urlCheck.normalizedUrl,
          senderNumber: draft.senderNumber.trim(),
          templateText: draft.templateText.trim() || DEFAULT_SMS_TEMPLATE_TEXT,
        })
      );
    }

    setSendingTest(true);
    setNotice(null);
    try {
      const res = await onSendTestSms({
        mobile: mobileCheck.localDisplay,
        message: effectiveTestMessage.trim(),
        employeeName: selectedPreviewPayroll
          ? `${selectedPreviewPayroll.employee.fullName} (ارسال آزمایشی)`
          : 'گیرنده آزمایشی',
      });
      showNotice(res.message, res.ok ? 'success' : 'error');
    } finally {
      setSendingTest(false);
    }
  };

  const handleCheckDeliveryClick = async (log: SmsDispatchLog) => {
    setBusyLogId(log.id);
    try {
      const res = await onCheckDeliveryStatus(log);
      showNotice(res.message, res.ok ? 'success' : 'info');
    } finally {
      setBusyLogId(null);
    }
  };

  const handleExecuteResend = async (log: SmsDispatchLog) => {
    setConfirmResendLog(null);
    setBusyLogId(log.id);
    try {
      const res = await onResendSmsLog(log);
      showNotice(res.message, res.ok ? 'success' : 'error');
    } finally {
      setBusyLogId(null);
    }
  };

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return smsHistory.filter((item) => {
      const desc = describeSmsLogStatuses(item.status, item.sendStatus);
      if (historyStatusFilter === 'delivered' && item.status !== 'delivered') return false;
      if (historyStatusFilter === 'delivery_unknown' && item.status !== 'delivery_unknown') {
        return false;
      }
      if (
        historyStatusFilter === 'failed' &&
        item.status !== 'failed' &&
        item.status !== 'delivery_failed'
      ) {
        return false;
      }
      if (historyStatusFilter === 'sent_success' && !desc.isSendSuccess) return false;

      if (!q) return true;
      return (
        item.employeeName.toLowerCase().includes(q) ||
        item.mobile.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q) ||
        (item.providerMessageId || '').toLowerCase().includes(q)
      );
    });
  }, [smsHistory, historySearch, historyStatusFilter]);

  const historyStats = useMemo(() => {
    let delivered = 0;
    let sentToOperatorOrUnknown = 0;
    let failed = 0;
    for (const h of smsHistory) {
      if (h.status === 'delivered') delivered += 1;
      else if (h.status === 'failed' || h.status === 'delivery_failed') failed += 1;
      else sentToOperatorOrUnknown += 1;
    }
    return { total: smsHistory.length, delivered, sentToOperatorOrUnknown, failed };
  }, [smsHistory]);

  const isOfflineNow = typeof navigator !== 'undefined' && navigator.onLine === false;
  const isCustomConfigurableProvider =
    draft.providerId === 'custom_rest' || draft.providerId === 'other_provider';

  return (
    <div className="space-y-4">
      {/* کارت وضعیت کلی و تب‌های داخلی مدیریت پیامک */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#163B6D]/10 dark:bg-sky-500/15 text-[#163B6D] dark:text-sky-300 flex items-center justify-center shrink-0">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                تنظیمات سامانه پیامک (SMS) و اطلاع‌رسانی پرداخت حقوق
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                معماری چندسرویس‌دهنده (فراز اس‌ام‌اس، ایده‌پردازان SMS.ir، ملی پیامک، IPPanel، مدیر پیامک، تابان نگار و درگاه‌های سازگار با REST) با جداسازی کامل تنظیمات و کلیدهای هر سرویس‌دهنده.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isOfflineNow && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-[11px] font-bold">
                <WifiOff className="w-3.5 h-3.5" />
                <span>آفلاین (ثبت پرداخت بدون اختلال فعال است)</span>
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                draft.enabled
                  ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                  : 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
              }`}
            >
              {draft.enabled
                ? `سرویس پیامک فعال (${activeProviderDef.shortName})`
                : 'سرویس پیامک غیرفعال'}
            </span>
          </div>
        </div>

        {/* ۴ زیرتب منظم */}
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-1.5 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
          <button
            type="button"
            onClick={() => setInnerTab('connection')}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              innerTab === 'connection'
                ? 'bg-[#163B6D] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/70'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>اتصال و سرویس‌دهندگان</span>
          </button>

          <button
            type="button"
            onClick={() => setInnerTab('template')}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              innerTab === 'template'
                ? 'bg-[#163B6D] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/70'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>متن پیامک و پیش‌نمایش</span>
          </button>

          <button
            type="button"
            onClick={() => setInnerTab('test')}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              innerTab === 'test'
                ? 'bg-[#163B6D] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/70'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>ارسال پیامک آزمایشی</span>
          </button>

          <button
            type="button"
            onClick={() => setInnerTab('history')}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              innerTab === 'history'
                ? 'bg-[#163B6D] text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700/70'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>تاریخچه پیامک‌ها ({toPersianDigits(smsHistory.length)})</span>
          </button>
        </div>

        {notice && (
          <div
            className={`p-3 rounded-xl border text-xs font-bold flex items-start justify-between gap-2 ${
              notice.type === 'error'
                ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                : notice.type === 'info'
                ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-200 dark:border-sky-800 text-sky-900 dark:text-sky-200'
                : 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
            }`}
          >
            <div className="flex items-start gap-2 leading-relaxed">
              {notice.type === 'error' ? (
                <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : notice.type === 'info' ? (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{notice.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="بستن پیام"
              className="p-0.5 rounded-md hover:bg-black/5 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* زیرتب ۱: تنظیمات اتصال و کلید امن API */}
      {innerTab === 'connection' && (
        <div className="space-y-4">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
            {/* فعال‌سازی و رفتار پس از ثبت پرداخت */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                    فعال‌سازی سرویس ارسال پیامک
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    در حالت غیرفعال، هیچ پیامکی ارسال نمی‌شود و ثبت پرداخت حقوق بدون اختلال انجام می‌گیرد.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.enabled}
                  onClick={() => setDraft((prev) => ({ ...prev, enabled: !prev.enabled }))}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                    draft.enabled
                      ? 'bg-emerald-500 border-emerald-400'
                      : 'bg-slate-400 dark:bg-slate-600 border-slate-300 dark:border-slate-500'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                      draft.enabled ? '-translate-x-5.5' : '-translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                    پیشنهاد خودکار ارسال پیامک هنگام ثبت پرداخت
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    گزینه «ارسال پیامک اطلاع‌رسانی پرداخت» در پنجره ثبت واریز به‌صورت پیش‌فرض تیک بخورد.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={draft.autoPromptAfterPayment}
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      autoPromptAfterPayment: !prev.autoPromptAfterPayment,
                    }))
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                    draft.autoPromptAfterPayment
                      ? 'bg-[#163B6D] border-[#163B6D]'
                      : 'bg-slate-400 dark:bg-slate-600 border-slate-300 dark:border-slate-500'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                      draft.autoPromptAfterPayment ? '-translate-x-5.5' : '-translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            </div>

            {/* کارت معماری آداپتور سرویس‌دهنده انتخاب‌شده */}
            <div className="p-3.5 rounded-xl bg-blue-50/70 dark:bg-sky-950/25 border border-blue-200/80 dark:border-sky-800/70 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-start gap-2.5">
                <Server className="w-4 h-4 text-[#163B6D] dark:text-sky-400 shrink-0 mt-0.5" />
                <div>
                  <div className="font-extrabold text-[#12335D] dark:text-sky-200">
                    معماری آداپتور فعال: {activeProviderDef.name}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                    {activeProviderDef.architectureNote}
                  </p>
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-lg text-[10.5px] font-extrabold border ${
                  activeProviderDef.implementationStatus === 'implemented_adapter'
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                    : 'bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800'
                }`}
              >
                {activeProviderDef.implementationStatus === 'implemented_adapter'
                  ? 'آداپتور اختصاصی پیاده‌سازی‌شده'
                  : 'آداپتور عمومی قابل تنظیم'}
              </span>
            </div>

            {/* مشخصات سرویس‌دهنده (پروفایل ایزوله برای هر سرویس‌دهنده) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  سرویس‌دهنده پیامک (۸ درگاه استاندارد و قابل توسعه)
                </label>
                <select
                  value={draft.providerId}
                  onChange={(e) => handleProviderChange(e.target.value as SmsProviderId)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                >
                  {SMS_PROVIDER_LIST.map((prov) => (
                    <option key={prov.id} value={prov.id}>
                      {prov.name}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {activeProviderDef.docsHint}
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  آدرس پایه API سرویس پیامکی (HTTPS)
                </label>
                <input
                  type="url"
                  dir="ltr"
                  value={draft.apiBaseUrl}
                  onChange={(e) =>
                    setDraft((prev) =>
                      syncActiveProviderProfile({ ...prev, apiBaseUrl: e.target.value })
                    )
                  }
                  placeholder={activeProviderDef.defaultBaseUrl}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono font-bold text-left"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 flex items-center justify-between">
                  <span>
                    پیش‌فرض این درگاه:{' '}
                    <span dir="ltr" className="font-mono">
                      {activeProviderDef.defaultBaseUrl}
                    </span>
                  </span>
                  {draft.apiBaseUrl !== activeProviderDef.defaultBaseUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) =>
                          syncActiveProviderProfile({
                            ...prev,
                            apiBaseUrl: activeProviderDef.defaultBaseUrl,
                          })
                        )
                      }
                      className="text-[#163B6D] dark:text-sky-400 font-bold hover:underline cursor-pointer"
                    >
                      بازنشانی آدرس پیش‌فرض
                    </button>
                  )}
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  شماره خط ارسال‌کننده (Originator / Sender Number)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={draft.senderNumber}
                  onChange={(e) =>
                    setDraft((prev) =>
                      syncActiveProviderProfile({ ...prev, senderNumber: e.target.value })
                    )
                  }
                  placeholder={activeProviderDef.senderPlaceholder}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono font-bold text-left"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  شماره خط اختصاصی یا خدماتی تعریف‌شده در پنل «{activeProviderDef.shortName}».
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                  {activeProviderDef.usernameLabel || 'نام کاربری پنل'}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={draft.username || ''}
                  onChange={(e) =>
                    setDraft((prev) =>
                      syncActiveProviderProfile({ ...prev, username: e.target.value })
                    )
                  }
                  placeholder={
                    activeProviderDef.requiresUsername
                      ? 'نام کاربری پنل (الزامی برای احراز هویت وب‌سرویس)'
                      : 'مثلاً company_sms_account (اختیاری)'
                  }
                  className={`w-full h-10 px-3 rounded-xl border bg-slate-50 dark:bg-slate-800 text-xs font-bold text-left ${
                    activeProviderDef.requiresUsername && !String(draft.username || '').trim()
                      ? 'border-amber-400 dark:border-amber-600'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {activeProviderDef.requiresUsername
                    ? 'در وب‌سرویس ملی پیامک، ارسال نام کاربری به همراه رمز وب‌سرویس الزامی است.'
                    : 'تنظیمات هر سرویس‌دهنده به‌صورت مجزا نگهداری می‌شود و با تغییر درگاه تداخل پیدا نمی‌کند.'}
                </p>
              </div>
            </div>

            {/* فیلدهای پیشرفته برای گزینه‌های «سایر سرویس‌های سازگار با API استاندارد» و «سایر سرویس‌دهندگان» */}
            {isCustomConfigurableProvider && (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-3">
                <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                  تنظیمات آداپتور قابل توسعه (اختصاصی برای سرویس‌دهنده سفارشی)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {draft.providerId === 'other_provider' && (
                    <div>
                      <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                        عنوان نمایشی سرویس‌دهنده
                      </label>
                      <input
                        type="text"
                        value={draft.customProviderTitle || ''}
                        onChange={(e) =>
                          setDraft((prev) =>
                            syncActiveProviderProfile({
                              ...prev,
                              customProviderTitle: e.target.value,
                            })
                          )
                        }
                        placeholder="مثلاً درگاه پیامک سازمانی"
                        className="w-full h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      الگوی پروتکل آداپتور
                    </label>
                    <select
                      value={draft.adapterType || 'ippanel_edge'}
                      onChange={(e) =>
                        setDraft((prev) =>
                          syncActiveProviderProfile({
                            ...prev,
                            adapterType: e.target.value as SmsAdapterType,
                          })
                        )
                      }
                      className="w-full h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold"
                    >
                      <option value="ippanel_edge">استاندارد IPPanel Edge JSON</option>
                      <option value="sms_ir_v1">استاندارد SMS.ir REST v1 (X-API-KEY)</option>
                      <option value="melipayamak_rest">استاندارد MeliPayamak REST</option>
                      <option value="generic_rest_json">REST JSON سفارشی با مسیر دلخواه</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      نام هدر کلید دسترسی
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={draft.authHeaderName || 'Authorization'}
                      onChange={(e) =>
                        setDraft((prev) =>
                          syncActiveProviderProfile({
                            ...prev,
                            authHeaderName: e.target.value,
                          })
                        )
                      }
                      placeholder="Authorization یا X-API-KEY"
                      className="w-full h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-left"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      مسیر ارسال پیامک (Send Endpoint)
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={draft.sendPath || '/api/send'}
                      onChange={(e) =>
                        setDraft((prev) =>
                          syncActiveProviderProfile({ ...prev, sendPath: e.target.value })
                        )
                      }
                      placeholder="/api/send"
                      className="w-full h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-left"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                      مسیر استعلام اعتبار (Credit Endpoint)
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={draft.creditPath || '/api/payment/credit/mine'}
                      onChange={(e) =>
                        setDraft((prev) =>
                          syncActiveProviderProfile({ ...prev, creditPath: e.target.value })
                        )
                      }
                      placeholder="/api/payment/credit/mine"
                      className="w-full h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-left"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* دکمه‌های ذخیره تنظیمات و تست اتصال */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {draft.lastTestAt ? (
                  <span className="inline-flex items-center gap-1.5 font-bold">
                    {draft.lastTestSuccess ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <XCircle className="w-3.5 h-3.5 text-rose-600" />
                    )}
                    <span>
                      آخرین تست اتصال ({formatIsoToPersianDateTime(draft.lastTestAt)}):{' '}
                      {draft.lastTestCredit ? `اعتبار ${draft.lastTestCredit}` : draft.lastTestMessage}
                    </span>
                  </span>
                ) : (
                  <span>هنوز تست اتصالی برای «{activeProviderDef.shortName}» ثبت نشده است.</span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveSettings}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>ذخیره تنظیمات</span>
                </button>

                <button
                  type="button"
                  disabled={testingConnection}
                  onClick={handleTestConnection}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs cursor-pointer"
                >
                  {testingConnection ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>تست اتصال و اعتبار</span>
                </button>
              </div>
            </div>
          </div>

          {/* کارت مدیریت امن کلید دسترسی (API Key / رمز وب‌سرویس) به تفکیک سرویس‌دهنده */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-[#163B6D]/20 dark:border-sky-500/30 p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                    نگهداری امن «{activeProviderDef.secretLabel}» — اختصاصی {activeProviderDef.shortName}
                  </h4>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                    کلید دسترسی یا رمز وب‌سرویس هر سرویس‌دهنده به‌صورت جداگانه در مخزن امن محیط اجرا نگهداری می‌شود و هرگز در کد برنامه، فایل پشتیبان JSON یا تاریخچه پیامک ذخیره نمی‌گردد.
                  </p>
                </div>
              </div>

              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                  credStatus.hasCredential
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                    : 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>{getCredentialSourceLabel(credStatus.source)}</span>
              </span>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 font-semibold leading-relaxed">
              محیط اجرای فعلی:{' '}
              <span className="font-extrabold text-slate-900 dark:text-white">
                {getSmsRuntimeLabel(credStatus.runtime)}
              </span>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1">
                <input
                  type={showApiKey ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="new-password"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={
                    credStatus.hasCredential
                      ? `کلید جدید برای جایگزینی در «${activeProviderDef.shortName}» وارد کنید...`
                      : activeProviderDef.secretPlaceholder
                  }
                  className="w-full h-10 pl-10 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-mono text-left"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey((v) => !v)}
                  aria-label="نمایش یا مخفی‌سازی کلید"
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>

              <button
                type="button"
                disabled={savingKey || !apiKeyInput.trim()}
                onClick={handleSaveApiKey}
                className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-[#163B6D] hover:bg-[#102C54] disabled:opacity-50 text-white text-xs font-bold cursor-pointer shrink-0"
              >
                {savingKey ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <KeyRound className="w-3.5 h-3.5" />
                )}
                <span>ذخیره امن کلید</span>
              </button>

              {credStatus.hasCredential && credStatus.source !== 'env' && (
                <button
                  type="button"
                  disabled={savingKey}
                  onClick={handleClearApiKey}
                  className="inline-flex items-center justify-center gap-1.5 h-10 px-3 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 text-rose-700 dark:text-rose-300 text-xs font-bold cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>حذف کلید</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* زیرتب ۲: طراحی متن پیامک و پیش‌نمایش زنده */}
      {innerTab === 'template' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                  متن پیامک اطلاع‌رسانی پرداخت حقوق
                </h4>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  برای درج اطلاعات هر پرسنل در متن پیامک، روی دکمه‌های فارسی زیر کلیک کنید تا در محل مکان‌نما اضافه شوند.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDraft((prev) => ({ ...prev, templateText: DEFAULT_SMS_TEMPLATE_TEXT }))
                }
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>بازنشانی متن پیش‌فرض</span>
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#163B6D] dark:text-sky-400" />
                <span>درج سریع متغیرهای فارسی در متن پیامک:</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SMS_TEMPLATE_VARIABLES.map((v) => (
                  <button
                    key={v.token}
                    type="button"
                    title={v.description}
                    onClick={() => handleInsertVariableAtCursor(v.token)}
                    className="px-2.5 py-1.5 rounded-lg border border-[#163B6D]/25 dark:border-sky-500/30 bg-blue-50/70 dark:bg-sky-950/30 hover:bg-[#163B6D] hover:text-white text-[#12335D] dark:text-sky-200 text-[11px] font-bold transition-colors cursor-pointer"
                  >
                    + {v.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <textarea
                ref={templateTextareaRef}
                rows={7}
                value={draft.templateText}
                onChange={(e) => setDraft((prev) => ({ ...prev, templateText: e.target.value }))}
                className="w-full p-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-[13px] font-semibold leading-7 focus:outline-none focus:ring-2 focus:ring-[#163B6D]/40"
                placeholder="متن پیامک اطلاع‌رسانی پرداخت حقوق را اینجا بنویسید..."
              />
            </div>

            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={handleSaveSettings}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold shadow-xs cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>ذخیره متن پیامک</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
                پیش‌نمایش زنده پیامک نهایی
              </h4>
              <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 text-[10.5px] font-bold">
                به‌روزرسانی لحظه‌ای
              </span>
            </div>

            {samplePayrolls.length > 0 && (
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  انتخاب نمونه فیش پرسنل برای پیش‌نمایش
                </label>
                <select
                  value={previewPayrollKey}
                  onChange={(e) => setPreviewPayrollKey(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
                >
                  {samplePayrolls.map((p) => {
                    const key = `${p.employee.id}-${p.attendance.year}-${p.attendance.month}`;
                    return (
                      <option key={key} value={key}>
                        {p.employee.fullName} — {getMonthName(p.attendance.month)}{' '}
                        {toPersianDigits(p.attendance.year)}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 p-4 space-y-2.5">
              <div className="flex items-center justify-between text-[10.5px] text-slate-500 dark:text-slate-400">
                <span className="font-bold">
                  فرستنده:{' '}
                  <span dir="ltr" className="font-mono">
                    {draft.senderNumber || 'خط ارسال تنظیم‌نشده'}
                  </span>
                </span>
                <span className="tabular-nums">تاریخ پرداخت نمونه: {toPersianDigits(todayJalali)}</span>
              </div>
              <div className="rounded-xl rounded-tr-none bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3.5 text-xs text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-6 font-medium shadow-xs">
                {renderedPreviewText}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                <div className="text-[10px] text-slate-500 font-bold">تعداد کاراکتر</div>
                <div className="text-sm font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
                  {toPersianDigits(previewSegments.charCount)}
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/80 dark:border-blue-800">
                <div className="text-[10px] text-blue-700 dark:text-sky-300 font-bold">
                  تعداد تقریبی پیامک
                </div>
                <div className="text-sm font-black text-[#12335D] dark:text-sky-200 tabular-nums mt-0.5">
                  {toPersianDigits(previewSegments.segmentCount)} پیامک
                </div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
                <div className="text-[10px] text-slate-500 font-bold">نوع متن</div>
                <div className="text-[11px] font-extrabold text-slate-800 dark:text-slate-200 mt-1">
                  {previewSegments.isUnicode ? 'فارسی (۷۰/۶۷)' : 'لاتین (۱۶۰/۱۵۳)'}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* زیرتب ۳: ارسال پیامک آزمایشی */}
      {innerTab === 'test' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
          <div>
            <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
              ارسال پیامک آزمایشی از طریق «{activeProviderDef.shortName}»
            </h4>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              پیش از ارسال برای پرسنل، یک شماره موبایل آزمایشی وارد کنید تا صحت خط ارسال‌کننده، کلید دسترسی و نمایش متن فارسی در گوشی بررسی شود.
            </p>
          </div>

          {!draft.enabled && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-bold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>سرویس پیامک در تب «اتصال و سرویس‌دهندگان» غیرفعال است؛ برای ارسال واقعی ابتدا آن را فعال کنید.</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                شماره موبایل آزمایشی
              </label>
              <div className="relative">
                <Phone className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="tel"
                  dir="ltr"
                  value={testMobile}
                  onChange={(e) => setTestMobile(e.target.value)}
                  placeholder="09123456789"
                  className="w-full h-10 pr-9 pl-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-mono font-bold text-left"
                />
              </div>
            </div>

            <div className="flex items-end">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-300 cursor-pointer h-10">
                <input
                  type="checkbox"
                  checked={useCustomTestText}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setUseCustomTestText(checked);
                    if (checked && !customTestMessage) {
                      setCustomTestMessage(renderedPreviewText);
                    }
                  }}
                  className="w-4 h-4 rounded border-slate-300 accent-[#163B6D]"
                />
                <span>ویرایش دستی متن برای این ارسال آزمایشی</span>
              </label>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                متن پیامک آزمایشی
              </label>
              <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                {toPersianDigits(testMessageSegments.charCount)} کاراکتر ·{' '}
                {toPersianDigits(testMessageSegments.segmentCount)} پیامک
              </span>
            </div>
            {useCustomTestText ? (
              <textarea
                rows={5}
                value={customTestMessage}
                onChange={(e) => setCustomTestMessage(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold leading-6"
              />
            ) : (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-6 font-medium">
                {renderedPreviewText}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end">
            <button
              type="button"
              disabled={sendingTest || !testMobile.trim()}
              onClick={handleSendTestClick}
              className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#163B6D] hover:bg-[#102C54] disabled:opacity-50 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              {sendingTest ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              <span>ارسال پیامک آزمایشی</span>
            </button>
          </div>
        </div>
      )}

      {/* زیرتب ۴: تاریخچه پیامک‌های ارسال‌شده (تفکیک شفاف وضعیت ارسال و وضعیت تحویل) */}
      {innerTab === 'history' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4">
          {/* کارت‌های خلاصه آمار */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700">
              <div className="text-[11px] font-bold text-slate-500">کل پیامک‌های ثبت‌شده</div>
              <div className="text-base font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
                {toPersianDigits(historyStats.total)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800">
              <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                تحویل قطعی به گیرنده
              </div>
              <div className="text-base font-black text-emerald-800 dark:text-emerald-200 tabular-nums mt-0.5">
                {toPersianDigits(historyStats.delivered)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800">
              <div className="text-[11px] font-bold text-sky-700 dark:text-sky-300">
                ارسال موفق به اپراتور
              </div>
              <div className="text-base font-black text-sky-800 dark:text-sky-200 tabular-nums mt-0.5">
                {toPersianDigits(historyStats.sentToOperatorOrUnknown)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800">
              <div className="text-[11px] font-bold text-rose-700 dark:text-rose-300">
                ارسال یا تحویل ناموفق
              </div>
              <div className="text-base font-black text-rose-800 dark:text-rose-200 tabular-nums mt-0.5">
                {toPersianDigits(historyStats.failed)}
              </div>
            </div>
          </div>

          {/* فیلتر و جستجو */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="sm:col-span-2 relative">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="جستجو بر اساس نام پرسنل، شماره موبایل، متن یا شناسه پیامک..."
                className="w-full h-9 pr-9 pl-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
              />
            </div>
            <select
              value={historyStatusFilter}
              onChange={(e) =>
                setHistoryStatusFilter(
                  e.target.value as
                    | 'all'
                    | 'sent_success'
                    | 'delivered'
                    | 'delivery_unknown'
                    | 'failed'
                )
              }
              className="w-full h-9 px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-bold"
            >
              <option value="all">همه وضعیت‌ها</option>
              <option value="sent_success">همه ارسال‌های موفق به درگاه</option>
              <option value="delivered">تحویل داده شده به گیرنده</option>
              <option value="delivery_unknown">ارسال موفق؛ وضعیت تحویل نامشخص</option>
              <option value="failed">ارسال ناموفق / تحویل ناموفق</option>
            </select>
          </div>

          {filteredHistory.length > 0 ? (
            <>
              {/* جدول دسکتاپ با تفکیک وضعیت ارسال، وضعیت تحویل و آخرین زمان استعلام */}
              <div className="hidden md:block overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700">
                      <th className="py-2.5 px-3 text-right">نام پرسنل / دوره</th>
                      <th className="py-2.5 px-3 text-center">موبایل مقصد</th>
                      <th className="py-2.5 px-3 text-center">زمان ارسال / استعلام</th>
                      <th className="py-2.5 px-3 text-right">متن پیامک و پاسخ سرویس‌دهنده</th>
                      <th className="py-2.5 px-3 text-center">وضعیت ارسال</th>
                      <th className="py-2.5 px-3 text-center">وضعیت تحویل</th>
                      <th className="py-2.5 px-3 text-center">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredHistory.map((log) => {
                      const desc = describeSmsLogStatuses(log.status, log.sendStatus);
                      const provDef = SMS_PROVIDERS[log.providerId] || SMS_PROVIDERS.faraz_sms;
                      const canQueryDlr = canQuerySmsLogDelivery(log, draft);
                      const isBusy = busyLogId === log.id;
                      const isExpanded = expandedLogId === log.id;
                      return (
                        <tr
                          key={log.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 align-top"
                        >
                          <td className="py-2.5 px-3">
                            <div className="font-extrabold text-slate-900 dark:text-white">
                              {log.employeeName}
                            </div>
                            <div className="flex flex-wrap items-center gap-1 mt-0.5 text-[10.5px] text-slate-500">
                              <span>{provDef.shortName}</span>
                              {log.year && log.month && (
                                <span>
                                  · {getMonthName(log.month)} {toPersianDigits(log.year)}
                                </span>
                              )}
                              {log.isTest && (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-bold">
                                  آزمایشی
                                </span>
                              )}
                              {log.isResend && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 font-bold">
                                  ارسال مجدد
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-center font-mono font-bold tabular-nums" dir="ltr">
                            {log.mobile}
                          </td>
                          <td className="py-2.5 px-3 text-center tabular-nums text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                            <div title="تاریخ و ساعت ارسال">
                              ارسال: {formatIsoToPersianDateTime(log.sentAt)}
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {log.deliveryCheckedAt
                                ? `آخرین استعلام: ${formatIsoToPersianDateTime(log.deliveryCheckedAt)}`
                                : 'استعلام تحویل: انجام نشده'}
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5">
                              {toPersianDigits(log.segmentCount)} پیامک ({toPersianDigits(log.charCount)} کاراکتر)
                            </div>
                          </td>
                          <td className="py-2.5 px-3 max-w-xs">
                            <div
                              className={`text-[11px] text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-5 ${
                                isExpanded ? '' : 'line-clamp-2'
                              }`}
                            >
                              {log.message}
                            </div>
                            {log.message.length > 90 && (
                              <button
                                type="button"
                                onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                                className="text-[10.5px] font-bold text-[#163B6D] dark:text-sky-400 hover:underline mt-0.5 cursor-pointer"
                              >
                                {isExpanded ? 'بستن متن کامل' : 'مشاهده متن کامل'}
                              </button>
                            )}
                            {(log.errorMessage || log.deliveryStatusText || log.providerResultMessage) && (
                              <div
                                className={`text-[10.5px] mt-1 font-semibold ${
                                  log.status === 'failed' || log.status === 'delivery_failed'
                                    ? 'text-rose-600 dark:text-rose-400'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {log.errorMessage || log.deliveryStatusText || log.providerResultMessage}
                              </div>
                            )}
                            {log.providerMessageId && (
                              <div className="text-[10px] text-slate-400 font-mono mt-0.5" dir="ltr">
                                شناسه سرویس‌دهنده: {log.providerMessageId}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${desc.sendBadgeClass}`}
                            >
                              {desc.sendLabel}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${desc.deliveryBadgeClass}`}
                            >
                              {desc.deliveryLabel}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-center whitespace-nowrap">
                            <div className="flex flex-col items-center gap-1.5">
                              {canQueryDlr && log.status !== 'delivered' ? (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleCheckDeliveryClick(log)}
                                  title="استعلام فقط‌خواندنی وضعیت تحویل از سرویس‌دهنده (بدون ارسال مجدد پیامک)"
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/40 hover:bg-sky-100 text-sky-800 dark:text-sky-200 text-[10.5px] font-bold cursor-pointer disabled:opacity-50"
                                >
                                  {isBusy ? (
                                    <Loader2 className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <RefreshCw className="w-3 h-3" />
                                  )}
                                  <span>بررسی وضعیت تحویل</span>
                                </button>
                              ) : (
                                !canQueryDlr &&
                                desc.isSendSuccess && (
                                  <span
                                    className="text-[10px] text-slate-400 font-semibold"
                                    title="این سرویس‌دهنده یا رکورد فاقد شناسه استعلام تحویل وب‌سرویس است"
                                  >
                                    فاقد استعلام وب‌سرویس
                                  </span>
                                )
                              )}
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  log.status === 'failed'
                                    ? handleExecuteResend(log)
                                    : setConfirmResendLog(log)
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-200 text-slate-700 dark:text-slate-200 text-[10.5px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                <Send className="w-3 h-3" />
                                <span>ارسال مجدد</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* کارت‌های موبایل با تفکیک وضعیت ارسال و تحویل */}
              <div className="md:hidden space-y-2.5">
                {filteredHistory.map((log) => {
                  const desc = describeSmsLogStatuses(log.status, log.sendStatus);
                  const provDef = SMS_PROVIDERS[log.providerId] || SMS_PROVIDERS.faraz_sms;
                  const canQueryDlr = canQuerySmsLogDelivery(log, draft);
                  const isBusy = busyLogId === log.id;
                  return (
                    <div
                      key={log.id}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                            {log.employeeName} ({provDef.shortName})
                          </div>
                          <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 mt-0.5" dir="ltr">
                            {log.mobile}
                          </div>
                        </div>
                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${desc.sendBadgeClass}`}
                          >
                            ارسال: {desc.sendLabel}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${desc.deliveryBadgeClass}`}
                          >
                            تحویل: {desc.deliveryLabel}
                          </span>
                        </div>
                      </div>

                      <div className="text-[11px] text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-5 bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                        {log.message}
                      </div>

                      {(log.errorMessage || log.deliveryStatusText || log.providerResultMessage) && (
                        <div
                          className={`text-[10.5px] font-semibold ${
                            log.status === 'failed' || log.status === 'delivery_failed'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-slate-500'
                          }`}
                        >
                          {log.errorMessage || log.deliveryStatusText || log.providerResultMessage}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10.5px] text-slate-500">
                        <div className="space-y-0.5">
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock className="w-3 h-3" />
                            <span>ارسال: {formatIsoToPersianDateTime(log.sentAt)}</span>
                          </span>
                          {log.deliveryCheckedAt && (
                            <div className="text-[10px] text-slate-400">
                              آخرین استعلام: {formatIsoToPersianDateTime(log.deliveryCheckedAt)}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          {canQueryDlr && log.status !== 'delivered' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleCheckDeliveryClick(log)}
                              className="px-2 py-1 rounded-lg bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-200 font-bold cursor-pointer"
                            >
                              بررسی وضعیت تحویل
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              log.status === 'failed'
                                ? handleExecuteResend(log)
                                : setConfirmResendLog(log)
                            }
                            className="px-2 py-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-800 dark:text-slate-200 font-bold cursor-pointer"
                          >
                            ارسال مجدد
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="p-8 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-1.5">
              <History className="w-8 h-8 text-slate-400 mx-auto" />
              <div className="text-xs font-extrabold text-slate-700 dark:text-slate-300">
                هنوز هیچ پیامکی در تاریخچه ثبت نشده است
              </div>
              <p className="text-[11px] text-slate-500">
                پس از ارسال پیامک آزمایشی یا پیامک اطلاع‌رسانی پرداخت حقوق، گزارش کامل وضعیت ارسال و وضعیت تحویل در این بخش ثبت می‌شود.
              </p>
            </div>
          )}
        </div>
      )}

      {/* مودال تأیید ارسال مجدد (جلوگیری از ارسال تکراری ناخواسته) */}
      {confirmResendLog && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setConfirmResendLog(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                    تأیید ارسال مجدد پیامک
                  </h4>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    این پیامک قبلاً با موفقیت تحویل سرویس پیامکی شده است.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmResendLog(null)}
                className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs space-y-1.5">
              <div>
                <span className="text-slate-500">گیرنده:</span>{' '}
                <strong className="text-slate-900 dark:text-white">{confirmResendLog.employeeName}</strong>
              </div>
              <div>
                <span className="text-slate-500">شماره موبایل:</span>{' '}
                <strong dir="ltr" className="font-mono text-slate-900 dark:text-white">
                  {confirmResendLog.mobile}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">زمان ارسال قبلی:</span>{' '}
                <strong className="tabular-nums">
                  {formatIsoToPersianDateTime(confirmResendLog.sentAt)}
                </strong>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmResendLog(null)}
                className="h-9 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                انصراف
              </button>
              <button
                type="button"
                onClick={() => handleExecuteResend(confirmResendLog)}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl bg-[#163B6D] hover:bg-[#102C54] text-white text-xs font-bold cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>تأیید و ارسال مجدد</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
