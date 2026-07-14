//! Cancellable, progress-reporting imports into managed object storage.

use std::path::{Path, PathBuf};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, State};

use super::AppState;
use crate::db::models::{
    DataAssetRecord, ImportDataFileOutcome, ImportDataFilesInput, ImportDataFilesReport,
};
use crate::db::{self, DbError, DbResult};
use crate::object_store;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ImportProgress {
    session_id: String,
    processed_files: usize,
    total_files: usize,
    current_file_bytes: u64,
    current_file_size: u64,
}

#[tauri::command]
pub async fn data_import_files(
    app: AppHandle,
    input: ImportDataFilesInput,
) -> DbResult<ImportDataFilesReport> {
    let worker_app = app.clone();
    tauri::async_runtime::spawn_blocking(move || import_files_sync(&worker_app, input))
        .await
        .map_err(|error| DbError::Io(format!("import worker failed: {error}")))?
}

fn import_files_sync(
    app: &AppHandle,
    input: ImportDataFilesInput,
) -> DbResult<ImportDataFilesReport> {
    if input.files.is_empty() || input.files.len() > 10_000 {
        return Err(DbError::Validation("import requires 1-10000 files".into()));
    }
    if input.session_id.trim().is_empty() || input.session_id.len() > 120 {
        return Err(DbError::Validation("invalid import session id".into()));
    }
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|error| DbError::Io(error.to_string()))?;
    let state = app.state::<AppState>();
    {
        let conn = state.lock()?;
        if db::assets::get_batch(&conn, &input.batch_id)?.is_none() {
            return Err(DbError::NotFound(format!("batch {}", input.batch_id)));
        }
    }

    let mut outcomes = Vec::with_capacity(input.files.len());
    let mut imported = 0_i64;
    let mut failed = 0_i64;
    let mut reused_objects = 0_i64;
    let total_files = input.files.len();
    let mut cancelled = false;
    for (file_index, file) in input.files.into_iter().enumerate() {
        if state.import_cancelled(&input.session_id) {
            cancelled = true;
            break;
        }
        let source = PathBuf::from(&file.source_path);
        let original_name = source
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("unnamed")
            .to_string();
        let file_size = source
            .metadata()
            .map(|metadata| metadata.len())
            .unwrap_or(0);
        let result = import_one(
            app,
            &app_data,
            &state,
            &input.session_id,
            file_index,
            total_files,
            file_size,
            &input.batch_id,
            &source,
            file.kind.as_deref(),
        );
        match result {
            Ok((asset, reused)) => {
                imported += 1;
                reused_objects += i64::from(reused);
                outcomes.push(ImportDataFileOutcome {
                    original_name,
                    asset: Some(asset),
                    reused_object: reused,
                    error_kind: None,
                    error_message: None,
                });
            }
            Err(error) => {
                let was_cancelled = state.import_cancelled(&input.session_id);
                failed += 1;
                outcomes.push(ImportDataFileOutcome {
                    original_name,
                    asset: None,
                    reused_object: false,
                    error_kind: Some(
                        if was_cancelled {
                            "cancelled"
                        } else {
                            error_kind(&error)
                        }
                        .into(),
                    ),
                    error_message: Some(error.to_string()),
                });
                if was_cancelled {
                    cancelled = true;
                    break;
                }
            }
        }
        emit_progress(
            app,
            &input.session_id,
            file_index + 1,
            total_files,
            file_size,
            file_size,
        );
    }
    if failed > 0 || cancelled {
        let conn = state.lock()?;
        db::assets::set_batch_state(&conn, &input.batch_id, "incomplete")?;
    }
    state.clear_import(&input.session_id);
    Ok(ImportDataFilesReport {
        batch_id: input.batch_id,
        imported,
        failed,
        reused_objects,
        cancelled,
        outcomes,
    })
}

#[allow(clippy::too_many_arguments)]
fn import_one(
    app: &AppHandle,
    app_data: &Path,
    state: &AppState,
    session_id: &str,
    file_index: usize,
    total_files: usize,
    file_size: u64,
    batch_id: &str,
    source: &Path,
    requested_kind: Option<&str>,
) -> DbResult<(DataAssetRecord, bool)> {
    let object = object_store::store_file_controlled(
        app_data,
        source,
        || state.import_cancelled(session_id),
        |bytes| emit_progress(app, session_id, file_index, total_files, bytes, file_size),
    )?;
    let original_name = source
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| DbError::Validation("file name is not valid UTF-8".into()))?;
    let (format, inferred_kind) = classify_file(original_name);
    let mut conn = state.lock()?;
    let asset = db::assets::register_asset(
        &mut conn,
        db::models::RegisterDataAssetInput {
            batch_id: batch_id.into(),
            kind: requested_kind.unwrap_or(inferred_kind).into(),
            format: format.into(),
            original_name: original_name.into(),
            byte_size: object.byte_size,
            checksum: object.checksum,
            object_path: object.relative_path,
            source_path: Some(source.to_string_lossy().into_owned()),
        },
    )?;
    Ok((asset, object.reused))
}

fn emit_progress(
    app: &AppHandle,
    session_id: &str,
    processed_files: usize,
    total_files: usize,
    current_file_bytes: u64,
    current_file_size: u64,
) {
    let _ = app.emit(
        "data-import-progress",
        ImportProgress {
            session_id: session_id.into(),
            processed_files,
            total_files,
            current_file_bytes,
            current_file_size,
        },
    );
}

#[tauri::command]
pub fn data_cancel_import(state: State<'_, AppState>, session_id: String) -> DbResult<()> {
    if session_id.trim().is_empty() || session_id.len() > 120 {
        return Err(DbError::Validation("invalid import session id".into()));
    }
    state.cancel_import(&session_id)
}

fn classify_file(name: &str) -> (&'static str, &'static str) {
    let lower = name.to_ascii_lowercase();
    if lower.ends_with(".ab1") || lower.ends_with(".abif") {
        ("ab1", "raw_read")
    } else if lower.ends_with(".fastq")
        || lower.ends_with(".fq")
        || lower.ends_with(".fastq.gz")
        || lower.ends_with(".fq.gz")
    {
        ("fastq", "raw_read")
    } else if lower.ends_with(".fasta") || lower.ends_with(".fa") || lower.ends_with(".fna") {
        ("fasta", "consensus")
    } else if lower.ends_with(".gb") || lower.ends_with(".gbk") {
        ("genbank", "consensus")
    } else {
        ("other", "attachment")
    }
}

fn error_kind(error: &DbError) -> &'static str {
    match error {
        DbError::Validation(_) => "validation",
        DbError::NotFound(_) => "not_found",
        DbError::Conflict(_) => "conflict",
        DbError::Io(_) => "io",
        DbError::Migration(_) => "migration",
        DbError::CorruptDatabase(_) => "corrupt_database",
        DbError::Sqlite(_) => "sqlite",
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn import_classification_is_conservative_and_compressed_fastq_aware() {
        assert_eq!(classify_file("A01.ab1"), ("ab1", "raw_read"));
        assert_eq!(classify_file("reads_R1.fastq.gz"), ("fastq", "raw_read"));
        assert_eq!(classify_file("vendor.gbk"), ("genbank", "consensus"));
        assert_eq!(classify_file("report.pdf"), ("other", "attachment"));
    }
}
