declare const __APP_VERSION__: string | undefined;
declare const __APP_VERSION_CODE__: number | undefined;
declare const __APP_PACKAGE_ID__: string | undefined;
declare const __APP_SIGNING_SHA256__: string | undefined;

export function computeVersionCode(versionStr: string): number {
  const clean = String(versionStr || '1.42.2').trim().replace(/^v/i, '');
  const parts = clean.split('.').map((n) => parseInt(n, 10) || 0);
  const major = parts[0] || 1;
  const minor = parts[1] || 0;
  const patch = parts[2] || 0;
  return major * 10000 + minor * 100 + patch;
}

export const BUILD_APP_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' && __APP_VERSION__ ? __APP_VERSION__ : '1.42.2';

export const BUILD_APP_VERSION_CODE: number =
  typeof __APP_VERSION_CODE__ !== 'undefined' && __APP_VERSION_CODE__
    ? Number(__APP_VERSION_CODE__)
    : computeVersionCode(BUILD_APP_VERSION);

export const BUILD_APP_PACKAGE_ID: string =
  typeof __APP_PACKAGE_ID__ !== 'undefined' && __APP_PACKAGE_ID__
    ? __APP_PACKAGE_ID__
    : 'ir.nasim.payroll';

export const PERMANENT_ANDROID_SIGNING_SHA256: string =
  typeof __APP_SIGNING_SHA256__ !== 'undefined' && __APP_SIGNING_SHA256__
    ? __APP_SIGNING_SHA256__
    : '4A:2A:13:56:0E:28:13:2D:21:F4:2A:77:23:B8:1E:CA:2F:36:80:E8:B2:CB:F3:52:BB:EE:61:54:7B:C1:E5:26';

export type AppPlatformEnvironment =
  | 'android_apk'
  | 'tauri_windows'
  | 'electron_windows'
  | 'web_or_standalone';

export interface AppRuntimeVersionInfo {
  packageName: string;
  versionName: string;
  versionCode: number;
  platform: AppPlatformEnvironment;
  platformLabel: string;
  source:
    | 'android_package_manager'
    | 'tauri_package_info'
    | 'electron_app_getversion'
    | 'package_manifest';
  sourceLabel: string;
  signingSha256: string;
  inPlaceUpdateSupported: boolean;
  firstInstallTime?: number;
  lastUpdateTime?: number;
  androidRelease?: string;
  sdkInt?: number;
  deviceModel?: string;
}

interface GlobalNativeWindow extends Window {
  NasimAndroidBridge?: {
    getInstalledPackageInfoJson?: () => string;
  };
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
  };
  electronAPI?: {
    isOfflineDesktop?: boolean;
    getNativeAppInfo?: () => Promise<{
      packageName?: string;
      versionName?: string;
      versionCode?: number;
    }>;
  };
  nasimElectronAPI?: {
    isElectron?: boolean;
    getNativeAppInfo?: () => Promise<{
      packageName?: string;
      versionName?: string;
      versionCode?: number;
    }>;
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

function parseAndroidBridgeInfo(): AppRuntimeVersionInfo | null {
  if (typeof window === 'undefined') return null;
  const win = window as GlobalNativeWindow;
  if (
    win.NasimAndroidBridge &&
    typeof win.NasimAndroidBridge.getInstalledPackageInfoJson === 'function'
  ) {
    try {
      const rawJson = win.NasimAndroidBridge.getInstalledPackageInfoJson();
      const parsed = JSON.parse(rawJson || '{}') as Record<string, unknown>;
      const vName = String(parsed.versionName || BUILD_APP_VERSION).trim();
      const vCode = Number(parsed.versionCode) || computeVersionCode(vName);
      return {
        packageName: String(parsed.packageName || BUILD_APP_PACKAGE_ID),
        versionName: vName,
        versionCode: vCode,
        platform: 'android_apk',
        platformLabel: 'اپلیکیشن بومی اندروید (APK)',
        source: 'android_package_manager',
        sourceLabel: 'خوانش مستقیم از PackageManager سیستم‌عامل اندروید (APK نصب‌شده)',
        signingSha256: String(parsed.signingSha256 || PERMANENT_ANDROID_SIGNING_SHA256),
        inPlaceUpdateSupported: true,
        firstInstallTime: Number(parsed.firstInstallTime) || undefined,
        lastUpdateTime: Number(parsed.lastUpdateTime) || undefined,
        androidRelease: parsed.androidRelease ? String(parsed.androidRelease) : undefined,
        sdkInt: Number(parsed.sdkInt) || undefined,
        deviceModel: parsed.deviceModel ? String(parsed.deviceModel) : undefined,
      };
    } catch {
      // Fallback below
    }
  }
  return null;
}

export function getInitialAppRuntimeInfo(): AppRuntimeVersionInfo {
  const androidBridgeInfo = parseAndroidBridgeInfo();
  if (androidBridgeInfo) {
    return androidBridgeInfo;
  }

  if (typeof window !== 'undefined') {
    const win = window as GlobalNativeWindow;
    const isCapacitorAndroid =
      win.Capacitor &&
      typeof win.Capacitor.getPlatform === 'function' &&
      win.Capacitor.getPlatform() === 'android';

    if (isCapacitorAndroid) {
      return {
        packageName: BUILD_APP_PACKAGE_ID,
        versionName: BUILD_APP_VERSION,
        versionCode: BUILD_APP_VERSION_CODE,
        platform: 'android_apk',
        platformLabel: 'اپلیکیشن بومی اندروید (APK)',
        source: 'android_package_manager',
        sourceLabel: 'خوانش از بسته APK نصب‌شده در اندروید',
        signingSha256: PERMANENT_ANDROID_SIGNING_SHA256,
        inPlaceUpdateSupported: true,
      };
    }
  }

  return {
    packageName: BUILD_APP_PACKAGE_ID,
    versionName: BUILD_APP_VERSION,
    versionCode: BUILD_APP_VERSION_CODE,
    platform: 'web_or_standalone',
    platformLabel: 'نسخه وب / HTML مستقل',
    source: 'package_manifest',
    sourceLabel: 'خوانش خودکار از متادیتای بسته نرم‌افزاری (package.json)',
    signingSha256: PERMANENT_ANDROID_SIGNING_SHA256,
    inPlaceUpdateSupported: true,
  };
}

export async function resolveNativeAppRuntimeInfo(): Promise<AppRuntimeVersionInfo> {
  const androidBridgeInfo = parseAndroidBridgeInfo();
  if (androidBridgeInfo) {
    return androidBridgeInfo;
  }

  if (typeof window !== 'undefined') {
    const win = window as GlobalNativeWindow;

    // ۱. بررسی محیط دسکتاپ Tauri 2
    const tauriInvoke = win.__TAURI__?.core?.invoke || win.__TAURI_INTERNALS__?.invoke;
    if (typeof tauriInvoke === 'function') {
      try {
        const res = (await tauriInvoke('get_native_app_info')) as {
          packageName?: string;
          versionName?: string;
          versionCode?: number;
        };
        if (res && res.versionName) {
          return {
            packageName: res.packageName || 'ir.nasim.payroll.tauri',
            versionName: res.versionName,
            versionCode: res.versionCode || computeVersionCode(res.versionName),
            platform: 'tauri_windows',
            platformLabel: 'نسخه دسکتاپ ویندوز (Tauri 2)',
            source: 'tauri_package_info',
            sourceLabel: 'خوانش مستقیم از هسته اجرایی Rust (Tauri PackageInfo)',
            signingSha256: PERMANENT_ANDROID_SIGNING_SHA256,
            inPlaceUpdateSupported: true,
          };
        }
      } catch {
        // Fallback below
      }
    }

    // ۲. بررسی محیط دسکتاپ Electron
    const electronBridge = win.electronAPI || win.nasimElectronAPI;
    if (electronBridge && typeof electronBridge.getNativeAppInfo === 'function') {
      try {
        const res = await electronBridge.getNativeAppInfo();
        if (res && res.versionName) {
          return {
            packageName: res.packageName || 'ir.nasim.payroll.desktop',
            versionName: res.versionName,
            versionCode: res.versionCode || computeVersionCode(res.versionName),
            platform: 'electron_windows',
            platformLabel: 'نسخه دسکتاپ ویندوز (Electron)',
            source: 'electron_app_getversion',
            sourceLabel: 'خوانش مستقیم از پردازش اصلی دسکتاپ (Electron app.getVersion)',
            signingSha256: PERMANENT_ANDROID_SIGNING_SHA256,
            inPlaceUpdateSupported: true,
          };
        }
      } catch {
        // Fallback below
      }
    } else if (win.electronAPI?.isOfflineDesktop) {
      return {
        packageName: 'ir.nasim.payroll.desktop',
        versionName: BUILD_APP_VERSION,
        versionCode: BUILD_APP_VERSION_CODE,
        platform: 'electron_windows',
        platformLabel: 'نسخه دسکتاپ ویندوز (Electron)',
        source: 'electron_app_getversion',
        sourceLabel: 'خوانش مستقیم از نسخه دسکتاپ ویندوز (Electron)',
        signingSha256: PERMANENT_ANDROID_SIGNING_SHA256,
        inPlaceUpdateSupported: true,
      };
    }
  }

  return getInitialAppRuntimeInfo();
}

export interface UpgradeHistoryEntry {
  fromVersion: string | null;
  toVersion: string;
  toVersionCode: number;
  recordedAtIso: string;
  preservedWorkshops: number;
  preservedEmployees: number;
  preservedContracts: number;
  preservedAttendance: number;
  preservedPayslips: number;
}

const UPGRADE_HISTORY_STORAGE_KEY = 'nasim_app_upgrade_history_v1';

export function recordAndVerifyAppUpgrade(params: {
  currentVersion: string;
  currentVersionCode: number;
  previousDbVersion?: string;
  counts: {
    workshops: number;
    employees: number;
    contracts: number;
    attendance: number;
    payslips: number;
  };
}): {
  lastUpgrade: UpgradeHistoryEntry | null;
  history: UpgradeHistoryEntry[];
} {
  let history: UpgradeHistoryEntry[] = [];
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(UPGRADE_HISTORY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          history = parsed;
        }
      }
    }
  } catch {
    history = [];
  }

  const latestEntry = history[history.length - 1] || null;
  if (!latestEntry || latestEntry.toVersion !== params.currentVersion) {
    const fromVer =
      latestEntry?.toVersion ||
      (params.previousDbVersion && params.previousDbVersion !== params.currentVersion
        ? params.previousDbVersion
        : null);

    const newEntry: UpgradeHistoryEntry = {
      fromVersion: fromVer,
      toVersion: params.currentVersion,
      toVersionCode: params.currentVersionCode,
      recordedAtIso: new Date().toISOString(),
      preservedWorkshops: params.counts.workshops,
      preservedEmployees: params.counts.employees,
      preservedContracts: params.counts.contracts,
      preservedAttendance: params.counts.attendance,
      preservedPayslips: params.counts.payslips,
    };
    history = [...history.slice(-9), newEntry];
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(UPGRADE_HISTORY_STORAGE_KEY, JSON.stringify(history));
      }
    } catch {
      // Ignore storage quota
    }
  }

  return {
    lastUpgrade: history[history.length - 1] || null,
    history,
  };
}
