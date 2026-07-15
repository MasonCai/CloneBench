//! Thin Tauri command wrappers over the db layer. All locking + error mapping
//! lives here; the real logic is in `db::library` / `safety` (and unit-tested).
pub mod data_backup;
pub mod data_drive;
pub mod data_import;
pub mod data_package;

use std::collections::HashSet;
use std::fs::File;
use std::path::PathBuf;
use std::sync::Mutex;

use rusqlite::Connection;
use tauri::{AppHandle, Manager, State};

use crate::db::models::{
    CreateSequenceInput, CreateVerificationRecordInput, FolderRecord, LatestVerificationStatus,
    ListQuery, SequenceRecord, SequenceSummary, UpdateSequencePatch, VerificationRecord,
    VerificationRecordSummary, VersionSummary,
};
use crate::db::{self, DbError, DbResult};
use crate::safety::{self, BackupSummary};

pub struct AppState {
    // Owns the OS-level app-data lock for the complete Tauri process lifetime.
    // It is intentionally never read: dropping AppState releases the lock.
    pub _process_lock: File,
    pub conn: Mutex<Connection>,
    pub cancelled_imports: Mutex<HashSet<String>>,
}

impl AppState {
    pub(crate) fn lock(&self) -> DbResult<std::sync::MutexGuard<'_, Connection>> {
        self.conn
            .lock()
            .map_err(|e| DbError::Io(format!("db lock poisoned: {e}")))
    }

    pub(crate) fn cancel_import(&self, session_id: &str) -> DbResult<()> {
        self.cancelled_imports
            .lock()
            .map_err(|e| DbError::Io(format!("import lock poisoned: {e}")))?
            .insert(session_id.to_string());
        Ok(())
    }

    pub(crate) fn import_cancelled(&self, session_id: &str) -> bool {
        self.cancelled_imports
            .lock()
            .map(|sessions| sessions.contains(session_id))
            .unwrap_or(true)
    }

    pub(crate) fn clear_import(&self, session_id: &str) {
        if let Ok(mut sessions) = self.cancelled_imports.lock() {
            sessions.remove(session_id);
        }
    }
}

#[tauri::command]
pub fn library_list_sequences(
    state: State<'_, AppState>,
    query: ListQuery,
) -> DbResult<Vec<SequenceSummary>> {
    let conn = state.lock()?;
    db::library::list_sequences(&conn, query)
}

#[tauri::command]
pub fn library_search_sequences(
    state: State<'_, AppState>,
    query: String,
    limit: Option<i64>,
    folder_id: Option<String>,
    root_only: Option<bool>,
) -> DbResult<Vec<SequenceSummary>> {
    let conn = state.lock()?;
    db::library::search_sequences(
        &conn,
        &query,
        limit.unwrap_or(100),
        folder_id.as_deref(),
        root_only.unwrap_or(false),
    )
}

#[tauri::command]
pub fn library_list_deleted_sequences(
    state: State<'_, AppState>,
    limit: Option<i64>,
) -> DbResult<Vec<SequenceSummary>> {
    let conn = state.lock()?;
    db::library::list_deleted_sequences(&conn, limit.unwrap_or(500))
}

#[tauri::command]
pub fn library_get_sequence(state: State<'_, AppState>, id: String) -> DbResult<SequenceRecord> {
    let conn = state.lock()?;
    let rec = db::library::get_sequence(&conn, &id)?
        .ok_or_else(|| DbError::NotFound(format!("sequence {id}")))?;
    db::library::touch_opened(&conn, &id)?;
    Ok(rec)
}

#[tauri::command]
pub fn library_create_sequence(
    state: State<'_, AppState>,
    input: CreateSequenceInput,
) -> DbResult<SequenceRecord> {
    let mut conn = state.lock()?;
    db::library::create_sequence(&mut conn, input)
}

#[tauri::command]
pub fn library_update_sequence(
    state: State<'_, AppState>,
    id: String,
    patch: UpdateSequencePatch,
    expected_version: i64,
) -> DbResult<SequenceRecord> {
    let mut conn = state.lock()?;
    db::library::update_sequence(&mut conn, &id, patch, expected_version)
}

#[tauri::command]
pub fn library_delete_sequence(state: State<'_, AppState>, id: String, hard: bool) -> DbResult<()> {
    let conn = state.lock()?;
    db::library::delete_sequence(&conn, &id, hard)
}

#[tauri::command]
pub fn library_restore_sequence(state: State<'_, AppState>, id: String) -> DbResult<()> {
    let conn = state.lock()?;
    db::library::restore_sequence(&conn, &id)
}

#[tauri::command]
pub fn library_duplicate_sequence(
    state: State<'_, AppState>,
    id: String,
    name: Option<String>,
) -> DbResult<SequenceRecord> {
    let mut conn = state.lock()?;
    db::library::duplicate_sequence(&mut conn, &id, name)
}

#[tauri::command]
pub fn library_move_sequence(
    state: State<'_, AppState>,
    id: String,
    folder_id: Option<String>,
) -> DbResult<()> {
    let conn = state.lock()?;
    db::library::move_sequence(&conn, &id, folder_id)
}

#[tauri::command]
pub fn library_list_folders(state: State<'_, AppState>) -> DbResult<Vec<FolderRecord>> {
    let conn = state.lock()?;
    db::library::list_folders(&conn)
}

#[tauri::command]
pub fn library_create_folder(
    state: State<'_, AppState>,
    name: String,
    parent_id: Option<String>,
) -> DbResult<FolderRecord> {
    let conn = state.lock()?;
    db::library::create_folder(&conn, &name, parent_id)
}

#[tauri::command]
pub fn library_rename_folder(state: State<'_, AppState>, id: String, name: String) -> DbResult<()> {
    let conn = state.lock()?;
    db::library::rename_folder(&conn, &id, &name)
}

#[tauri::command]
pub fn library_delete_folder(state: State<'_, AppState>, id: String) -> DbResult<()> {
    let conn = state.lock()?;
    db::library::delete_folder(&conn, &id)
}

#[tauri::command]
pub fn library_list_versions(
    state: State<'_, AppState>,
    sequence_id: String,
) -> DbResult<Vec<VersionSummary>> {
    let conn = state.lock()?;
    db::library::list_versions(&conn, &sequence_id)
}

#[tauri::command]
pub fn library_get_sequence_version(
    state: State<'_, AppState>,
    sequence_id: String,
    version: i64,
) -> DbResult<String> {
    let conn = state.lock()?;
    db::library::get_sequence_version(&conn, &sequence_id, version)
}

#[tauri::command]
pub fn library_restore_version(
    state: State<'_, AppState>,
    sequence_id: String,
    version: i64,
) -> DbResult<SequenceRecord> {
    let mut conn = state.lock()?;
    db::library::restore_version(&mut conn, &sequence_id, version)
}

#[tauri::command]
pub fn library_create_verification_record(
    state: State<'_, AppState>,
    input: CreateVerificationRecordInput,
) -> DbResult<VerificationRecord> {
    let mut conn = state.lock()?;
    db::library::create_verification_record(&mut conn, input)
}

#[tauri::command]
pub fn library_list_verification_records(
    state: State<'_, AppState>,
    sequence_id: String,
) -> DbResult<Vec<VerificationRecordSummary>> {
    let conn = state.lock()?;
    db::library::list_verification_records(&conn, &sequence_id)
}

#[tauri::command]
pub fn library_list_latest_verification_statuses(
    state: State<'_, AppState>,
    sequence_ids: Vec<String>,
) -> DbResult<Vec<LatestVerificationStatus>> {
    let conn = state.lock()?;
    db::library::list_latest_verification_statuses(&conn, &sequence_ids)
}

#[tauri::command]
pub fn library_get_verification_record(
    state: State<'_, AppState>,
    id: String,
) -> DbResult<VerificationRecord> {
    let conn = state.lock()?;
    db::library::get_verification_record(&conn, &id)?
        .ok_or_else(|| DbError::NotFound(format!("verification record {id}")))
}

#[tauri::command]
pub fn library_delete_verification_record(state: State<'_, AppState>, id: String) -> DbResult<()> {
    let conn = state.lock()?;
    db::library::delete_verification_record(&conn, &id)
}

#[tauri::command]
pub fn library_healthcheck(state: State<'_, AppState>) -> DbResult<String> {
    let conn = state.lock()?;
    db::healthcheck(&conn)
}

/// Auto-named backup under `<appData>/backups/`. Returns the file path.
#[tauri::command]
pub fn library_create_backup(app: AppHandle, state: State<'_, AppState>) -> DbResult<String> {
    let stamp = db::now().replace([':', '.'], "-");
    let dest: PathBuf = app
        .path()
        .app_data_dir()
        .map_err(|e| DbError::Io(e.to_string()))?
        .join("backups")
        .join(format!("library-{stamp}.sqlite"));
    let conn = state.lock()?;
    safety::backup(&conn, &dest)?;
    Ok(dest.to_string_lossy().into_owned())
}

/// List auto-named backups under `<appData>/backups/`.
#[tauri::command]
pub fn library_list_backups(app: AppHandle) -> DbResult<Vec<BackupSummary>> {
    let backups_dir: PathBuf = app
        .path()
        .app_data_dir()
        .map_err(|e| DbError::Io(e.to_string()))?
        .join("backups");
    safety::list_backups(&backups_dir)
}

/// Restore the live library from a named backup under `<appData>/backups/`.
/// The current data is snapshotted to `<appData>/recovery/` first; that path is
/// returned. `file_name` is validated to stay inside the backups directory.
#[tauri::command]
pub fn library_restore_backup(
    app: AppHandle,
    state: State<'_, AppState>,
    file_name: String,
) -> DbResult<String> {
    if file_name.is_empty()
        || file_name.contains('/')
        || file_name.contains('\\')
        || file_name.contains("..")
    {
        return Err(DbError::Validation(format!(
            "invalid backup name: {file_name}"
        )));
    }
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|e| DbError::Io(e.to_string()))?;
    let backup_path = app_data.join("backups").join(&file_name);
    let recovery_dir = app_data.join("recovery");
    let mut conn = state.lock()?;
    let pre = safety::restore_backup(&mut conn, &backup_path, &recovery_dir)?;
    Ok(pre.to_string_lossy().into_owned())
}

/// One-click full-library export to a user-chosen path.
#[tauri::command]
pub fn library_export_all(state: State<'_, AppState>, target_path: String) -> DbResult<String> {
    let conn = state.lock()?;
    let exported = safety::export_all(
        &conn,
        std::path::Path::new(&target_path),
        env!("CARGO_PKG_VERSION"),
    )?;
    Ok(exported.to_string_lossy().into_owned())
}
