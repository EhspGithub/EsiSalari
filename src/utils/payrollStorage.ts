import type { PayrollDatabaseSnapshot } from './db';
import { mobileSQLite, type SQLiteCall } from './mobileSQLite';

export type StoredState = { revision: number; payload: string };
export interface PayrollStore {
  read(): Promise<StoredState | null>;
  write(expected: number, payload: string, original: string | null): Promise<void>;
}

type NativeWindow = Window & {
  electronAPI?: { payroll?: PayrollStore };
  __TAURI_INTERNALS__?: { invoke: <T>(cmd: string, args?: object) => Promise<T> };
  Capacitor?: {
    getPlatform?: () => string;
    isNativePlatform?: () => boolean;
    nativePromise?: (plugin: string, method: string, params: object) => ReturnType<SQLiteCall>;
  };
};

export function nativePlatform() {
  if (typeof window === 'undefined') return false;
  const w = window as NativeWindow;
  const cap = w.Capacitor;
  return !!(w.electronAPI || w.__TAURI_INTERNALS__ || cap?.isNativePlatform?.() ||
    /Electron\//.test(w.navigator?.userAgent ?? '') || w.location?.protocol === 'capacitor:' ||
    w.location?.hostname === 'tauri.localhost' ||
    ['ios','android'].includes(cap?.getPlatform?.() ?? ''));
}

export async function connectNativeStore(): Promise<PayrollStore> {
  const w = window as NativeWindow;
  if (w.electronAPI?.payroll) return w.electronAPI.payroll;
  const tauri = w.__TAURI_INTERNALS__;
  if (tauri?.invoke) return {
    read: () => tauri.invoke('payroll_read'),
    write: (expected, payload, original) => tauri.invoke('payroll_write', { expected, payload, original }),
  };
  const cap = w.Capacitor;
  if (cap?.nativePromise) return mobileSQLite((method, opts) => cap.nativePromise!('CapacitorSQLite', method, opts));
  throw new Error('Native SQLite bridge unavailable');
}

type Snapshot = PayrollDatabaseSnapshot;
type Validate = (raw: unknown) => Snapshot;
const marker = 'nasim_sqlite_initialized_v1';

// Validate the legacy data before opening it for use. A model upgrade may add fields
// but must not silently discard people, archived records or financial history.
function checked(raw: Partial<Snapshot>, validate: Validate) {
  const result = validate(raw);
  for (const key of ['employees','contracts','workshops','attendanceRecords','settlements',
    'loans','smsHistory','salaryItemOverrides','finalizedPayslips','employeeGroups','salarySettingsAuditLogs','attendanceDeletionAuditLogs'] as const) {
    const before = raw[key];
    if (before == null) continue;
    const ids = new Set(result[key]?.map(row => row.id));
    if (!Array.isArray(before) || (result[key]?.length ?? 0) < before.length ||
      before.some(row => row.id && !ids.has(row.id))) throw new Error('Incomplete migration: ' + key);
  }
  return result;
}

export class SQLiteSession {
  private revision = 0;
  constructor(private store: PayrollStore) {}

  async load(storage: Storage, legacy: () => Promise<Partial<Snapshot> | null>,
    defaults: () => Snapshot, validate: Validate): Promise<Snapshot> {
    const row = await this.store.read();
    let result: Snapshot;
    if (row !== null) {
      if (!Number.isSafeInteger(row.revision) || row.revision < 1) throw new Error('Invalid SQLite revision');
      result = checked(JSON.parse(row.payload), validate);
      this.revision = row.revision;
    } else {
      if (storage.getItem(marker)) throw new Error('SQLite database missing');
      const raw = await legacy();
      if (!raw && storage.getItem('nasim_app_upgrade_history_v1'))
        throw new Error('Previous installation has no readable payroll data');
      const original = raw ? JSON.stringify(raw) : null;
      result = original ? checked(JSON.parse(original), validate) : defaults();
      const payload = JSON.stringify(result);
      await this.store.write(0, payload, original);
      // Verify after commit as well as inside the transaction. Never delete IndexedDB.
      const saved = await this.store.read();
      if (saved?.revision !== 1 || saved.payload !== payload) throw new Error('Migration verification failed');
      this.revision = 1;
    }
    try { storage.setItem(marker, '1'); } catch { /* No quota: the database itself is authoritative. */ }
    return result;
  }

  async save(snapshot: Snapshot) {
    if (!this.revision) throw new Error('SQLite not initialized');
    await this.store.write(this.revision, JSON.stringify(snapshot), null);
    this.revision++;
  }
}
