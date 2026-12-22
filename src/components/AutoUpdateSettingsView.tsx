import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  Clock,
  Download,
  HardDrive,
  History,
  Info,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import {
  AppRuntimeVersionInfo,
  UpgradeHistoryEntry,
} from '../utils/appVersion';
import {
  checkForAppUpdate,
  downloadAndInstallAppUpdate,
  loadPersistedUpdateState,
  OfficialReleaseInfo,
  PersistedUpdateState,
  UpdateCheckStatus,
  UpdateProgressEvent,
} from '../utils/autoUpdate';
import {
  getPreMigrationSafetyBackupMeta,
  PayrollDatabaseSnapshot,
  PreMigrationBackupMeta,
  restorePreMigrationSafetySnapshot,
  savePreMigrationSafetySnapshot,
} from '../utils/db';
import { toPersianDigits } from '../utils/numberToPersianWords';
import nasimIconImg from '../assets/brand/nasim-icon.png';

interface AutoUpdateSettingsViewProps {
  appVersionInfo: AppRuntimeVersionInfo;
  dbSnapshot: PayrollDatabaseSnapshot;
  onRestoreSnapshot: (snap: PayrollDatabaseSnapshot) => void;
  onRunAutoBackupNow?: () => Promise<void>;
  upgradeHistory?: UpgradeHistoryEntry[];
}

function formatPersianDateTime(iso: string | null | undefined): string {
  if (!iso) return 'هنوز بررسی نشده است';
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return 'نامشخص';
    const formatted = new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(dt);
    return toPersianDigits(formatted);
  } catch {
    return toPersianDigits(iso);
  }
}

function formatBytesPersian(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes >= 1024 * 1024) {
    return `${toPersianDigits((bytes / (1024 * 1024)).toFixed(2))} مگابایت`;
  }
  if (bytes >= 1024) {
    return `${toPersianDigits((bytes / 1024).toFixed(1))} کیلوبایت`;
  }
  return `${toPersianDigits(bytes)} بایت`;
}

function parseChangelogLines(rawChangelog: string): string[] {
  return String(rawChangelog || '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^#{1,6}\s*/, '').replace(/^[-*•]\s*/, '').trim())
    .filter((line) => line.length > 0 && !line.startsWith('---'))
    .slice(0, 40);
}

export const AutoUpdateSettingsView: React.FC<AutoUpdateSettingsViewProps> = ({
  appVersionInfo,
  dbSnapshot,
  onRestoreSnapshot,
  onRunAutoBackupNow,
  upgradeHistory = [],
}) => {
  const [persistedState, setPersistedState] = useState<PersistedUpdateState>(() =>
    loadPersistedUpdateState()
  );
  const [status, setStatus] = useState<UpdateCheckStatus>(() => {
    const saved = loadPersistedUpdateState();
    if (saved.lastStatus === 'up_to_date') return 'up_to_date';
    if (saved.lastStatus === 'update_available') return 'update_available';
    return 'idle';
  });
  const [release, setRelease] = useState<OfficialReleaseInfo | null>(null);
  const [progress, setProgress] = useState<UpdateProgressEvent | null>(null);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [verifiedSha256, setVerifiedSha256] = useState<string | null>(null);
  const [directDownloadUrl, setDirectDownloadUrl] = useState<string | null>(null);
  const [preMigrationMeta, setPreMigrationMeta] = useState<PreMigrationBackupMeta | null>(null);
  const [isRestoringRollback, setIsRestoringRollback] = useState(false);

  const refreshPreMigrationMeta = async () => {
    const meta = await getPreMigrationSafetyBackupMeta();
    setPreMigrationMeta(meta);
  };

  useEffect(() => {
    void refreshPreMigrationMeta();
  }, [dbSnapshot.version]);

  const isBusy =
    status === 'checking' ||
    status === 'downloading' ||
    status === 'verifying' ||
    status === 'installing';

  const latestVersionLabel = useMemo(() => {
    if (release?.version) return `v${release.version}`;
    if (persistedState.lastKnownLatestVersion) return `v${persistedState.lastKnownLatestVersion}`;
    return 'بررسی نشده';
  }, [release, persistedState.lastKnownLatestVersion]);

  const changelogLines = useMemo(() => {
    if (!release?.changelog) return [];
    return parseChangelogLines(release.changelog);
  }, [release]);

  const statusMeta = useMemo(() => {
    switch (status) {
      case 'checking':
        return {
          label: 'در حال بررسی نسخه جدید...',
          tone: 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-[#12335D] dark:text-sky-300',
        };
      case 'up_to_date':
        return {
          label: 'برنامه به‌روز است (آخرین نسخه نصب شده)',
          tone: 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200',
        };
      case 'update_available':
        return {
          label: 'نسخه جدید آماده دریافت و نصب مستقیم است',
          tone: 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-900 dark:text-amber-200',
        };
      case 'downloading':
        return {
          label: 'در حال دریافت بسته بروزرسانی در پس‌زمینه...',
          tone: 'bg-blue-50 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 text-[#12335D] dark:text-sky-300',
        };
      case 'verifying':
        return {
          label: 'در حال اعتبارسنجی فایل و بررسی صحت نسخه...',
          tone: 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-200',
        };
      case 'installing':
        return {
          label: 'در حال آماده‌سازی نصب روی نسخه فعلی (بدون حذف اطلاعات)...',
          tone: 'bg-indigo-50 dark:bg-indigo-950/50 border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-200',
        };
      case 'installed':
        return {
          label: 'بروزرسانی با موفقیت دریافت و تأیید شد',
          tone: 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200',
        };
      case 'error':
        return {
          label: 'بروزرسانی تکمیل نشد (نسخه فعلی بدون تغییر فعال است)',
          tone: 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200',
        };
      default:
        return {
          label: 'آماده بررسی بروزرسانی',
          tone: 'bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200',
        };
    }
  }, [status]);

  const handleCheckUpdate = async () => {
    if (isBusy) return;
    setErrorMessage(null);
    setFeedbackMessage(null);
    setProgress(null);
    setVerifiedSha256(null);
    setDirectDownloadUrl(null);
    setStatus('checking');

    const res = await checkForAppUpdate(appVersionInfo);
    setPersistedState(loadPersistedUpdateState());

    if (!res.ok || !res.release) {
      setStatus('error');
      setErrorMessage(
        res.error ||
          'امکان بررسی نسخه جدید در این لحظه وجود ندارد. برنامه با نسخه فعلی بدون اختلال به کار خود ادامه می‌دهد.'
      );
      return;
    }

    setRelease(res.release);
    if (res.hasUpdate) {
      setStatus('update_available');
      setFeedbackMessage(
        `نسخه جدید v${res.release.version} منتشر شده است. می‌توانید بدون حذف برنامه و بدون از دست رفتن اطلاعات، نسخه جدید را دریافت و نصب کنید.`
      );
    } else {
      setStatus('up_to_date');
      setFeedbackMessage('شما در حال استفاده از آخرین نسخه منتشرشده برنامه هستید.');
    }
  };

  const handleDownloadAndInstall = async () => {
    if (isBusy || !release) return;
    if (!release.matchedAsset) {
      setStatus('error');
      setErrorMessage(
        'فایل نصبی متناسب با دستگاه فعلی شما در این نسخه یافت نشد. نسخه فعلی بدون تغییر باقی ماند.'
      );
      return;
    }

    setErrorMessage(null);
    setFeedbackMessage(null);
    setVerifiedSha256(null);
    setStatus('downloading');
    setProgress({
      stage: 'backup',
      percent: 5,
      message: 'در حال ذخیره نسخه پشتیبان ایمن پیش از بروزرسانی...',
    });

    const installResult = await downloadAndInstallAppUpdate({
      runtimeInfo: appVersionInfo,
      asset: release.matchedAsset,
      onPrepareSafetyBackup: async () => {
        await savePreMigrationSafetySnapshot(dbSnapshot, appVersionInfo.versionName);
        await refreshPreMigrationMeta();
        if (onRunAutoBackupNow) {
          try {
            await onRunAutoBackupNow();
          } catch {
            // پشتیبان‌گیری پیش از مهاجرت در حافظه امن داخلی انجام شده است
          }
        }
      },
      onProgress: (ev) => {
        setProgress(ev);
        if (ev.stage === 'downloading') setStatus('downloading');
        else if (ev.stage === 'verifying') setStatus('verifying');
        else if (ev.stage === 'installing') setStatus('installing');
        else if (ev.stage === 'completed') setStatus('installed');
        else if (ev.stage === 'error') setStatus('error');
      },
    });

    if (!installResult.ok) {
      setStatus('error');
      setErrorMessage(
        installResult.error ||
          'دریافت یا اعتبارسنجی فایل بروزرسانی ناموفق بود. نسخه فعلی و اطلاعات شما بدون تغییر باقی ماندند.'
      );
      return;
    }

    setStatus('installed');
    setVerifiedSha256(installResult.verifiedSha256 || null);
    setDirectDownloadUrl(installResult.directDownloadUrl || null);
    setFeedbackMessage(installResult.message);
  };

  const handleRestorePreMigrationBackup = async () => {
    if (isRestoringRollback || !preMigrationMeta) return;
    if (!window.confirm('بازیابی نسخه پیش از ارتقا جایگزین اطلاعات فعلی همه کارگاه‌ها می‌شود. ادامه می‌دهید؟')) return;
    setIsRestoringRollback(true);
    setErrorMessage(null);
    setFeedbackMessage(null);
    try {
      const restored = await restorePreMigrationSafetySnapshot();
      if (!restored) {
        setErrorMessage('نسخه پشتیبان ایمن پیش از ارتقا در دسترس نبود.');
      } else {
        onRestoreSnapshot(restored);
        setFeedbackMessage(
          `اطلاعات ذخیره شده پیش از ارتقا (نسخه v${preMigrationMeta.fromVersion}) با موفقیت بازیابی شد.`
        );
      }
    } finally {
      setIsRestoringRollback(false);
    }
  };

  const platformInstallGuide = useMemo(() => {
    switch (appVersionInfo.platform) {
      case 'android_apk':
        return 'در نسخه اندروید، فایل نصب نسخه جدید با امضای دائمی برنامه دریافت و اعتبارسنجی می‌شود و مستقیماً روی نسخه فعلی نصب می‌گردد؛ نیازی به حذف برنامه نیست و کل اطلاعات شما حفظ می‌شود.';
      case 'electron_windows':
      case 'tauri_windows':
        return 'در نسخه دسکتاپ ویندوز، بسته نصب در پس‌زمینه دریافت و پس از تأیید اصالت فایل، به‌صورت مستقیم روی نسخه فعلی اجرا می‌شود؛ تمام پرسنل، قراردادها، کارکردها و فیش‌ها دست‌نخورده باقی می‌مانند.';
      default:
        return 'در نسخه وب و فایل آفلاین HTML، فایل نسخه جدید پس از بررسی کامل صحت و یکپارچگی دریافت و ذخیره می‌شود و تمام داده‌های پایگاه داده مرورگر به‌طور خودکار حفظ و منتقل می‌شوند.';
    }
  }, [appVersionInfo.platform]);

  return (
    <div className="space-y-4">
      {/* کارت اصلی وضعیت بروزرسانی */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-start gap-3.5">
            <img
              src={nasimIconImg}
              alt="لوگوی حقوق و دستمزد نسیم"
              className="w-12 h-12 rounded-2xl shadow-md shrink-0 object-contain"
            />
            <div>
              <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                بروزرسانی حقوق و دستمزد نسیم
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                دریافت و نصب مستقیم آخرین نسخه برنامه بدون نیاز به حذف نسخه قبلی و با حفظ کامل تمام اطلاعات مالی و پرسنلی
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCheckUpdate}
            disabled={isBusy}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#12335D] hover:bg-[#194680] disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold shadow-sm transition-colors cursor-pointer w-full sm:w-auto"
          >
            {status === 'checking' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            <span>بررسی و دریافت بروزرسانی</span>
          </button>
        </div>

        {/* کارت‌های اطلاعات نسخه و زمان آخرین بررسی */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 p-3.5">
            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-[#163B6D] dark:text-sky-400" />
              <span>نسخه فعلی نصب‌شده</span>
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <span className="text-base font-extrabold text-slate-900 dark:text-white tabular-nums" dir="ltr">
                v{appVersionInfo.versionName}
              </span>
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400 tabular-nums">
                (کد {toPersianDigits(appVersionInfo.versionCode)})
              </span>
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {appVersionInfo.platformLabel}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 p-3.5">
            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>آخرین نسخه منتشرشده</span>
            </div>
            <div className="mt-1.5 text-base font-extrabold text-slate-900 dark:text-white tabular-nums" dir="ltr">
              {latestVersionLabel}
            </div>
            <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {release?.publishedAt
                ? `انتشار: ${formatPersianDateTime(release.publishedAt)}`
                : 'جهت استعلام، دکمه بررسی را بزنید'}
            </div>
          </div>

          <div className={`rounded-xl border p-3.5 ${statusMeta.tone}`}>
            <div className="text-[11px] font-bold opacity-80 flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5" />
              <span>وضعیت بروزرسانی</span>
            </div>
            <div className="mt-1.5 text-xs sm:text-sm font-extrabold leading-snug">
              {statusMeta.label}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/80 p-3.5">
            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-slate-500" />
              <span>تاریخ آخرین بررسی</span>
            </div>
            <div className="mt-1.5 text-xs sm:text-sm font-extrabold text-slate-800 dark:text-slate-100 leading-snug">
              {formatPersianDateTime(persistedState.lastCheckedAtIso)}
            </div>
          </div>
        </div>

        {/* نوار پیشرفت دانلود و اعتبارسنجی */}
        {progress && (
          <div className="rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/80 p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-extrabold text-[#12335D] dark:text-sky-200">
              <span className="flex items-center gap-2">
                {isBusy && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                <span>{progress.message}</span>
              </span>
              <span className="tabular-nums">{toPersianDigits(Math.round(progress.percent))}٪</span>
            </div>
            <div className="w-full h-2.5 bg-blue-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-gradient-to-l from-[#2574F5] to-[#12335D] transition-all duration-300"
                style={{ width: `${Math.max(4, Math.min(100, progress.percent))}%` }}
              />
            </div>
            {progress.downloadedBytes && progress.totalBytes ? (
              <div className="text-[11px] text-slate-600 dark:text-slate-300 font-bold tabular-nums">
                دریافت‌شده: {formatBytesPersian(progress.downloadedBytes)} از{' '}
                {formatBytesPersian(progress.totalBytes)}
              </div>
            ) : null}
          </div>
        )}

        {/* پیام‌های نتیجه یا خطا */}
        {feedbackMessage && (
          <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-xs font-bold flex items-start gap-2.5 leading-relaxed">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div>{feedbackMessage}</div>
              {verifiedSha256 && (
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-mono break-all" dir="ltr">
                  SHA-256: {verifiedSha256}
                </div>
              )}
              {directDownloadUrl && release?.matchedAsset && (
                <div className="pt-1.5">
                  <a
                    href={directDownloadUrl}
                    download={release.matchedAsset.name}
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>دانلود مستقیم فایل از مرورگر</span>
                  </a>
                </div>
              )}
            </div>
          </div>
        )}

        {errorMessage && (
          <div className="p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200 text-xs font-bold flex items-start gap-2.5 leading-relaxed">
            <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* بخش نمایش نسخه جدید و دکمه دریافت و نصب */}
        {release && (status === 'update_available' || status === 'downloading' || status === 'verifying' || status === 'installing' || status === 'installed') && (
          <div className="rounded-2xl border-2 border-amber-300/80 dark:border-amber-700/70 bg-amber-50/50 dark:bg-amber-950/20 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <span>نسخه جدید آماده نصب:</span>
                  <span className="px-2.5 py-0.5 rounded-lg bg-[#12335D] text-white text-xs tabular-nums" dir="ltr">
                    v{release.version}
                  </span>
                </div>
                {release.matchedAsset && (
                  <div className="text-xs text-slate-600 dark:text-slate-300 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span>فایل متناسب با دستگاه شما:</span>
                    <span className="font-bold" dir="ltr">
                      {release.matchedAsset.name}
                    </span>
                    <span className="text-slate-500">
                      ({formatBytesPersian(release.matchedAsset.sizeBytes)})
                    </span>
                  </div>
                )}
              </div>

              {release.matchedAsset && (
                <button
                  type="button"
                  onClick={handleDownloadAndInstall}
                  disabled={isBusy}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs sm:text-sm font-extrabold shadow-sm transition-colors cursor-pointer w-full sm:w-auto"
                >
                  {isBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>
                    {status === 'installed'
                      ? 'دریافت و اجرای مجدد نصب‌کننده'
                      : 'دریافت و نصب نسخه جدید (بدون حذف اطلاعات)'}
                  </span>
                </button>
              )}
            </div>

            {/* توضیحات تغییرات نسخه جدید (Changelog) */}
            <div className="rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700 p-4 space-y-2">
              <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
                توضیحات تغییرات نسخه جدید (Changelog)
              </div>
              {changelogLines.length > 0 ? (
                <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed list-disc list-inside">
                  {changelogLines.map((line, idx) => (
                    <li key={idx}>{line}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  توضیحات تغییرات برای این نسخه ثبت نشده است.
                </p>
              )}
            </div>
          </div>
        )}

        {/* نمایش Changelog زمانی که برنامه به‌روز است ولی جزئیات آخرین نسخه بررسی شده */}
        {release && status === 'up_to_date' && changelogLines.length > 0 && (
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/80 p-4 space-y-2">
            <div className="text-xs font-extrabold text-slate-800 dark:text-slate-100">
              خلاصه تغییرات آخرین نسخه نصب‌شده (v{release.version})
            </div>
            <ul className="space-y-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed list-disc list-inside">
              {changelogLines.slice(0, 12).map((line, idx) => (
                <li key={idx}>{line}</li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* کارت ایمنی داده‌ها، تضمین حفظ اطلاعات و بازگشت در صورت بروز خطا */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center gap-2.5 text-sm font-extrabold text-slate-900 dark:text-white">
            <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>حفظ کامل اطلاعات و اعتبارسنجی فایل بروزرسانی</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {platformInstallGuide}
          </p>
          <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
              <span>تمام فایل‌های بروزرسانی پیش از نصب با اثرانگشت رمزنگاری SHA-256 و منبع رسمی بررسی می‌شوند.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
              <span>اطلاعات کارگاه‌ها، پرسنل، قراردادها، کارکردها، وام‌ها، فیش‌های صادرشده و تنظیمات به‌طور خودکار حفظ و مهاجرت داده می‌شوند.</span>
            </li>
            <li className="flex items-start gap-2">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
              <span>در صورت قطع اینترنت یا ناقص بودن فایل دریافت‌شده، نصب متوقف می‌شود و نسخه فعلی بدون هیچ اختلالی فعال می‌ماند.</span>
            </li>
          </ul>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3">
          <div className="flex items-center gap-2.5 text-sm font-extrabold text-slate-900 dark:text-white">
            <HardDrive className="w-5 h-5 text-[#163B6D] dark:text-sky-400 shrink-0" />
            <span>پشتیبان ایمن پیش از بروزرسانی و بازگشت سریع</span>
          </div>
          {preMigrationMeta ? (
            <div className="space-y-3">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 p-3.5 text-xs space-y-1.5 text-slate-700 dark:text-slate-200">
                <div className="font-bold">
                  آخرین نقطه ایمن ذخیره شده: نسخه{' '}
                  <span dir="ltr" className="font-extrabold">
                    v{preMigrationMeta.fromVersion}
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  تاریخ ذخیره: {formatPersianDateTime(preMigrationMeta.savedAtIso)}
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  محتوا: {toPersianDigits(preMigrationMeta.workshopsCount)} کارگاه،{' '}
                  {toPersianDigits(preMigrationMeta.employeesCount)} پرسنل و{' '}
                  {toPersianDigits(preMigrationMeta.payslipsCount)} فیش صادرشده
                </div>
              </div>
              <button
                type="button"
                onClick={handleRestorePreMigrationBackup}
                disabled={isRestoringRollback}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-extrabold transition-colors cursor-pointer"
              >
                {isRestoringRollback ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RotateCcw className="w-3.5 h-3.5" />
                )}
                <span>بازیابی نسخه پشتیبان پیش از آخرین ارتقا</span>
              </button>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              پیش از هر بروزرسانی یا مهاجرت پایگاه داده، برنامه به‌صورت خودکار یک نقطه پشتیبان ایمن داخلی ذخیره می‌کند تا در صورت نیاز امکان بازگشت کامل داده‌ها فراهم باشد.
            </p>
          )}

          {upgradeHistory.length > 0 && (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-1.5">
              <div className="text-[11px] font-extrabold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" />
                <span>تاریخچه ارتقای اخیر روی این دستگاه</span>
              </div>
              <div className="space-y-1 max-h-28 overflow-y-auto">
                {upgradeHistory.slice(0, 5).map((item, idx) => (
                  <div
                    key={`${item.toVersion}-${idx}`}
                    className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 rounded-lg px-2.5 py-1.5"
                  >
                    <span dir="ltr" className="font-bold">
                      {item.fromVersion ? `v${item.fromVersion} → v${item.toVersion}` : `v${item.toVersion}`}
                    </span>
                    <span className="text-slate-400">{formatPersianDateTime(item.recordedAtIso)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
