//! Data-safety helpers: consistent backups and full-library export.
mod process_lock;

pub use process_lock::acquire_process_lock;

use std::path::{Path, PathBuf};
use std::time::SystemTime;

use rusqlite::{Connection, OpenFlags, OptionalExtension};
use serde::Serialize;

use crate::db::{DbError, DbResult};

const EXPORT_PACKAGE_FORMAT: &str = "ibioflow-library-export";
const EXPORT_PACKAGE_VERSION: u8 = 1;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupSummary {
    pub path: String,
    pub file_name: String,
    pub bytes: u64,
    pub modified_at: Option<String>,
    pub integrity: String,
}

/// Write a clean, consistent snapshot of the DB to `dest`.
///
/// Uses `VACUUM INTO`, which is WAL-safe (a raw file copy under WAL can miss
/// uncommitted frames and produce a corrupt/stale backup).
pub fn backup(conn: &Connection, dest: &Path) -> DbResult<()> {
    if let Some(dir) = dest.parent() {
        std::fs::create_dir_all(dir).map_err(|e| DbError::Io(e.to_string()))?;
    }
    if dest.exists() {
        std::fs::remove_file(dest).map_err(|e| DbError::Io(e.to_string()))?;
    }
    if let Err(e) = conn.execute("VACUUM INTO ?1", [dest.to_string_lossy().as_ref()]) {
        // VACUUM INTO is not atomic on its output file: a failure can leave a
        // partial/truncated file behind. Clean it up so it doesn't pollute the
        // backup list or leak disk.
        let _ = std::fs::remove_file(dest);
        return Err(DbError::Io(format!("backup failed: {e}")));
    }
    Ok(())
}

/// List `.sqlite` backups newest-first and verify each snapshot read-only.
pub fn list_backups(backups_dir: &Path) -> DbResult<Vec<BackupSummary>> {
    if !backups_dir.exists() {
        return Ok(vec![]);
    }
    if !backups_dir.is_dir() {
        return Err(DbError::Validation(format!(
            "backup path is not a directory: {}",
            backups_dir.display()
        )));
    }

    let mut backups = Vec::new();
    for entry in std::fs::read_dir(backups_dir).map_err(|e| DbError::Io(e.to_string()))? {
        // Skip entries that can't be read/stat'd (e.g. removed mid-scan) rather
        // than aborting the whole listing on one bad entry.
        let Ok(entry) = entry else { continue };
        let path = entry.path();
        if path.extension().and_then(|s| s.to_str()) != Some("sqlite") {
            continue;
        }
        let Ok(metadata) = entry.metadata() else {
            continue;
        };
        if !metadata.is_file() {
            continue;
        }
        let modified = metadata.modified().ok();
        backups.push(BackupSummary {
            path: path.to_string_lossy().into_owned(),
            file_name: path
                .file_name()
                .and_then(|s| s.to_str())
                .unwrap_or_default()
                .to_string(),
            bytes: metadata.len(),
            modified_at: modified.and_then(format_system_time),
            integrity: readonly_integrity(&path)
                .unwrap_or_else(|e| format!("error: {}", e.to_string())),
        });
    }
    backups.sort_by(|a, b| b.modified_at.cmp(&a.modified_at));
    Ok(backups)
}

/// Restore the live database in place from a backup file, replacing all current
/// data. The current library is snapshotted into `recovery_dir` first (so a
/// mistaken restore is itself recoverable) and the backup is integrity-checked
/// before anything is overwritten. Returns the pre-restore snapshot path.
pub fn restore_backup(
    conn: &mut Connection,
    backup_path: &Path,
    recovery_dir: &Path,
) -> DbResult<PathBuf> {
    if !backup_path.is_file() {
        return Err(DbError::NotFound(format!("backup {}", backup_path.display())));
    }
    // Refuse to overwrite good data with a backup that fails its integrity check.
    readonly_integrity(backup_path)
        .map_err(|e| DbError::CorruptDatabase(format!("unreadable backup: {e}")))?;

    // Refuse a backup written by a NEWER app version BEFORE the destructive
    // in-place restore — otherwise it overwrites live data and only then does
    // run_migrations (below) reject it, leaving the live DB clobbered.
    {
        let backup_conn = Connection::open_with_flags(
            backup_path,
            OpenFlags::SQLITE_OPEN_READ_ONLY,
        )?;
        crate::db::check_schema_not_newer(&backup_conn)?;
    }

    // Snapshot the current library before overwriting it.
    let stamp = crate::db::now().replace([':', '.'], "-");
    let pre_restore = recovery_dir.join(format!("pre-restore-{stamp}.sqlite"));
    backup(conn, &pre_restore)?;

    // Copy the backup's pages into the live connection in place (the connection
    // and the app state holding it stay valid), then re-run the idempotent
    // migrations so an older-schema backup is brought current and the search
    // index is rebuilt.
    conn.restore(
        rusqlite::DatabaseName::Main,
        backup_path,
        None::<fn(rusqlite::backup::Progress)>,
    )
    .map_err(|e| DbError::Io(format!("restore failed: {e}")))?;
    crate::db::run_migrations(conn)?;
    Ok(pre_restore)
}

#[derive(Serialize)]
struct ExportFile {
    path: &'static str,
    kind: &'static str,
}

#[derive(Serialize)]
struct ExportCounts {
    active_sequences: i64,
    deleted_sequences: i64,
    folders: i64,
    sequence_versions: i64,
    library_events: i64,
}

#[derive(Serialize)]
struct ExportManifest {
    package_format: &'static str,
    package_version: u8,
    app_version: String,
    schema_version: Option<String>,
    exported_at: String,
    files: Vec<ExportFile>,
    counts: ExportCounts,
}

/// Export the whole library as a portable directory package:
///
/// - `library.sqlite`: a clean WAL-safe SQLite snapshot
/// - `manifest.json`: export metadata, schema/app version, and non-sequence counts
pub fn export_all(conn: &Connection, target_dir: &Path, app_version: &str) -> DbResult<PathBuf> {
    // Treat target_dir as untrusted: a custom #[tauri::command] bypasses the fs
    // plugin's capability scope, so a forged IPC call must not be able to drop
    // the full library snapshot at an arbitrary location or fabricate directory
    // trees. Require an absolute, traversal-free path that already names an
    // existing directory (the user-chosen export folder). Mirrors the rigor of
    // library_restore_backup.
    if !target_dir.is_absolute() {
        return Err(DbError::Validation(
            "export target must be an absolute path".into(),
        ));
    }
    if target_dir
        .components()
        .any(|c| c == std::path::Component::ParentDir)
    {
        return Err(DbError::Validation(
            "export target must not contain '..'".into(),
        ));
    }
    if !target_dir.is_dir() {
        return Err(DbError::Validation(format!(
            "export target is not an existing directory: {}",
            target_dir.display()
        )));
    }

    let db_path = target_dir.join("library.sqlite");
    backup(conn, &db_path)?;

    let manifest = ExportManifest {
        package_format: EXPORT_PACKAGE_FORMAT,
        package_version: EXPORT_PACKAGE_VERSION,
        app_version: app_version.to_string(),
        schema_version: app_meta(conn, "schema_version")?,
        exported_at: crate::db::now(),
        files: vec![ExportFile {
            path: "library.sqlite",
            kind: "sqlite_snapshot",
        }],
        counts: ExportCounts {
            active_sequences: count(
                conn,
                "SELECT count(*) FROM sequences WHERE deleted_at IS NULL",
            )?,
            deleted_sequences: count(
                conn,
                "SELECT count(*) FROM sequences WHERE deleted_at IS NOT NULL",
            )?,
            folders: count(conn, "SELECT count(*) FROM folders")?,
            sequence_versions: count(conn, "SELECT count(*) FROM sequence_versions")?,
            library_events: count(conn, "SELECT count(*) FROM library_events")?,
        },
    };
    write_manifest(&target_dir.join("manifest.json"), &manifest)?;
    Ok(target_dir.to_path_buf())
}

fn app_meta(conn: &Connection, key: &str) -> DbResult<Option<String>> {
    conn.query_row("SELECT value FROM app_meta WHERE key = ?1", [key], |row| {
        row.get(0)
    })
    .optional()
    .map_err(DbError::from)
}

fn count(conn: &Connection, sql: &str) -> DbResult<i64> {
    conn.query_row(sql, [], |row| row.get(0))
        .map_err(DbError::from)
}

fn write_manifest(path: &Path, manifest: &ExportManifest) -> DbResult<()> {
    let tmp = path.with_extension("json.tmp");
    let json = serde_json::to_vec_pretty(manifest)?;
    std::fs::write(&tmp, json).map_err(|e| DbError::Io(e.to_string()))?;
    if path.exists() {
        std::fs::remove_file(path).map_err(|e| DbError::Io(e.to_string()))?;
    }
    std::fs::rename(&tmp, path).map_err(|e| DbError::Io(e.to_string()))?;
    Ok(())
}

fn readonly_integrity(path: &Path) -> DbResult<String> {
    let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)?;
    crate::db::healthcheck(&conn)
}

fn format_system_time(value: SystemTime) -> Option<String> {
    use time::format_description::well_known::Rfc3339;

    let datetime: time::OffsetDateTime = value.into();
    datetime.format(&Rfc3339).ok()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{library, models::CreateSequenceInput, open, open_in_memory};

    fn seq_input(name: &str, seq: &str) -> CreateSequenceInput {
        CreateSequenceInput {
            name: name.into(),
            circular: true,
            sequence: seq.into(),
            sequence_data_json: format!("{{\"sequence\":\"{seq}\"}}"),
            format_origin: None,
            source_path: None,
            folder_id: None,
            tags: vec![],
        }
    }

    #[test]
    fn backup_produces_a_readable_copy() {
        let mut conn = open_in_memory().unwrap();
        library::create_sequence(
            &mut conn,
            CreateSequenceInput {
                name: "seq".into(),
                circular: true,
                sequence: "ATGC".into(),
                sequence_data_json: "{\"sequence\":\"ATGC\"}".into(),
                format_origin: None,
                source_path: None,
                folder_id: None,
                tags: vec![],
            },
        )
        .unwrap();

        let dir =
            std::env::temp_dir().join(format!("ibioflow_backup_test_{}", uuid::Uuid::new_v4()));
        let dest = dir.join("backup.sqlite");
        backup(&conn, &dest).unwrap();
        assert!(dest.exists());

        // The backup opens and contains the row.
        let restored = open(&dest).unwrap();
        let n: i64 = restored
            .query_row("SELECT count(*) FROM sequences", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 1);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn list_backups_reports_readable_snapshots() {
        let mut conn = open_in_memory().unwrap();
        library::create_sequence(
            &mut conn,
            CreateSequenceInput {
                name: "seq".into(),
                circular: true,
                sequence: "ATGC".into(),
                sequence_data_json: "{\"sequence\":\"ATGC\"}".into(),
                format_origin: None,
                source_path: None,
                folder_id: None,
                tags: vec![],
            },
        )
        .unwrap();

        let dir = std::env::temp_dir().join(format!(
            "ibioflow_backup_list_test_{}",
            uuid::Uuid::new_v4()
        ));
        backup(&conn, &dir.join("library-a.sqlite")).unwrap();
        std::fs::write(dir.join("ignore.txt"), "not a db").unwrap();

        let backups = list_backups(&dir).unwrap();
        assert_eq!(backups.len(), 1);
        assert_eq!(backups[0].file_name, "library-a.sqlite");
        assert!(backups[0].bytes > 0);
        assert_eq!(backups[0].integrity, "ok");
        assert!(backups[0].modified_at.is_some());

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn restore_backup_replaces_live_data_and_snapshots_current() {
        let dir =
            std::env::temp_dir().join(format!("ibioflow_restore_test_{}", uuid::Uuid::new_v4()));
        let live_path = dir.join("library.sqlite");
        let backups_dir = dir.join("backups");
        let recovery_dir = dir.join("recovery");
        let mut conn = open(&live_path).unwrap();

        // State A: a single sequence, then snapshot it as a backup.
        library::create_sequence(&mut conn, seq_input("alpha", "AAAA")).unwrap();
        let backup_file = backups_dir.join("library-a.sqlite");
        backup(&conn, &backup_file).unwrap();

        // Mutate to state B (add a second sequence).
        library::create_sequence(&mut conn, seq_input("beta", "TTTT")).unwrap();
        assert_eq!(count(&conn, "SELECT count(*) FROM sequences").unwrap(), 2);

        // Restore backup A in place.
        let pre = restore_backup(&mut conn, &backup_file, &recovery_dir).unwrap();
        assert!(pre.exists()); // pre-restore snapshot of state B was written

        // Live data is now state A only.
        assert_eq!(count(&conn, "SELECT count(*) FROM sequences").unwrap(), 1);
        let name: String = conn
            .query_row("SELECT name FROM sequences", [], |r| r.get(0))
            .unwrap();
        assert_eq!(name, "alpha");

        // Search index works after the restore + migration rebuild.
        let found = library::search_sequences(&conn, "alpha", 50, None, false).unwrap();
        assert_eq!(found.len(), 1);

        // The pre-restore snapshot preserved state B (both sequences).
        let snapshot = open(&pre).unwrap();
        assert_eq!(count(&snapshot, "SELECT count(*) FROM sequences").unwrap(), 2);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn restore_backup_rejects_a_corrupt_file() {
        let dir = std::env::temp_dir().join(format!(
            "ibioflow_restore_bad_test_{}",
            uuid::Uuid::new_v4()
        ));
        let live_path = dir.join("library.sqlite");
        let mut conn = open(&live_path).unwrap();
        library::create_sequence(&mut conn, seq_input("alpha", "AAAA")).unwrap();

        let bad = dir.join("backups").join("not-a-db.sqlite");
        std::fs::create_dir_all(bad.parent().unwrap()).unwrap();
        std::fs::write(&bad, b"this is not a sqlite database").unwrap();

        assert!(matches!(
            restore_backup(&mut conn, &bad, &dir.join("recovery")).unwrap_err(),
            DbError::CorruptDatabase(_)
        ));
        // Live data is untouched after a refused restore.
        assert_eq!(count(&conn, "SELECT count(*) FROM sequences").unwrap(), 1);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn restore_backup_rejects_a_newer_schema_and_keeps_live_data() {
        let dir = std::env::temp_dir()
            .join(format!("ibioflow_restore_newer_{}", uuid::Uuid::new_v4()));
        let live_path = dir.join("library.sqlite");
        let mut conn = open(&live_path).unwrap();
        library::create_sequence(&mut conn, seq_input("live", "AAAA")).unwrap();

        let backup_file = dir.join("backups").join("future.sqlite");
        backup(&conn, &backup_file).unwrap();
        // Stamp the backup as written by a future app version.
        {
            let bc = Connection::open(&backup_file).unwrap();
            bc.execute(
                "UPDATE app_meta SET value = '999' WHERE key = 'schema_version'",
                [],
            )
            .unwrap();
        }

        // Restore must refuse BEFORE overwriting, leaving live data intact.
        assert!(matches!(
            restore_backup(&mut conn, &backup_file, &dir.join("recovery")).unwrap_err(),
            DbError::Migration(_)
        ));
        assert_eq!(count(&conn, "SELECT count(*) FROM sequences").unwrap(), 1);
        let name: String = conn
            .query_row("SELECT name FROM sequences", [], |r| r.get(0))
            .unwrap();
        assert_eq!(name, "live");

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn export_all_writes_manifest_and_readable_snapshot() {
        let mut conn = open_in_memory().unwrap();
        library::create_sequence(
            &mut conn,
            CreateSequenceInput {
                name: "seq".into(),
                circular: true,
                sequence: "ATGC".into(),
                sequence_data_json: "{\"sequence\":\"ATGC\"}".into(),
                format_origin: None,
                source_path: None,
                folder_id: None,
                tags: vec![],
            },
        )
        .unwrap();

        let dir =
            std::env::temp_dir().join(format!("ibioflow_export_test_{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap(); // export targets an existing dir
        let exported = export_all(&conn, &dir, "0.0.0-test").unwrap();
        assert_eq!(exported, dir);

        let db_path = exported.join("library.sqlite");
        assert!(db_path.exists());
        let restored = open(&db_path).unwrap();
        let n: i64 = restored
            .query_row("SELECT count(*) FROM sequences", [], |r| r.get(0))
            .unwrap();
        assert_eq!(n, 1);

        let manifest_path = exported.join("manifest.json");
        let manifest: serde_json::Value =
            serde_json::from_slice(&std::fs::read(&manifest_path).unwrap()).unwrap();
        assert_eq!(
            manifest["package_format"].as_str(),
            Some("ibioflow-library-export")
        );
        assert_eq!(manifest["package_version"].as_u64(), Some(1));
        assert_eq!(manifest["app_version"].as_str(), Some("0.0.0-test"));
        assert_eq!(manifest["schema_version"].as_str(), Some("4"));
        assert_eq!(
            manifest["files"][0]["path"].as_str(),
            Some("library.sqlite")
        );
        assert_eq!(manifest["counts"]["active_sequences"].as_i64(), Some(1));

        let manifest_text = std::fs::read_to_string(&manifest_path).unwrap();
        assert!(!manifest_text.contains("ATGC"));

        let _ = std::fs::remove_dir_all(&exported);
    }

    #[test]
    fn export_all_rejects_untrusted_targets() {
        let conn = open_in_memory().unwrap();
        // Relative paths, traversal, and non-existent directories are all
        // refused before anything is written (a forged IPC call can't drop the
        // library snapshot at an arbitrary location).
        assert!(matches!(
            export_all(&conn, Path::new("relative/dir"), "0.0.0").unwrap_err(),
            DbError::Validation(_)
        ));
        assert!(matches!(
            export_all(&conn, &std::env::temp_dir().join("a/../b"), "0.0.0").unwrap_err(),
            DbError::Validation(_)
        ));
        let missing = std::env::temp_dir().join(format!("ibioflow_no_dir_{}", uuid::Uuid::new_v4()));
        assert!(matches!(
            export_all(&conn, &missing, "0.0.0").unwrap_err(),
            DbError::Validation(_)
        ));
        assert!(!missing.exists()); // refused target was not created
    }
}
