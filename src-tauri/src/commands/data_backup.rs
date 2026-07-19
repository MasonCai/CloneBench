//! Tauri commands for managed-data health and explicit full backups.

use std::path::Path;

use tauri::{AppHandle, Emitter, Manager, State};

use super::AppState;
use crate::data_backup::{
    self, DataHealthReport, FullBackupEstimate, FullBackupReport, FullRestoreReport,
};
use crate::db::{DbError, DbResult};

#[tauri::command]
pub fn data_estimate_full_backup(
    state: State<'_, AppState>,
    target_path: Option<String>,
) -> DbResult<FullBackupEstimate> {
    let conn = state.lock()?;
    data_backup::estimate(&conn, target_path.as_deref().map(Path::new))
}

#[tauri::command]
pub async fn data_export_full_backup(
    app: AppHandle,
    state: State<'_, AppState>,
    target_path: String,
) -> DbResult<FullBackupReport> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|error| DbError::Io(error.to_string()))?;
    let plan = {
        let conn = state.lock()?;
        data_backup::prepare_full_backup(
            &conn,
            Path::new(&target_path),
            app.package_info().version.to_string().as_str(),
        )?
    };
    let progress_app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        data_backup::complete_full_backup(plan, &app_data, |progress| {
            let _ = progress_app.emit("data-full-backup-progress", progress);
        })
    })
    .await
    .map_err(|error| DbError::Io(format!("full backup worker failed: {error}")))?
}

#[tauri::command]
pub async fn data_restore_full_backup(
    app: AppHandle,
    package_path: String,
) -> DbResult<FullRestoreReport> {
    let worker_app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        let app_data = worker_app
            .path()
            .app_data_dir()
            .map_err(|error| DbError::Io(error.to_string()))?;
        let state = worker_app.state::<AppState>();
        let mut conn = state.lock()?;
        let progress_app = worker_app.clone();
        data_backup::restore_full_backup(
            &mut conn,
            Path::new(&package_path),
            &app_data,
            worker_app.package_info().version.to_string().as_str(),
            |progress| {
                let _ = progress_app.emit("data-full-restore-progress", progress);
            },
        )
    })
    .await
    .map_err(|error| DbError::Io(format!("full restore worker failed: {error}")))?
}

#[tauri::command]
pub fn data_healthcheck(app: AppHandle, state: State<'_, AppState>) -> DbResult<DataHealthReport> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|error| DbError::Io(error.to_string()))?;
    let conn = state.lock()?;
    data_backup::healthcheck(&conn, &app_data, false)
}
