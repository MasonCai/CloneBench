//! Local library storage: rusqlite (bundled SQLite + FTS5), WAL, versioned.
pub mod assets;
pub mod library;
pub mod models;
pub mod tasks;

use std::path::Path;

use rusqlite::{Connection, OptionalExtension};
use serde::Serialize;
use sha2::{Digest, Sha256};

/// Errors surfaced to the frontend. `kind` discriminates the variant.
#[derive(Debug, Serialize)]
#[serde(tag = "kind", content = "message", rename_all = "snake_case")]
pub enum DbError {
    Validation(String),
    NotFound(String),
    Conflict(String),
    Io(String),
    Migration(String),
    CorruptDatabase(String),
    Sqlite(String),
}

impl std::fmt::Display for DbError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{self:?}")
    }
}
impl std::error::Error for DbError {}

impl From<rusqlite::Error> for DbError {
    fn from(e: rusqlite::Error) -> Self {
        DbError::Sqlite(e.to_string())
    }
}
impl From<serde_json::Error> for DbError {
    fn from(e: serde_json::Error) -> Self {
        DbError::Validation(e.to_string())
    }
}

pub type DbResult<T> = Result<T, DbError>;

const SCHEMA: &str = include_str!("schema.sql");
const SCHEMA_VERSION: &str = "4";

/// Open (or create) the library DB at `path` in WAL mode and run migrations.
pub fn open(path: &Path) -> DbResult<Connection> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| DbError::Io(e.to_string()))?;
    }
    let conn = Connection::open(path)?;
    configure_common(&conn)?;
    conn.pragma_update(None, "journal_mode", "WAL")?;
    run_migrations(&conn)?;
    Ok(conn)
}

/// In-memory DB (used by tests). No WAL (not supported in memory).
#[cfg(test)]
pub fn open_in_memory() -> DbResult<Connection> {
    let conn = Connection::open_in_memory()?;
    configure_common(&conn)?;
    run_migrations(&conn)?;
    Ok(conn)
}

fn configure_common(conn: &Connection) -> DbResult<()> {
    conn.pragma_update(None, "foreign_keys", "ON")?;
    conn.pragma_update(None, "busy_timeout", 5000)?;
    Ok(())
}

pub fn run_migrations(conn: &Connection) -> DbResult<()> {
    // Ensure only the version table exists before the forward-compat guard.
    // A newer database must be rejected before this build creates any tables
    // or triggers that its schema did not contain.
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS app_meta (
           key TEXT PRIMARY KEY,
           value TEXT NOT NULL,
           updated_at TEXT NOT NULL
         );",
    )
    .map_err(|e| DbError::Migration(e.to_string()))?;
    check_schema_not_newer(conn)?;
    conn.execute_batch(SCHEMA)
        .map_err(|e| DbError::Migration(e.to_string()))?;
    conn.execute(
        "INSERT INTO sequences_fts(sequences_fts) VALUES ('rebuild')",
        [],
    )
    .map_err(|e| DbError::Migration(format!("rebuild search index: {e}")))?;
    backfill_current_versions(conn)?;
    backfill_normalized_sequence_tags(conn)?;
    set_meta(conn, "schema_version", SCHEMA_VERSION)?;
    Ok(())
}

fn backfill_normalized_sequence_tags(conn: &Connection) -> DbResult<()> {
    let mut stmt = conn.prepare("SELECT id, tags_json FROM sequences")?;
    let rows = stmt.query_map([], |row| {
        Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
    })?;
    let sequence_tags = rows.collect::<Result<Vec<_>, _>>()?;
    for (sequence_id, tags_json) in sequence_tags {
        let tags: Vec<String> = serde_json::from_str(&tags_json).unwrap_or_default();
        for name in tags {
            let name = name.trim();
            if name.is_empty() {
                continue;
            }
            conn.execute(
                "INSERT INTO tags(id, name, color, created_at, updated_at)
                 VALUES (?1, ?2, NULL, ?3, ?3)
                 ON CONFLICT(name) DO NOTHING",
                rusqlite::params![new_id(), name, now()],
            )?;
            let tag_id: String = conn.query_row(
                "SELECT id FROM tags WHERE name = ?1 COLLATE NOCASE",
                [name],
                |row| row.get(0),
            )?;
            conn.execute(
                "INSERT OR IGNORE INTO entity_tags(entity_type, entity_id, tag_id, created_at)
                 VALUES ('sequence', ?1, ?2, ?3)",
                rusqlite::params![sequence_id, tag_id, now()],
            )?;
        }
    }
    Ok(())
}

/// Refuse a DB stamped with a newer schema than this build supports. Reusable
/// so `restore_backup` can reject a future-version backup BEFORE overwriting
/// live data (run_migrations alone is too late on the restore path: the in-place
/// restore has already clobbered the live DB by the time migrations run).
pub(crate) fn check_schema_not_newer(conn: &Connection) -> DbResult<()> {
    let supported: u32 = SCHEMA_VERSION.parse().unwrap_or(0);
    if let Some(existing) = read_schema_version(conn)? {
        if existing > supported {
            return Err(DbError::Migration(format!(
                "database schema_version {existing} is newer than supported {supported}; refusing to open or restore"
            )));
        }
    }
    Ok(())
}

/// Current `schema_version` stamp as a number, or `None` for a fresh/unstamped DB.
fn read_schema_version(conn: &Connection) -> DbResult<Option<u32>> {
    conn.query_row(
        "SELECT value FROM app_meta WHERE key = 'schema_version'",
        [],
        |row| row.get::<_, String>(0),
    )
    .optional()
    .map_err(DbError::from)
    .map(|opt| opt.and_then(|v| v.parse::<u32>().ok()))
}

fn backfill_current_versions(conn: &Connection) -> DbResult<()> {
    conn.execute(
        "INSERT INTO sequence_versions
           (id, sequence_id, version, sequence_data_json, editor_state_json, reason, checksum, created_at)
         SELECT lower(hex(randomblob(16))), s.id, s.version, s.sequence_data_json,
                NULL, 'migrate', s.checksum, s.created_at
         FROM sequences s
         WHERE NOT EXISTS (
           SELECT 1 FROM sequence_versions v
           WHERE v.sequence_id = s.id
         )",
        [],
    )?;
    Ok(())
}

pub fn set_meta(conn: &Connection, key: &str, value: &str) -> DbResult<()> {
    conn.execute(
        "INSERT INTO app_meta(key, value, updated_at) VALUES (?1, ?2, ?3)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
        rusqlite::params![key, value, now()],
    )?;
    Ok(())
}

/// Append-only audit row (no sequence content; payloads are tiny JSON).
pub(crate) fn insert_event(
    conn: &Connection,
    entity_type: &str,
    entity_id: &str,
    event_type: &str,
    payload_json: &str,
) -> DbResult<()> {
    conn.execute(
        "INSERT INTO library_events (id, entity_type, entity_id, event_type, payload_json, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        rusqlite::params![new_id(), entity_type, entity_id, event_type, payload_json, now()],
    )?;
    Ok(())
}

/// Quick integrity probe; returns the SQLite `integrity_check` result.
pub fn healthcheck(conn: &Connection) -> DbResult<String> {
    let result: String = conn.query_row("PRAGMA integrity_check", [], |row| row.get(0))?;
    if result != "ok" {
        return Err(DbError::CorruptDatabase(result));
    }
    Ok(result)
}

// --- small shared helpers -------------------------------------------------

pub fn now() -> String {
    use time::format_description::well_known::Rfc3339;
    time::OffsetDateTime::now_utc()
        .format(&Rfc3339)
        .unwrap_or_default()
}

pub fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

pub fn checksum(data: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(data.as_bytes());
    format!("{:x}", hasher.finalize())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn migrations_refuse_a_newer_schema_version() {
        let conn = open_in_memory().unwrap(); // stamps the current schema_version
        // Re-running on a same-version DB is fine.
        run_migrations(&conn).unwrap();
        // A DB written by a future app version must be refused, not re-stamped.
        set_meta(&conn, "schema_version", "999").unwrap();
        assert!(matches!(
            run_migrations(&conn).unwrap_err(),
            DbError::Migration(_)
        ));
        // The newer stamp is left intact (not silently downgraded).
        assert_eq!(read_schema_version(&conn).unwrap(), Some(999));
    }
}
