import { AppPlatformEnvironment, AppRuntimeVersionInfo, computeVersionCode } from './appVersion';
import { saveExportedFileCrossPlatform } from './payslipExport';

export const OFFICIAL_GITHUB_OWNER = 'EhspGithub';
export const OFFICIAL_GITHUB_REPO = 'EsiSalari';
export const OFFICIAL_GITHUB_LATEST_RELEASE_API = `https://api.github.com/repos/${OFFICIAL_GITHUB_OWNER}/${OFFICIAL_GITHUB_REPO}/releases/latest`;
export const OFFICIAL_RELEASE_DOWNLOAD_PREFIX = `https://github.com/${OFFICIAL_GITHUB_OWNER}/${OFFICIAL_GITHUB_REPO}/releases/download/`;

export interface ReleaseAssetInfo {
  name: string;
  downloadUrl: string;
  sizeBytes: number;
  sha256: string | null;
  contentType: string;
  platform: AppPlatformEnvironment | 'ios_archive' | 'other';
}

export interface OfficialReleaseInfo {
  tagName: string;
  version: string;
  versionCode: number;
  title: string;
  changelog: string;
  publishedAt: string;
  htmlUrl: string;
  assets: ReleaseAssetInfo[];
  matchedAsset: ReleaseAssetInfo | null;
}

export type UpdateCheckStatus =
  | 'idle'
  | 'checking'
  | 'up_to_date'
  | 'update_available'
  | 'downloading'
  | 'verifying'
  | 'ready_to_install'
  | 'installing'
  | 'installed'
  | 'error';

export interface UpdateProgressEvent {
  stage: 'backup' | 'downloading' | 'verifying' | 'installing' | 'completed' | 'error';
  percent: number;
  downloadedBytes?: number;
  totalBytes?: number;
  message: string;
}

export interface PersistedUpdateState {
  lastCheckedAtIso: string | null;
  lastKnownLatestVersion: string | null;
  lastStatus: 'up_to_date' | 'update_available' | 'error' | null;
  lastError: string | null;
}

const UPDATE_STATE_STORAGE_KEY = 'nasim_auto_update_state_v1';

/**
 * مقایسه دقیق دو شماره نسخه Semantic Versioning (X.Y.Z)
 * خروجی: 1 اگر a > b، -1 اگر a < b، و 0 اگر برابر باشند
 */
export function compareSemverVersions(a: string, b: string): number {
  const parse = (raw: string): [number, number, number] => {
    const clean = String(raw || '0.0.0')
      .trim()
      .replace(/^v/i, '')
      .split('-')[0];
    const parts = clean.split('.').map((p) => {
      const n = parseInt(p, 10);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    });
    return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

export function isNewerVersion(candidateVersion: string, currentVersion: string): boolean {
  return compareSemverVersions(candidateVersion, currentVersion) > 0;
}

/**
 * استخراج هش SHA-256 معتبر ۶۴ کاراکتری هگز از فیلد digest گیت‌هاب
 */
export function extractSha256FromDigest(digest?: unknown): string | null {
  if (typeof digest !== 'string') return null;
  const cleaned = digest.trim().replace(/^sha256:/i, '').toLowerCase();
  return /^[0-9a-f]{64}$/.test(cleaned) ? cleaned : null;
}

/**
 * اعتبارسنجی سخت‌گیرانه آدرس فایل بروزرسانی — تنها آدرس HTTPS مخزن رسمی پروژه مجاز است
 */
export function validateOfficialUpdateUrl(rawUrl: string): {
  valid: boolean;
  normalizedUrl: string;
  error?: string;
} {
  const candidate = String(rawUrl || '').trim();
  if (!candidate) {
    return { valid: false, normalizedUrl: '', error: 'آدرس دریافت فایل بروزرسانی خالی است.' };
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:') {
      return { valid: false, normalizedUrl: '', error: 'دریافت بروزرسانی تنها از طریق اتصال امن HTTPS مجاز است.' };
    }
    if (parsed.username || parsed.password) {
      return { valid: false, normalizedUrl: '', error: 'ساختار آدرس دریافت فایل معتبر نیست.' };
    }
    if (parsed.port && parsed.port !== '443') {
      return { valid: false, normalizedUrl: '', error: 'پورت آدرس دریافت بروزرسانی استاندارد نیست.' };
    }
    const host = parsed.hostname.toLowerCase();
    const isOfficialGitHubRelease =
      host === 'github.com' &&
      parsed.pathname.toLowerCase().startsWith(
        `/${OFFICIAL_GITHUB_OWNER}/${OFFICIAL_GITHUB_REPO}/releases/download/`.toLowerCase()
      );

    if (!isOfficialGitHubRelease) {
      return {
        valid: false,
        normalizedUrl: '',
        error: 'آدرس فایل بروزرسانی متعلق به منبع رسمی منتشرکننده سامانه نسیم نیست و مسدود شد.',
      };
    }

    const fileName = parsed.pathname.split('/').pop() || '';
    if (!/^NasimPayroll-[A-Za-z0-9._-]+\.(apk|exe|html|zip)$/i.test(fileName)) {
      return {
        valid: false,
        normalizedUrl: '',
        error: 'نام فایل بروزرسانی با الگوی استاندارد بسته‌های رسمی سامانه نسیم مطابقت ندارد.',
      };
    }

    return { valid: true, normalizedUrl: parsed.toString() };
  } catch {
    return { valid: false, normalizedUrl: '', error: 'فرمت آدرس فایل بروزرسانی نامعتبر است.' };
  }
}

export function classifyReleaseAssetPlatform(
  fileName: string
): AppPlatformEnvironment | 'ios_archive' | 'other' {
  const lower = String(fileName || '').toLowerCase();
  if (lower.endsWith('.apk') && lower.includes('android')) return 'android_apk';
  if (lower.endsWith('.exe') && lower.includes('tauri')) return 'tauri_windows';
  if (lower.endsWith('.exe') && lower.includes('electron')) return 'electron_windows';
  if (lower.endsWith('.html') && (lower.includes('web') || lower.includes('html'))) {
    return 'web_or_standalone';
  }
  if (lower.endsWith('.zip') && (lower.includes('ios') || lower.includes('iphone'))) {
    return 'ios_archive';
  }
  return 'other';
}

export function selectReleaseAssetForPlatform(
  assets: ReleaseAssetInfo[],
  platform: AppPlatformEnvironment
): ReleaseAssetInfo | null {
  const exact = assets.find((a) => a.platform === platform);
  if (exact) return exact;
  if (platform === 'tauri_windows') {
    return assets.find((a) => a.name.toLowerCase().endsWith('.exe')) || null;
  }
  if (platform === 'electron_windows') {
    return assets.find((a) => a.name.toLowerCase().endsWith('.exe')) || null;
  }
  if (platform === 'android_apk') {
    return assets.find((a) => a.name.toLowerCase().endsWith('.apk')) || null;
  }
  return assets.find((a) => a.name.toLowerCase().endsWith('.html')) || null;
}

/**
 * تبدیل پاسخ خام API انتشار رسمی به ساختار استاندارد و ایمن
 */
export function parseOfficialReleasePayload(
  raw: unknown,
  platform: AppPlatformEnvironment
): OfficialReleaseInfo | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const tagName = String(obj.tag_name || obj.tagName || '').trim();
  const version = tagName.replace(/^v/i, '').trim();
  if (!/^\d+\.\d+\.\d+/.test(version)) return null;

  const rawAssets = Array.isArray(obj.assets) ? obj.assets : [];
  const assets: ReleaseAssetInfo[] = [];
  for (const item of rawAssets) {
    if (!item || typeof item !== 'object') continue;
    const a = item as Record<string, unknown>;
    const name = String(a.name || '').trim();
    const downloadUrl = String(a.browser_download_url || a.downloadUrl || '').trim();
    const urlCheck = validateOfficialUpdateUrl(downloadUrl);
    if (!name || !urlCheck.valid) continue;
    assets.push({
      name,
      downloadUrl: urlCheck.normalizedUrl,
      sizeBytes: Math.max(0, Number(a.size ?? a.sizeBytes) || 0),
      sha256: extractSha256FromDigest(a.digest ?? a.sha256),
      contentType: String(a.content_type || a.contentType || 'application/octet-stream'),
      platform: classifyReleaseAssetPlatform(name),
    });
  }

  const matchedAsset = selectReleaseAssetForPlatform(assets, platform);

  return {
    tagName: tagName.startsWith('v') ? tagName : `v${version}`,
    version,
    versionCode: computeVersionCode(version),
    title: String(obj.name || obj.title || `نسخه v${version}`).trim(),
    changelog: String(obj.body || obj.changelog || '').trim(),
    publishedAt: String(obj.published_at || obj.publishedAt || ''),
    htmlUrl: String(
      obj.html_url || obj.htmlUrl || `https://github.com/${OFFICIAL_GITHUB_OWNER}/${OFFICIAL_GITHUB_REPO}/releases/tag/v${version}`
    ),
    assets,
    matchedAsset,
  };
}

export function loadPersistedUpdateState(): PersistedUpdateState {
  const empty: PersistedUpdateState = {
    lastCheckedAtIso: null,
    lastKnownLatestVersion: null,
    lastStatus: null,
    lastError: null,
  };
  try {
    if (typeof window === 'undefined' || !window.localStorage) return empty;
    const raw = window.localStorage.getItem(UPDATE_STATE_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<PersistedUpdateState>;
    return {
      lastCheckedAtIso: typeof parsed.lastCheckedAtIso === 'string' ? parsed.lastCheckedAtIso : null,
      lastKnownLatestVersion:
        typeof parsed.lastKnownLatestVersion === 'string' ? parsed.lastKnownLatestVersion : null,
      lastStatus:
        parsed.lastStatus === 'up_to_date' ||
        parsed.lastStatus === 'update_available' ||
        parsed.lastStatus === 'error'
          ? parsed.lastStatus
          : null,
      lastError: typeof parsed.lastError === 'string' ? parsed.lastError : null,
    };
  } catch {
    return empty;
  }
}

export function savePersistedUpdateState(state: PersistedUpdateState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(UPDATE_STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota
  }
}

/**
 * محاسبه هش SHA-256 با Web Crypto API (در محیط مرورگر و Node 20+)
 */
export async function computeBufferSha256Hex(buffer: ArrayBuffer | Uint8Array): Promise<string | null> {
  try {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) return null;
    const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const hashBuf = await subtle.digest('SHA-256', copy.buffer);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

/**
 * اعتبارسنجی جامع فایل دریافتی پیش از نصب/ذخیره:
 * - بررسی اندازه غیرصفر و تطابق اندازه (در صورت وجود)
 * - بررسی ساختار باینری یا HTML متناسب با نوع فایل (APK=PK, EXE=MZ, HTML=<!doctype/<html + <script>)
 * - بررسی دقیق هش رمزنگاری SHA-256 در برابر مقدار مرجع منتشرشده
 */
export async function verifyDownloadedBufferIntegrity(params: {
  bytes: Uint8Array;
  fileName: string;
  expectedSha256?: string | null;
  expectedSizeBytes?: number;
}): Promise<{ valid: boolean; computedSha256: string | null; error?: string }> {
  const { bytes, fileName, expectedSha256, expectedSizeBytes } = params;
  if (!bytes || bytes.byteLength === 0) {
    return { valid: false, computedSha256: null, error: 'فایل بروزرسانی دریافت‌شده خالی یا ناقص است.' };
  }
  if (expectedSizeBytes && expectedSizeBytes > 0 && bytes.byteLength !== expectedSizeBytes) {
    return {
      valid: false,
      computedSha256: null,
      error: `حجم فایل دریافتی (${bytes.byteLength.toLocaleString('en-US')} بایت) با حجم اصلی بسته (${expectedSizeBytes.toLocaleString('en-US')} بایت) مطابقت ندارد و احتمال ناقص بودن دانلود وجود دارد.`,
    };
  }

  const lower = fileName.toLowerCase();
  if (lower.endsWith('.apk') || lower.endsWith('.zip')) {
    if (bytes.byteLength < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
      return {
        valid: false,
        computedSha256: null,
        error: 'ساختار بسته نصب اندروید (APK) معتبر نیست یا فایل آسیب دیده است.',
      };
    }
  } else if (lower.endsWith('.exe')) {
    if (bytes.byteLength < 2 || bytes[0] !== 0x4d || bytes[1] !== 0x5a) {
      return {
        valid: false,
        computedSha256: null,
        error: 'ساختار فایل نصبی ویندوز (EXE) معتبر نیست یا فایل خراب است.',
      };
    }
  } else if (lower.endsWith('.html')) {
    const decoder = new TextDecoder('utf-8', { fatal: false });
    const head = decoder.decode(bytes.subarray(0, Math.min(2048, bytes.byteLength))).toLowerCase();
    const tail = decoder
      .decode(bytes.subarray(Math.max(0, bytes.byteLength - 2048)))
      .toLowerCase();
    if (!head.includes('<html') || !tail.includes('</html>')) {
      return {
        valid: false,
        computedSha256: null,
        error: 'فایل نسخه وب مستقل (HTML) ناقص است و تگ‌های ساختاری آن تکمیل نشده‌اند.',
      };
    }
  }

  const computedSha256 = await computeBufferSha256Hex(bytes);
  if (expectedSha256) {
    const normalizedExpected = extractSha256FromDigest(expectedSha256);
    if (!normalizedExpected) {
      return {
        valid: false,
        computedSha256,
        error: 'امضای عددی (SHA-256) مرجع معتبر نیست.',
      };
    }
    if (!computedSha256 || computedSha256 !== normalizedExpected) {
      return {
        valid: false,
        computedSha256,
        error: 'عدم تطابق امضای SHA-256 فایل دریافت‌شده! به دلیل احتمال خرابی دانلود یا دستکاری، از نصب فایل جلوگیری شد.',
      };
    }
  }

  return { valid: true, computedSha256 };
}

export interface UpdateCheckResult {
  ok: boolean;
  hasUpdate: boolean;
  currentVersion: string;
  currentVersionCode: number;
  release: OfficialReleaseInfo | null;
  checkedAtIso: string;
  error?: string;
}

function canUseBackendUpdateProxy(): boolean {
  if (typeof window === 'undefined') return false;
  const proto = window.location?.protocol || '';
  return proto === 'http:' || proto === 'https:';
}

interface UpdateNativeWindow extends Window {
  NasimAndroidBridge?: {
    downloadAndInstallApkUpdate?: (
      downloadUrl: string,
      fileName: string,
      expectedSha256: string,
      expectedSizeBytes: number
    ) => string;
  };
  __nasimOnAndroidUpdateProgress?: (payloadJson: string) => void;
  electronAPI?: {
    downloadAndVerifyUpdate?: (payload: {
      downloadUrl: string;
      fileName: string;
      expectedSha256?: string | null;
      expectedSizeBytes?: number;
    }) => Promise<{
      ok: boolean;
      filePath?: string;
      sha256?: string;
      sizeBytes?: number;
      error?: string;
    }>;
    installDownloadedUpdate?: (filePath: string) => Promise<{ ok: boolean; error?: string }>;
    onUpdateProgress?: (cb: (ev: UpdateProgressEvent) => void) => () => void;
  };
  __TAURI__?: {
    core?: {
      invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
    };
  };
  __TAURI_INTERNALS__?: {
    invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
  };
}

/**
 * بررسی آنلاین وجود نسخه جدید از منبع رسمی انتشار سامانه نسیم
 */
export async function checkForAppUpdate(
  runtimeInfo: AppRuntimeVersionInfo,
  customFetch?: typeof fetch
): Promise<UpdateCheckResult> {
  const checkedAtIso = new Date().toISOString();
  const fetchImpl = customFetch || globalThis.fetch;

  if (typeof fetchImpl !== 'function') {
    const errMsg = 'ابزار شبکه برای بررسی بروزرسانی در این محیط در دسترس نیست.';
    savePersistedUpdateState({
      lastCheckedAtIso: checkedAtIso,
      lastKnownLatestVersion: null,
      lastStatus: 'error',
      lastError: errMsg,
    });
    return {
      ok: false,
      hasUpdate: false,
      currentVersion: runtimeInfo.versionName,
      currentVersionCode: runtimeInfo.versionCode,
      release: null,
      checkedAtIso,
      error: errMsg,
    };
  }

  const tryFetchJson = async (url: string, headers?: Record<string, string>) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    try {
      const resp = await fetchImpl(url, {
        method: 'GET',
        headers: {
          Accept: 'application/vnd.github+json, application/json',
          ...(headers || {}),
        },
        signal: controller.signal,
      });
      if (!resp.ok) {
        throw new Error(`HTTP_${resp.status}`);
      }
      return await resp.json();
    } finally {
      clearTimeout(timer);
    }
  };

  let rawPayload: unknown = null;
  let lastErrorCode = '';

  // ۱. در محیط وب متصل به سرور، ابتدا از مسیر استاندارد داخلی /api/updates/check استعلام می‌گیریم
  if (!customFetch && canUseBackendUpdateProxy() && runtimeInfo.platform === 'web_or_standalone') {
    try {
      const proxyRes = (await tryFetchJson('/api/updates/check')) as Record<string, unknown>;
      if (proxyRes && proxyRes.ok && proxyRes.release) {
        rawPayload = proxyRes.release;
      }
    } catch (err) {
      lastErrorCode = err instanceof Error ? err.message : '';
    }
  }

  // ۲. در اندروید، دسکتاپ (Tauri/Electron)، فایل HTML مستقل یا در صورت عدم دسترسی به پروکسی، مستقیم از منبع رسمی
  if (!rawPayload) {
    try {
      rawPayload = await tryFetchJson(OFFICIAL_GITHUB_LATEST_RELEASE_API);
    } catch (err) {
      lastErrorCode = err instanceof Error ? err.message : 'NETWORK_ERROR';
    }
  }

  if (!rawPayload) {
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const errMsg = isOffline
      ? 'اتصال اینترنت برقرار نیست. برنامه بدون هیچ اختلالی با نسخه فعلی به کار خود ادامه می‌دهد.'
      : lastErrorCode === 'HTTP_403'
      ? 'محدودیت موقت در استعلام نسخه جدید. لطفاً چند دقیقه دیگر مجدداً تلاش کنید.'
      : 'امکان برقراری ارتباط با سرور رسمی بروزرسانی وجود ندارد. لطفاً اتصال اینترنت خود را بررسی کرده و مجدداً تلاش کنید.';

    savePersistedUpdateState({
      lastCheckedAtIso: checkedAtIso,
      lastKnownLatestVersion: loadPersistedUpdateState().lastKnownLatestVersion,
      lastStatus: 'error',
      lastError: errMsg,
    });

    return {
      ok: false,
      hasUpdate: false,
      currentVersion: runtimeInfo.versionName,
      currentVersionCode: runtimeInfo.versionCode,
      release: null,
      checkedAtIso,
      error: errMsg,
    };
  }

  const parsed = parseOfficialReleasePayload(rawPayload, runtimeInfo.platform);
  if (!parsed) {
    const errMsg = 'اطلاعات نسخه دریافت‌شده از سرور معتبر نبود و برای حفظ امنیت نادیده گرفته شد.';
    savePersistedUpdateState({
      lastCheckedAtIso: checkedAtIso,
      lastKnownLatestVersion: null,
      lastStatus: 'error',
      lastError: errMsg,
    });
    return {
      ok: false,
      hasUpdate: false,
      currentVersion: runtimeInfo.versionName,
      currentVersionCode: runtimeInfo.versionCode,
      release: null,
      checkedAtIso,
      error: errMsg,
    };
  }

  const hasUpdate = isNewerVersion(parsed.version, runtimeInfo.versionName);
  savePersistedUpdateState({
    lastCheckedAtIso: checkedAtIso,
    lastKnownLatestVersion: parsed.version,
    lastStatus: hasUpdate ? 'update_available' : 'up_to_date',
    lastError: null,
  });

  return {
    ok: true,
    hasUpdate,
    currentVersion: runtimeInfo.versionName,
    currentVersionCode: runtimeInfo.versionCode,
    release: parsed,
    checkedAtIso,
  };
}

export interface DownloadAndInstallResult {
  ok: boolean;
  mode:
    | 'android_native_installer'
    | 'electron_native_installer'
    | 'tauri_native_installer'
    | 'web_file_saved'
    | 'web_browser_download';
  message: string;
  verifiedSha256?: string | null;
  directDownloadUrl?: string;
  error?: string;
}

function isBrowserFileProtocol(): boolean {
  try {
    return typeof window !== 'undefined' && window.location?.protocol === 'file:';
  } catch {
    return false;
  }
}

function extractReleaseTagFromOfficialUrl(normalizedUrl: string): string | null {
  const prefix = OFFICIAL_RELEASE_DOWNLOAD_PREFIX;
  if (!normalizedUrl.startsWith(prefix)) return null;
  const rest = normalizedUrl.slice(prefix.length);
  const tag = rest.split('/')[0] || '';
  return /^v\d+\.\d+\.\d+$/.test(tag) ? tag : null;
}

function triggerVerifiedBrowserDirectDownload(officialUrl: string, fileName: string): boolean {
  try {
    if (typeof document === 'undefined' || !document.body) return false;
    const link = document.createElement('a');
    link.href = officialUrl;
    link.download = fileName;
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    window.setTimeout(() => {
      try {
        document.body.removeChild(link);
      } catch {
        // ignore
      }
    }, 1000);
    return true;
  } catch {
    return false;
  }
}

/**
 * دریافت، اعتبارسنجی رمزنگاری (SHA-256) و اجرای نصب بدون حذف نسخه قبلی متناسب با هر پلتفرم
 */
export async function downloadAndInstallAppUpdate(params: {
  runtimeInfo: AppRuntimeVersionInfo;
  asset: ReleaseAssetInfo;
  onProgress?: (ev: UpdateProgressEvent) => void;
  onPrepareSafetyBackup?: () => Promise<void>;
  customFetch?: typeof fetch;
}): Promise<DownloadAndInstallResult> {
  const { runtimeInfo, asset, onProgress, onPrepareSafetyBackup, customFetch } = params;

  const urlCheck = validateOfficialUpdateUrl(asset.downloadUrl);
  if (!urlCheck.valid) {
    return {
      ok: false,
      mode: 'web_file_saved',
      message: '',
      error: urlCheck.error || 'آدرس دانلود معتبر نیست.',
    };
  }

  // ۱. تهیه نسخه پشتیبان ایمن و تضمینی پیش از شروع دانلود/نصب
  if (onPrepareSafetyBackup) {
    onProgress?.({
      stage: 'backup',
      percent: 5,
      message: 'در حال تهیه نسخه پشتیبان خودکار پیش از بروزرسانی جهت حفظ کامل داده‌ها...',
    });
    try {
      await onPrepareSafetyBackup();
    } catch {
      // ادامه فرآیند بدون توقف در صورت محدودیت فضای محلی؛ کپی IndexedDB پیش از مهاجرت نیز فعال است
    }
  }

  const win = typeof window !== 'undefined' ? (window as UpdateNativeWindow) : undefined;

  // ۲. اندروید بومی (APK In-Place Update با حفظ Package ID و امضای دائمی)
  if (
    runtimeInfo.platform === 'android_apk' &&
    win?.NasimAndroidBridge &&
    typeof win.NasimAndroidBridge.downloadAndInstallApkUpdate === 'function'
  ) {
    onProgress?.({
      stage: 'downloading',
      percent: 10,
      message: 'در حال دریافت بسته بروزرسانی اندروید در پس‌زمینه...',
    });

    return await new Promise<DownloadAndInstallResult>((resolve) => {
      win.__nasimOnAndroidUpdateProgress = (payloadJson: string) => {
        try {
          const ev = JSON.parse(payloadJson || '{}') as Record<string, unknown>;
          const stage = String(ev.stage || 'downloading') as UpdateProgressEvent['stage'];
          const percent = Math.max(0, Math.min(100, Number(ev.percent) || 0));
          const message = String(ev.message || '');
          onProgress?.({
            stage,
            percent,
            downloadedBytes: Number(ev.downloadedBytes) || undefined,
            totalBytes: Number(ev.totalBytes) || undefined,
            message,
          });
          if (stage === 'completed') {
            win.__nasimOnAndroidUpdateProgress = undefined;
            resolve({
              ok: true,
              mode: 'android_native_installer',
              verifiedSha256: typeof ev.sha256 === 'string' ? ev.sha256 : asset.sha256,
              message:
                message ||
                'فایل بروزرسانی اندروید با موفقیت دریافت و اعتبارسنجی شد. پنجره نصب بروزرسانی سیستم‌عامل برای جایگزینی مستقیم روی نسخه فعلی (بدون حذف اطلاعات) باز شد.',
            });
          } else if (stage === 'error') {
            win.__nasimOnAndroidUpdateProgress = undefined;
            resolve({
              ok: false,
              mode: 'android_native_installer',
              message: '',
              error: message || 'خطا در دریافت یا اعتبارسنجی بسته بروزرسانی اندروید.',
            });
          }
        } catch {
          // ignore malformed progress event
        }
      };

      try {
        const startRaw = win.NasimAndroidBridge!.downloadAndInstallApkUpdate!(
          urlCheck.normalizedUrl,
          asset.name,
          asset.sha256 || '',
          asset.sizeBytes || 0
        );
        const startObj = JSON.parse(startRaw || '{}') as Record<string, unknown>;
        if (startObj.started === false) {
          win.__nasimOnAndroidUpdateProgress = undefined;
          resolve({
            ok: false,
            mode: 'android_native_installer',
            message: '',
            error: String(startObj.error || 'شروع دانلود بروزرسانی اندروید ناموفق بود.'),
          });
        }
      } catch (err) {
        win.__nasimOnAndroidUpdateProgress = undefined;
        resolve({
          ok: false,
          mode: 'android_native_installer',
          message: '',
          error: err instanceof Error ? err.message : 'خطا در فراخوانی سرویس بروزرسانی اندروید.',
        });
      }
    });
  }

  // ۳. دسکتاپ ویندوز Electron (دانلود در پس‌زمینه + اعتبارسنجی SHA-256 + اجرای نصب‌کننده روی نسخه فعلی)
  if (
    runtimeInfo.platform === 'electron_windows' &&
    win?.electronAPI &&
    typeof win.electronAPI.downloadAndVerifyUpdate === 'function' &&
    typeof win.electronAPI.installDownloadedUpdate === 'function'
  ) {
    let unsubscribe: (() => void) | undefined;
    if (typeof win.electronAPI.onUpdateProgress === 'function') {
      unsubscribe = win.electronAPI.onUpdateProgress((ev) => {
        onProgress?.(ev);
      });
    }
    try {
      onProgress?.({
        stage: 'downloading',
        percent: 12,
        message: 'در حال دریافت فایل بروزرسانی نسخه دسکتاپ در پس‌زمینه...',
      });
      const dl = await win.electronAPI.downloadAndVerifyUpdate({
        downloadUrl: urlCheck.normalizedUrl,
        fileName: asset.name,
        expectedSha256: asset.sha256,
        expectedSizeBytes: asset.sizeBytes,
      });
      if (!dl.ok || !dl.filePath) {
        return {
          ok: false,
          mode: 'electron_native_installer',
          message: '',
          error: dl.error || 'دریافت یا اعتبارسنجی بسته بروزرسانی دسکتاپ ناموفق بود.',
        };
      }
      onProgress?.({
        stage: 'installing',
        percent: 95,
        message: 'فایل بروزرسانی تأیید شد. در حال اجرای نصب‌کننده جهت ارتقای مستقیم نسخه فعلی...',
      });
      const inst = await win.electronAPI.installDownloadedUpdate(dl.filePath);
      if (!inst.ok) {
        return {
          ok: false,
          mode: 'electron_native_installer',
          message: '',
          error: inst.error || 'خطا در اجرای فایل نصب بروزرسانی.',
        };
      }
      onProgress?.({
        stage: 'completed',
        percent: 100,
        message: 'نصب‌کننده نسخه جدید اجرا شد. پس از تکمیل، برنامه با نسخه جدید باز خواهد شد.',
      });
      return {
        ok: true,
        mode: 'electron_native_installer',
        verifiedSha256: dl.sha256 || asset.sha256,
        message:
          'نسخه جدید با موفقیت دریافت، اعتبارسنجی و نصب‌کننده مستقیم آن (بدون حذف داده‌ها) اجرا شد.',
      };
    } finally {
      unsubscribe?.();
    }
  }

  // ۴. دسکتاپ ویندوز Tauri 2 (دانلود در پس‌زمینه + اعتبارسنجی SHA-256 + اجرای نصب‌کننده NSIS روی نسخه فعلی)
  const tauriInvoke = win?.__TAURI__?.core?.invoke || win?.__TAURI_INTERNALS__?.invoke;
  if (runtimeInfo.platform === 'tauri_windows' && typeof tauriInvoke === 'function') {
    try {
      onProgress?.({
        stage: 'downloading',
        percent: 20,
        message: 'در حال دریافت و اعتبارسنجی بسته بروزرسانی نسخه دسکتاپ (Tauri)...',
      });
      const res = (await tauriInvoke('download_and_install_update', {
        downloadUrl: urlCheck.normalizedUrl,
        fileName: asset.name,
        expectedSha256: asset.sha256 || '',
        expectedSizeBytes: asset.sizeBytes || 0,
      })) as { ok?: boolean; sha256?: string; message?: string; error?: string };

      if (!res?.ok) {
        return {
          ok: false,
          mode: 'tauri_native_installer',
          message: '',
          error: res?.error || 'دریافت یا اعتبارسنجی فایل بروزرسانی ناموفق بود.',
        };
      }
      onProgress?.({
        stage: 'completed',
        percent: 100,
        message: 'فایل بروزرسانی تأیید و نصب‌کننده مستقیم اجرا شد.',
      });
      return {
        ok: true,
        mode: 'tauri_native_installer',
        verifiedSha256: res.sha256 || asset.sha256,
        message:
          res.message ||
          'بسته بروزرسانی با موفقیت دریافت، اعتبارسنجی و نصب‌کننده مستقیم آن (بدون حذف اطلاعات) اجرا شد.',
      };
    } catch (err) {
      return {
        ok: false,
        mode: 'tauri_native_installer',
        message: '',
        error: err instanceof Error ? err.message : 'خطا در اجرای بروزرسانی نسخه دسکتاپ.',
      };
    }
  }

  // ۵. نسخه وب / HTML مستقل آفلاین:
  // در فایل‌های HTML بازشده مستقیم از دیسک (file://)، مرورگرهای مدرن به دلیل سیاست امنیتی CORS
  // اجازه fetch مستقیم به سرور فایل‌های انتشار را نمی‌دهند؛ در این حالت پس از ذخیره بکاپ ایمن،
  // دانلود مستقیم از طریق مدیریت دانلود داخلی مرورگر روی آدرس رسمی تأییدشده آغاز می‌شود.
  if (!customFetch && isBrowserFileProtocol()) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return {
        ok: false,
        mode: 'web_browser_download',
        message: '',
        error: 'اتصال اینترنت برقرار نیست. نسخه فعلی بدون تغییر فعال است.',
      };
    }
    onProgress?.({
      stage: 'downloading',
      percent: 60,
      message: `در حال انتقال فایل رسمی (${asset.name}) به مدیریت دانلود مرورگر...`,
    });
    const triggered = triggerVerifiedBrowserDirectDownload(urlCheck.normalizedUrl, asset.name);
    onProgress?.({
      stage: 'completed',
      percent: 100,
      message: 'دریافت نسخه جدید از طریق مدیریت دانلود مرورگر آغاز شد.',
    });
    return {
      ok: true,
      mode: 'web_browser_download',
      directDownloadUrl: urlCheck.normalizedUrl,
      verifiedSha256: asset.sha256,
      message: triggered
        ? `دانلود فایل نسخه جدید (${asset.name}) از منبع رسمی در مدیریت دانلود مرورگر شما آغاز شد. پس از تکمیل دانلود، فایل جدید را باز کنید؛ نسخه پشتیبان ایمن شما ذخیره شده و اطلاعات قبلی دست‌نخورده باقی می‌مانند.`
        : `آدرس رسمی فایل نسخه جدید (${asset.name}) آماده است. برای دریافت فایل، روی دکمه «دانلود مستقیم فایل از مرورگر» کلیک کنید.`,
    };
  }

  const fetchImpl = customFetch || globalThis.fetch;
  if (typeof fetchImpl !== 'function') {
    return {
      ok: false,
      mode: 'web_file_saved',
      message: '',
      error: 'امکان دانلود فایل در این محیط فراهم نیست.',
    };
  }

  try {
    onProgress?.({
      stage: 'downloading',
      percent: 15,
      message: `در حال دریافت فایل نسخه جدید (${asset.name})...`,
    });

    // در محیط وب دارای سرور داخلی، از مسیر پروکسی ایمن /api/updates/download استفاده می‌کنیم تا محدودیت CORS مرورگر رخ ندهد
    const releaseTag = extractReleaseTagFromOfficialUrl(urlCheck.normalizedUrl);
    const effectiveDownloadUrl =
      !customFetch && canUseBackendUpdateProxy() && releaseTag
        ? `/api/updates/download?tag=${encodeURIComponent(releaseTag)}&file=${encodeURIComponent(asset.name)}`
        : urlCheck.normalizedUrl;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120000);
    let bytes: Uint8Array;
    try {
      const resp = await fetchImpl(effectiveDownloadUrl, { signal: controller.signal });
      if (!resp.ok) {
        throw new Error(`دریافت فایل از سرور ناموفق بود (کد ${resp.status}).`);
      }

      const total = Number(resp.headers.get('content-length')) || asset.sizeBytes || 0;
      if (resp.body && typeof resp.body.getReader === 'function') {
        const reader = resp.body.getReader();
        const chunks: Uint8Array[] = [];
        let received = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            received += value.byteLength;
            const pct = total > 0 ? Math.min(85, Math.round(15 + (received / total) * 70)) : 50;
            onProgress?.({
              stage: 'downloading',
              percent: pct,
              downloadedBytes: received,
              totalBytes: total || undefined,
              message: 'در حال دریافت فایل بروزرسانی در پس‌زمینه...',
            });
          }
        }
        bytes = new Uint8Array(received);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.byteLength;
        }
      } else {
        const ab = await resp.arrayBuffer();
        bytes = new Uint8Array(ab);
      }
    } finally {
      clearTimeout(timer);
    }

    onProgress?.({
      stage: 'verifying',
      percent: 90,
      message: 'در حال اعتبارسنجی صحت فایل و تطابق امضای SHA-256...',
    });

    const verification = await verifyDownloadedBufferIntegrity({
      bytes,
      fileName: asset.name,
      expectedSha256: asset.sha256,
      expectedSizeBytes: asset.sizeBytes,
    });

    if (!verification.valid) {
      return {
        ok: false,
        mode: 'web_file_saved',
        message: '',
        error: verification.error || 'فایل دریافت‌شده معتبر نیست و نصب متوقف شد.',
      };
    }

    if (typeof window !== 'undefined' && typeof Blob !== 'undefined') {
      const mime = asset.name.toLowerCase().endsWith('.html')
        ? 'text/html;charset=utf-8'
        : 'application/octet-stream';
      const copyBuf = new Uint8Array(bytes.byteLength);
      copyBuf.set(bytes);
      const blob = new Blob([copyBuf.buffer], { type: mime });
      const blobUrl = URL.createObjectURL(blob);
      try {
        await saveExportedFileCrossPlatform({
          blob,
          blobUrl,
          defaultFileName: asset.name,
          format: asset.name.toLowerCase().endsWith('.html') ? 'html' : 'json',
          mimeType: mime,
        });
      } finally {
        window.setTimeout(() => {
          try {
            URL.revokeObjectURL(blobUrl);
          } catch {
            // ignore
          }
        }, 15000);
      }
    }

    onProgress?.({
      stage: 'completed',
      percent: 100,
      message: 'فایل نسخه جدید با موفقیت دریافت و اعتبارسنجی شد.',
    });

    return {
      ok: true,
      mode: 'web_file_saved',
      verifiedSha256: verification.computedSha256,
      message: `فایل نسخه جدید (${asset.name}) با موفقیت دریافت، امضای SHA-256 آن تأیید و ذخیره شد. با باز کردن فایل جدید، تمام اطلاعات قبلی شما به صورت خودکار حفظ و بارگذاری می‌شوند.`,
    };
  } catch (err) {
    // اگر در مرورگر آنلاین روی میزبانی استاتیک، محدودیت CORS مانع fetch شد، از مدیریت دانلود رسمی مرورگر استفاده می‌کنیم
    const isBrowserOnline =
      !customFetch &&
      typeof window !== 'undefined' &&
      typeof document !== 'undefined' &&
      (typeof navigator === 'undefined' || navigator.onLine !== false);
    if (isBrowserOnline && err instanceof TypeError) {
      triggerVerifiedBrowserDirectDownload(urlCheck.normalizedUrl, asset.name);
      onProgress?.({
        stage: 'completed',
        percent: 100,
        message: 'دانلود فایل رسمی نسخه جدید به مدیریت دانلود مرورگر سپرده شد.',
      });
      return {
        ok: true,
        mode: 'web_browser_download',
        directDownloadUrl: urlCheck.normalizedUrl,
        verifiedSha256: asset.sha256,
        message: `دانلود فایل نسخه جدید (${asset.name}) در مدیریت دانلود مرورگر شما آغاز شد. پس از تکمیل دانلود، فایل جدید را باز کنید.`,
      };
    }

    return {
      ok: false,
      mode: 'web_file_saved',
      message: '',
      error:
        err instanceof Error
          ? `خطا در دریافت بروزرسانی: ${err.message} (نسخه فعلی بدون تغییر باقی ماند).`
          : 'قطع ارتباط یا خطا در دانلود فایل بروزرسانی؛ نسخه فعلی بدون تغییر به کار خود ادامه می‌دهد.',
    };
  }
}
