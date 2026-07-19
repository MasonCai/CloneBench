//! Metadata operations for the local data drive. File bytes are managed by the
//! object-store layer; this module keeps batch, asset, sample, and tag state
//! transactional and queryable without reading object contents.

use rusqlite::{params, params_from_iter, Connection, OptionalExtension, ToSql};

use super::models::{
    CreateDataBatchInput, DataAssetRecord, DataBatchSummary, ListDataBatchesQuery,
    RegisterDataAssetInput, SampleAssetBindingRecord, SampleRecord, TagRecord,
    UpdateDataBatchPatch,
};
use super::{insert_event, new_id, now, DbError, DbResult};

const METHODS: &[&str] = &["sanger", "short_read", "long_read", "unknown"];
const ASSET_KINDS: &[&str] = &["raw_read", "consensus", "reference", "attachment"];
const BATCH_STATES: &[&str] = &["ready", "needs_review", "incomplete"];

fn required_label(value: &str, field: &str) -> DbResult<String> {
    let value = value.trim();
    if value.is_empty() || value.len() > 240 {
        return Err(DbError::Validation(format!(
            "{field} must contain 1-240 characters"
        )));
    }
    Ok(value.to_string())
}

fn allowed(value: &str, values: &[&str], field: &str) -> DbResult<()> {
    if values.contains(&value) {
        Ok(())
    } else {
        Err(DbError::Validation(format!("unsupported {field}: {value}")))
    }
}

fn ensure_folder(conn: &Connection, id: Option<&str>) -> DbResult<()> {
    let Some(id) = id else { return Ok(()) };
    let exists = conn
        .query_row(
            "SELECT 1 FROM folders WHERE id = ?1 AND deleted_at IS NULL",
            [id],
            |_| Ok(()),
        )
        .optional()?
        .is_some();
    if exists {
        Ok(())
    } else {
        Err(DbError::Validation(format!("unknown folder: {id}")))
    }
}

pub fn create_batch(
    conn: &mut Connection,
    input: CreateDataBatchInput,
) -> DbResult<DataBatchSummary> {
    let name = required_label(&input.name, "batch name")?;
    allowed(&input.method, METHODS, "sequencing method")?;
    ensure_folder(conn, input.folder_id.as_deref())?;
    let id = new_id();
    let timestamp = now();
    let state = if input.method == "unknown" {
        "needs_review"
    } else {
        "ready"
    };
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO data_batches
           (id, name, method, folder_id, state, note, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
        params![
            id,
            name,
            input.method,
            input.folder_id,
            state,
            input.note,
            timestamp
        ],
    )?;
    insert_event(&tx, "data_batch", &id, "create", "{}")?;
    tx.commit()?;
    get_batch(conn, &id)?.ok_or_else(|| DbError::NotFound(format!("batch {id}")))
}

pub fn set_batch_state(conn: &Connection, id: &str, state: &str) -> DbResult<()> {
    allowed(state, BATCH_STATES, "batch state")?;
    let changed = conn.execute(
        "UPDATE data_batches SET state = ?2, updated_at = ?3
         WHERE id = ?1 AND deleted_at IS NULL",
        params![id, state, now()],
    )?;
    if changed == 0 {
        return Err(DbError::NotFound(format!("batch {id}")));
    }
    Ok(())
}

pub fn update_batch(
    conn: &mut Connection,
    id: &str,
    patch: UpdateDataBatchPatch,
) -> DbResult<DataBatchSummary> {
    let existing = get_batch(conn, id)?.ok_or_else(|| DbError::NotFound(format!("batch {id}")))?;
    if existing.deleted_at.is_some() {
        return Err(DbError::Conflict(format!(
            "batch {id} is in the recycle bin"
        )));
    }
    let name = match patch.name {
        Some(value) => required_label(&value, "batch name")?,
        None => existing.name,
    };
    let method = patch.method.unwrap_or(existing.method);
    allowed(&method, METHODS, "sequencing method")?;
    let folder_id = patch.folder_id.unwrap_or(existing.folder_id);
    ensure_folder(conn, folder_id.as_deref())?;
    let note = patch.note.unwrap_or(existing.note);
    let state = if method == "unknown" {
        "needs_review"
    } else if existing.state == "needs_review" {
        "ready"
    } else {
        existing.state.as_str()
    };
    let tx = conn.transaction()?;
    let changed = tx.execute(
        "UPDATE data_batches
         SET name = ?2, method = ?3, folder_id = ?4, note = ?5, state = ?6, updated_at = ?7
         WHERE id = ?1 AND deleted_at IS NULL",
        params![id, name, method, folder_id, note, state, now()],
    )?;
    if changed == 0 {
        return Err(DbError::NotFound(format!("active batch {id}")));
    }
    insert_event(&tx, "data_batch", id, "update", "{}")?;
    tx.commit()?;
    get_batch(conn, id)?.ok_or_else(|| DbError::NotFound(format!("batch {id}")))
}

pub fn move_batches(
    conn: &mut Connection,
    ids: &[String],
    folder_id: Option<String>,
) -> DbResult<()> {
    if ids.is_empty() {
        return Ok(());
    }
    ensure_folder(conn, folder_id.as_deref())?;
    let tx = conn.transaction()?;
    let timestamp = now();
    for id in ids {
        let changed = tx.execute(
            "UPDATE data_batches SET folder_id = ?2, updated_at = ?3
             WHERE id = ?1 AND deleted_at IS NULL",
            params![id, folder_id, timestamp],
        )?;
        if changed == 0 {
            return Err(DbError::NotFound(format!("active batch {id}")));
        }
        insert_event(&tx, "data_batch", id, "move", "{}")?;
    }
    tx.commit()?;
    Ok(())
}

pub fn get_batch(conn: &Connection, id: &str) -> DbResult<Option<DataBatchSummary>> {
    let rows = list_batches(
        conn,
        ListDataBatchesQuery {
            query: Some(id.to_string()),
            limit: Some(201),
            ..Default::default()
        },
    )?;
    Ok(rows.into_iter().find(|row| row.id == id))
}

pub fn list_batches(
    conn: &Connection,
    query: ListDataBatchesQuery,
) -> DbResult<Vec<DataBatchSummary>> {
    let limit = query.limit.unwrap_or(100).clamp(1, 200);
    let offset = query.offset.unwrap_or(0).max(0);
    let search = query.query.unwrap_or_default().trim().to_string();
    let method = query.method.unwrap_or_else(|| "all".into());
    let state = query.state.unwrap_or_else(|| "all".into());
    let folder_id = query.folder_id.unwrap_or_default();
    let root_only = query.root_only.unwrap_or(false);
    let tag = query.tag.unwrap_or_default();
    let deleted = query.deleted.unwrap_or(false);
    let asset_kind = query.asset_kind.unwrap_or_default();
    let smart_view = query.smart_view.unwrap_or_else(|| "all".into());
    let recent_threshold = (time::OffsetDateTime::now_utc() - time::Duration::days(7))
        .format(&time::format_description::well_known::Rfc3339)
        .map_err(|error| DbError::Io(error.to_string()))?;
    if method != "all" {
        allowed(&method, METHODS, "sequencing method")?;
    }
    if state != "all" {
        allowed(&state, BATCH_STATES, "batch state")?;
    }
    if !asset_kind.is_empty() {
        allowed(&asset_kind, ASSET_KINDS, "asset kind")?;
    }
    if ![
        "all",
        "recent",
        "needs_reference",
        "analyzable",
        "needs_review",
        "incomplete",
        "differences",
        "attachments",
    ]
    .contains(&smart_view.as_str())
    {
        return Err(DbError::Validation(format!(
            "unsupported smart view: {smart_view}"
        )));
    }
    let order = match query.sort.as_deref() {
        Some("name") => "b.name COLLATE NOCASE ASC, b.id ASC",
        Some("oldest") => "b.created_at ASC, b.id ASC",
        Some("largest") => "total_bytes DESC, b.updated_at DESC, b.id ASC",
        None | Some("recent") => "b.updated_at DESC, b.id ASC",
        Some(other) => {
            return Err(DbError::Validation(format!(
                "unsupported batch sort: {other}"
            )))
        }
    };
    let sql = format!(
        "SELECT b.id, b.name, b.method, b.folder_id, f.name AS folder_name, b.state, b.note,
                (SELECT COUNT(*) FROM data_assets a
                 WHERE a.batch_id = b.id AND a.deleted_at IS NULL) AS asset_count,
                (SELECT COUNT(*) FROM samples s
                 WHERE s.batch_id = b.id AND s.deleted_at IS NULL) AS sample_count,
                COALESCE((SELECT SUM(a.byte_size) FROM data_assets a
                          WHERE a.batch_id = b.id AND a.deleted_at IS NULL), 0) AS total_bytes,
                COALESCE((SELECT json_group_array(t.name)
                          FROM entity_tags et JOIN tags t ON t.id = et.tag_id
                          WHERE et.entity_type = 'data_batch' AND et.entity_id = b.id), '[]') AS tags_json,
                EXISTS(SELECT 1 FROM data_assets ra
                       WHERE ra.batch_id = b.id AND ra.kind = 'reference'
                         AND ra.deleted_at IS NULL) AS has_reference,
                (SELECT task.id FROM analysis_tasks task
                 WHERE task.deleted_at IS NULL AND EXISTS (
                   SELECT 1 FROM task_inputs ti JOIN data_assets ta ON ta.id = ti.source_id
                   WHERE ti.task_id = task.id AND ti.source_kind = 'asset' AND ta.batch_id = b.id
                 ) ORDER BY task.created_at DESC, task.id DESC LIMIT 1) AS latest_task_id,
                (SELECT task.status FROM analysis_tasks task
                 WHERE task.deleted_at IS NULL AND EXISTS (
                   SELECT 1 FROM task_inputs ti JOIN data_assets ta ON ta.id = ti.source_id
                   WHERE ti.task_id = task.id AND ti.source_kind = 'asset' AND ta.batch_id = b.id
                 ) ORDER BY task.created_at DESC, task.id DESC LIMIT 1) AS latest_task_status,
                (SELECT json_extract(ar.summary_json, '$.verdict')
                 FROM analysis_artifacts ar JOIN analysis_tasks task ON task.id = ar.task_id
                 WHERE ar.deleted_at IS NULL AND task.deleted_at IS NULL AND EXISTS (
                   SELECT 1 FROM task_inputs ti JOIN data_assets ta ON ta.id = ti.source_id
                   WHERE ti.task_id = task.id AND ti.source_kind = 'asset' AND ta.batch_id = b.id
                 ) ORDER BY task.created_at DESC, ar.created_at DESC LIMIT 1) AS latest_verdict,
                b.created_at, b.updated_at, b.deleted_at
         FROM data_batches b LEFT JOIN folders f ON f.id = b.folder_id
         WHERE (?1 = '' OR b.name LIKE '%' || ?1 || '%' COLLATE NOCASE OR b.id = ?1)
           AND (?2 = 'all' OR b.method = ?2)
           AND (?3 = 'all' OR b.state = ?3)
           AND (?4 = '' OR b.folder_id = ?4)
           AND (?5 = '' OR EXISTS (
             SELECT 1 FROM entity_tags fet JOIN tags ft ON ft.id = fet.tag_id
             WHERE fet.entity_type = 'data_batch' AND fet.entity_id = b.id
               AND ft.name = ?5 COLLATE NOCASE
           ))
           AND ((?6 = 1 AND b.deleted_at IS NOT NULL) OR (?6 = 0 AND b.deleted_at IS NULL))
           AND (?7 = '' OR EXISTS (
             SELECT 1 FROM data_assets ka WHERE ka.batch_id = b.id
               AND ka.kind = ?7 AND ka.deleted_at IS NULL
           ))
           AND (?8 = 'all'
             OR (?8 = 'recent' AND b.created_at >= ?9)
             OR (?8 = 'needs_reference' AND b.state = 'ready'
               AND EXISTS (
                 SELECT 1 FROM data_assets nr WHERE nr.batch_id = b.id
                   AND nr.kind IN ('raw_read', 'consensus') AND nr.deleted_at IS NULL
               )
               AND NOT EXISTS (
                 SELECT 1 FROM data_assets rr WHERE rr.batch_id = b.id
                   AND rr.kind = 'reference' AND rr.deleted_at IS NULL
               ))
             OR (?8 = 'analyzable' AND b.state = 'ready' AND EXISTS (
               SELECT 1 FROM data_assets aa WHERE aa.batch_id = b.id AND aa.deleted_at IS NULL
                 AND (aa.kind = 'consensus' OR (b.method = 'sanger' AND aa.kind = 'raw_read'))
             ))
             OR (?8 = 'needs_review' AND b.state = 'needs_review')
             OR (?8 = 'incomplete' AND b.state = 'incomplete')
             OR (?8 = 'differences' AND EXISTS (
               SELECT 1 FROM analysis_artifacts da
               JOIN analysis_tasks dt ON dt.id = da.task_id
               JOIN task_inputs di ON di.task_id = dt.id AND di.source_kind = 'asset'
               JOIN data_assets dx ON dx.id = di.source_id AND dx.batch_id = b.id
               WHERE da.deleted_at IS NULL AND json_extract(da.summary_json, '$.verdict') = 'FAIL'
             ))
             OR (?8 = 'attachments' AND EXISTS (
               SELECT 1 FROM data_assets at WHERE at.batch_id = b.id
                 AND at.kind = 'attachment' AND at.deleted_at IS NULL
             )))
           AND (?10 = 0 OR b.folder_id IS NULL)
         ORDER BY {order}
         LIMIT ?11 OFFSET ?12"
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(
        params![
            search,
            method,
            state,
            folder_id,
            tag,
            deleted,
            asset_kind,
            smart_view,
            recent_threshold,
            root_only,
            limit,
            offset
        ],
        |row| {
            let tags_json: String = row.get("tags_json")?;
            Ok(DataBatchSummary {
                id: row.get("id")?,
                name: row.get("name")?,
                method: row.get("method")?,
                folder_id: row.get("folder_id")?,
                folder_name: row.get("folder_name")?,
                state: row.get("state")?,
                note: row.get("note")?,
                asset_count: row.get("asset_count")?,
                sample_count: row.get("sample_count")?,
                total_bytes: row.get("total_bytes")?,
                tags: serde_json::from_str(&tags_json).unwrap_or_default(),
                has_reference: row.get::<_, i64>("has_reference")? != 0,
                latest_task_id: row.get("latest_task_id")?,
                latest_task_status: row.get("latest_task_status")?,
                latest_verdict: row.get("latest_verdict")?,
                created_at: row.get("created_at")?,
                updated_at: row.get("updated_at")?,
                deleted_at: row.get("deleted_at")?,
            })
        },
    )?;
    rows.collect::<Result<Vec<_>, _>>().map_err(DbError::from)
}

pub fn register_asset(
    conn: &mut Connection,
    input: RegisterDataAssetInput,
) -> DbResult<DataAssetRecord> {
    allowed(&input.kind, ASSET_KINDS, "asset kind")?;
    let original_name = required_label(&input.original_name, "file name")?;
    if input.byte_size < 0 || input.checksum.len() != 64 || input.object_path.is_empty() {
        return Err(DbError::Validation("invalid managed asset metadata".into()));
    }
    let timestamp = now();
    let id = new_id();
    let tx = conn.transaction()?;
    let active_batch = tx
        .query_row(
            "SELECT 1 FROM data_batches WHERE id = ?1 AND deleted_at IS NULL",
            [&input.batch_id],
            |_| Ok(()),
        )
        .optional()?
        .is_some();
    if !active_batch {
        return Err(DbError::NotFound(format!("batch {}", input.batch_id)));
    }
    tx.execute(
        "INSERT INTO data_assets
           (id, batch_id, kind, format, original_name, byte_size, checksum,
            storage_mode, object_path, source_path, state, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'managed', ?8, ?9, 'ready', ?10)",
        params![
            id,
            input.batch_id,
            input.kind,
            input.format,
            original_name,
            input.byte_size,
            input.checksum,
            input.object_path,
            input.source_path,
            timestamp
        ],
    )?;
    tx.execute(
        "UPDATE data_batches SET updated_at = ?2 WHERE id = ?1",
        params![input.batch_id, timestamp],
    )?;
    insert_event(
        &tx,
        "data_asset",
        &id,
        "import",
        "{\"storageMode\":\"managed\"}",
    )?;
    tx.commit()?;
    get_asset(conn, &id)?.ok_or_else(|| DbError::NotFound(format!("asset {id}")))
}

pub fn get_asset(conn: &Connection, id: &str) -> DbResult<Option<DataAssetRecord>> {
    conn.query_row(
        "SELECT id, batch_id, kind, format, original_name, byte_size, checksum,
                storage_mode, state, created_at, deleted_at
         FROM data_assets WHERE id = ?1",
        [id],
        map_asset,
    )
    .optional()
    .map_err(DbError::from)
}

pub fn list_assets(conn: &Connection, batch_id: &str) -> DbResult<Vec<DataAssetRecord>> {
    let mut stmt = conn.prepare(
        "SELECT id, batch_id, kind, format, original_name, byte_size, checksum,
                storage_mode, state, created_at, deleted_at
         FROM data_assets
         WHERE batch_id = ?1 AND deleted_at IS NULL
         ORDER BY original_name COLLATE NOCASE, id",
    )?;
    let rows = stmt.query_map([batch_id], map_asset)?;
    rows.collect::<Result<Vec<_>, _>>().map_err(DbError::from)
}

fn map_asset(row: &rusqlite::Row<'_>) -> rusqlite::Result<DataAssetRecord> {
    Ok(DataAssetRecord {
        id: row.get("id")?,
        batch_id: row.get("batch_id")?,
        kind: row.get("kind")?,
        format: row.get("format")?,
        original_name: row.get("original_name")?,
        byte_size: row.get("byte_size")?,
        checksum: row.get("checksum")?,
        storage_mode: row.get("storage_mode")?,
        state: row.get("state")?,
        created_at: row.get("created_at")?,
        deleted_at: row.get("deleted_at")?,
    })
}

pub fn create_sample(conn: &Connection, batch_id: &str, name: &str) -> DbResult<SampleRecord> {
    let name = required_label(name, "sample name")?;
    let id = new_id();
    let timestamp = now();
    conn.execute(
        "INSERT INTO samples(id, batch_id, name, state, created_at)
         SELECT ?1, id, ?2, 'pending', ?3 FROM data_batches
         WHERE id = ?4 AND deleted_at IS NULL",
        params![id, name, timestamp, batch_id],
    )?;
    if conn.changes() == 0 {
        return Err(DbError::NotFound(format!("batch {batch_id}")));
    }
    Ok(SampleRecord {
        id,
        batch_id: batch_id.into(),
        name,
        state: "pending".into(),
        created_at: timestamp,
        bindings: Vec::new(),
    })
}

pub fn list_samples(conn: &Connection, batch_id: &str) -> DbResult<Vec<SampleRecord>> {
    let batch_exists = conn
        .query_row(
            "SELECT 1 FROM data_batches WHERE id = ?1 AND deleted_at IS NULL",
            [batch_id],
            |_| Ok(()),
        )
        .optional()?
        .is_some();
    if !batch_exists {
        return Err(DbError::NotFound(format!("batch {batch_id}")));
    }

    let mut stmt = conn.prepare(
        "SELECT id, batch_id, name, state, created_at
         FROM samples
         WHERE batch_id = ?1 AND deleted_at IS NULL
         ORDER BY name COLLATE NOCASE ASC, id ASC",
    )?;
    let rows = stmt.query_map([batch_id], |row| {
        Ok(SampleRecord {
            id: row.get("id")?,
            batch_id: row.get("batch_id")?,
            name: row.get("name")?,
            state: row.get("state")?,
            created_at: row.get("created_at")?,
            bindings: Vec::new(),
        })
    })?;
    let mut samples = rows.collect::<Result<Vec<_>, _>>()?;
    drop(stmt);

    let sample_indexes = samples
        .iter()
        .enumerate()
        .map(|(index, sample)| (sample.id.clone(), index))
        .collect::<std::collections::HashMap<_, _>>();
    let mut binding_stmt = conn.prepare(
        "SELECT sa.sample_id, sa.asset_id, sa.role, sa.source, sa.confirmed_at
         FROM sample_assets sa
         JOIN samples s ON s.id = sa.sample_id
         JOIN data_assets a ON a.id = sa.asset_id
         WHERE s.batch_id = ?1 AND s.deleted_at IS NULL AND a.deleted_at IS NULL
         ORDER BY s.name COLLATE NOCASE ASC, a.original_name COLLATE NOCASE ASC, sa.role ASC",
    )?;
    let bindings = binding_stmt.query_map([batch_id], |row| {
        Ok((
            row.get::<_, String>("sample_id")?,
            SampleAssetBindingRecord {
                asset_id: row.get("asset_id")?,
                role: row.get("role")?,
                source: row.get("source")?,
                confirmed_at: row.get("confirmed_at")?,
            },
        ))
    })?;
    for binding in bindings {
        let (sample_id, binding) = binding?;
        if let Some(index) = sample_indexes.get(&sample_id) {
            samples[*index].bindings.push(binding);
        }
    }
    Ok(samples)
}

pub fn rename_sample(conn: &Connection, id: &str, name: &str) -> DbResult<SampleRecord> {
    let name = required_label(name, "sample name")?;
    let changed = conn.execute(
        "UPDATE samples SET name = ?2 WHERE id = ?1 AND deleted_at IS NULL",
        params![id, name],
    )?;
    if changed == 0 {
        return Err(DbError::NotFound(format!("sample {id}")));
    }
    let batch_id: String =
        conn.query_row("SELECT batch_id FROM samples WHERE id = ?1", [id], |row| {
            row.get(0)
        })?;
    list_samples(conn, &batch_id)?
        .into_iter()
        .find(|sample| sample.id == id)
        .ok_or_else(|| DbError::NotFound(format!("sample {id}")))
}

pub fn delete_sample(conn: &Connection, id: &str) -> DbResult<()> {
    let changed = conn.execute(
        "UPDATE samples SET deleted_at = ?2 WHERE id = ?1 AND deleted_at IS NULL",
        params![id, now()],
    )?;
    if changed == 0 {
        return Err(DbError::NotFound(format!("sample {id}")));
    }
    Ok(())
}

fn refresh_sample_state(conn: &Connection, sample_id: &str) -> DbResult<()> {
    conn.execute(
        "UPDATE samples
         SET state = CASE WHEN EXISTS (
           SELECT 1 FROM sample_assets
           WHERE sample_id = ?1 AND confirmed_at IS NOT NULL AND role != 'reference'
         ) THEN 'ready' ELSE 'pending' END
         WHERE id = ?1 AND deleted_at IS NULL",
        [sample_id],
    )?;
    Ok(())
}

pub fn assign_asset(
    conn: &Connection,
    sample_id: &str,
    asset_id: &str,
    role: &str,
    source: &str,
    confirmed: bool,
) -> DbResult<()> {
    allowed(
        role,
        &[
            "forward",
            "reverse",
            "read",
            "consensus",
            "reference",
            "illumina_r1",
            "illumina_r2",
        ],
        "sample asset role",
    )?;
    allowed(
        source,
        &["filename_suggestion", "user"],
        "sample asset source",
    )?;
    let same_batch: Option<i64> = conn
        .query_row(
            "SELECT 1 FROM samples s JOIN data_assets a ON a.batch_id = s.batch_id
             WHERE s.id = ?1 AND a.id = ?2 AND s.deleted_at IS NULL AND a.deleted_at IS NULL",
            params![sample_id, asset_id],
            |row| row.get(0),
        )
        .optional()?;
    if same_batch.is_none() {
        return Err(DbError::Validation(
            "sample and asset must belong to the same active batch".into(),
        ));
    }
    let existing_role: Option<String> = conn
        .query_row(
            "SELECT role FROM sample_assets
             WHERE sample_id = ?1 AND asset_id = ?2 AND role != ?3
             LIMIT 1",
            params![sample_id, asset_id, role],
            |row| row.get(0),
        )
        .optional()?;
    if let Some(existing_role) = existing_role {
        return Err(DbError::Conflict(format!(
            "asset {asset_id} is already assigned as {existing_role} in sample {sample_id}"
        )));
    }
    if role != "reference" {
        let existing_sample: Option<String> = conn
            .query_row(
                "SELECT sa.sample_id FROM sample_assets sa
                 JOIN samples s ON s.id = sa.sample_id
                 WHERE sa.asset_id = ?1 AND sa.role != 'reference'
                   AND sa.sample_id != ?2 AND s.deleted_at IS NULL
                 LIMIT 1",
                params![asset_id, sample_id],
                |row| row.get(0),
            )
            .optional()?;
        if let Some(existing_sample) = existing_sample {
            return Err(DbError::Conflict(format!(
                "asset {asset_id} is already assigned to sample {existing_sample}"
            )));
        }
    }
    let confirmed_at = confirmed.then(now);
    conn.execute(
        "INSERT INTO sample_assets(sample_id, asset_id, role, source, confirmed_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(sample_id, asset_id, role) DO UPDATE SET
           source = excluded.source, confirmed_at = excluded.confirmed_at",
        params![sample_id, asset_id, role, source, confirmed_at],
    )?;
    refresh_sample_state(conn, sample_id)?;
    Ok(())
}

pub fn unassign_asset(
    conn: &Connection,
    sample_id: &str,
    asset_id: &str,
    role: &str,
) -> DbResult<()> {
    let changed = conn.execute(
        "DELETE FROM sample_assets
         WHERE sample_id = ?1 AND asset_id = ?2 AND role = ?3",
        params![sample_id, asset_id, role],
    )?;
    if changed == 0 {
        return Err(DbError::NotFound(format!(
            "binding {sample_id}/{asset_id}/{role}"
        )));
    }
    refresh_sample_state(conn, sample_id)?;
    Ok(())
}

pub fn create_tag(conn: &Connection, name: &str, color: Option<&str>) -> DbResult<TagRecord> {
    let name = required_label(name, "tag name")?;
    let color = color.map(str::trim).filter(|value| !value.is_empty());
    if color.is_some_and(|value| {
        value.len() != 7
            || !value.starts_with('#')
            || !value[1..].chars().all(|ch| ch.is_ascii_hexdigit())
    }) {
        return Err(DbError::Validation("tag color must be #RRGGBB".into()));
    }
    let timestamp = now();
    let id = new_id();
    conn.execute(
        "INSERT INTO tags(id, name, color, created_at, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?4)",
        params![id, name, color, timestamp],
    )
    .map_err(|error| match error {
        rusqlite::Error::SqliteFailure(_, Some(message)) if message.contains("UNIQUE") => {
            DbError::Conflict("tag name already exists".into())
        }
        other => DbError::from(other),
    })?;
    Ok(TagRecord {
        id,
        name,
        color: color.map(str::to_string),
        created_at: timestamp.clone(),
        updated_at: timestamp,
    })
}

pub fn list_tags(conn: &Connection) -> DbResult<Vec<TagRecord>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, color, created_at, updated_at
         FROM tags ORDER BY name COLLATE NOCASE, id",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok(TagRecord {
            id: row.get("id")?,
            name: row.get("name")?,
            color: row.get("color")?,
            created_at: row.get("created_at")?,
            updated_at: row.get("updated_at")?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(DbError::from)
}

pub fn set_batch_tags(
    conn: &mut Connection,
    batch_ids: &[String],
    tag_ids: &[String],
) -> DbResult<()> {
    if batch_ids.is_empty() {
        return Ok(());
    }
    let tx = conn.transaction()?;
    for batch_id in batch_ids {
        let exists = tx
            .query_row(
                "SELECT 1 FROM data_batches WHERE id = ?1 AND deleted_at IS NULL",
                [batch_id],
                |_| Ok(()),
            )
            .optional()?
            .is_some();
        if !exists {
            return Err(DbError::NotFound(format!("batch {batch_id}")));
        }
        tx.execute(
            "DELETE FROM entity_tags WHERE entity_type = 'data_batch' AND entity_id = ?1",
            [batch_id],
        )?;
        for tag_id in tag_ids {
            let inserted = tx.execute(
                "INSERT INTO entity_tags(entity_type, entity_id, tag_id, created_at)
                 SELECT 'data_batch', ?1, id, ?2 FROM tags WHERE id = ?3",
                params![batch_id, now(), tag_id],
            )?;
            if inserted == 0 {
                return Err(DbError::NotFound(format!("tag {tag_id}")));
            }
        }
        insert_event(&tx, "data_batch", batch_id, "set_tags", "{}")?;
    }
    tx.commit()?;
    Ok(())
}

pub fn soft_delete_batches(conn: &mut Connection, ids: &[String]) -> DbResult<()> {
    if ids.is_empty() {
        return Ok(());
    }
    let tx = conn.transaction()?;
    let timestamp = now();
    for id in ids {
        let changed = tx.execute(
            "UPDATE data_batches SET deleted_at = ?2, updated_at = ?2
             WHERE id = ?1 AND deleted_at IS NULL",
            params![id, timestamp],
        )?;
        if changed == 0 {
            return Err(DbError::NotFound(format!("active batch {id}")));
        }
        tx.execute(
            "UPDATE data_assets SET deleted_at = ?2 WHERE batch_id = ?1 AND deleted_at IS NULL",
            params![id, timestamp],
        )?;
        insert_event(&tx, "data_batch", id, "soft_delete", "{}")?;
    }
    tx.commit()?;
    Ok(())
}

pub fn restore_batches(conn: &mut Connection, ids: &[String]) -> DbResult<()> {
    if ids.is_empty() {
        return Ok(());
    }
    let tx = conn.transaction()?;
    let timestamp = now();
    for id in ids {
        let changed = tx.execute(
            "UPDATE data_batches SET deleted_at = NULL, updated_at = ?2
             WHERE id = ?1 AND deleted_at IS NOT NULL",
            params![id, timestamp],
        )?;
        if changed == 0 {
            return Err(DbError::NotFound(format!("deleted batch {id}")));
        }
        tx.execute(
            "UPDATE data_assets SET deleted_at = NULL WHERE batch_id = ?1",
            [id],
        )?;
        insert_event(&tx, "data_batch", id, "restore", "{}")?;
    }
    tx.commit()?;
    Ok(())
}

pub fn referenced_asset_ids(conn: &Connection, asset_ids: &[String]) -> DbResult<Vec<String>> {
    if asset_ids.is_empty() {
        return Ok(Vec::new());
    }
    let placeholders = std::iter::repeat_n("?", asset_ids.len())
        .collect::<Vec<_>>()
        .join(",");
    let sql = format!(
        "SELECT DISTINCT source_id FROM task_inputs
         WHERE source_kind = 'asset' AND source_id IN ({placeholders})"
    );
    let values = asset_ids.iter().map(|value| value as &dyn ToSql);
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(params_from_iter(values), |row| row.get::<_, String>(0))?;
    rows.collect::<Result<Vec<_>, _>>().map_err(DbError::from)
}

pub fn asset_object_ref(conn: &Connection, id: &str) -> DbResult<Option<(String, String, i64)>> {
    conn.query_row(
        "SELECT object_path, checksum, byte_size FROM data_assets WHERE id = ?1",
        [id],
        |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
    )
    .optional()
    .map_err(DbError::from)
}

/// Permanently remove deleted batch metadata. Returns managed object paths that
/// became unreachable and may be removed after the transaction commits.
pub fn purge_batches(conn: &mut Connection, ids: &[String]) -> DbResult<Vec<String>> {
    if ids.is_empty() {
        return Ok(Vec::new());
    }
    let tx = conn.transaction()?;
    let mut object_paths = Vec::new();
    for id in ids {
        let deleted = tx
            .query_row(
                "SELECT 1 FROM data_batches WHERE id = ?1 AND deleted_at IS NOT NULL",
                [id],
                |_| Ok(()),
            )
            .optional()?
            .is_some();
        if !deleted {
            return Err(DbError::Conflict(format!(
                "batch {id} must be in the recycle bin before permanent deletion"
            )));
        }
        let mut stmt = tx.prepare("SELECT id, object_path FROM data_assets WHERE batch_id = ?1")?;
        let assets = stmt
            .query_map([id], |row| {
                Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?))
            })?
            .collect::<Result<Vec<_>, _>>()?;
        drop(stmt);
        let asset_ids = assets
            .iter()
            .map(|(asset_id, _)| asset_id.clone())
            .collect::<Vec<_>>();
        let referenced = referenced_asset_ids(&tx, &asset_ids)?;
        if !referenced.is_empty() {
            return Err(DbError::Conflict(format!(
                "batch {id} contains {} task-protected asset(s)",
                referenced.len()
            )));
        }
        tx.execute(
            "DELETE FROM entity_tags WHERE entity_type = 'data_batch' AND entity_id = ?1",
            [id],
        )?;
        tx.execute("DELETE FROM data_batches WHERE id = ?1", [id])?;
        for (_, object_path) in assets {
            let remaining: i64 = tx.query_row(
                "SELECT COUNT(*) FROM data_assets WHERE object_path = ?1",
                [&object_path],
                |row| row.get(0),
            )?;
            if remaining == 0 {
                object_paths.push(object_path);
            }
        }
        insert_event(&tx, "data_batch", id, "purge", "{}")?;
    }
    tx.commit()?;
    object_paths.sort();
    object_paths.dedup();
    Ok(object_paths)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::models::{CreateAnalysisArtifactInput, CreateAnalysisTaskInput, TaskInputDraft};
    use crate::db::{library, open_in_memory, tasks};

    fn batch_input(name: &str) -> CreateDataBatchInput {
        CreateDataBatchInput {
            name: name.into(),
            method: "sanger".into(),
            folder_id: None,
            note: None,
        }
    }

    fn asset_input(batch_id: &str, name: &str) -> RegisterDataAssetInput {
        RegisterDataAssetInput {
            batch_id: batch_id.into(),
            kind: "raw_read".into(),
            format: "ab1".into(),
            original_name: name.into(),
            byte_size: 42,
            checksum: "a".repeat(64),
            object_path: "sha256/aa/object.blob".into(),
            source_path: None,
        }
    }

    #[test]
    fn batches_assets_tags_and_recycle_bin_roundtrip() {
        let mut conn = open_in_memory().unwrap();
        let batch = create_batch(&mut conn, batch_input("Plate 01")).unwrap();
        let asset = register_asset(&mut conn, asset_input(&batch.id, "A01.ab1")).unwrap();
        let sample = create_sample(&conn, &batch.id, "A01").unwrap();
        assign_asset(&conn, &sample.id, &asset.id, "forward", "user", true).unwrap();
        let samples = list_samples(&conn, &batch.id).unwrap();
        assert_eq!(samples.len(), 1);
        assert_eq!(samples[0].state, "ready");
        assert_eq!(samples[0].bindings.len(), 1);
        assert_eq!(samples[0].bindings[0].asset_id, asset.id);
        let tag = create_tag(&conn, "priority", Some("#3355AA")).unwrap();
        set_batch_tags(&mut conn, std::slice::from_ref(&batch.id), &[tag.id]).unwrap();

        let listed = list_batches(&conn, ListDataBatchesQuery::default()).unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].asset_count, 1);
        assert_eq!(listed[0].sample_count, 1);
        assert_eq!(listed[0].tags, vec!["priority"]);

        soft_delete_batches(&mut conn, std::slice::from_ref(&batch.id)).unwrap();
        assert!(list_batches(&conn, ListDataBatchesQuery::default())
            .unwrap()
            .is_empty());
        let deleted = list_batches(
            &conn,
            ListDataBatchesQuery {
                deleted: Some(true),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(deleted.len(), 1);
        restore_batches(&mut conn, &[batch.id]).unwrap();
        assert_eq!(list_assets(&conn, &listed[0].id).unwrap().len(), 1);
    }

    #[test]
    fn sample_bindings_are_explicit_unique_and_reversible() {
        let mut conn = open_in_memory().unwrap();
        let batch = create_batch(&mut conn, batch_input("Plate 02")).unwrap();
        let asset = register_asset(&mut conn, asset_input(&batch.id, "A01.ab1")).unwrap();
        let first = create_sample(&conn, &batch.id, "A01").unwrap();
        let second = create_sample(&conn, &batch.id, "A02").unwrap();

        assign_asset(&conn, &first.id, &asset.id, "forward", "user", true).unwrap();
        let conflict =
            assign_asset(&conn, &second.id, &asset.id, "read", "user", true).unwrap_err();
        assert!(matches!(conflict, DbError::Conflict(_)));

        unassign_asset(&conn, &first.id, &asset.id, "forward").unwrap();
        assert_eq!(list_samples(&conn, &batch.id).unwrap()[0].state, "pending");
        assign_asset(&conn, &second.id, &asset.id, "illumina_r1", "user", true).unwrap();
        rename_sample(&conn, &second.id, "B02").unwrap();
        delete_sample(&conn, &first.id).unwrap();
        let deleted_at: Option<String> = conn
            .query_row(
                "SELECT deleted_at FROM samples WHERE id = ?1",
                [&first.id],
                |row| row.get(0),
            )
            .unwrap();
        assert!(
            deleted_at.is_some(),
            "sample deletion must preserve provenance"
        );
        let samples = list_samples(&conn, &batch.id).unwrap();
        assert_eq!(samples.len(), 1);
        assert_eq!(samples[0].name, "B02");
        assert_eq!(samples[0].bindings[0].role, "illumina_r1");
    }

    #[test]
    fn task_references_are_reported_for_object_protection() {
        let mut conn = open_in_memory().unwrap();
        let batch = create_batch(&mut conn, batch_input("Run")).unwrap();
        let asset = register_asset(&mut conn, asset_input(&batch.id, "read.ab1")).unwrap();
        tasks::create_task(
            &mut conn,
            CreateAnalysisTaskInput {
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
            },
        )
        .unwrap();
        assert_eq!(
            referenced_asset_ids(&conn, &[asset.id.clone()]).unwrap(),
            vec![asset.id]
        );
        soft_delete_batches(&mut conn, &[batch.id.clone()]).unwrap();
        assert!(matches!(
            purge_batches(&mut conn, &[batch.id]).unwrap_err(),
            DbError::Conflict(_)
        ));
    }

    #[test]
    fn batches_can_be_renamed_reclassified_and_moved_in_bulk() {
        let mut conn = open_in_memory().unwrap();
        let folder = library::create_folder(&conn, "Project Atlas", None).unwrap();
        let first = create_batch(&mut conn, batch_input("Run 01")).unwrap();
        let second = create_batch(&mut conn, batch_input("Run 02")).unwrap();

        let updated = update_batch(
            &mut conn,
            &first.id,
            UpdateDataBatchPatch {
                name: Some("Run 01 reviewed".into()),
                method: Some("long_read".into()),
                folder_id: Some(Some(folder.id.clone())),
                note: Some(Some("Nanopore delivery".into())),
            },
        )
        .unwrap();
        assert_eq!(updated.name, "Run 01 reviewed");
        assert_eq!(updated.method, "long_read");
        assert_eq!(updated.folder_id.as_deref(), Some(folder.id.as_str()));
        assert_eq!(updated.folder_name.as_deref(), Some("Project Atlas"));
        assert_eq!(updated.note.as_deref(), Some("Nanopore delivery"));

        move_batches(
            &mut conn,
            &[first.id.clone(), second.id.clone()],
            Some(folder.id.clone()),
        )
        .unwrap();
        let rows = list_batches(
            &conn,
            ListDataBatchesQuery {
                folder_id: Some(folder.id),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(rows.len(), 2);

        move_batches(&mut conn, &[first.id, second.id], None).unwrap();
        let root = list_batches(
            &conn,
            ListDataBatchesQuery {
                root_only: Some(true),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(root.len(), 2);
    }

    #[test]
    fn smart_views_project_actionable_batch_state_and_latest_task() {
        let mut conn = open_in_memory().unwrap();
        let run = create_batch(&mut conn, batch_input("Sanger run")).unwrap();
        let read = register_asset(&mut conn, asset_input(&run.id, "read.ab1")).unwrap();
        let mut reference_input = asset_input(&run.id, "reference.gb");
        reference_input.kind = "reference".into();
        reference_input.format = "genbank".into();
        reference_input.checksum = "b".repeat(64);
        reference_input.object_path = "sha256/bb/object.blob".into();
        register_asset(&mut conn, reference_input).unwrap();

        let attachment_batch = create_batch(&mut conn, batch_input("Delivery note")).unwrap();
        let mut attachment_input = asset_input(&attachment_batch.id, "manifest.pdf");
        attachment_input.kind = "attachment".into();
        attachment_input.format = "pdf".into();
        attachment_input.checksum = "c".repeat(64);
        attachment_input.object_path = "sha256/cc/object.blob".into();
        register_asset(&mut conn, attachment_input).unwrap();

        let unbound = create_batch(&mut conn, batch_input("Needs reference")).unwrap();
        register_asset(&mut conn, asset_input(&unbound.id, "unbound.ab1")).unwrap();

        let mut unknown_input = batch_input("Unknown instrument");
        unknown_input.method = "unknown".into();
        let unknown = create_batch(&mut conn, unknown_input).unwrap();
        let incomplete = create_batch(&mut conn, batch_input("Interrupted import")).unwrap();
        set_batch_state(&conn, &incomplete.id, "incomplete").unwrap();

        let task = tasks::create_task(
            &mut conn,
            CreateAnalysisTaskInput {
                task_type: "sequencing_verify".into(),
                method: "sanger".into(),
                params_json: "{}".into(),
                rerun_of: None,
                bound_sequence_id: None,
                inputs: vec![TaskInputDraft {
                    source_kind: "asset".into(),
                    source_id: read.id.clone(),
                    source_version: None,
                    checksum: read.checksum,
                    role: "read".into(),
                    snapshot_json: "{}".into(),
                }],
            },
        )
        .unwrap();
        tasks::update_task_status(&conn, &task.id, "running", None).unwrap();
        tasks::create_artifact(
            &conn,
            CreateAnalysisArtifactInput {
                task_id: task.id.clone(),
                sample_id: None,
                kind: "sequencing_verification".into(),
                summary_json: r#"{"verdict":"FAIL","variantCount":1}"#.into(),
                evidence_json: "{}".into(),
            },
        )
        .unwrap();
        tasks::update_task_status(&conn, &task.id, "done", None).unwrap();

        let view = |smart_view: &str| {
            list_batches(
                &conn,
                ListDataBatchesQuery {
                    smart_view: Some(smart_view.into()),
                    ..Default::default()
                },
            )
            .unwrap()
        };
        assert_eq!(view("attachments")[0].id, attachment_batch.id);
        assert_eq!(view("needs_reference")[0].id, unbound.id);
        assert_eq!(view("needs_review")[0].id, unknown.id);
        assert_eq!(view("incomplete")[0].id, incomplete.id);
        assert_eq!(view("differences")[0].id, run.id);
        let analyzable = view("analyzable");
        assert!(analyzable.iter().any(|batch| batch.id == run.id));

        let projected = get_batch(&conn, &run.id).unwrap().unwrap();
        assert!(projected.has_reference);
        assert_eq!(projected.latest_task_id.as_deref(), Some(task.id.as_str()));
        assert_eq!(projected.latest_task_status.as_deref(), Some("done"));
        assert_eq!(projected.latest_verdict.as_deref(), Some("FAIL"));
    }

    #[test]
    fn large_metadata_catalog_pages_and_filters_without_object_reads() {
        let mut conn = open_in_memory().unwrap();
        let tx = conn.transaction().unwrap();
        let timestamp = now();
        for batch_index in 0..1_000 {
            let batch_id = format!("batch-{batch_index:04}");
            tx.execute(
                "INSERT INTO data_batches
                   (id, name, method, state, created_at, updated_at)
                 VALUES (?1, ?2, ?3, 'ready', ?4, ?4)",
                params![
                    batch_id,
                    format!("Run {batch_index:04}"),
                    if batch_index % 2 == 0 {
                        "sanger"
                    } else {
                        "short_read"
                    },
                    timestamp
                ],
            )
            .unwrap();
            for asset_index in 0..10 {
                tx.execute(
                    "INSERT INTO data_assets
                       (id, batch_id, kind, format, original_name, byte_size, checksum,
                        storage_mode, object_path, state, created_at)
                     VALUES (?1, ?2, 'raw_read', 'fastq', ?3, 100, ?4,
                             'managed', ?5, 'ready', ?6)",
                    params![
                        format!("asset-{batch_index:04}-{asset_index:02}"),
                        batch_id,
                        format!("read-{asset_index:02}.fastq"),
                        format!("{:064x}", batch_index * 10 + asset_index),
                        format!("sha256/test/{batch_index:04}-{asset_index:02}.blob"),
                        timestamp
                    ],
                )
                .unwrap();
            }
        }
        tx.commit().unwrap();

        let first = list_batches(
            &conn,
            ListDataBatchesQuery {
                limit: Some(100),
                sort: Some("name".into()),
                ..Default::default()
            },
        )
        .unwrap();
        let second = list_batches(
            &conn,
            ListDataBatchesQuery {
                limit: Some(100),
                offset: Some(100),
                sort: Some("name".into()),
                ..Default::default()
            },
        )
        .unwrap();
        let sanger = list_batches(
            &conn,
            ListDataBatchesQuery {
                method: Some("sanger".into()),
                limit: Some(200),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(first.len(), 100);
        assert_eq!(second.len(), 100);
        assert_ne!(first[0].id, second[0].id);
        assert!(first.iter().all(|batch| batch.asset_count == 10));
        assert!(sanger.iter().all(|batch| batch.method == "sanger"));
    }
}
