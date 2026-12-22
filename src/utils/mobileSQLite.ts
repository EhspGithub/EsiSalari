import type { PayrollStore, StoredState } from './payrollStorage';

type Response = { values?: Record<string, unknown>[] };
export type SQLiteCall = (method: string, options: Record<string, unknown>) => Promise<Response>;

// Keep each returned cell below Android's CursorWindow limit, including scans and photos.
// SQLite substr counts Unicode code points, not UTF-16 code units.
const partSize = 100000;

export async function mobileSQLite(call: SQLiteCall): Promise<PayrollStore> {
  const database = 'nasim_payroll_v1';
  const invoke = (method: string, args = {}) => call(method, {database, readonly: false, ...args});
  const run = (statement: string, values: unknown[] = []) =>
    invoke('run', {statement, values, transaction: false});
  async function query(statement: string, values: unknown[] = []) {
    const result = await invoke('query', {statement, values});
    if (!Array.isArray(result.values)) throw new Error('SQLite read failed');
    return result.values[0]?.ios_columns ? result.values.slice(1) : result.values;
  }
  // Clear any native connection left by a WebView reload before creating this session.
  await invoke('checkConnectionsConsistency', {dbNames: [], openModes: []});
  await invoke('createConnection', {version: 1, encrypted: false, mode: 'no-encryption'});
  await invoke('open');
  await invoke('execute', {statements: 'CREATE TABLE IF NOT EXISTS payroll_state (slot TEXT PRIMARY KEY, revision INTEGER NOT NULL, payload TEXT NOT NULL);'});
  const check = await query('PRAGMA quick_check');
  if (check.length !== 1 || check[0].quick_check !== 'ok') throw new Error('SQLite check failed');

  async function readSlot(slot: string): Promise<StoredState | null> {
    const [row] = await query('SELECT revision, length(payload) AS n FROM payroll_state WHERE slot = ?', [slot]);
    if (!row) return null;
    const revision = Number(row.revision);
    const length = Number(row.n);
    if (!Number.isSafeInteger(length) || length < 1) throw new Error('Invalid SQLite payload');
    const parts: string[] = [];
    for (let offset = 1; offset <= length; offset += partSize) {
      const [entry] = await query('SELECT substr(payload, ?, ?) AS part FROM payroll_state WHERE slot = ? AND revision = ?',
        [offset, partSize, slot, revision]);
      if (typeof entry?.part !== 'string' || !entry.part) throw new Error('Incomplete SQLite read');
      parts.push(entry.part);
    }
    return {revision, payload: parts.join('')};
  }

  return {
    async read() {
      const state = await readSlot('current');
      if (!state && (await query('SELECT slot FROM payroll_state LIMIT 1')).length)
        throw new Error('Missing current SQLite snapshot');
      return state;
    },
    async write(expected, payload, original) {
      await invoke('beginTransaction');
      try {
        const [current] = await query("SELECT revision FROM payroll_state WHERE slot = 'current'");
        if ((current ? Number(current.revision) : 0) !== expected) throw new Error('Stale payroll session');
        if (expected === 0 && original != null) {
          await run("INSERT INTO payroll_state VALUES ('legacy', 1, ?)", [original]);
          if ((await readSlot('legacy'))?.payload !== original) throw new Error('Legacy copy mismatch');
        }
        if (expected) await run("INSERT OR REPLACE INTO payroll_state SELECT 'previous', revision, payload FROM payroll_state WHERE slot = 'current'");
        await run("INSERT OR REPLACE INTO payroll_state VALUES ('current', ?, ?)", [expected + 1, payload]);
        const saved = await readSlot('current');
        if (saved?.revision !== expected + 1 || saved.payload !== payload) throw new Error('SQLite write mismatch');
        await invoke('commitTransaction');
      } catch (error) {
        await invoke('rollbackTransaction').catch(() => undefined);
        throw error;
      }
    },
  };
}
