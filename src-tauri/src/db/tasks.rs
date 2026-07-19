//! Durable analysis-task metadata. Inputs are validated against their current
//! asset or sequence checksum, copied into immutable snapshot rows, and never
//! updated in place; reruns create a new task linked through `rerun_of`.

use rusqlite::{params, Connection, OptionalExtension};

use super::models::{
    AnalysisArtifactRecord, AnalysisTaskDetail, AnalysisTaskRecord, CreateAnalysisArtifactInput,
    CreateAnalysisTaskInput, TaskInputDraft, TaskInputRecord,
};
use super::{insert_event, new_id, now, DbError, DbResult};

const METHODS: &[&str] = &["sanger", "short_read", "long_read", "unknown"];
const SOURCE_KINDS: &[&str] = &["asset", "sequence"];

fn parse_object(value: &str, field: &str) -> DbResult<()> {
    let parsed: serde_json::Value = serde_json::from_str(value)?;
    if parsed.is_object() {
        Ok(())
    } else {
        Err(DbError::Validation(format!(
            "{field} must be a JSON object"
        )))
    }
}

fn validate_input(conn: &Connection, input: &TaskInputDraft) -> DbResult<()> {
    if !SOURCE_KINDS.contains(&input.source_kind.as_str()) {
        return Err(DbError::Validation(format!(
            "unsupported task input kind: {}",
            input.source_kind
        )));
    }
    if input.role.trim().is_empty() || input.checksum.len() != 64 {
        return Err(DbError::Validation("invalid task input metadata".into()));
    }
    parse_object(&input.snapshot_json, "snapshotJson")?;
    match input.source_kind.as_str() {
        "asset" => {
            let actual: Option<String> = conn
                .query_row(
                    "SELECT checksum FROM data_assets
                     WHERE id = ?1 AND deleted_at IS NULL",
                    [&input.source_id],
                    |row| row.get(0),
                )
                .optional()?;
            match actual {
                Some(checksum) if checksum == input.checksum => Ok(()),
                Some(_) => Err(DbError::Conflict(format!(
                    "asset {} checksum changed",
                    input.source_id
                ))),
                None => Err(DbError::NotFound(format!("asset {}", input.source_id))),
            }
        }
        "sequence" => {
            let (version, checksum): (i64, String) = conn
                .query_row(
                    "SELECT version, checksum FROM sequences
                     WHERE id = ?1 AND deleted_at IS NULL",
                    [&input.source_id],
                    |row| Ok((row.get(0)?, row.get(1)?)),
                )
                .optional()?
                .ok_or_else(|| DbError::NotFound(format!("sequence {}", input.source_id)))?;
            if input.source_version != Some(version) || input.checksum != checksum {
                return Err(DbError::Conflict(format!(
                    "sequence {} version or checksum changed",
                    input.source_id
                )));
            }
            Ok(())
        }
        _ => unreachable!(),
    }
}

pub fn create_task(
    conn: &mut Connection,
    input: CreateAnalysisTaskInput,
) -> DbResult<AnalysisTaskRecord> {
    if input.task_type.trim().is_empty() || input.task_type.len() > 120 {
        return Err(DbError::Validation("invalid task type".into()));
    }
    if !METHODS.contains(&input.method.as_str()) {
        return Err(DbError::Validation(format!(
            "unsupported sequencing method: {}",
            input.method
        )));
    }
    parse_object(&input.params_json, "paramsJson")?;
    if input.inputs.is_empty() {
        return Err(DbError::Validation(
            "analysis task requires at least one input".into(),
        ));
    }
    if let Some(sequence_id) = input.bound_sequence_id.as_deref() {
        let active = conn
            .query_row(
                "SELECT 1 FROM sequences WHERE id = ?1 AND deleted_at IS NULL",
                [sequence_id],
                |_| Ok(()),
            )
            .optional()?
            .is_some();
        if !active {
            return Err(DbError::NotFound(format!("sequence {sequence_id}")));
        }
    }
    if let Some(rerun_of) = input.rerun_of.as_deref() {
        let exists = conn
            .query_row(
                "SELECT 1 FROM analysis_tasks WHERE id = ?1",
                [rerun_of],
                |_| Ok(()),
            )
            .optional()?
            .is_some();
        if !exists {
            return Err(DbError::NotFound(format!("task {rerun_of}")));
        }
    }
    for task_input in &input.inputs {
        validate_input(conn, task_input)?;
    }

    let id = new_id();
    let timestamp = now();
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO analysis_tasks
           (id, type, method, status, params_json, rerun_of, bound_sequence_id, created_at)
         VALUES (?1, ?2, ?3, 'queued', ?4, ?5, ?6, ?7)",
        params![
            id,
            input.task_type,
            input.method,
            input.params_json,
            input.rerun_of,
            input.bound_sequence_id,
            timestamp
        ],
    )?;
    for task_input in input.inputs {
        tx.execute(
            "INSERT INTO task_inputs
               (id, task_id, source_kind, source_id, source_version, checksum,
                role, snapshot_json, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
            params![
                new_id(),
                id,
                task_input.source_kind,
                task_input.source_id,
                task_input.source_version,
                task_input.checksum,
                task_input.role,
                task_input.snapshot_json,
                timestamp
            ],
        )?;
    }
    insert_event(&tx, "analysis_task", &id, "create", "{}")?;
    tx.commit()?;
    get_task(conn, &id)?.ok_or_else(|| DbError::NotFound(format!("task {id}")))
}

pub fn get_task(conn: &Connection, id: &str) -> DbResult<Option<AnalysisTaskRecord>> {
    conn.query_row(
        "SELECT t.id, t.type, t.method, t.status, t.params_json, t.rerun_of,
                t.bound_sequence_id, COUNT(DISTINCT i.id) AS input_count,
                COUNT(DISTINCT a.id) AS artifact_count,
                (SELECT b.id FROM task_inputs bi JOIN data_assets ba ON ba.id = bi.source_id
                 JOIN data_batches b ON b.id = ba.batch_id
                 WHERE bi.task_id = t.id AND bi.source_kind = 'asset'
                 ORDER BY bi.created_at, bi.id LIMIT 1) AS source_batch_id,
                (SELECT b.name FROM task_inputs bi JOIN data_assets ba ON ba.id = bi.source_id
                 JOIN data_batches b ON b.id = ba.batch_id
                 WHERE bi.task_id = t.id AND bi.source_kind = 'asset'
                 ORDER BY bi.created_at, bi.id LIMIT 1) AS source_batch_name,
                (SELECT json_extract(la.summary_json, '$.verdict')
                 FROM analysis_artifacts la WHERE la.task_id = t.id AND la.deleted_at IS NULL
                 ORDER BY la.created_at DESC, la.id DESC LIMIT 1) AS latest_verdict,
                t.created_at,
                t.started_at, t.finished_at, t.error_code
         FROM analysis_tasks t
         LEFT JOIN task_inputs i ON i.task_id = t.id
         LEFT JOIN analysis_artifacts a ON a.task_id = t.id AND a.deleted_at IS NULL
         WHERE t.id = ?1 AND t.deleted_at IS NULL
         GROUP BY t.id",
        [id],
        map_task,
    )
    .optional()
    .map_err(DbError::from)
}

pub fn list_tasks(conn: &Connection, limit: i64, offset: i64) -> DbResult<Vec<AnalysisTaskRecord>> {
    let mut stmt = conn.prepare(
        "SELECT t.id, t.type, t.method, t.status, t.params_json, t.rerun_of,
                t.bound_sequence_id, COUNT(DISTINCT i.id) AS input_count,
                COUNT(DISTINCT a.id) AS artifact_count,
                (SELECT b.id FROM task_inputs bi JOIN data_assets ba ON ba.id = bi.source_id
                 JOIN data_batches b ON b.id = ba.batch_id
                 WHERE bi.task_id = t.id AND bi.source_kind = 'asset'
                 ORDER BY bi.created_at, bi.id LIMIT 1) AS source_batch_id,
                (SELECT b.name FROM task_inputs bi JOIN data_assets ba ON ba.id = bi.source_id
                 JOIN data_batches b ON b.id = ba.batch_id
                 WHERE bi.task_id = t.id AND bi.source_kind = 'asset'
                 ORDER BY bi.created_at, bi.id LIMIT 1) AS source_batch_name,
                (SELECT json_extract(la.summary_json, '$.verdict')
                 FROM analysis_artifacts la WHERE la.task_id = t.id AND la.deleted_at IS NULL
                 ORDER BY la.created_at DESC, la.id DESC LIMIT 1) AS latest_verdict,
                t.created_at,
                t.started_at, t.finished_at, t.error_code
         FROM analysis_tasks t
         LEFT JOIN task_inputs i ON i.task_id = t.id
         LEFT JOIN analysis_artifacts a ON a.task_id = t.id AND a.deleted_at IS NULL
         WHERE t.deleted_at IS NULL
         GROUP BY t.id
         ORDER BY t.created_at DESC, t.id
         LIMIT ?1 OFFSET ?2",
    )?;
    let rows = stmt.query_map(params![limit.clamp(1, 200), offset.max(0)], map_task)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(DbError::from)
}

pub fn get_task_detail(conn: &Connection, id: &str) -> DbResult<Option<AnalysisTaskDetail>> {
    let Some(task) = get_task(conn, id)? else {
        return Ok(None);
    };
    let mut input_stmt = conn.prepare(
        "SELECT id, task_id, source_kind, source_id, source_version, checksum,
                role, snapshot_json, created_at
         FROM task_inputs WHERE task_id = ?1 ORDER BY rowid",
    )?;
    let inputs = input_stmt
        .query_map([id], |row| {
            Ok(TaskInputRecord {
                id: row.get("id")?,
                task_id: row.get("task_id")?,
                source_kind: row.get("source_kind")?,
                source_id: row.get("source_id")?,
                source_version: row.get("source_version")?,
                checksum: row.get("checksum")?,
                role: row.get("role")?,
                snapshot_json: row.get("snapshot_json")?,
                created_at: row.get("created_at")?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;

    let mut artifact_stmt = conn.prepare(
        "SELECT id, task_id, sample_id, kind, summary_json, evidence_json, created_at
         FROM analysis_artifacts
         WHERE task_id = ?1 AND deleted_at IS NULL
         ORDER BY created_at, id",
    )?;
    let artifacts = artifact_stmt
        .query_map([id], |row| {
            Ok(AnalysisArtifactRecord {
                id: row.get("id")?,
                task_id: row.get("task_id")?,
                sample_id: row.get("sample_id")?,
                kind: row.get("kind")?,
                summary_json: row.get("summary_json")?,
                evidence_json: row.get("evidence_json")?,
                created_at: row.get("created_at")?,
            })
        })?
        .collect::<Result<Vec<_>, _>>()?;
    let source_batch = conn
        .query_row(
            "SELECT b.id, b.name
             FROM task_inputs i JOIN data_assets a ON a.id = i.source_id
             JOIN data_batches b ON b.id = a.batch_id
             WHERE i.task_id = ?1 AND i.source_kind = 'asset'
             ORDER BY i.created_at, i.id LIMIT 1",
            [id],
            |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)),
        )
        .optional()?;
    let (source_batch_id, source_batch_name) = source_batch
        .map(|(batch_id, batch_name)| (Some(batch_id), Some(batch_name)))
        .unwrap_or((None, None));
    Ok(Some(AnalysisTaskDetail {
        task,
        inputs,
        artifacts,
        source_batch_id,
        source_batch_name,
    }))
}

fn map_task(row: &rusqlite::Row<'_>) -> rusqlite::Result<AnalysisTaskRecord> {
    Ok(AnalysisTaskRecord {
        id: row.get("id")?,
        task_type: row.get("type")?,
        method: row.get("method")?,
        status: row.get("status")?,
        params_json: row.get("params_json")?,
        rerun_of: row.get("rerun_of")?,
        bound_sequence_id: row.get("bound_sequence_id")?,
        input_count: row.get("input_count")?,
        artifact_count: row.get("artifact_count")?,
        source_batch_id: row.get("source_batch_id")?,
        source_batch_name: row.get("source_batch_name")?,
        latest_verdict: row.get("latest_verdict")?,
        created_at: row.get("created_at")?,
        started_at: row.get("started_at")?,
        finished_at: row.get("finished_at")?,
        error_code: row.get("error_code")?,
    })
}

pub fn update_task_status(
    conn: &Connection,
    id: &str,
    status: &str,
    error_code: Option<&str>,
) -> DbResult<()> {
    if !["queued", "running", "done", "failed", "cancelled"].contains(&status) {
        return Err(DbError::Validation(format!(
            "unsupported task status: {status}"
        )));
    }
    let timestamp = now();
    let changed = match status {
        "running" => conn.execute(
            "UPDATE analysis_tasks SET status = ?2, started_at = COALESCE(started_at, ?3),
                    error_code = NULL WHERE id = ?1 AND status = 'queued' AND deleted_at IS NULL",
            params![id, status, timestamp],
        )?,
        "done" | "failed" | "cancelled" => conn.execute(
            "UPDATE analysis_tasks SET status = ?2, finished_at = ?3, error_code = ?4
             WHERE id = ?1 AND status IN ('queued', 'running') AND deleted_at IS NULL",
            params![id, status, timestamp, error_code],
        )?,
        "queued" => 0,
        _ => unreachable!(),
    };
    if changed == 0 {
        return Err(DbError::Conflict(format!(
            "task {id} cannot transition to {status}"
        )));
    }
    Ok(())
}

/// Finalize tasks that belonged to a previous application process.
///
/// Analysis currently runs inside the desktop webview rather than in a durable
/// worker. Once the process restarts, neither a queued nor a running task can
/// still make progress. Keeping either state would therefore be misleading.
/// The existing `failed` state plus a stable error code records that fact
/// without expanding the approved storage schema.
pub fn recover_interrupted_tasks(conn: &mut Connection) -> DbResult<usize> {
    let timestamp = now();
    let tx = conn.transaction()?;
    let mut stmt = tx.prepare(
        "SELECT id FROM analysis_tasks
         WHERE deleted_at IS NULL AND status IN ('queued', 'running')
         ORDER BY created_at, id",
    )?;
    let ids = stmt
        .query_map([], |row| row.get::<_, String>(0))?
        .collect::<Result<Vec<_>, _>>()?;
    drop(stmt);

    for id in &ids {
        tx.execute(
            "UPDATE analysis_tasks
             SET status = 'failed', finished_at = ?2, error_code = 'app_interrupted'
             WHERE id = ?1 AND deleted_at IS NULL AND status IN ('queued', 'running')",
            params![id, timestamp],
        )?;
        insert_event(
            &tx,
            "analysis_task",
            id,
            "interrupt",
            r#"{"errorCode":"app_interrupted"}"#,
        )?;
    }
    tx.commit()?;
    Ok(ids.len())
}

pub fn create_artifact(
    conn: &Connection,
    input: CreateAnalysisArtifactInput,
) -> DbResult<AnalysisArtifactRecord> {
    if input.kind.trim().is_empty() || input.kind.len() > 120 {
        return Err(DbError::Validation("invalid artifact kind".into()));
    }
    parse_object(&input.summary_json, "summaryJson")?;
    parse_object(&input.evidence_json, "evidenceJson")?;
    let task_exists = conn
        .query_row(
            "SELECT 1 FROM analysis_tasks
             WHERE id = ?1 AND deleted_at IS NULL AND status IN ('running', 'done')",
            [&input.task_id],
            |_| Ok(()),
        )
        .optional()?
        .is_some();
    if !task_exists {
        return Err(DbError::Conflict(format!(
            "task {} is not running or complete",
            input.task_id
        )));
    }
    if let Some(sample_id) = input.sample_id.as_deref() {
        let sample_exists = conn
            .query_row(
                "SELECT 1 FROM samples WHERE id = ?1 AND deleted_at IS NULL",
                [sample_id],
                |_| Ok(()),
            )
            .optional()?
            .is_some();
        if !sample_exists {
            return Err(DbError::NotFound(format!("sample {sample_id}")));
        }
    }
    let record = AnalysisArtifactRecord {
        id: new_id(),
        task_id: input.task_id,
        sample_id: input.sample_id,
        kind: input.kind.trim().to_string(),
        summary_json: input.summary_json,
        evidence_json: input.evidence_json,
        created_at: now(),
    };
    conn.execute(
        "INSERT INTO analysis_artifacts
           (id, task_id, sample_id, kind, summary_json, evidence_json, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        params![
            record.id,
            record.task_id,
            record.sample_id,
            record.kind,
            record.summary_json,
            record.evidence_json,
            record.created_at
        ],
    )?;
    Ok(record)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::assets;
    use crate::db::models::{CreateDataBatchInput, RegisterDataAssetInput};
    use crate::db::open_in_memory;

    #[test]
    fn task_inputs_snapshot_asset_checksum_and_cannot_be_updated() {
        let mut conn = open_in_memory().unwrap();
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
        let asset = assets::register_asset(
            &mut conn,
            RegisterDataAssetInput {
                batch_id: batch.id.clone(),
                kind: "raw_read".into(),
                format: "ab1".into(),
                original_name: "read.ab1".into(),
                byte_size: 4,
                checksum: "b".repeat(64),
                object_path: "sha256/bb/object.blob".into(),
                source_path: None,
            },
        )
        .unwrap();
        let task = create_task(
            &mut conn,
            CreateAnalysisTaskInput {
                task_type: "sequencing_verify".into(),
                method: "sanger".into(),
                params_json: "{\"circular\":true}".into(),
                rerun_of: None,
                bound_sequence_id: None,
                inputs: vec![TaskInputDraft {
                    source_kind: "asset".into(),
                    source_id: asset.id.clone(),
                    source_version: None,
                    checksum: asset.checksum.clone(),
                    role: "read".into(),
                    snapshot_json: "{\"name\":\"read.ab1\"}".into(),
                }],
            },
        )
        .unwrap();
        assert_eq!(task.status, "queued");
        assert_eq!(task.input_count, 1);
        assert!(conn
            .execute(
                "UPDATE task_inputs SET checksum = ?1 WHERE task_id = ?2",
                params!["c".repeat(64), task.id]
            )
            .is_err());
        update_task_status(&conn, &task.id, "running", None).unwrap();
        let artifact = create_artifact(
            &conn,
            CreateAnalysisArtifactInput {
                task_id: task.id.clone(),
                sample_id: None,
                kind: "sequencing_verification".into(),
                summary_json: "{\"sampleKey\":\"A01\",\"verdict\":\"PASS\"}".into(),
                evidence_json: "{\"coverage\":1.0}".into(),
            },
        )
        .unwrap();
        assert_eq!(artifact.task_id, task.id);
        let artifact_count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM analysis_artifacts WHERE task_id = ?1",
                [&task.id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(artifact_count, 1);
        update_task_status(&conn, &task.id, "done", None).unwrap();
        assert_eq!(get_task(&conn, &task.id).unwrap().unwrap().status, "done");
        let detail = get_task_detail(&conn, &task.id).unwrap().unwrap();
        assert_eq!(detail.task.status, "done");
        assert_eq!(detail.inputs.len(), 1);
        assert_eq!(detail.inputs[0].source_id, asset.id);
        assert_eq!(detail.artifacts.len(), 1);
        assert_eq!(detail.source_batch_id.as_deref(), Some(batch.id.as_str()));
        assert_eq!(detail.source_batch_name.as_deref(), Some("Run"));
        let listed = list_tasks(&conn, 200, 0).unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].artifact_count, 1);
        assert_eq!(listed[0].source_batch_name.as_deref(), Some("Run"));
        assert_eq!(listed[0].latest_verdict.as_deref(), Some("PASS"));
    }

    #[test]
    fn task_creation_rejects_stale_asset_checksum() {
        let mut conn = open_in_memory().unwrap();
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
        let asset = assets::register_asset(
            &mut conn,
            RegisterDataAssetInput {
                batch_id: batch.id,
                kind: "raw_read".into(),
                format: "ab1".into(),
                original_name: "read.ab1".into(),
                byte_size: 4,
                checksum: "b".repeat(64),
                object_path: "sha256/bb/object.blob".into(),
                source_path: None,
            },
        )
        .unwrap();
        let error = create_task(
            &mut conn,
            CreateAnalysisTaskInput {
                task_type: "sequencing_verify".into(),
                method: "sanger".into(),
                params_json: "{}".into(),
                rerun_of: None,
                bound_sequence_id: None,
                inputs: vec![TaskInputDraft {
                    source_kind: "asset".into(),
                    source_id: asset.id,
                    source_version: None,
                    checksum: "c".repeat(64),
                    role: "read".into(),
                    snapshot_json: "{}".into(),
                }],
            },
        )
        .unwrap_err();
        assert!(matches!(error, DbError::Conflict(_)));
    }

    #[test]
    fn startup_recovery_finalizes_only_incomplete_tasks() {
        let mut conn = open_in_memory().unwrap();
        let batch = assets::create_batch(
            &mut conn,
            CreateDataBatchInput {
                name: "Interrupted run".into(),
                method: "sanger".into(),
                folder_id: None,
                note: None,
            },
        )
        .unwrap();
        let asset = assets::register_asset(
            &mut conn,
            RegisterDataAssetInput {
                batch_id: batch.id,
                kind: "raw_read".into(),
                format: "ab1".into(),
                original_name: "read.ab1".into(),
                byte_size: 4,
                checksum: "d".repeat(64),
                object_path: "sha256/dd/object.blob".into(),
                source_path: None,
            },
        )
        .unwrap();
        let draft = || CreateAnalysisTaskInput {
            task_type: "sequencing_verify".into(),
            method: "sanger".into(),
            params_json: "{}".into(),
            rerun_of: None,
            bound_sequence_id: None,
            inputs: vec![TaskInputDraft {
                source_kind: "asset".into(),
                source_id: asset.id.clone(),
                source_version: None,
                checksum: asset.checksum.clone(),
                role: "read".into(),
                snapshot_json: "{}".into(),
            }],
        };
        let queued = create_task(&mut conn, draft()).unwrap();
        let running = create_task(&mut conn, draft()).unwrap();
        update_task_status(&conn, &running.id, "running", None).unwrap();
        let done = create_task(&mut conn, draft()).unwrap();
        update_task_status(&conn, &done.id, "running", None).unwrap();
        update_task_status(&conn, &done.id, "done", None).unwrap();

        assert_eq!(recover_interrupted_tasks(&mut conn).unwrap(), 2);
        for id in [&queued.id, &running.id] {
            let recovered = get_task(&conn, id).unwrap().unwrap();
            assert_eq!(recovered.status, "failed");
            assert_eq!(recovered.error_code.as_deref(), Some("app_interrupted"));
            assert!(recovered.finished_at.is_some());
        }
        assert_eq!(get_task(&conn, &done.id).unwrap().unwrap().status, "done");
        assert_eq!(recover_interrupted_tasks(&mut conn).unwrap(), 0);
    }

    #[test]
    fn queued_task_can_be_cancelled_without_touching_frozen_inputs() {
        let mut conn = open_in_memory().unwrap();
        let batch = assets::create_batch(
            &mut conn,
            CreateDataBatchInput {
                name: "Queued run".into(),
                method: "sanger".into(),
                folder_id: None,
                note: None,
            },
        )
        .unwrap();
        let asset = assets::register_asset(
            &mut conn,
            RegisterDataAssetInput {
                batch_id: batch.id,
                kind: "raw_read".into(),
                format: "ab1".into(),
                original_name: "read.ab1".into(),
                byte_size: 4,
                checksum: "e".repeat(64),
                object_path: "sha256/ee/object.blob".into(),
                source_path: None,
            },
        )
        .unwrap();
        let task = create_task(
            &mut conn,
            CreateAnalysisTaskInput {
                task_type: "sequencing_verify".into(),
                method: "sanger".into(),
                params_json: "{}".into(),
                rerun_of: None,
                bound_sequence_id: None,
                inputs: vec![TaskInputDraft {
                    source_kind: "asset".into(),
                    source_id: asset.id,
                    source_version: None,
                    checksum: asset.checksum,
                    role: "read".into(),
                    snapshot_json: "{}".into(),
                }],
            },
        )
        .unwrap();
        let input_count_before: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM task_inputs WHERE task_id = ?1",
                [&task.id],
                |row| row.get(0),
            )
            .unwrap();

        update_task_status(&conn, &task.id, "cancelled", None).unwrap();
        let cancelled = get_task(&conn, &task.id).unwrap().unwrap();
        assert_eq!(cancelled.status, "cancelled");
        assert!(cancelled.finished_at.is_some());
        let input_count_after: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM task_inputs WHERE task_id = ?1",
                [&task.id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(input_count_before, input_count_after);
    }

    #[test]
    fn frozen_inputs_are_read_back_in_creation_order() {
        let mut conn = open_in_memory().unwrap();
        let batch = assets::create_batch(
            &mut conn,
            CreateDataBatchInput {
                name: "Ordered inputs".into(),
                method: "sanger".into(),
                folder_id: None,
                note: None,
            },
        )
        .unwrap();
        let asset = assets::register_asset(
            &mut conn,
            RegisterDataAssetInput {
                batch_id: batch.id,
                kind: "raw_read".into(),
                format: "ab1".into(),
                original_name: "read.ab1".into(),
                byte_size: 4,
                checksum: "f".repeat(64),
                object_path: "sha256/ff/object.blob".into(),
                source_path: None,
            },
        )
        .unwrap();
        let input = |index| TaskInputDraft {
            source_kind: "asset".into(),
            source_id: asset.id.clone(),
            source_version: None,
            checksum: asset.checksum.clone(),
            role: "read".into(),
            snapshot_json: format!(r#"{{"index":{index}}}"#),
        };
        let task = create_task(
            &mut conn,
            CreateAnalysisTaskInput {
                task_type: "sequencing_verify".into(),
                method: "sanger".into(),
                params_json: "{}".into(),
                rerun_of: None,
                bound_sequence_id: None,
                inputs: vec![input(1), input(2)],
            },
        )
        .unwrap();

        let detail = get_task_detail(&conn, &task.id).unwrap().unwrap();
        assert_eq!(detail.inputs[0].snapshot_json, r#"{"index":1}"#);
        assert_eq!(detail.inputs[1].snapshot_json, r#"{"index":2}"#);
    }
}
