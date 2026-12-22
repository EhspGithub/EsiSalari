use rusqlite::{params, Connection, OptionalExtension, TransactionBehavior};
use tauri::Manager;

#[derive(serde::Serialize)]
pub struct State {
    revision: i64,
    payload: String,
}

fn open(app: &tauri::AppHandle) -> Result<Connection, String> {
    let dir = app.path().app_local_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let db = Connection::open(dir.join("payroll-v1.sqlite")).map_err(|e| e.to_string())?;
    db.execute_batch("PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL;
        CREATE TABLE IF NOT EXISTS payroll_state (slot TEXT PRIMARY KEY, revision INTEGER NOT NULL, payload TEXT NOT NULL);")
        .map_err(|e| e.to_string())?;
    Ok(db)
}

fn read(db: &Connection, slot: &str) -> rusqlite::Result<Option<State>> {
    db.query_row("SELECT revision, payload FROM payroll_state WHERE slot=?1", [slot],
        |row| Ok(State { revision: row.get(0)?, payload: row.get(1)? })).optional()
}

#[tauri::command]
pub async fn payroll_read(app: tauri::AppHandle) -> Result<Option<State>, String> {
    let db = open(&app)?;
    let check: String = db.query_row("PRAGMA quick_check", [], |row| row.get(0)).map_err(|e| e.to_string())?;
    if check != "ok" { return Err("SQLite integrity failure".into()); }
    let current = read(&db, "current").map_err(|e| e.to_string())?;
    if current.is_none() && db.query_row("SELECT count(*) FROM payroll_state", [], |row| row.get::<_, i64>(0))
        .map_err(|e| e.to_string())? != 0 {
        return Err("Missing current snapshot".into());
    }
    Ok(current)
}

#[tauri::command]
pub async fn payroll_write(app: tauri::AppHandle, expected: i64, payload: String, original: Option<String>) -> Result<(), String> {
    let mut db = open(&app)?;
    save(&mut db, expected, payload, original).map_err(|e| e.to_string())
}

// Dropping an uncommitted transaction rolls back every change, including the backup.
fn save(db: &mut Connection, expected: i64, payload: String, original: Option<String>) -> rusqlite::Result<()> {
    let tx = db.transaction_with_behavior(TransactionBehavior::Immediate)?;
    let current = read(&tx, "current")?;
    if current.map_or(0, |row| row.revision) != expected || expected < 0 ||
        !serde_json::from_str::<serde_json::Value>(&payload).is_ok_and(|v| v["employees"].is_array()) {
        return Err(rusqlite::Error::InvalidQuery);
    }
    if expected == 0 {
        if let Some(raw) = original {
            tx.execute("INSERT INTO payroll_state VALUES ('legacy',1,?1)", [&raw])?;
            if !read(&tx, "legacy")?.is_some_and(|s| s.payload == raw) {
                return Err(rusqlite::Error::InvalidQuery);
            }
        }
    }
    tx.execute("INSERT OR REPLACE INTO payroll_state SELECT 'previous',revision,payload FROM payroll_state WHERE slot='current'", [])?;
    tx.execute("INSERT OR REPLACE INTO payroll_state VALUES ('current',?1,?2)", params![expected+1, payload])?;
    if !read(&tx, "current")?.is_some_and(|s| s.revision == expected+1 && s.payload == payload) {
        return Err(rusqlite::Error::InvalidQuery);
    }
    tx.commit()
}
