//! Thin Tauri wrappers for approved Phase 3 data-drive storage.

use tauri::{AppHandle, Manager, State};

use super::AppState;
use crate::db::models::{
    AnalysisArtifactRecord, AnalysisTaskDetail, AnalysisTaskRecord, CreateAnalysisArtifactInput,
    CreateAnalysisTaskInput, CreateDataBatchInput, DataAssetRecord, DataBatchSummary,
    ListDataBatchesQuery, ManagedAssetContent, SampleRecord, TagRecord, UpdateDataBatchPatch,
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
pub fn data_update_batch(
    state: State<'_, AppState>,
    id: String,
    patch: UpdateDataBatchPatch,
) -> DbResult<DataBatchSummary> {
    let mut conn = state.lock()?;
    db::assets::update_batch(&mut conn, &id, patch)
}

#[tauri::command]
pub fn data_move_batches(
    state: State<'_, AppState>,
    ids: Vec<String>,
    folder_id: Option<String>,
) -> DbResult<()> {
    let mut conn = state.lock()?;
    db::assets::move_batches(&mut conn, &ids, folder_id)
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
pub fn data_create_sample(
    state: State<'_, AppState>,
    batch_id: String,
    name: String,
) -> DbResult<SampleRecord> {
    let conn = state.lock()?;
    db::assets::create_sample(&conn, &batch_id, &name)
}

#[tauri::command]
pub fn data_list_samples(
    state: State<'_, AppState>,
    batch_id: String,
) -> DbResult<Vec<SampleRecord>> {
    let conn = state.lock()?;
    db::assets::list_samples(&conn, &batch_id)
}

#[tauri::command]
pub fn data_rename_sample(
    state: State<'_, AppState>,
    id: String,
    name: String,
) -> DbResult<SampleRecord> {
    let conn = state.lock()?;
    db::assets::rename_sample(&conn, &id, &name)
}

#[tauri::command]
pub fn data_delete_sample(state: State<'_, AppState>, id: String) -> DbResult<()> {
    let conn = state.lock()?;
    db::assets::delete_sample(&conn, &id)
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
pub fn data_unassign_asset(
    state: State<'_, AppState>,
    sample_id: String,
    asset_id: String,
    role: String,
) -> DbResult<()> {
    let conn = state.lock()?;
    db::assets::unassign_asset(&conn, &sample_id, &asset_id, &role)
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
pub fn data_read_asset(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> DbResult<ManagedAssetContent> {
    const ANALYSIS_LOAD_LIMIT: u64 = 32 * 1024 * 1024;
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|error| DbError::Io(error.to_string()))?;
    let (asset, path, checksum, bytes) = {
        let conn = state.lock()?;
        let asset = db::assets::get_asset(&conn, &id)?
            .filter(|asset| asset.deleted_at.is_none())
            .ok_or_else(|| DbError::NotFound(format!("active asset {id}")))?;
        let (path, checksum, bytes) = db::assets::asset_object_ref(&conn, &id)?
            .ok_or_else(|| DbError::NotFound(format!("asset {id}")))?;
        (asset, path, checksum, bytes)
    };
    let content =
        object_store::read_object_limited(&app_data, &path, &checksum, bytes, ANALYSIS_LOAD_LIMIT)?;
    Ok(ManagedAssetContent {
        asset,
        bytes: content,
    })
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
pub fn data_get_analysis_task(
    state: State<'_, AppState>,
    id: String,
) -> DbResult<AnalysisTaskDetail> {
    let conn = state.lock()?;
    db::tasks::get_task_detail(&conn, &id)?.ok_or_else(|| DbError::NotFound(format!("task {id}")))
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
pub fn data_create_analysis_artifact(
    state: State<'_, AppState>,
    input: CreateAnalysisArtifactInput,
) -> DbResult<AnalysisArtifactRecord> {
    let conn = state.lock()?;
    db::tasks::create_artifact(&conn, input)
}

#[tauri::command]
pub fn data_storage_stats(app: AppHandle) -> DbResult<ObjectStoreStats> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|error| DbError::Io(error.to_string()))?;
    object_store::stats(&app_data)
}
