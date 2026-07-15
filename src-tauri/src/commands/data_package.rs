//! Tauri commands for portable selected-batch packages.

use std::path::{Path, PathBuf};

use tauri::{AppHandle, Emitter, Manager, State};

use super::AppState;
use crate::batch_package::{self, BatchExportReport, BatchImportReport};
use crate::db::{DbError, DbResult};

#[tauri::command]
pub async fn data_export_batch_package(
    app: AppHandle,
    state: State<'_, AppState>,
    batch_ids: Vec<String>,
    target_path: String,
) -> DbResult<BatchExportReport> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|error| DbError::Io(error.to_string()))?;
    let plan = {
        let conn = state.lock()?;
        batch_package::prepare_export(
            &conn,
            Path::new(&target_path),
            &batch_ids,
            app.package_info().version.to_string().as_str(),
        )?
    };
    let progress_app = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        batch_package::complete_export(plan, &app_data, |progress| {
            let _ = progress_app.emit("data-batch-package-progress", progress);
        })
    })
    .await
    .map_err(|error| DbError::Io(format!("batch package export worker failed: {error}")))?
}

#[tauri::command]
pub async fn data_import_batch_package(
    app: AppHandle,
    state: State<'_, AppState>,
    package_path: String,
) -> DbResult<BatchImportReport> {
    let app_data = app
        .path()
        .app_data_dir()
        .map_err(|error| DbError::Io(error.to_string()))?;
    let progress_app = app.clone();
    let package_dir = PathBuf::from(package_path);
    let plan = tauri::async_runtime::spawn_blocking(move || {
        batch_package::prepare_import(&package_dir, &app_data, |progress| {
            let _ = progress_app.emit("data-batch-package-progress", progress);
        })
    })
    .await
    .map_err(|error| DbError::Io(format!("batch package import worker failed: {error}")))??;
    let mut conn = state.lock()?;
    batch_package::commit_import(&mut conn, plan)
}
