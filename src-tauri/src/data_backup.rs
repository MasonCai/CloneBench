//! Metadata-aware maintenance and explicit full backups for the managed data drive.

use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{BufReader, BufWriter, Read, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use rusqlite::Connection;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::db::{self, DbError, DbResult};
use crate::{object_store, safety};

const COPY_BUFFER_BYTES: usize = 1024 * 1024;
const STAGING_MAX_AGE: Duration = Duration::from_secs(24 * 60 * 60);
const METADATA_BACKUP_KEEP: usize = 10;

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ObjectEntry {
    pub object_path: String,
    pub checksum: String,
    pub byte_size: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FullBackupEstimate {
    pub database_bytes: u64,
    pub object_count: u64,
    pub object_bytes: u64,
    pub estimated_bytes: u64,
    pub available_bytes: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FullBackupProgress {
    pub copied_objects: u64,
    pub total_objects: u64,
    pub copied_bytes: u64,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FullBackupReport {
    pub path: String,
    pub database_bytes: u64,
    pub object_count: u64,
    pub object_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DataHealthReport {
    pub referenced_objects: u64,
    pub missing_objects: u64,
    pub orphan_objects: u64,
    pub removed_staging_files: u64,
}

#[derive(Debug)]
pub struct FullBackupPlan {
    app_version: String,
    database_bytes: u64,
    final_dir: PathBuf,
    objects: Vec<ObjectEntry>,
    staging_dir: PathBuf,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BackupManifest<'a> {
    package_format: &'static str,
    package_version: u8,
    app_version: &'a str,
    exported_at: String,
    database_path: String,
    objects: &'a [ObjectEntry],
}

fn object_entries(conn: &Connection) -> DbResult<Vec<ObjectEntry>> {
    let mut stmt = conn.prepare(
        "SELECT object_path, checksum, MAX(byte_size)
         FROM data_assets WHERE storage_mode = 'managed'
         GROUP BY object_path, checksum ORDER BY object_path",
    )?;
    let rows = stmt.query_map([], |row| {
        let bytes: i64 = row.get(2)?;
        Ok(ObjectEntry {
            object_path: row.get(0)?,
            checksum: row.get(1)?,
            byte_size: bytes.max(0) as u64,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(DbError::from)
}

fn database_bytes(conn: &Connection) -> DbResult<u64> {
    let pages: i64 = conn.query_row("PRAGMA page_count", [], |row| row.get(0))?;
    let page_size: i64 = conn.query_row("PRAGMA page_size", [], |row| row.get(0))?;
    Ok((pages.max(0) as u64).saturating_mul(page_size.max(0) as u64))
}

pub(crate) fn validate_target(target: &Path) -> DbResult<()> {
    if !target.is_absolute()
        || target
            .components()
            .any(|part| part == std::path::Component::ParentDir)
        || !target.is_dir()
    {
        return Err(DbError::Validation(
            "backup target must be an existing absolute directory".into(),
        ));
    }
    Ok(())
}

pub fn estimate(conn: &Connection, target: Option<&Path>) -> DbResult<FullBackupEstimate> {
    if let Some(target) = target {
        validate_target(target)?;
    }
    let objects = object_entries(conn)?;
    let database_bytes = database_bytes(conn)?;
    let object_bytes = objects.iter().map(|entry| entry.byte_size).sum::<u64>();
    Ok(FullBackupEstimate {
        database_bytes,
        object_count: objects.len() as u64,
        object_bytes,
        estimated_bytes: database_bytes
            .saturating_add(object_bytes)
            .saturating_add(1024 * 1024),
        available_bytes: target.and_then(|path| fs2::available_space(path).ok()),
    })
}

pub fn prepare_full_backup(
    conn: &Connection,
    target_root: &Path,
    app_version: &str,
) -> DbResult<FullBackupPlan> {
    validate_target(target_root)?;
    let objects = object_entries(conn)?;
    let stamp = db::now().replace([':', '.'], "-");
    let suffix = db::new_id();
    let final_dir = target_root.join(format!("CloneBench-full-{stamp}"));
    let staging_dir = target_root.join(format!(".clonebench-full-{suffix}.part"));
    if final_dir.exists() || staging_dir.exists() {
        return Err(DbError::Conflict(
            "backup destination already exists".into(),
        ));
    }
    fs::create_dir(&staging_dir).map_err(|error| DbError::Io(error.to_string()))?;
    if let Err(error) = safety::backup(conn, &staging_dir.join("library.sqlite")) {
        let _ = fs::remove_dir_all(&staging_dir);
        return Err(error);
    }
    let database_bytes = fs::metadata(staging_dir.join("library.sqlite"))
        .map(|metadata| metadata.len())
        .map_err(|error| DbError::Io(error.to_string()))?;
    Ok(FullBackupPlan {
        app_version: app_version.into(),
        database_bytes,
        final_dir,
        objects,
        staging_dir,
    })
}

pub fn complete_full_backup(
    plan: FullBackupPlan,
    app_data: &Path,
    mut progress: impl FnMut(FullBackupProgress),
) -> DbResult<FullBackupReport> {
    let total_bytes = plan.objects.iter().map(|entry| entry.byte_size).sum();
    let total_objects = plan.objects.len() as u64;
    let result = (|| {
        let mut copied_bytes = 0_u64;
        for (index, entry) in plan.objects.iter().enumerate() {
            let source = object_store::managed_path(app_data, &entry.object_path)?;
            let destination = plan.staging_dir.join("objects").join(&entry.object_path);
            copy_verified(&source, &destination, entry)?;
            copied_bytes = copied_bytes.saturating_add(entry.byte_size);
            progress(FullBackupProgress {
                copied_objects: index as u64 + 1,
                total_objects,
                copied_bytes,
                total_bytes,
            });
        }
        let manifest = BackupManifest {
            package_format: "clonebench-full-data-backup",
            package_version: 1,
            app_version: &plan.app_version,
            exported_at: db::now(),
            database_path: "library.sqlite".into(),
            objects: &plan.objects,
        };
        write_json_atomic(&plan.staging_dir.join("manifest.json"), &manifest)?;
        fs::rename(&plan.staging_dir, &plan.final_dir)
            .map_err(|error| DbError::Io(format!("commit full backup: {error}")))?;
        Ok(FullBackupReport {
            path: plan.final_dir.to_string_lossy().into_owned(),
            database_bytes: plan.database_bytes,
            object_count: total_objects,
            object_bytes: total_bytes,
        })
    })();
    if result.is_err() {
        let _ = fs::remove_dir_all(&plan.staging_dir);
    }
    result
}

pub(crate) fn copy_verified(
    source: &Path,
    destination: &Path,
    expected: &ObjectEntry,
) -> DbResult<()> {
    let source_metadata = fs::symlink_metadata(source)
        .map_err(|error| DbError::Io(format!("read backup source: {error}")))?;
    if source_metadata.file_type().is_symlink() || !source_metadata.is_file() {
        return Err(DbError::Validation(
            "backup source must be a regular file, not a symlink".into(),
        ));
    }
    let parent = destination
        .parent()
        .ok_or_else(|| DbError::Validation("invalid backup object path".into()))?;
    fs::create_dir_all(parent).map_err(|error| DbError::Io(error.to_string()))?;
    let input = File::open(source).map_err(|error| DbError::Io(error.to_string()))?;
    let output = File::create(destination).map_err(|error| DbError::Io(error.to_string()))?;
    let mut reader = BufReader::with_capacity(COPY_BUFFER_BYTES, input);
    let mut writer = BufWriter::with_capacity(COPY_BUFFER_BYTES, output);
    let mut hasher = Sha256::new();
    let mut copied = 0_u64;
    let mut buffer = vec![0_u8; COPY_BUFFER_BYTES];
    loop {
        let read = reader
            .read(&mut buffer)
            .map_err(|error| DbError::Io(error.to_string()))?;
        if read == 0 {
            break;
        }
        writer
            .write_all(&buffer[..read])
            .map_err(|error| DbError::Io(error.to_string()))?;
        hasher.update(&buffer[..read]);
        copied = copied.saturating_add(read as u64);
    }
    writer
        .flush()
        .map_err(|error| DbError::Io(error.to_string()))?;
    writer
        .get_ref()
        .sync_all()
        .map_err(|error| DbError::Io(error.to_string()))?;
    let checksum = format!("{:x}", hasher.finalize());
    if copied != expected.byte_size || checksum != expected.checksum {
        let _ = fs::remove_file(destination);
        return Err(DbError::CorruptDatabase(
            "managed object failed full-backup verification".into(),
        ));
    }
    Ok(())
}

pub fn create_daily_metadata_backup(
    conn: &Connection,
    app_data: &Path,
    app_version: &str,
) -> DbResult<Option<PathBuf>> {
    let date = time::OffsetDateTime::now_utc().date().to_string();
    let backups = app_data.join("backups");
    fs::create_dir_all(&backups).map_err(|error| DbError::Io(error.to_string()))?;
    let sqlite = backups.join(format!("metadata-{date}.sqlite"));
    let manifest_path = backups.join(format!("metadata-{date}.objects.json"));
    if sqlite.exists() && manifest_path.exists() {
        return Ok(None);
    }
    if sqlite.exists() {
        fs::remove_file(&sqlite).map_err(|error| DbError::Io(error.to_string()))?;
    }
    safety::backup(conn, &sqlite)?;
    let objects = object_entries(conn)?;
    let manifest = BackupManifest {
        package_format: "clonebench-metadata-backup",
        package_version: 1,
        app_version,
        exported_at: db::now(),
        database_path: sqlite
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("metadata.sqlite")
            .to_string(),
        objects: &objects,
    };
    if let Err(error) = write_json_atomic(&manifest_path, &manifest) {
        let _ = fs::remove_file(&sqlite);
        return Err(error);
    }
    rotate_metadata_backups(&backups)?;
    Ok(Some(sqlite))
}

fn rotate_metadata_backups(backups: &Path) -> DbResult<()> {
    let mut snapshots = fs::read_dir(backups)
        .map_err(|error| DbError::Io(error.to_string()))?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| {
            path.file_name()
                .and_then(|name| name.to_str())
                .is_some_and(|name| name.starts_with("metadata-") && name.ends_with(".sqlite"))
        })
        .collect::<Vec<_>>();
    snapshots.sort_by(|left, right| right.file_name().cmp(&left.file_name()));
    for sqlite in snapshots.into_iter().skip(METADATA_BACKUP_KEEP) {
        let _ = fs::remove_file(&sqlite);
        if let Some(stem) = sqlite.file_stem().and_then(|value| value.to_str()) {
            let _ = fs::remove_file(backups.join(format!("{stem}.objects.json")));
        }
    }
    Ok(())
}

pub fn healthcheck(
    conn: &Connection,
    app_data: &Path,
    clean_staging: bool,
) -> DbResult<DataHealthReport> {
    let entries = object_entries(conn)?;
    let referenced = entries
        .iter()
        .map(|entry| entry.object_path.clone())
        .collect::<HashSet<_>>();
    let missing_objects = entries
        .iter()
        .filter(|entry| {
            object_store::managed_path(app_data, &entry.object_path)
                .map(|path| !path.is_file())
                .unwrap_or(true)
        })
        .count() as u64;
    let stored = stored_object_paths(app_data)?;
    let orphan_objects = stored
        .iter()
        .filter(|path| !referenced.contains(*path))
        .count() as u64;
    let removed_staging_files = if clean_staging {
        cleanup_staging(app_data)?
    } else {
        0
    };
    Ok(DataHealthReport {
        referenced_objects: referenced.len() as u64,
        missing_objects,
        orphan_objects,
        removed_staging_files,
    })
}

fn stored_object_paths(app_data: &Path) -> DbResult<Vec<String>> {
    let root = app_data.join("objects");
    if !root.exists() {
        return Ok(Vec::new());
    }
    let mut files = Vec::new();
    let mut pending = vec![root.clone()];
    while let Some(dir) = pending.pop() {
        for entry in fs::read_dir(dir).map_err(|error| DbError::Io(error.to_string()))? {
            let entry = entry.map_err(|error| DbError::Io(error.to_string()))?;
            let metadata = entry
                .metadata()
                .map_err(|error| DbError::Io(error.to_string()))?;
            if metadata.is_dir() {
                pending.push(entry.path());
            } else if metadata.is_file() {
                if let Ok(relative) = entry.path().strip_prefix(&root) {
                    files.push(relative.to_string_lossy().replace('\\', "/"));
                }
            }
        }
    }
    Ok(files)
}

fn cleanup_staging(app_data: &Path) -> DbResult<u64> {
    let root = app_data.join("staging");
    if !root.exists() {
        return Ok(0);
    }
    let now = SystemTime::now();
    let mut removed = 0_u64;
    for entry in fs::read_dir(root).map_err(|error| DbError::Io(error.to_string()))? {
        let entry = entry.map_err(|error| DbError::Io(error.to_string()))?;
        let metadata = entry
            .metadata()
            .map_err(|error| DbError::Io(error.to_string()))?;
        let stale = metadata
            .modified()
            .ok()
            .and_then(|modified| now.duration_since(modified).ok())
            .is_some_and(|age| age >= STAGING_MAX_AGE);
        if stale {
            if metadata.is_dir() {
                fs::remove_dir_all(entry.path()).map_err(|error| DbError::Io(error.to_string()))?;
            } else {
                fs::remove_file(entry.path()).map_err(|error| DbError::Io(error.to_string()))?;
            }
            removed += 1;
        }
    }
    Ok(removed)
}

pub(crate) fn write_json_atomic(path: &Path, value: &impl Serialize) -> DbResult<()> {
    let tmp = path.with_extension("json.tmp");
    let bytes = serde_json::to_vec_pretty(value)?;
    let mut file = File::create(&tmp).map_err(|error| DbError::Io(error.to_string()))?;
    file.write_all(&bytes)
        .and_then(|_| file.sync_all())
        .map_err(|error| DbError::Io(error.to_string()))?;
    fs::rename(tmp, path).map_err(|error| DbError::Io(error.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::assets;
    use crate::db::models::{CreateDataBatchInput, RegisterDataAssetInput};

    fn temp_dir(label: &str) -> PathBuf {
        std::env::temp_dir().join(format!("clonebench_{label}_{}", db::new_id()))
    }

    #[test]
    fn full_backup_contains_verified_managed_objects() {
        let app_data = temp_dir("full_backup_app");
        let target = temp_dir("full_backup_target");
        fs::create_dir_all(&app_data).unwrap();
        fs::create_dir_all(&target).unwrap();
        let source = app_data.join("source.ab1");
        fs::write(&source, b"managed-read").unwrap();
        let object = object_store::store_file(&app_data, &source).unwrap();
        let mut conn = db::open_in_memory().unwrap();
        let batch = assets::create_batch(
            &mut conn,
            CreateDataBatchInput {
                name: "Run".into(),
                method: "sanger".into(),
                folder_id: None,
                note: None,
            },
        )
        .unwrap();
        assets::register_asset(
            &mut conn,
            RegisterDataAssetInput {
                batch_id: batch.id,
                kind: "raw_read".into(),
                format: "ab1".into(),
                original_name: "read.ab1".into(),
                byte_size: object.byte_size,
                checksum: object.checksum.clone(),
                object_path: object.relative_path.clone(),
                source_path: None,
            },
        )
        .unwrap();
        let plan = prepare_full_backup(&conn, &target, "test").unwrap();
        let report = complete_full_backup(plan, &app_data, |_| {}).unwrap();
        assert_eq!(report.object_count, 1);
        assert!(Path::new(&report.path).join("library.sqlite").is_file());
        assert!(Path::new(&report.path)
            .join("objects")
            .join(object.relative_path)
            .is_file());
        let _ = fs::remove_dir_all(app_data);
        let _ = fs::remove_dir_all(target);
    }

    #[test]
    fn healthcheck_reports_missing_and_orphan_objects() {
        let app_data = temp_dir("health");
        fs::create_dir_all(app_data.join("objects/sha256/ff/ff")).unwrap();
        fs::write(app_data.join("objects/sha256/ff/ff/orphan.blob"), b"x").unwrap();
        let mut conn = db::open_in_memory().unwrap();
        let batch = assets::create_batch(
            &mut conn,
            CreateDataBatchInput {
                name: "Run".into(),
                method: "sanger".into(),
                folder_id: None,
                note: None,
            },
        )
        .unwrap();
        assets::register_asset(
            &mut conn,
            RegisterDataAssetInput {
                batch_id: batch.id,
                kind: "raw_read".into(),
                format: "ab1".into(),
                original_name: "missing.ab1".into(),
                byte_size: 1,
                checksum: "a".repeat(64),
                object_path: "sha256/aa/aa/missing.blob".into(),
                source_path: None,
            },
        )
        .unwrap();
        let report = healthcheck(&conn, &app_data, false).unwrap();
        assert_eq!(report.missing_objects, 1);
        assert_eq!(report.orphan_objects, 1);
        let _ = fs::remove_dir_all(app_data);
    }

    #[test]
    fn daily_metadata_manifest_names_its_actual_sqlite_snapshot() {
        let app_data = temp_dir("metadata_backup");
        fs::create_dir_all(&app_data).unwrap();
        let conn = db::open_in_memory().unwrap();
        let sqlite = create_daily_metadata_backup(&conn, &app_data, "test")
            .unwrap()
            .unwrap();
        let date = time::OffsetDateTime::now_utc().date().to_string();
        let manifest: serde_json::Value = serde_json::from_slice(
            &fs::read(
                app_data
                    .join("backups")
                    .join(format!("metadata-{date}.objects.json")),
            )
            .unwrap(),
        )
        .unwrap();
        assert_eq!(
            manifest["databasePath"].as_str(),
            sqlite.file_name().and_then(|name| name.to_str())
        );
        assert!(create_daily_metadata_backup(&conn, &app_data, "test")
            .unwrap()
            .is_none());
        let _ = fs::remove_dir_all(app_data);
    }
}
