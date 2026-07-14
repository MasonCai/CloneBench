//! Metadata operations for the local data drive. File bytes are managed by the
//! object-store layer; this module keeps batch, asset, sample, and tag state
//! transactional and queryable without reading object contents.

use rusqlite::{params, params_from_iter, Connection, OptionalExtension, ToSql};

use super::models::{
    CreateDataBatchInput, DataAssetRecord, DataBatchSummary, ListDataBatchesQuery,
    RegisterDataAssetInput, SampleRecord, TagRecord,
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
    let tag = query.tag.unwrap_or_default();
    let deleted = query.deleted.unwrap_or(false);
    if method != "all" {
        allowed(&method, METHODS, "sequencing method")?;
    }
    if state != "all" {
        allowed(&state, BATCH_STATES, "batch state")?;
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
        "SELECT b.id, b.name, b.method, b.folder_id, b.state, b.note,
                (SELECT COUNT(*) FROM data_assets a
                 WHERE a.batch_id = b.id AND a.deleted_at IS NULL) AS asset_count,
                (SELECT COUNT(*) FROM samples s
                 WHERE s.batch_id = b.id AND s.deleted_at IS NULL) AS sample_count,
                COALESCE((SELECT SUM(a.byte_size) FROM data_assets a
                          WHERE a.batch_id = b.id AND a.deleted_at IS NULL), 0) AS total_bytes,
                COALESCE((SELECT json_group_array(t.name)
                          FROM entity_tags et JOIN tags t ON t.id = et.tag_id
                          WHERE et.entity_type = 'data_batch' AND et.entity_id = b.id), '[]') AS tags_json,
                b.created_at, b.updated_at, b.deleted_at
         FROM data_batches b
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
         ORDER BY {order}
         LIMIT ?7 OFFSET ?8"
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(
        params![search, method, state, folder_id, tag, deleted, limit, offset],
        |row| {
            let tags_json: String = row.get("tags_json")?;
            Ok(DataBatchSummary {
                id: row.get("id")?,
                name: row.get("name")?,
                method: row.get("method")?,
                folder_id: row.get("folder_id")?,
                state: row.get("state")?,
                note: row.get("note")?,
                asset_count: row.get("asset_count")?,
                sample_count: row.get("sample_count")?,
                total_bytes: row.get("total_bytes")?,
                tags: serde_json::from_str(&tags_json).unwrap_or_default(),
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
    })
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
        &["forward", "reverse", "read", "consensus", "reference"],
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
    let confirmed_at = confirmed.then(now);
    conn.execute(
        "INSERT INTO sample_assets(sample_id, asset_id, role, source, confirmed_at)
         VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(sample_id, asset_id, role) DO UPDATE SET
           source = excluded.source, confirmed_at = excluded.confirmed_at",
        params![sample_id, asset_id, role, source, confirmed_at],
    )?;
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
    use crate::db::models::{CreateAnalysisTaskInput, TaskInputDraft};
    use crate::db::{open_in_memory, tasks};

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
