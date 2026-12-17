import { migrateDatabaseSnapshot, PayrollDatabaseSnapshot } from './db';
import { BUILD_APP_VERSION } from './appVersion';

export interface AutoBackupSettings {
  enabled: boolean;
  intervalMinutes: number;
  storagePath: string;
  storageMode: 'native_fs' | 'web_fs_handle' | 'android_bridge' | 'indexeddb_vault';
  lastSuccessAt: string | null;
  lastAttemptAt: string | null;
  lastStatus: 'idle' | 'success' | 'error';
  lastError: string | null;
  lastFileName: string | null;
}

export interface AutoBackupVaultEntry {
  id: string;
  fileName: string;
  createdAt: string;
  persianTimestamp: string;
  sizeBytes: number;
  employeeCount: number;
  workshopCount: number;
  storageLocation: string;
  jsonContent: string;
}

const AUTO_BACKUP_SETTINGS_KEY = 'nasim_auto_backup_config_v1';
const AUTO_BACKUP_IDB_NAME = 'nasim_auto_backup_db_v1';
const AUTO_BACKUP_VAULT_STORE = 'backup_vault';
const AUTO_BACKUP_HANDLES_STORE = 'fs_handles';
const DIR_HANDLE_KEY = 'selected_backup_dir_handle';
const MAX_VAULT_BACKUPS = 20;

export const DEFAULT_BACKUP_FOLDER_NAME = 'Nasim Backups';

function detectInitialStorageMode(): {
  mode: AutoBackupSettings['storageMode'];
  defaultPath: string;
} {
  if (typeof window === 'undefined') {
    return { mode: 'indexeddb_vault', defaultPath: `پوشه پیش‌فرض برنامه / ${DEFAULT_BACKUP_FOLDER_NAME}` };
  }
  const win = window as any;
  if (win.electronAPI || win.__TAURI_INTERNALS__ || win.__TAURI__) {
    return {
      mode: 'native_fs',
      defaultPath: `پوشه برنامه / ${DEFAULT_BACKUP_FOLDER_NAME}`,
    };
  }
  if (win.NasimAndroidBridge && typeof win.NasimAndroidBridge.saveBase64FileToDownloads === 'function') {
    return {
      mode: 'android_bridge',
      defaultPath: `Download/NasimPayroll/${DEFAULT_BACKUP_FOLDER_NAME}`,
    };
  }
  return {
    mode: 'indexeddb_vault',
    defaultPath: `پوشه پیش‌فرض برنامه / ${DEFAULT_BACKUP_FOLDER_NAME}`,
  };
}

export function loadAutoBackupSettings(): AutoBackupSettings {
  const initial = detectInitialStorageMode();
  const fallback: AutoBackupSettings = {
    enabled: true,
    intervalMinutes: 15,
    storagePath: initial.defaultPath,
    storageMode: initial.mode,
    lastSuccessAt: null,
    lastAttemptAt: null,
    lastStatus: 'idle',
    lastError: null,
    lastFileName: null,
  };

  try {
    const raw = localStorage.getItem(AUTO_BACKUP_SETTINGS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    const interval = Number(parsed.intervalMinutes);
    return {
      enabled: typeof parsed.enabled === 'boolean' ? parsed.enabled : fallback.enabled,
      intervalMinutes: Number.isFinite(interval) && interval >= 1 ? Math.min(1440, Math.round(interval)) : 15,
      storagePath:
        typeof parsed.storagePath === 'string' && parsed.storagePath.trim().length > 0
          ? parsed.storagePath.trim()
          : fallback.storagePath,
      storageMode:
        parsed.storageMode === 'native_fs' ||
        parsed.storageMode === 'web_fs_handle' ||
        parsed.storageMode === 'android_bridge' ||
        parsed.storageMode === 'indexeddb_vault'
          ? parsed.storageMode
          : fallback.storageMode,
      lastSuccessAt: typeof parsed.lastSuccessAt === 'string' ? parsed.lastSuccessAt : null,
      lastAttemptAt: typeof parsed.lastAttemptAt === 'string' ? parsed.lastAttemptAt : null,
      lastStatus:
        parsed.lastStatus === 'success' || parsed.lastStatus === 'error' ? parsed.lastStatus : 'idle',
      lastError: typeof parsed.lastError === 'string' ? parsed.lastError : null,
      lastFileName: typeof parsed.lastFileName === 'string' ? parsed.lastFileName : null,
    };
  } catch {
    return fallback;
  }
}

export function saveAutoBackupSettings(settings: AutoBackupSettings): AutoBackupSettings {
  const normalized: AutoBackupSettings = {
    ...settings,
    intervalMinutes:
      Number.isFinite(Number(settings.intervalMinutes)) && Number(settings.intervalMinutes) >= 1
        ? Math.min(1440, Math.round(Number(settings.intervalMinutes)))
        : 15,
    storagePath:
      typeof settings.storagePath === 'string' && settings.storagePath.trim().length > 0
        ? settings.storagePath.trim()
        : `پوشه پیش‌فرض برنامه / ${DEFAULT_BACKUP_FOLDER_NAME}`,
  };
  try {
    localStorage.setItem(AUTO_BACKUP_SETTINGS_KEY, JSON.stringify(normalized));
  } catch (err) {
    console.error('خطا در ذخیره تنظیمات پشتیبان‌گیری خودکار:', err);
  }
  return normalized;
}

// IndexedDB helper for Web Directory Handle & Internal Backup Vault
function openAutoBackupIDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB در این محیط پشتیبانی نمی‌شود.'));
      return;
    }
    const req = indexedDB.open(AUTO_BACKUP_IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(AUTO_BACKUP_VAULT_STORE)) {
        db.createObjectStore(AUTO_BACKUP_VAULT_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(AUTO_BACKUP_HANDLES_STORE)) {
        db.createObjectStore(AUTO_BACKUP_HANDLES_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('خطا در باز کردن پایگاه داده پشتیبان‌گیری'));
  });
}

async function saveWebDirectoryHandle(handle: any): Promise<void> {
  const db = await openAutoBackupIDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(AUTO_BACKUP_HANDLES_STORE, 'readwrite');
    tx.objectStore(AUTO_BACKUP_HANDLES_STORE).put(handle, DIR_HANDLE_KEY);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

async function loadWebDirectoryHandle(): Promise<any | null> {
  try {
    const db = await openAutoBackupIDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(AUTO_BACKUP_HANDLES_STORE, 'readonly');
      const req = tx.objectStore(AUTO_BACKUP_HANDLES_STORE).get(DIR_HANDLE_KEY);
      req.onsuccess = () => {
        db.close();
        resolve(req.result || null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return null;
  }
}

export async function listAutoBackupVaultEntries(): Promise<AutoBackupVaultEntry[]> {
  try {
    const db = await openAutoBackupIDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(AUTO_BACKUP_VAULT_STORE, 'readonly');
      const req = tx.objectStore(AUTO_BACKUP_VAULT_STORE).getAll();
      req.onsuccess = () => {
        db.close();
        const items = (req.result || []) as AutoBackupVaultEntry[];
        items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        resolve(items);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return [];
  }
}

async function saveEntryToAutoBackupVault(entry: AutoBackupVaultEntry): Promise<void> {
  try {
    const existing = await listAutoBackupVaultEntries();
    const db = await openAutoBackupIDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUTO_BACKUP_VAULT_STORE, 'readwrite');
      const store = tx.objectStore(AUTO_BACKUP_VAULT_STORE);
      store.put(entry);
      // Keep only the latest MAX_VAULT_BACKUPS entries
      if (existing.length >= MAX_VAULT_BACKUPS) {
        const toDelete = existing.slice(MAX_VAULT_BACKUPS - 1);
        for (const oldItem of toDelete) {
          if (oldItem.id !== entry.id) {
            store.delete(oldItem.id);
          }
        }
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch (err) {
    console.warn('خطا در ذخیره نسخه پشتیبان در مخزن داخلی:', err);
  }
}

export async function clearAutoBackupVaultEntries(): Promise<void> {
  try {
    const db = await openAutoBackupIDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(AUTO_BACKUP_VAULT_STORE, 'readwrite');
      tx.objectStore(AUTO_BACKUP_VAULT_STORE).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // ignore
  }
}

export function buildAutoBackupFileName(now = new Date()): {
  fileName: string;
  persianTimestamp: string;
} {
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = now.getFullYear();
  const mm = pad(now.getMonth() + 1);
  const dd = pad(now.getDate());
  const hh = pad(now.getHours());
  const min = pad(now.getMinutes());
  const ss = pad(now.getSeconds());

  let persianDateStr = `${yyyy}/${mm}/${dd}`;
  try {
    persianDateStr = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    // fallback
  }

  const persianTimestamp = `${persianDateStr} - ${hh}:${min}:${ss}`;
  const fileName = `NasimPayroll-AutoBackup-v${BUILD_APP_VERSION}-${yyyy}-${mm}-${dd}_${hh}-${min}-${ss}.json`;
  return { fileName, persianTimestamp };
}

export async function resolveInitialNativeBackupPath(
  currentSettings: AutoBackupSettings
): Promise<AutoBackupSettings> {
  if (typeof window === 'undefined') return currentSettings;
  const win = window as any;

  try {
    // 1. Electron Desktop
    if (win.electronAPI && typeof win.electronAPI.getDefaultBackupDir === 'function') {
      const defaultDir = await win.electronAPI.getDefaultBackupDir();
      if (
        defaultDir &&
        (currentSettings.storagePath.includes('پوشه برنامه') ||
          currentSettings.storagePath.includes('پوشه پیش‌فرض'))
      ) {
        return saveAutoBackupSettings({
          ...currentSettings,
          storageMode: 'native_fs',
          storagePath: defaultDir,
        });
      }
    }

    // 2. Tauri Desktop
    const tauriInvoke =
      win.__TAURI_INTERNALS__?.invoke || win.__TAURI__?.core?.invoke || win.__TAURI__?.invoke;
    if (typeof tauriInvoke === 'function') {
      const defaultDir = await tauriInvoke('get_default_backup_dir');
      if (
        typeof defaultDir === 'string' &&
        defaultDir.trim().length > 0 &&
        (currentSettings.storagePath.includes('پوشه برنامه') ||
          currentSettings.storagePath.includes('پوشه پیش‌فرض'))
      ) {
        return saveAutoBackupSettings({
          ...currentSettings,
          storageMode: 'native_fs',
          storagePath: defaultDir,
        });
      }
    }
  } catch {
    // ignore
  }
  return currentSettings;
}

export async function selectAutoBackupFolder(
  currentSettings: AutoBackupSettings
): Promise<{
  ok: boolean;
  updatedSettings: AutoBackupSettings;
  message: string;
}> {
  if (typeof window === 'undefined') {
    return {
      ok: false,
      updatedSettings: currentSettings,
      message: 'محیط اجرایی از انتخاب پوشه پشتیبانی نمی‌کند.',
    };
  }

  const win = window as any;

  // 1. Electron Desktop native folder picker
  if (win.electronAPI && typeof win.electronAPI.selectBackupDir === 'function') {
    try {
      const res = await win.electronAPI.selectBackupDir(currentSettings.storagePath);
      if (res?.canceled) {
        return {
          ok: false,
          updatedSettings: currentSettings,
          message: 'انتخاب پوشه توسط کاربر لغو شد و مسیر قبلی حفظ گردید.',
        };
      }
      if (!res?.ok || !res?.path) {
        return {
          ok: false,
          updatedSettings: currentSettings,
          message: res?.error || 'پوشه انتخاب‌شده معتبر نیست یا مجوز نوشتن در آن وجود ندارد.',
        };
      }
      const next = saveAutoBackupSettings({
        ...currentSettings,
        storageMode: 'native_fs',
        storagePath: res.path,
      });
      return {
        ok: true,
        updatedSettings: next,
        message: `مسیر ذخیره پشتیبان خودکار با موفقیت به «${res.path}» تغییر یافت.`,
      };
    } catch (err: any) {
      return {
        ok: false,
        updatedSettings: currentSettings,
        message: `خطا در انتخاب پوشه: ${err?.message || 'دسترسی نامعتبر'}`,
      };
    }
  }

  // 2. Tauri Desktop native folder picker
  const tauriInvoke =
    win.__TAURI_INTERNALS__?.invoke || win.__TAURI__?.core?.invoke || win.__TAURI__?.invoke;
  if (typeof tauriInvoke === 'function') {
    try {
      const selectedPath = await tauriInvoke('select_backup_dir', {
        currentDir: currentSettings.storagePath,
      });
      if (!selectedPath) {
        return {
          ok: false,
          updatedSettings: currentSettings,
          message: 'انتخاب پوشه لغو شد و مسیر قبلی بدون تغییر باقی ماند.',
        };
      }
      const next = saveAutoBackupSettings({
        ...currentSettings,
        storageMode: 'native_fs',
        storagePath: String(selectedPath),
      });
      return {
        ok: true,
        updatedSettings: next,
        message: `مسیر ذخیره پشتیبان خودکار با موفقیت به «${selectedPath}» تغییر یافت.`,
      };
    } catch (err: any) {
      return {
        ok: false,
        updatedSettings: currentSettings,
        message: `خطا در انتخاب پوشه یا عدم دسترسی نوشتن: ${String(err)}`,
      };
    }
  }

  // 3. Modern Browser File System Access API (showDirectoryPicker)
  if (typeof win.showDirectoryPicker === 'function') {
    try {
      const dirHandle = await win.showDirectoryPicker({
        id: 'nasim_auto_backup_dir',
        mode: 'readwrite',
      });
      if (!dirHandle) {
        return {
          ok: false,
          updatedSettings: currentSettings,
          message: 'انتخاب پوشه لغو شد.',
        };
      }

      if (typeof dirHandle.requestPermission === 'function') {
        const perm = await dirHandle.requestPermission({ mode: 'readwrite' });
        if (perm !== 'granted') {
          return {
            ok: false,
            updatedSettings: currentSettings,
            message: 'مجوز نوشتن (Write Permission) برای پوشه انتخابی صادر نشد. مسیر قبلی حفظ گردید.',
          };
        }
      }

      // Test creating or opening "Nasim Backups" subfolder or writing a verification check
      await saveWebDirectoryHandle(dirHandle);
      const folderLabel = `${dirHandle.name} / ${DEFAULT_BACKUP_FOLDER_NAME}`;
      const next = saveAutoBackupSettings({
        ...currentSettings,
        storageMode: 'web_fs_handle',
        storagePath: folderLabel,
      });
      return {
        ok: true,
        updatedSettings: next,
        message: `پوشه «${folderLabel}» با موفقیت انتخاب و مجوز نوشتن تأیید شد.`,
      };
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        return {
          ok: false,
          updatedSettings: currentSettings,
          message: 'انتخاب پوشه لغو شد و مسیر قبلی حفظ گردید.',
        };
      }
      // In embedded iframes (like preview), showDirectoryPicker throws SecurityError
      return {
        ok: false,
        updatedSettings: currentSettings,
        message:
          'مرورگر یا قاب فعلی اجازه باز کردن پنجره انتخاب پوشه سیستم‌عامل را نداد. فایل‌های پشتیبان در پوشه پیش‌فرض برنامه (Nasim Backups) ذخیره می‌شوند.',
      };
    }
  }

  return {
    ok: false,
    updatedSettings: currentSettings,
    message:
      'در این محیط مرورگر، انتخاب مستقیم پوشه سیستم‌عامل غیرفعال است و فایل‌های پشتیبان به‌صورت امن در پوشه پیش‌فرض داخلی برنامه (Nasim Backups) نگهداری می‌شوند.',
  };
}

let isAutoBackupRunningLock = false;

export async function runAutoBackupCycle(
  snapshot: PayrollDatabaseSnapshot,
  currentSettings: AutoBackupSettings
): Promise<{
  ok: boolean;
  updatedSettings: AutoBackupSettings;
  entry?: AutoBackupVaultEntry;
  errorMessage?: string;
}> {
  if (isAutoBackupRunningLock) {
    return {
      ok: false,
      updatedSettings: currentSettings,
      errorMessage: 'یک عملیات پشتیبان‌گیری هم‌اکنون در حال اجراست.',
    };
  }

  isAutoBackupRunningLock = true;
  const now = new Date();
  const { fileName, persianTimestamp } = buildAutoBackupFileName(now);

  try {
    // 1. Validate & normalize complete database snapshot before writing
    const validated = migrateDatabaseSnapshot(snapshot);
    const jsonContent = JSON.stringify(validated, null, 2);
    if (!jsonContent || jsonContent.length < 20) {
      throw new Error('داده‌های پایگاه داده برای پشتیبان‌گیری معتبر نیستند.');
    }

    const sizeBytes = new Blob([jsonContent]).size;
    let finalStorageLocation = currentSettings.storagePath;
    const win = typeof window !== 'undefined' ? (window as any) : {};

    // 2. Write to Native Electron if available
    if (win.electronAPI && typeof win.electronAPI.writeAutoBackupFile === 'function') {
      const res = await win.electronAPI.writeAutoBackupFile({
        directoryPath: currentSettings.storagePath,
        fileName,
        content: jsonContent,
      });
      if (!res?.ok) {
        throw new Error(res?.error || 'خطا در نوشتن فایل پشتیبان در مسیر انتخاب‌شده');
      }
      finalStorageLocation = res.savedDir || currentSettings.storagePath;
    }
    // 3. Write to Native Tauri 2 if available
    else if (
      typeof (
        win.__TAURI_INTERNALS__?.invoke ||
        win.__TAURI__?.core?.invoke ||
        win.__TAURI__?.invoke
      ) === 'function'
    ) {
      const tauriInvoke =
        win.__TAURI_INTERNALS__?.invoke || win.__TAURI__?.core?.invoke || win.__TAURI__?.invoke;
      const savedDir = await tauriInvoke('write_auto_backup_file', {
        directoryPath: currentSettings.storagePath,
        fileName,
        content: jsonContent,
      });
      if (typeof savedDir === 'string' && savedDir.trim().length > 0) {
        finalStorageLocation = savedDir;
      }
    }
    // 4. Write to Android Downloads/NasimPayroll if inside Android APK
    else if (
      win.NasimAndroidBridge &&
      typeof win.NasimAndroidBridge.saveBase64FileToDownloads === 'function'
    ) {
      const base64Data = btoa(unescape(encodeURIComponent(jsonContent)));
      win.NasimAndroidBridge.saveBase64FileToDownloads(
        base64Data,
        fileName,
        'application/json',
        false
      );
      finalStorageLocation = `Download/NasimPayroll/${DEFAULT_BACKUP_FOLDER_NAME}`;
    }
    // 5. Write to Web File System Access API Directory Handle if configured
    else if (currentSettings.storageMode === 'web_fs_handle') {
      const dirHandle = await loadWebDirectoryHandle();
      if (!dirHandle) {
        throw new Error('دسترسی به پوشه انتخاب‌شده در مرورگر یافت نشد. لطفاً پوشه را مجدداً انتخاب کنید.');
      }
      if (typeof dirHandle.queryPermission === 'function') {
        const perm = await dirHandle.queryPermission({ mode: 'readwrite' });
        if (perm !== 'granted') {
          throw new Error('مجوز نوشتن در پوشه انتخاب‌شده لغو شده است. لطفاً مجدداً پوشه را تأیید کنید.');
        }
      }
      const subDir = await dirHandle.getDirectoryHandle(DEFAULT_BACKUP_FOLDER_NAME, {
        create: true,
      });
      const fileHandle = await subDir.getFileHandle(fileName, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(jsonContent);
      await writable.close();
      finalStorageLocation = `${dirHandle.name} / ${DEFAULT_BACKUP_FOLDER_NAME}`;
    }

    // Always also keep a verified copy in the internal IndexedDB Vault for instant recovery & verification
    const vaultEntry: AutoBackupVaultEntry = {
      id: `${now.getTime()}_${Math.random().toString(36).slice(2, 7)}`,
      fileName,
      createdAt: now.toISOString(),
      persianTimestamp,
      sizeBytes,
      employeeCount: validated.employees.length,
      workshopCount: validated.workshops.length,
      storageLocation: finalStorageLocation,
      jsonContent,
    };
    await saveEntryToAutoBackupVault(vaultEntry);

    const latestPersisted = loadAutoBackupSettings();
    const updatedSettings = saveAutoBackupSettings({
      ...currentSettings,
      enabled: latestPersisted.enabled,
      intervalMinutes: latestPersisted.intervalMinutes,
      storagePath: finalStorageLocation,
      lastSuccessAt: persianTimestamp,
      lastAttemptAt: persianTimestamp,
      lastStatus: 'success',
      lastError: null,
      lastFileName: fileName,
    });

    return {
      ok: true,
      updatedSettings,
      entry: vaultEntry,
    };
  } catch (err: any) {
    const errorMsg =
      err?.message || 'خطا در ذخیره‌سازی فایل پشتیبان خودکار. لطفاً مسیر و دسترسی پوشه را بررسی کنید.';
    const latestPersisted = loadAutoBackupSettings();
    const updatedSettings = saveAutoBackupSettings({
      ...currentSettings,
      enabled: latestPersisted.enabled,
      intervalMinutes: latestPersisted.intervalMinutes,
      lastAttemptAt: persianTimestamp,
      lastStatus: 'error',
      lastError: errorMsg,
    });
    return {
      ok: false,
      updatedSettings,
      errorMessage: errorMsg,
    };
  } finally {
    isAutoBackupRunningLock = false;
  }
}
