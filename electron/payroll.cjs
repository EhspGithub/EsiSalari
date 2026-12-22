// The renderer can only access payroll snapshots, never arbitrary SQL or paths.
function openPayroll(file) {
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;');
  if (db.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw new Error('SQLite integrity failure');
  db.exec('CREATE TABLE IF NOT EXISTS payroll_state (slot TEXT PRIMARY KEY, revision INTEGER NOT NULL, payload TEXT NOT NULL)');
  const get = db.prepare('SELECT revision, payload FROM payroll_state WHERE slot=?');
  function read() {
    const row = get.get('current');
    if (!row && db.prepare('SELECT 1 FROM payroll_state LIMIT 1').get()) throw new Error('Missing current snapshot');
    return row || null;
  }
  function write(expected, payload, original) {
    if (!Number.isSafeInteger(expected) || expected < 0 || typeof payload !== 'string' ||
      !Array.isArray(JSON.parse(payload)?.employees)) throw new Error('Invalid snapshot');
    db.exec('BEGIN IMMEDIATE');
    try {
      if ((read()?.revision ?? 0) !== expected) throw new Error('Stale payroll session');
      if (!expected && original != null) {
        db.prepare("INSERT INTO payroll_state VALUES ('legacy',1,?)").run(original);
        if (get.get('legacy').payload !== original) throw new Error('Legacy copy mismatch');
      }
      db.exec("INSERT OR REPLACE INTO payroll_state SELECT 'previous',revision,payload FROM payroll_state WHERE slot='current'");
      db.prepare("INSERT OR REPLACE INTO payroll_state VALUES ('current',?,?)").run(expected + 1, payload);
      const saved = read();
      if (saved.revision !== expected + 1 || saved.payload !== payload) throw new Error('SQLite write mismatch');
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  return { read, write, close: () => db.close() };
}
module.exports = { openPayroll };
