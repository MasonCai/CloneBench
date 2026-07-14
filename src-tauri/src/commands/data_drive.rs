//! Thin Tauri wrappers for approved Phase 3 data-drive storage.

use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager, State};

use super::AppState;
use crate::db::models::{
    AnalysisTaskRecord, CreateAnalysisTaskInput, CreateDataBatchInput, DataAssetRecord,
    DataBatchSummary, ImportDataFileOutcome, ImportDataFilesInput, ImportDataFilesReport,
    ListDataBatchesQuery, SampleRecord, TagRecord,
};
use crate::db::{self, DbError, DbResult};
use crate::object_store::{self, ObjectStoreStats};

#[tauri::command]
pub fn data_create_batch(
    state: State<'_, AppState>,
    input: CreateDataBatchInput,
) -> DbResult<DataBatchSummary> {
    let mut conn = state.lock()?;
    db::assets::create_batch(&mut conn, input)
}

#[tauri::command]
pub fn data_list_batches(
    state: State<'_, AppState>,
    query: ListDataBatchesQuery,
) -> DbResult<Vec<DataBatchSummary>> {
    let conn = state.lock()?;
    db::assets::list_batches(&conn, query)
}

#[tauri::command]
pub fn data_list_assets(
    state: State<'_, AppState>,
    batch_id: String,
) -> DbResult<Vec<DataAssetRecord>> {
    let conn = state.lock()?;
    db::assets::list_assets(&conn, &batch_id)
}

#[tauri::command]
pub fn data_import_files(
    app: AppHandle,
    state: State<'_, AppState>,
    input: ImportDataFilesInput,
) -> DbResult<ImportDataFilesReport> {
    if input.files.is_empty() || input.files.len() > 10_000 {
        return Err(DbError::Validation("import requires 1-10000 files".into()));
    }
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|error| DbError::Io(error.to_string()))?;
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
    for file in input.files {
        let source = PathBuf::from(&file.source_path);
        let original_name = source
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("unnamed")
            .to_string();
        let result = import_one(
            &app_data,
            &state,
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
                failed += 1;
                outcomes.push(ImportDataFileOutcome {
                    original_name,
                    asset: None,
                    reused_object: false,
                    error_kind: Some(error_kind(&error).into()),
                    error_message: Some(error.to_string()),
                });
            }
        }
    }
    Ok(ImportDataFilesReport {
        batch_id: input.batch_id,
        imported,
        failed,
        reused_objects,
        outcomes,
    })
}

fn import_one(
    app_data: &Path,
    state: &State<'_, AppState>,
    batch_id: &str,
    source: &Path,
    requested_kind: Option<&str>,
) -> DbResult<(DataAssetRecord, bool)> {
    let object = object_store::store_file(app_data, source)?;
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

#[tauri::command]
pub fn data_create_sample(
    state: State<'_, AppState>,
    batch_id: String,
    name: String,
) -> DbResult<SampleRecord> {
    let conn = state.lock()?;
    db::assets::create_sample(&conn, &batch_id, &name)
}

#[tauri::command]
pub fn data_assign_asset(
    state: State<'_, AppState>,
    sample_id: String,
    asset_id: String,
    role: String,
    source: String,
    confirmed: bool,
) -> DbResult<()> {
    let conn = state.lock()?;
    db::assets::assign_asset(&conn, &sample_id, &asset_id, &role, &source, confirmed)
}

#[tauri::command]
pub fn data_create_tag(
    state: State<'_, AppState>,
    name: String,
    color: Option<String>,
) -> DbResult<TagRecord> {
    let conn = state.lock()?;
    db::assets::create_tag(&conn, &name, color.as_deref())
}

#[tauri::command]
pub fn data_list_tags(state: State<'_, AppState>) -> DbResult<Vec<TagRecord>> {
    let conn = state.lock()?;
    db::assets::list_tags(&conn)
}

#[tauri::command]
pub fn data_set_batch_tags(
    state: State<'_, AppState>,
    batch_ids: Vec<String>,
    tag_ids: Vec<String>,
) -> DbResult<()> {
    let mut conn = state.lock()?;
    db::assets::set_batch_tags(&mut conn, &batch_ids, &tag_ids)
}

#[tauri::command]
pub fn data_delete_batches(state: State<'_, AppState>, ids: Vec<String>) -> DbResult<()> {
    let mut conn = state.lock()?;
    db::assets::soft_delete_batches(&mut conn, &ids)
}

#[tauri::command]
pub fn data_restore_batches(state: State<'_, AppState>, ids: Vec<String>) -> DbResult<()> {
    let mut conn = state.lock()?;
    db::assets::restore_batches(&mut conn, &ids)
}

#[tauri::command]
pub fn data_purge_batches(
    app: AppHandle,
    state: State<'_, AppState>,
    ids: Vec<String>,
) -> DbResult<i64> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|error| DbError::Io(error.to_string()))?;
    let paths = {
        let mut conn = state.lock()?;
        db::assets::purge_batches(&mut conn, &ids)?
    };
    let mut removed = 0_i64;
    for path in paths {
        removed += i64::from(object_store::remove_object(&app_data, &path)?);
    }
    Ok(removed)
}

#[tauri::command]
pub fn data_verify_asset(app: AppHandle, state: State<'_, AppState>, id: String) -> DbResult<()> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|error| DbError::Io(error.to_string()))?;
    let (path, checksum, bytes) = {
        let conn = state.lock()?;
        db::assets::asset_object_ref(&conn, &id)?
            .ok_or_else(|| DbError::NotFound(format!("asset {id}")))?
    };
    object_store::verify_object(&app_data, &path, &checksum, bytes)
}

#[tauri::command]
pub fn data_create_analysis_task(
    state: State<'_, AppState>,
    input: CreateAnalysisTaskInput,
) -> DbResult<AnalysisTaskRecord> {
    let mut conn = state.lock()?;
    db::tasks::create_task(&mut conn, input)
}

#[tauri::command]
pub fn data_list_analysis_tasks(
    state: State<'_, AppState>,
    limit: Option<i64>,
    offset: Option<i64>,
) -> DbResult<Vec<AnalysisTaskRecord>> {
    let conn = state.lock()?;
    db::tasks::list_tasks(&conn, limit.unwrap_or(100), offset.unwrap_or(0))
}

#[tauri::command]
pub fn data_update_analysis_task_status(
    state: State<'_, AppState>,
    id: String,
    status: String,
    error_code: Option<String>,
) -> DbResult<()> {
    let conn = state.lock()?;
    db::tasks::update_task_status(&conn, &id, &status, error_code.as_deref())
}

#[tauri::command]
pub fn data_storage_stats(app: AppHandle) -> DbResult<ObjectStoreStats> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|error| DbError::Io(error.to_string()))?;
    object_store::stats(&app_data)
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
