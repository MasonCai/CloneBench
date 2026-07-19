//! Managed, content-addressed storage for imported data-drive files.
//!
//! Files are streamed through staging while hashing, fsynced, and atomically
//! moved into `objects/sha256`. Sequence/read contents are never logged.

use std::fs::{self, File, OpenOptions};
use std::io::{BufReader, BufWriter, Read, Write};
use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};

use crate::db::{new_id, DbError, DbResult};

const BUFFER_BYTES: usize = 1024 * 1024;

#[derive(Debug, Clone)]
pub struct ManagedObject {
    pub checksum: String,
    pub byte_size: i64,
    /// Relative to `<appData>/objects`; safe to persist as metadata.
    pub relative_path: String,
    pub reused: bool,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ObjectStoreStats {
    pub object_count: u64,
    pub object_bytes: u64,
    pub staging_count: u64,
    pub staging_bytes: u64,
}

fn io_error(context: &str, error: std::io::Error) -> DbError {
    DbError::Io(format!("{context}: {error}"))
}

fn safe_relative_path(checksum: &str) -> String {
    format!(
        "sha256/{}/{}/{}.blob",
        &checksum[0..2],
        &checksum[2..4],
        checksum
    )
}

pub fn managed_path(app_data: &Path, relative_path: &str) -> DbResult<PathBuf> {
    let relative = Path::new(relative_path);
    if relative.is_absolute()
        || relative
            .components()
            .any(|part| !matches!(part, std::path::Component::Normal(_)))
    {
        return Err(DbError::Validation("invalid managed object path".into()));
    }
    Ok(app_data.join("objects").join(relative))
}

#[cfg(test)]
pub fn store_file(app_data: &Path, source: &Path) -> DbResult<ManagedObject> {
    store_file_controlled(app_data, source, || false, |_| {})
}

pub fn store_file_controlled(
    app_data: &Path,
    source: &Path,
    mut should_cancel: impl FnMut() -> bool,
    mut on_progress: impl FnMut(u64),
) -> DbResult<ManagedObject> {
    store_file_controlled_inner(app_data, source, &mut should_cancel, &mut on_progress, None)
}

fn store_file_controlled_inner(
    app_data: &Path,
    source: &Path,
    should_cancel: &mut impl FnMut() -> bool,
    on_progress: &mut impl FnMut(u64),
    write_failure_after: Option<u64>,
) -> DbResult<ManagedObject> {
    let metadata = fs::symlink_metadata(source).map_err(|error| io_error("read source", error))?;
    if metadata.file_type().is_symlink() || !metadata.is_file() {
        return Err(DbError::Validation(
            "managed imports require a regular file".into(),
        ));
    }

    let staging_dir = app_data.join("staging");
    fs::create_dir_all(&staging_dir).map_err(|error| io_error("create staging", error))?;
    let staging_path = staging_dir.join(format!("{}.part", new_id()));
    let source_file = File::open(source).map_err(|error| io_error("open source", error))?;
    let staging_file = OpenOptions::new()
        .create_new(true)
        .write(true)
        .open(&staging_path)
        .map_err(|error| io_error("create staging file", error))?;
    let result = stream_to_staging(
        source_file,
        staging_file,
        &staging_path,
        should_cancel,
        on_progress,
        write_failure_after,
    );
    let (checksum, byte_size) = match result {
        Ok(value) => value,
        Err(error) => {
            let _ = fs::remove_file(&staging_path);
            return Err(error);
        }
    };

    let relative_path = safe_relative_path(&checksum);
    let destination = managed_path(app_data, &relative_path)?;
    if let Some(parent) = destination.parent() {
        fs::create_dir_all(parent).map_err(|error| io_error("create object directory", error))?;
    }
    if destination.exists() {
        let existing = destination
            .metadata()
            .map_err(|error| io_error("inspect managed object", error))?;
        if existing.len() != byte_size as u64 {
            let _ = fs::remove_file(&staging_path);
            return Err(DbError::CorruptDatabase(
                "managed object checksum exists with a different size".into(),
            ));
        }
        fs::remove_file(&staging_path).map_err(|error| io_error("clear staging", error))?;
        return Ok(ManagedObject {
            checksum,
            byte_size,
            relative_path,
            reused: true,
        });
    }

    match fs::rename(&staging_path, &destination) {
        Ok(()) => {}
        Err(_error) if destination.exists() => {
            let existing = destination
                .metadata()
                .map_err(|inner| io_error("inspect raced object", inner))?;
            if existing.len() != byte_size as u64 {
                let _ = fs::remove_file(&staging_path);
                return Err(DbError::CorruptDatabase(
                    "managed object race produced a size mismatch".into(),
                ));
            }
            fs::remove_file(&staging_path)
                .map_err(|inner| io_error("clear raced staging", inner))?;
            return Ok(ManagedObject {
                checksum,
                byte_size,
                relative_path,
                reused: true,
            });
        }
        Err(error) => {
            let _ = fs::remove_file(&staging_path);
            return Err(io_error("commit managed object", error));
        }
    }
    sync_directory(destination.parent().unwrap_or(app_data))?;
    Ok(ManagedObject {
        checksum,
        byte_size,
        relative_path,
        reused: false,
    })
}

fn stream_to_staging(
    source: File,
    staging: File,
    staging_path: &Path,
    should_cancel: &mut impl FnMut() -> bool,
    on_progress: &mut impl FnMut(u64),
    write_failure_after: Option<u64>,
) -> DbResult<(String, i64)> {
    let mut reader = BufReader::with_capacity(BUFFER_BYTES, source);
    let mut writer = BufWriter::with_capacity(BUFFER_BYTES, staging);
    let mut hasher = Sha256::new();
    let mut total = 0_u64;
    let mut buffer = vec![0_u8; BUFFER_BYTES];
    loop {
        if should_cancel() {
            return Err(DbError::Conflict("import cancelled".into()));
        }
        let read = reader
            .read(&mut buffer)
            .map_err(|error| io_error("read source", error))?;
        if read == 0 {
            break;
        }
        let next_total = total
            .checked_add(read as u64)
            .ok_or_else(|| DbError::Validation("file is too large".into()))?;
        if write_failure_after.is_some_and(|limit| next_total > limit) {
            return Err(DbError::Io(
                "write staging: No space left on device (simulated)".into(),
            ));
        }
        writer
            .write_all(&buffer[..read])
            .map_err(|error| io_error("write staging", error))?;
        hasher.update(&buffer[..read]);
        total = next_total;
        on_progress(total);
    }
    writer
        .flush()
        .map_err(|error| io_error("flush staging", error))?;
    writer
        .get_ref()
        .sync_all()
        .map_err(|error| io_error("sync staging", error))?;
    if total > i64::MAX as u64 {
        let _ = fs::remove_file(staging_path);
        return Err(DbError::Validation("file is too large".into()));
    }
    Ok((format!("{:x}", hasher.finalize()), total as i64))
}

#[cfg(unix)]
fn sync_directory(path: &Path) -> DbResult<()> {
    File::open(path)
        .and_then(|directory| directory.sync_all())
        .map_err(|error| io_error("sync object directory", error))
}

#[cfg(not(unix))]
fn sync_directory(_path: &Path) -> DbResult<()> {
    Ok(())
}

pub fn verify_object(
    app_data: &Path,
    relative_path: &str,
    checksum: &str,
    bytes: i64,
) -> DbResult<()> {
    if checksum.len() != 64 || bytes < 0 {
        return Err(DbError::Validation("invalid object metadata".into()));
    }
    let path = managed_path(app_data, relative_path)?;
    let file = File::open(&path).map_err(|error| io_error("open managed object", error))?;
    let mut reader = BufReader::with_capacity(BUFFER_BYTES, file);
    let mut hasher = Sha256::new();
    let mut total = 0_u64;
    let mut buffer = vec![0_u8; BUFFER_BYTES];
    loop {
        let read = reader
            .read(&mut buffer)
            .map_err(|error| io_error("read managed object", error))?;
        if read == 0 {
            break;
        }
        total += read as u64;
        hasher.update(&buffer[..read]);
    }
    let actual = format!("{:x}", hasher.finalize());
    if total != bytes as u64 || actual != checksum {
        return Err(DbError::CorruptDatabase(
            "managed object failed checksum verification".into(),
        ));
    }
    Ok(())
}

pub fn remove_object(app_data: &Path, relative_path: &str) -> DbResult<bool> {
    let path = managed_path(app_data, relative_path)?;
    match fs::remove_file(path) {
        Ok(()) => Ok(true),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(io_error("remove managed object", error)),
    }
}

pub fn read_object_limited(
    app_data: &Path,
    relative_path: &str,
    checksum: &str,
    expected_bytes: i64,
    max_bytes: u64,
) -> DbResult<Vec<u8>> {
    if expected_bytes < 0 || expected_bytes as u64 > max_bytes {
        return Err(DbError::Validation(format!(
            "managed asset exceeds the analysis loading limit of {max_bytes} bytes"
        )));
    }
    let path = managed_path(app_data, relative_path)?;
    let file = File::open(path).map_err(|error| io_error("open managed object", error))?;
    let mut bytes = Vec::with_capacity(expected_bytes as usize);
    file.take(max_bytes.saturating_add(1))
        .read_to_end(&mut bytes)
        .map_err(|error| io_error("read managed object", error))?;
    if bytes.len() as u64 > max_bytes || bytes.len() as i64 != expected_bytes {
        return Err(DbError::CorruptDatabase(
            "managed object size does not match metadata".into(),
        ));
    }
    let actual = format!("{:x}", Sha256::digest(&bytes));
    if actual != checksum {
        return Err(DbError::CorruptDatabase(
            "managed object failed checksum verification".into(),
        ));
    }
    Ok(bytes)
}

pub fn stats(app_data: &Path) -> DbResult<ObjectStoreStats> {
    let (object_count, object_bytes) = directory_stats(&app_data.join("objects"))?;
    let (staging_count, staging_bytes) = directory_stats(&app_data.join("staging"))?;
    Ok(ObjectStoreStats {
        object_count,
        object_bytes,
        staging_count,
        staging_bytes,
    })
}

fn directory_stats(root: &Path) -> DbResult<(u64, u64)> {
    if !root.exists() {
        return Ok((0, 0));
    }
    let mut count = 0_u64;
    let mut bytes = 0_u64;
    let mut pending = vec![root.to_path_buf()];
    while let Some(path) = pending.pop() {
        for entry in fs::read_dir(&path).map_err(|error| io_error("scan object store", error))? {
            let entry = entry.map_err(|error| io_error("scan object entry", error))?;
            let metadata = entry
                .metadata()
                .map_err(|error| io_error("inspect object entry", error))?;
            if metadata.is_dir() {
                pending.push(entry.path());
            } else if metadata.is_file() {
                count += 1;
                bytes = bytes.saturating_add(metadata.len());
            }
        }
    }
    Ok((count, bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir() -> PathBuf {
        std::env::temp_dir().join(format!("clonebench_object_test_{}", new_id()))
    }

    #[test]
    fn streaming_import_is_content_addressed_and_deduplicated() {
        let dir = temp_dir();
        fs::create_dir_all(&dir).unwrap();
        let source = dir.join("read.ab1");
        fs::write(&source, b"synthetic-test-data").unwrap();
        let first = store_file(&dir, &source).unwrap();
        assert!(!first.reused);
        assert_eq!(first.byte_size, 19);
        verify_object(&dir, &first.relative_path, &first.checksum, first.byte_size).unwrap();

        let second = store_file(&dir, &source).unwrap();
        assert!(second.reused);
        assert_eq!(second.relative_path, first.relative_path);
        let store_stats = stats(&dir).unwrap();
        assert_eq!(store_stats.object_count, 1);
        assert_eq!(store_stats.staging_count, 0);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn managed_paths_cannot_escape_the_object_root() {
        let dir = temp_dir();
        assert!(managed_path(&dir, "../outside").is_err());
        assert!(managed_path(&dir, "/absolute").is_err());
    }

    #[test]
    fn cancelled_stream_removes_staging_and_never_commits_an_object() {
        let dir = temp_dir();
        fs::create_dir_all(&dir).unwrap();
        let source = dir.join("large.fastq");
        fs::write(&source, vec![b'A'; BUFFER_BYTES * 3]).unwrap();
        let mut checks = 0;
        let error = store_file_controlled(
            &dir,
            &source,
            || {
                checks += 1;
                checks > 1
            },
            |_| {},
        )
        .unwrap_err();
        assert!(matches!(error, DbError::Conflict(_)));
        let store_stats = stats(&dir).unwrap();
        assert_eq!(store_stats.object_count, 0);
        assert_eq!(store_stats.staging_count, 0);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn storage_full_removes_staging_and_never_commits_an_object() {
        let dir = temp_dir();
        fs::create_dir_all(&dir).unwrap();
        let source = dir.join("large.fastq");
        fs::write(&source, vec![b'A'; BUFFER_BYTES * 3]).unwrap();
        let error = store_file_controlled_inner(
            &dir,
            &source,
            &mut || false,
            &mut |_| {},
            Some(BUFFER_BYTES as u64),
        )
        .unwrap_err();
        assert!(matches!(error, DbError::Io(message) if message.contains("No space left")));
        let store_stats = stats(&dir).unwrap();
        assert_eq!(store_stats.object_count, 0);
        assert_eq!(store_stats.staging_count, 0);
        let _ = fs::remove_dir_all(dir);
    }
}
