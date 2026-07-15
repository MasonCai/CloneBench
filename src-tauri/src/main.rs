// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod batch_package;
mod commands;
mod data_backup;
mod db;
mod object_store;
mod safety;

use std::collections::HashSet;
use std::sync::Mutex;

use tauri::Manager;

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .setup(|app| {
            let app_data = app.path().app_data_dir().expect("resolve app data dir");
            // Acquire the process-lifetime lock before opening the database or
            // recovering tasks. A second instance must not mark work owned by
            // the first process as interrupted.
            let process_lock = safety::acquire_process_lock(&app_data).map_err(|error| {
                format!(
                    "another CloneBench instance is already using {}: {error}",
                    app_data.display()
                )
            })?;
            let db_path = app_data.join("library.sqlite");
            let mut conn = db::open(&db_path).expect("open library database");
            if let Err(error) = db::tasks::recover_interrupted_tasks(&mut conn) {
                eprintln!("analysis task recovery error: {error}");
            }
            // Startup integrity probe — logged, never blocks launch.
            match db::healthcheck(&conn) {
                Ok(r) if r != "ok" => eprintln!("library integrity_check: {r}"),
                Err(e) => eprintln!("library healthcheck error: {e}"),
                _ => {}
            }
            match data_backup::healthcheck(&conn, &app_data, true) {
                Ok(report) if report.missing_objects > 0 || report.orphan_objects > 0 => eprintln!(
                    "data drive healthcheck: {} missing, {} orphaned object(s)",
                    report.missing_objects, report.orphan_objects
                ),
                Err(error) => eprintln!("data drive healthcheck error: {error}"),
                _ => {}
            }
            if let Err(error) = data_backup::create_daily_metadata_backup(
                &conn,
                &app_data,
                &app.package_info().version.to_string(),
            ) {
                eprintln!("metadata backup error: {error}");
            }
            app.manage(commands::AppState {
                _process_lock: process_lock,
                conn: Mutex::new(conn),
                cancelled_imports: Mutex::new(HashSet::new()),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::library_list_sequences,
            commands::library_list_deleted_sequences,
            commands::library_search_sequences,
            commands::library_get_sequence,
            commands::library_create_sequence,
            commands::library_update_sequence,
            commands::library_delete_sequence,
            commands::library_restore_sequence,
            commands::library_duplicate_sequence,
            commands::library_move_sequence,
            commands::library_list_folders,
            commands::library_create_folder,
            commands::library_rename_folder,
            commands::library_delete_folder,
            commands::library_list_versions,
            commands::library_get_sequence_version,
            commands::library_restore_version,
            commands::library_create_verification_record,
            commands::library_list_verification_records,
            commands::library_list_latest_verification_statuses,
            commands::library_get_verification_record,
            commands::library_delete_verification_record,
            commands::library_healthcheck,
            commands::library_create_backup,
            commands::library_list_backups,
            commands::library_restore_backup,
            commands::library_export_all,
            commands::data_drive::data_create_batch,
            commands::data_drive::data_list_batches,
            commands::data_drive::data_update_batch,
            commands::data_drive::data_move_batches,
            commands::data_drive::data_list_assets,
            commands::data_import::data_import_files,
            commands::data_import::data_cancel_import,
            commands::data_drive::data_create_sample,
            commands::data_drive::data_list_samples,
            commands::data_drive::data_rename_sample,
            commands::data_drive::data_delete_sample,
            commands::data_drive::data_assign_asset,
            commands::data_drive::data_unassign_asset,
            commands::data_drive::data_create_tag,
            commands::data_drive::data_list_tags,
            commands::data_drive::data_set_batch_tags,
            commands::data_drive::data_delete_batches,
            commands::data_drive::data_restore_batches,
            commands::data_drive::data_purge_batches,
            commands::data_drive::data_verify_asset,
            commands::data_drive::data_read_asset,
            commands::data_drive::data_create_analysis_task,
            commands::data_drive::data_list_analysis_tasks,
            commands::data_drive::data_get_analysis_task,
            commands::data_drive::data_update_analysis_task_status,
            commands::data_drive::data_create_analysis_artifact,
            commands::data_drive::data_storage_stats,
            commands::data_backup::data_estimate_full_backup,
            commands::data_backup::data_export_full_backup,
            commands::data_backup::data_restore_full_backup,
            commands::data_backup::data_healthcheck,
            commands::data_package::data_export_batch_package,
            commands::data_package::data_import_batch_package,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
