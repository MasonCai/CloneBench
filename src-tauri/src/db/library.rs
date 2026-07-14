//! Library queries. Functions take a `&Connection` (or `&mut Connection` for
//! transactions) so they are unit-testable against an in-memory DB.
use std::collections::{HashMap, HashSet};

use rusqlite::{params, params_from_iter, types::Value as SqlValue, Connection, Row};

use super::models::{
    CreateSequenceInput, CreateVerificationRecordInput, FolderRecord, LatestVerificationStatus,
    ListQuery, SequenceRecord, SequenceSummary, UpdateSequencePatch, VerificationRecord,
    VerificationRecordSummary, VersionSummary,
};
use super::{checksum, insert_event, new_id, now, DbError, DbResult};

const KEEP_VERSIONS: i64 = 50;

const SEQ_COLS: &str = "id, version, name, circular, sequence, sequence_data_json, \
    format_origin, source_path, folder_id, tags_json, checksum, created_at, updated_at, last_opened_at";
const SUMMARY_COLS: &str = "id, name, circular, length(sequence) AS length, folder_id, \
    tags_json, format_origin, updated_at, last_opened_at";

fn parse_tags(json: &str) -> Vec<String> {
    serde_json::from_str(json).unwrap_or_default()
}

fn parse_sequence_data_json(sequence_data_json: &str) -> DbResult<serde_json::Value> {
    let value: serde_json::Value = serde_json::from_str(sequence_data_json)?;
    if !value.is_object() {
        return Err(DbError::Validation(
            "sequence_data_json must be an object".into(),
        ));
    }
    Ok(value)
}

fn extract_bare_sequence_from_value(value: &serde_json::Value) -> String {
    value
        .get("sequence")
        .and_then(|s| s.as_str())
        .map(String::from)
        .unwrap_or_default()
}

fn extract_bare_sequence(sequence_data_json: &str) -> DbResult<String> {
    Ok(extract_bare_sequence_from_value(&parse_sequence_data_json(
        sequence_data_json,
    )?))
}

fn ensure_folder_exists(conn: &Connection, folder_id: Option<&str>) -> DbResult<()> {
    let Some(folder_id) = folder_id else {
        return Ok(());
    };
    let exists = conn.query_row(
        "SELECT EXISTS(SELECT 1 FROM folders WHERE id = ?1 AND deleted_at IS NULL)",
        [folder_id],
        |row| row.get::<_, i64>(0),
    )? != 0;
    if !exists {
        return Err(DbError::NotFound(format!("folder {folder_id}")));
    }
    Ok(())
}

fn fts_phrase_query(query: &str) -> String {
    format!("\"{}\"", query.replace('"', "\"\""))
}

fn reverse_complement(query: &str) -> Option<String> {
    let mut out = String::with_capacity(query.len());
    for base in query.chars().rev() {
        let complement = match base.to_ascii_uppercase() {
            'A' => 'T',
            'C' => 'G',
            'G' => 'C',
            'T' | 'U' => 'A',
            'N' => 'N',
            _ if base.is_whitespace() => continue,
            _ => return None,
        };
        out.push(complement);
    }
    (!out.is_empty()).then_some(out)
}

fn insert_version(
    conn: &Connection,
    sequence_id: &str,
    version: i64,
    sequence_data_json: &str,
    reason: &str,
    sum: &str,
    created_at: &str,
) -> DbResult<()> {
    conn.execute(
        "INSERT INTO sequence_versions
           (id, sequence_id, version, sequence_data_json, editor_state_json, reason, checksum, created_at)
         VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6, ?7)",
        params![new_id(), sequence_id, version, sequence_data_json, reason, sum, created_at],
    )?;
    Ok(())
}

fn row_to_record(row: &Row) -> rusqlite::Result<SequenceRecord> {
    let tags_json: String = row.get("tags_json")?;
    Ok(SequenceRecord {
        id: row.get("id")?,
        version: row.get("version")?,
        name: row.get("name")?,
        circular: row.get::<_, i64>("circular")? != 0,
        sequence: row.get("sequence")?,
        sequence_data_json: row.get("sequence_data_json")?,
        format_origin: row.get("format_origin")?,
        source_path: row.get("source_path")?,
        folder_id: row.get("folder_id")?,
        tags: parse_tags(&tags_json),
        checksum: row.get("checksum")?,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
        last_opened_at: row.get("last_opened_at")?,
    })
}

fn row_to_summary(row: &Row) -> rusqlite::Result<SequenceSummary> {
    let tags_json: String = row.get("tags_json")?;
    Ok(SequenceSummary {
        id: row.get("id")?,
        name: row.get("name")?,
        circular: row.get::<_, i64>("circular")? != 0,
        length: row.get("length")?,
        folder_id: row.get("folder_id")?,
        tags: parse_tags(&tags_json),
        format_origin: row.get("format_origin")?,
        updated_at: row.get("updated_at")?,
        last_opened_at: row.get("last_opened_at")?,
    })
}

// --- sequences ------------------------------------------------------------

pub fn create_sequence(
    conn: &mut Connection,
    input: CreateSequenceInput,
) -> DbResult<SequenceRecord> {
    let CreateSequenceInput {
        name,
        circular,
        sequence,
        sequence_data_json,
        format_origin,
        source_path,
        folder_id,
        tags,
    } = input;
    if name.trim().is_empty() {
        return Err(DbError::Validation("name is required".into()));
    }
    let sequence_data = parse_sequence_data_json(&sequence_data_json)?;
    let sequence = if sequence.is_empty() {
        extract_bare_sequence_from_value(&sequence_data)
    } else {
        sequence
    };
    let id = new_id();
    let ts = now();
    let tags_json = serde_json::to_string(&tags)?;
    let sum = checksum(&sequence_data_json);
    let tx = conn.transaction()?;
    ensure_folder_exists(&tx, folder_id.as_deref())?;
    tx.execute(
        "INSERT INTO sequences
           (id, version, name, circular, sequence, sequence_data_json, format_origin,
            source_path, folder_id, tags_json, checksum, created_at, updated_at)
        VALUES (?1, 1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?11)",
        params![
            id,
            name,
            circular as i64,
            sequence,
            sequence_data_json,
            format_origin,
            source_path,
            folder_id,
            tags_json,
            sum,
            ts
        ],
    )?;
    insert_version(&tx, &id, 1, &sequence_data_json, "create", &sum, &ts)?;
    insert_event(&tx, "sequence", &id, "create", "{}")?;
    tx.commit()?;
    get_sequence(conn, &id)?.ok_or(DbError::NotFound(id))
}

pub fn get_sequence(conn: &Connection, id: &str) -> DbResult<Option<SequenceRecord>> {
    let sql = format!("SELECT {SEQ_COLS} FROM sequences WHERE id = ?1 AND deleted_at IS NULL");
    let mut stmt = conn.prepare(&sql)?;
    let mut rows = stmt.query_map([id], row_to_record)?;
    match rows.next() {
        Some(r) => Ok(Some(r?)),
        None => Ok(None),
    }
}

pub fn touch_opened(conn: &Connection, id: &str) -> DbResult<()> {
    conn.execute(
        "UPDATE sequences SET last_opened_at = ?1 WHERE id = ?2",
        params![now(), id],
    )?;
    Ok(())
}

/// Optimistic-concurrency update: bumps version and writes the current row.
/// Milestone saves also record a version row; autosaves intentionally do not.
pub fn update_sequence(
    conn: &mut Connection,
    id: &str,
    patch: UpdateSequencePatch,
    expected_version: i64,
) -> DbResult<SequenceRecord> {
    let tx = conn.transaction()?;
    let current =
        get_sequence(&tx, id)?.ok_or_else(|| DbError::NotFound(format!("sequence {id}")))?;
    if current.version != expected_version {
        return Err(DbError::Conflict(format!(
            "version mismatch: expected {expected_version}, found {}",
            current.version
        )));
    }

    let UpdateSequencePatch {
        name,
        circular,
        sequence,
        sequence_data_json,
        tags,
        reason,
        record_version,
    } = patch;
    let record_version = record_version.unwrap_or(true);
    let sequence_data_json_changed = sequence_data_json.is_some();
    let new_version = current.version + 1;
    let name = name.unwrap_or(current.name);
    let circular = circular.unwrap_or(current.circular);
    let sequence_data_json = sequence_data_json.unwrap_or(current.sequence_data_json);
    let sequence_data = parse_sequence_data_json(&sequence_data_json)?;
    let sequence = match sequence {
        Some(sequence) => sequence,
        None if sequence_data_json_changed => extract_bare_sequence_from_value(&sequence_data),
        None => current.sequence,
    };
    let tags = tags.unwrap_or(current.tags);
    let tags_json = serde_json::to_string(&tags)?;
    let sum = checksum(&sequence_data_json);
    let ts = now();

    tx.execute(
        "UPDATE sequences SET version = ?1, name = ?2, circular = ?3, sequence = ?4,
           sequence_data_json = ?5, tags_json = ?6, checksum = ?7, updated_at = ?8
         WHERE id = ?9",
        params![
            new_version,
            name,
            circular as i64,
            sequence,
            sequence_data_json,
            tags_json,
            sum,
            ts,
            id
        ],
    )?;

    let reason = reason.unwrap_or_else(|| "save".into());
    if record_version {
        insert_version(
            &tx,
            id,
            new_version,
            &sequence_data_json,
            &reason,
            &sum,
            &ts,
        )?;
    }
    insert_event(
        &tx,
        "sequence",
        id,
        "update",
        &format!("{{\"version\":{new_version},\"recordVersion\":{record_version}}}"),
    )?;
    if record_version {
        // Keep the original 'create' baseline (the imported/first-saved state)
        // plus the most recent KEEP_VERSIONS milestones; without the exemption
        // the baseline is pruned after KEEP_VERSIONS saves.
        tx.execute(
            "DELETE FROM sequence_versions WHERE sequence_id = ?1 AND reason <> 'create' AND version NOT IN
               (SELECT version FROM sequence_versions WHERE sequence_id = ?1 ORDER BY version DESC LIMIT ?2)",
            params![id, KEEP_VERSIONS],
        )?;
    }
    tx.commit()?;
    get_sequence(conn, id)?.ok_or_else(|| DbError::NotFound(format!("sequence {id}")))
}

pub fn delete_sequence(conn: &Connection, id: &str, hard: bool) -> DbResult<()> {
    let changed = if hard {
        // Permanent deletion is a recycle-bin action. Keep the backend guard
        // even though the UI only exposes it in Trash, so a stale or forged IPC
        // call cannot bypass the recoverable soft-delete step.
        conn.execute(
            "DELETE FROM sequences WHERE id = ?1 AND deleted_at IS NOT NULL",
            [id],
        )?
    } else {
        conn.execute(
            "UPDATE sequences SET deleted_at = ?1 WHERE id = ?2 AND deleted_at IS NULL",
            params![now(), id],
        )?
    };
    if changed == 0 {
        if hard {
            let active: bool = conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM sequences WHERE id = ?1 AND deleted_at IS NULL)",
                [id],
                |row| row.get(0),
            )?;
            if active {
                return Err(DbError::Validation(
                    "sequence must be moved to trash before permanent deletion".into(),
                ));
            }
        }
        return Err(DbError::NotFound(format!("sequence {id}")));
    }
    insert_event(
        conn,
        "sequence",
        id,
        if hard { "hard_delete" } else { "delete" },
        "{}",
    )?;
    Ok(())
}

pub fn restore_sequence(conn: &Connection, id: &str) -> DbResult<()> {
    let changed = conn.execute(
        "UPDATE sequences SET deleted_at = NULL WHERE id = ?1 AND deleted_at IS NOT NULL",
        [id],
    )?;
    if changed == 0 {
        return Err(DbError::NotFound(format!("deleted sequence {id}")));
    }
    insert_event(conn, "sequence", id, "restore", "{}")?;
    Ok(())
}

pub fn duplicate_sequence(
    conn: &mut Connection,
    id: &str,
    name: Option<String>,
) -> DbResult<SequenceRecord> {
    let src = get_sequence(conn, id)?.ok_or_else(|| DbError::NotFound(id.into()))?;
    create_sequence(
        conn,
        CreateSequenceInput {
            name: name.unwrap_or_else(|| format!("{} copy", src.name)),
            circular: src.circular,
            sequence: src.sequence,
            sequence_data_json: src.sequence_data_json,
            format_origin: src.format_origin,
            // A copy was not imported from the source's file — do not inherit
            // its import provenance.
            source_path: None,
            folder_id: src.folder_id,
            tags: src.tags,
        },
    )
}

pub fn list_sequences(conn: &Connection, query: ListQuery) -> DbResult<Vec<SequenceSummary>> {
    let order = match query.sort.as_deref() {
        Some("name") => "name COLLATE NOCASE ASC",
        _ => "updated_at DESC",
    };
    let root_only = query.root_only.unwrap_or(false);
    if root_only && query.folder_id.is_some() {
        return Err(DbError::Validation(
            "folder_id and root_only cannot both be set".into(),
        ));
    }
    if let Some(f) = &query.folder_id {
        ensure_folder_exists(conn, Some(f))?;
    }
    let mut sql = format!("SELECT {SUMMARY_COLS} FROM sequences WHERE deleted_at IS NULL");
    let mut p: Vec<SqlValue> = Vec::new();
    if root_only {
        sql.push_str(" AND folder_id IS NULL");
    } else if let Some(f) = &query.folder_id {
        sql.push_str(" AND folder_id = ?");
        p.push(SqlValue::Text(f.clone()));
    }
    if let Some(t) = &query.tag {
        sql.push_str(" AND tags_json LIKE ?");
        p.push(SqlValue::Text(format!("%\"{t}\"%")));
    }
    sql.push_str(&format!(" ORDER BY {order} LIMIT ? OFFSET ?"));
    p.push(SqlValue::Integer(query.limit.unwrap_or(500)));
    p.push(SqlValue::Integer(query.offset.unwrap_or(0)));

    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(params_from_iter(p), row_to_summary)?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

/// Soft-deleted sequences (the recycle bin), most recently deleted first.
/// They are excluded from `list_sequences`/`search_sequences` and `get_sequence`;
/// restore via `restore_sequence` or purge via `delete_sequence(.., hard = true)`.
pub fn list_deleted_sequences(conn: &Connection, limit: i64) -> DbResult<Vec<SequenceSummary>> {
    let sql = format!(
        "SELECT {SUMMARY_COLS} FROM sequences
         WHERE deleted_at IS NOT NULL
         ORDER BY deleted_at DESC LIMIT ?1"
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map([limit], row_to_summary)?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

/// Name/tag match (FTS5 + LIKE fallback) + forward/reverse-complement sequence substring.
pub fn search_sequences(
    conn: &Connection,
    query: &str,
    limit: i64,
    folder_id: Option<&str>,
    root_only: bool,
) -> DbResult<Vec<SequenceSummary>> {
    let q = query.trim();
    if root_only && folder_id.is_some() {
        return Err(DbError::Validation(
            "folder_id and root_only cannot both be set".into(),
        ));
    }
    if let Some(f) = folder_id {
        ensure_folder_exists(conn, Some(f))?;
    }
    if q.is_empty() {
        return list_sequences(
            conn,
            ListQuery {
                folder_id: folder_id.map(String::from),
                root_only: Some(root_only),
                limit: Some(limit),
                ..Default::default()
            },
        );
    }
    let fts = fts_phrase_query(q);
    let like = format!("%{q}%");
    let needle = q.to_uppercase();
    let reverse_needle = reverse_complement(q).unwrap_or_default();
    let mut sql = format!(
        "SELECT {SUMMARY_COLS} FROM sequences
         WHERE deleted_at IS NULL AND (
           rowid IN (SELECT rowid FROM sequences_fts WHERE sequences_fts MATCH ?)
           OR name LIKE ? COLLATE NOCASE
           OR tags_json LIKE ? COLLATE NOCASE
           OR instr(upper(sequence), ?) > 0
           OR (? != '' AND instr(upper(sequence), ?) > 0)
         )"
    );
    let mut p: Vec<SqlValue> = vec![
        SqlValue::Text(fts),
        SqlValue::Text(like.clone()),
        SqlValue::Text(like),
        SqlValue::Text(needle),
        SqlValue::Text(reverse_needle.clone()),
        SqlValue::Text(reverse_needle),
    ];
    if root_only {
        sql.push_str(" AND folder_id IS NULL");
    } else if let Some(f) = folder_id {
        sql.push_str(" AND folder_id = ?");
        p.push(SqlValue::Text(f.to_string()));
    }
    sql.push_str(" ORDER BY updated_at DESC LIMIT ?");
    p.push(SqlValue::Integer(limit));
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(params_from_iter(p), row_to_summary)?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

// --- folders --------------------------------------------------------------

pub fn create_folder(
    conn: &Connection,
    name: &str,
    parent_id: Option<String>,
) -> DbResult<FolderRecord> {
    let name = name.trim();
    if name.is_empty() {
        return Err(DbError::Validation("folder name is required".into()));
    }
    ensure_folder_exists(conn, parent_id.as_deref())?;
    let id = new_id();
    let ts = now();
    conn.execute(
        "INSERT INTO folders (id, name, parent_id, sort_order, created_at, updated_at)
         VALUES (?1, ?2, ?3, 0, ?4, ?4)",
        params![id, name, parent_id, ts],
    )?;
    list_folders(conn)?
        .into_iter()
        .find(|f| f.id == id)
        .ok_or(DbError::NotFound(id))
}

pub fn list_folders(conn: &Connection) -> DbResult<Vec<FolderRecord>> {
    let mut stmt = conn.prepare(
        "SELECT id, name, parent_id, sort_order, created_at, updated_at
         FROM folders WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE",
    )?;
    let rows = stmt.query_map([], |row| {
        Ok(FolderRecord {
            id: row.get("id")?,
            name: row.get("name")?,
            parent_id: row.get("parent_id")?,
            sort_order: row.get("sort_order")?,
            created_at: row.get("created_at")?,
            updated_at: row.get("updated_at")?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

pub fn rename_folder(conn: &Connection, id: &str, name: &str) -> DbResult<()> {
    let name = name.trim();
    if name.is_empty() {
        return Err(DbError::Validation("folder name is required".into()));
    }
    let changed = conn.execute(
        "UPDATE folders SET name = ?1, updated_at = ?2 WHERE id = ?3 AND deleted_at IS NULL",
        params![name, now(), id],
    )?;
    if changed == 0 {
        return Err(DbError::NotFound(format!("folder {id}")));
    }
    Ok(())
}

pub fn delete_folder(conn: &Connection, id: &str) -> DbResult<()> {
    // Sequences in the folder fall back to root via ON DELETE SET NULL.
    let changed = conn.execute("DELETE FROM folders WHERE id = ?1", [id])?;
    if changed == 0 {
        return Err(DbError::NotFound(format!("folder {id}")));
    }
    Ok(())
}

pub fn move_sequence(conn: &Connection, id: &str, folder_id: Option<String>) -> DbResult<()> {
    ensure_folder_exists(conn, folder_id.as_deref())?;
    let changed = conn.execute(
        "UPDATE sequences SET folder_id = ?1, updated_at = ?2 WHERE id = ?3 AND deleted_at IS NULL",
        params![folder_id, now(), id],
    )?;
    if changed == 0 {
        return Err(DbError::NotFound(format!("sequence {id}")));
    }
    Ok(())
}

// --- versions -------------------------------------------------------------

pub fn list_versions(conn: &Connection, sequence_id: &str) -> DbResult<Vec<VersionSummary>> {
    let mut stmt = conn.prepare(
        "SELECT id, version, reason, created_at FROM sequence_versions
         WHERE sequence_id = ?1 ORDER BY version DESC",
    )?;
    let rows = stmt.query_map([sequence_id], |row| {
        Ok(VersionSummary {
            id: row.get("id")?,
            version: row.get("version")?,
            reason: row.get("reason")?,
            created_at: row.get("created_at")?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

pub fn get_sequence_version(
    conn: &Connection,
    sequence_id: &str,
    version: i64,
) -> DbResult<String> {
    conn.query_row(
        "SELECT sequence_data_json FROM sequence_versions WHERE sequence_id = ?1 AND version = ?2",
        params![sequence_id, version],
        |row| row.get(0),
    )
    .map_err(|_| DbError::NotFound(format!("version {version} of {sequence_id}")))
}

pub fn restore_version(
    conn: &mut Connection,
    sequence_id: &str,
    version: i64,
) -> DbResult<SequenceRecord> {
    let json = get_sequence_version(conn, sequence_id, version)?;
    let current = get_sequence(conn, sequence_id)?.ok_or(DbError::NotFound(sequence_id.into()))?;
    let bare = extract_bare_sequence(&json)?;
    update_sequence(
        conn,
        sequence_id,
        UpdateSequencePatch {
            sequence: Some(bare),
            sequence_data_json: Some(json),
            reason: Some(format!("restore v{version}")),
            ..Default::default()
        },
        current.version,
    )
}

// --- verification records (v0.2 / T9 persistence) ------------------------

const VALID_VERDICTS: [&str; 4] = ["PASS", "PASS_WITH_WARNINGS", "FAIL", "BLOCKED"];
const VALID_VERIFICATION_SOURCES: [&str; 2] = ["editor", "results_workspace"];

const VR_COLS: &str = "id, sequence_id, sequence_version, source_surface, reference_name, \
    reference_checksum, reference_length, reference_circular, verdict, coverage, total_reads, \
    aligned_reads, variant_count, evidence_json, import_report_json, input_files_json, \
    user_note, created_at";

fn row_to_verification_record(row: &Row<'_>) -> rusqlite::Result<VerificationRecord> {
    Ok(VerificationRecord {
        id: row.get("id")?,
        sequence_id: row.get("sequence_id")?,
        sequence_version: row.get("sequence_version")?,
        source_surface: row.get("source_surface")?,
        reference_name: row.get("reference_name")?,
        reference_checksum: row.get("reference_checksum")?,
        reference_length: row.get("reference_length")?,
        reference_circular: row.get::<_, i64>("reference_circular")? != 0,
        verdict: row.get("verdict")?,
        coverage: row.get("coverage")?,
        total_reads: row.get("total_reads")?,
        aligned_reads: row.get("aligned_reads")?,
        variant_count: row.get("variant_count")?,
        evidence_json: row.get("evidence_json")?,
        import_report_json: row.get("import_report_json")?,
        input_files_json: row.get("input_files_json")?,
        user_note: row.get("user_note")?,
        created_at: row.get("created_at")?,
    })
}

/// Save a verification record against a specific sequence version. Rejects an
/// unknown verdict and a stale `expected_sequence_version` (so evidence is never
/// attached to a reference the user did not actually verify). One transaction:
/// the record row plus an audit event.
pub fn create_verification_record(
    conn: &mut Connection,
    input: CreateVerificationRecordInput,
) -> DbResult<VerificationRecord> {
    if !VALID_VERDICTS.contains(&input.verdict.as_str()) {
        return Err(DbError::Validation(format!(
            "invalid verdict: {}",
            input.verdict
        )));
    }
    if !VALID_VERIFICATION_SOURCES.contains(&input.source_surface.as_str()) {
        return Err(DbError::Validation(format!(
            "invalid verification source: {}",
            input.source_surface
        )));
    }
    if input.reference_name.trim().is_empty() || input.reference_checksum.trim().is_empty() {
        return Err(DbError::Validation(
            "verification reference identity is required".into(),
        ));
    }
    if !input.coverage.is_finite()
        || !(0.0..=1.0).contains(&input.coverage)
        || input.reference_length < 0
        || input.total_reads < 0
        || input.aligned_reads < 0
        || input.aligned_reads > input.total_reads
        || input.variant_count < 0
    {
        return Err(DbError::Validation(
            "invalid verification summary counts".into(),
        ));
    }
    let evidence: serde_json::Value = serde_json::from_str(&input.evidence_json)?;
    let import_report: serde_json::Value = serde_json::from_str(&input.import_report_json)?;
    let input_files: serde_json::Value = serde_json::from_str(&input.input_files_json)?;
    if !evidence.is_object() || !import_report.is_object() || !input_files.is_array() {
        return Err(DbError::Validation(
            "verification JSON payload has an invalid shape".into(),
        ));
    }
    let allowed_file_keys = ["role", "name", "bytes", "sha256"];
    if input_files.as_array().is_some_and(|files| {
        files.iter().any(|file| {
            file.as_object().is_none_or(|object| {
                object
                    .keys()
                    .any(|key| !allowed_file_keys.contains(&key.as_str()))
            })
        })
    }) {
        return Err(DbError::Validation(
            "input file metadata contains raw or unsupported fields".into(),
        ));
    }
    let seq = get_sequence(conn, &input.sequence_id)?
        .ok_or_else(|| DbError::NotFound(format!("sequence {}", input.sequence_id)))?;
    if seq.version != input.expected_sequence_version {
        return Err(DbError::Conflict(format!(
            "sequence {} is at version {}, expected {}",
            input.sequence_id, seq.version, input.expected_sequence_version
        )));
    }
    if input.reference_length != seq.sequence.len() as i64
        || input.reference_circular != seq.circular
    {
        return Err(DbError::Conflict(
            "verification reference no longer matches the stored design".into(),
        ));
    }
    let id = new_id();
    let ts = now();
    let tx = conn.transaction()?;
    tx.execute(
        "INSERT INTO verification_records
           (id, sequence_id, sequence_version, source_surface, reference_name,
            reference_checksum, reference_length, reference_circular, verdict, coverage,
            total_reads, aligned_reads, variant_count, evidence_json, import_report_json,
            input_files_json, user_note, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18)",
        params![
            id,
            input.sequence_id,
            input.expected_sequence_version,
            input.source_surface,
            input.reference_name,
            input.reference_checksum,
            input.reference_length,
            input.reference_circular as i64,
            input.verdict,
            input.coverage,
            input.total_reads,
            input.aligned_reads,
            input.variant_count,
            input.evidence_json,
            input.import_report_json,
            input.input_files_json,
            input.user_note,
            ts,
        ],
    )?;
    insert_event(&tx, "verification_record", &id, "create", "{}")?;
    tx.commit()?;
    get_verification_record(conn, &id)?.ok_or(DbError::NotFound(id))
}

pub fn list_verification_records(
    conn: &Connection,
    sequence_id: &str,
) -> DbResult<Vec<VerificationRecordSummary>> {
    let mut stmt = conn.prepare(
        "SELECT id, sequence_version, source_surface, reference_name, verdict, coverage,
                total_reads, aligned_reads, variant_count, created_at
         FROM verification_records WHERE sequence_id = ?1 ORDER BY created_at DESC",
    )?;
    let rows = stmt.query_map([sequence_id], |row| {
        Ok(VerificationRecordSummary {
            id: row.get("id")?,
            sequence_version: row.get("sequence_version")?,
            source_surface: row.get("source_surface")?,
            reference_name: row.get("reference_name")?,
            verdict: row.get("verdict")?,
            coverage: row.get("coverage")?,
            total_reads: row.get("total_reads")?,
            aligned_reads: row.get("aligned_reads")?,
            variant_count: row.get("variant_count")?,
            created_at: row.get("created_at")?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

/// Count the warning rows represented by the persisted import report. This is
/// deliberately structural and mirrors `collectImportWarnings` in the
/// frontend: blocking errors and format warnings each count once; a lossy
/// inspection with no concrete format warning contributes one fallback row.
/// Invalid legacy JSON is treated as having no safely countable warnings.
fn verification_warning_count(import_report_json: &str) -> i64 {
    fn inspect_count(value: Option<&serde_json::Value>) -> usize {
        let Some(object) = value.and_then(serde_json::Value::as_object) else {
            return 0;
        };
        let blocking = object
            .get("blockingErrors")
            .and_then(serde_json::Value::as_array)
            .map_or(0, Vec::len);
        let format_warnings = object
            .get("formatWarnings")
            .and_then(serde_json::Value::as_array)
            .map_or(0, Vec::len);
        let lossy_fallback = usize::from(
            format_warnings == 0
                && object
                    .get("lossy")
                    .and_then(serde_json::Value::as_bool)
                    .unwrap_or(false),
        );
        blocking + format_warnings + lossy_fallback
    }

    let Ok(report) = serde_json::from_str::<serde_json::Value>(import_report_json) else {
        return 0;
    };
    let reference = inspect_count(report.get("reference"));
    let reads = report
        .get("reads")
        .and_then(serde_json::Value::as_array)
        .map(|rows| rows.iter().map(|row| inspect_count(Some(row))).sum())
        .unwrap_or(0);
    i64::try_from(reference + reads).unwrap_or(i64::MAX)
}

fn verification_method(evidence_json: &str) -> Option<String> {
    let value = serde_json::from_str::<serde_json::Value>(evidence_json).ok()?;
    let method = value.get("analysisParameters")?.get("method")?.as_str()?;
    matches!(method, "sanger" | "short_read" | "long_read" | "unknown").then(|| method.to_string())
}

/// Return one lightweight status per requested active sequence in a single DB
/// query. A row with `record_id = None` is an existing sequence that has never
/// been verified; a missing row is an unknown, trashed, or deleted sequence.
pub fn list_latest_verification_statuses(
    conn: &Connection,
    sequence_ids: &[String],
) -> DbResult<Vec<LatestVerificationStatus>> {
    let mut seen = HashSet::new();
    let unique_ids: Vec<&String> = sequence_ids
        .iter()
        .filter(|id| seen.insert(id.as_str()))
        .collect();
    if unique_ids.is_empty() {
        return Ok(Vec::new());
    }

    let placeholders = (1..=unique_ids.len())
        .map(|index| format!("?{index}"))
        .collect::<Vec<_>>()
        .join(", ");
    let sql = format!(
        "SELECT s.id AS sequence_id, s.version AS current_sequence_version,
                vr.id AS record_id, vr.verdict, vr.created_at,
                vr.sequence_version, vr.coverage, vr.variant_count,
                vr.import_report_json, vr.evidence_json
         FROM sequences s
         LEFT JOIN verification_records vr ON vr.rowid = (
             SELECT latest.rowid FROM verification_records latest
             WHERE latest.sequence_id = s.id
             ORDER BY latest.created_at DESC, latest.rowid DESC
             LIMIT 1
         )
         WHERE s.deleted_at IS NULL AND s.id IN ({placeholders})"
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(params_from_iter(unique_ids.iter().copied()), |row| {
        let sequence_version: Option<i64> = row.get("sequence_version")?;
        let current_sequence_version: i64 = row.get("current_sequence_version")?;
        let import_report_json: Option<String> = row.get("import_report_json")?;
        let evidence_json: Option<String> = row.get("evidence_json")?;
        Ok(LatestVerificationStatus {
            sequence_id: row.get("sequence_id")?,
            record_id: row.get("record_id")?,
            method: evidence_json.as_deref().and_then(verification_method),
            verdict: row.get("verdict")?,
            created_at: row.get("created_at")?,
            sequence_version,
            current_sequence_version,
            coverage: row.get("coverage")?,
            variant_count: row.get("variant_count")?,
            warning_count: import_report_json
                .as_deref()
                .map(verification_warning_count),
            stale: sequence_version.is_some_and(|version| version != current_sequence_version),
        })
    })?;
    let by_sequence: HashMap<String, LatestVerificationStatus> = rows
        .collect::<rusqlite::Result<Vec<_>>>()?
        .into_iter()
        .map(|status| (status.sequence_id.clone(), status))
        .collect();

    Ok(unique_ids
        .into_iter()
        .filter_map(|id| by_sequence.get(id.as_str()).cloned())
        .collect())
}

pub fn get_verification_record(
    conn: &Connection,
    id: &str,
) -> DbResult<Option<VerificationRecord>> {
    let sql = format!("SELECT {VR_COLS} FROM verification_records WHERE id = ?1");
    let mut stmt = conn.prepare(&sql)?;
    let mut rows = stmt.query_map([id], row_to_verification_record)?;
    match rows.next() {
        Some(r) => Ok(Some(r?)),
        None => Ok(None),
    }
}

pub fn delete_verification_record(conn: &Connection, id: &str) -> DbResult<()> {
    let affected =
        conn.execute("DELETE FROM verification_records WHERE id = ?1", params![id])?;
    if affected == 0 {
        return Err(DbError::NotFound(format!("verification record {id}")));
    }
    insert_event(conn, "verification_record", id, "delete", "{}")?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::{healthcheck, open, open_in_memory};

    fn input(name: &str, seq: &str) -> CreateSequenceInput {
        CreateSequenceInput {
            name: name.into(),
            circular: true,
            sequence: seq.into(),
            sequence_data_json: format!("{{\"name\":\"{name}\",\"sequence\":\"{seq}\"}}"),
            format_origin: None,
            source_path: None,
            folder_id: None,
            tags: vec!["plasmid".into()],
        }
    }

    #[test]
    fn create_get_roundtrip() {
        let mut conn = open_in_memory().unwrap();
        let rec = create_sequence(&mut conn, input("pUC19", "ATGC")).unwrap();
        assert_eq!(rec.version, 1);
        let got = get_sequence(&conn, &rec.id).unwrap().unwrap();
        assert_eq!(got.name, "pUC19");
        assert_eq!(got.sequence, "ATGC");
        assert!(got.circular);
        assert_eq!(got.tags, vec!["plasmid".to_string()]);
        let versions = list_versions(&conn, &rec.id).unwrap();
        assert_eq!(versions.len(), 1);
        assert_eq!(versions[0].version, 1);
        assert_eq!(versions[0].reason, "create");
    }

    fn vr_input(seq_id: &str, version: i64, verdict: &str) -> CreateVerificationRecordInput {
        CreateVerificationRecordInput {
            sequence_id: seq_id.into(),
            expected_sequence_version: version,
            source_surface: "results_workspace".into(),
            reference_name: "pUC19".into(),
            reference_checksum: "abc".into(),
            reference_length: 4,
            reference_circular: true,
            verdict: verdict.into(),
            coverage: 1.0,
            total_reads: 1,
            aligned_reads: 1,
            variant_count: 0,
            evidence_json:
                r#"{"engine":"verifySequencing","referenceLength":4,"coverage":1.0,"totalReads":1,"alignedReads":1,"variantCount":0}"#.into(),
            import_report_json: "{}".into(),
            input_files_json: "[]".into(),
            user_note: None,
        }
    }

    #[test]
    fn verification_record_create_list_get_delete() {
        let mut conn = open_in_memory().unwrap();
        let seq = create_sequence(&mut conn, input("pUC19", "ATGC")).unwrap();
        let rec =
            create_verification_record(&mut conn, vr_input(&seq.id, seq.version, "PASS")).unwrap();
        assert_eq!(rec.verdict, "PASS");
        assert_eq!(rec.sequence_version, 1);
        assert_eq!(rec.reference_name, "pUC19");

        let list = list_verification_records(&conn, &seq.id).unwrap();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].id, rec.id);

        let got = get_verification_record(&conn, &rec.id).unwrap().unwrap();
        assert_eq!(got.coverage, 1.0);

        delete_verification_record(&conn, &rec.id).unwrap();
        assert!(list_verification_records(&conn, &seq.id).unwrap().is_empty());
    }

    #[test]
    fn latest_verification_projection_returns_newest_record_and_unverified_sequences() {
        let mut conn = open_in_memory().unwrap();
        let verified = create_sequence(&mut conn, input("verified", "ATGC")).unwrap();
        let unverified = create_sequence(&mut conn, input("unverified", "ATGC")).unwrap();

        let first =
            create_verification_record(&mut conn, vr_input(&verified.id, verified.version, "PASS"))
                .unwrap();
        conn.execute(
            "UPDATE verification_records SET created_at = '2026-01-01T00:00:00Z' WHERE id = ?1",
            [&first.id],
        )
        .unwrap();

        let mut latest_input = vr_input(&verified.id, verified.version, "FAIL");
        latest_input.coverage = 0.75;
        latest_input.variant_count = 2;
        latest_input.evidence_json = r#"{
          "engine":"verifySequencing",
          "analysisParameters":{"method":"sanger"}
        }"#
        .into();
        latest_input.import_report_json = r#"{
          "reference":{"blockingErrors":["bad reference metadata"],"formatWarnings":["field lost"],"lossy":true},
          "reads":[
            {"blockingErrors":[],"formatWarnings":[],"lossy":true},
            {"blockingErrors":[],"formatWarnings":["invalid base removed"],"lossy":true}
          ]
        }"#
        .into();
        let latest = create_verification_record(&mut conn, latest_input).unwrap();
        conn.execute(
            "UPDATE verification_records SET created_at = '2026-01-02T00:00:00Z' WHERE id = ?1",
            [&latest.id],
        )
        .unwrap();

        let statuses = list_latest_verification_statuses(
            &conn,
            &[
                verified.id.clone(),
                unverified.id.clone(),
                verified.id.clone(),
                "missing".into(),
            ],
        )
        .unwrap();
        assert_eq!(statuses.len(), 2);
        assert_eq!(statuses[0].sequence_id, verified.id);
        assert_eq!(statuses[0].record_id.as_deref(), Some(latest.id.as_str()));
        assert_eq!(statuses[0].method.as_deref(), Some("sanger"));
        assert_eq!(statuses[0].verdict.as_deref(), Some("FAIL"));
        assert_eq!(statuses[0].coverage, Some(0.75));
        assert_eq!(statuses[0].variant_count, Some(2));
        assert_eq!(statuses[0].warning_count, Some(4));
        assert_eq!(statuses[0].sequence_version, Some(1));
        assert_eq!(statuses[0].current_sequence_version, 1);
        assert!(!statuses[0].stale);

        assert_eq!(statuses[1].sequence_id, unverified.id);
        assert_eq!(statuses[1].record_id, None);
        assert_eq!(statuses[1].method, None);
        assert_eq!(statuses[1].verdict, None);
        assert_eq!(statuses[1].created_at, None);
        assert_eq!(statuses[1].sequence_version, None);
        assert_eq!(statuses[1].coverage, None);
        assert_eq!(statuses[1].variant_count, None);
        assert_eq!(statuses[1].warning_count, None);
        assert_eq!(statuses[1].current_sequence_version, 1);
        assert!(!statuses[1].stale);
    }

    #[test]
    fn verification_method_projection_accepts_only_recorded_contract_values() {
        assert_eq!(
            verification_method(r#"{"analysisParameters":{"method":"long_read"}}"#)
                .as_deref(),
            Some("long_read")
        );
        assert_eq!(
            verification_method(r#"{"analysisParameters":{"method":"guessed"}}"#),
            None
        );
        assert_eq!(verification_method("not-json"), None);
    }

    #[test]
    fn latest_verification_projection_marks_an_older_sequence_version_stale() {
        let mut conn = open_in_memory().unwrap();
        let seq = create_sequence(&mut conn, input("p", "ATGC")).unwrap();
        create_verification_record(&mut conn, vr_input(&seq.id, seq.version, "PASS")).unwrap();
        let updated = update_sequence(
            &mut conn,
            &seq.id,
            UpdateSequencePatch {
                name: Some("p edited".into()),
                reason: Some("rename".into()),
                ..Default::default()
            },
            seq.version,
        )
        .unwrap();

        let statuses =
            list_latest_verification_statuses(&conn, std::slice::from_ref(&seq.id)).unwrap();
        assert_eq!(statuses.len(), 1);
        assert_eq!(statuses[0].sequence_version, Some(seq.version));
        assert_eq!(statuses[0].current_sequence_version, updated.version);
        assert!(statuses[0].stale);
    }

    #[test]
    fn verification_record_rejects_bad_verdict_stale_version_and_unknown_sequence() {
        let mut conn = open_in_memory().unwrap();
        let seq = create_sequence(&mut conn, input("p", "ATGC")).unwrap();
        assert!(matches!(
            create_verification_record(&mut conn, vr_input(&seq.id, seq.version, "MAYBE"))
                .unwrap_err(),
            DbError::Validation(_)
        ));
        assert!(matches!(
            create_verification_record(&mut conn, vr_input(&seq.id, 99, "PASS")).unwrap_err(),
            DbError::Conflict(_)
        ));
        assert!(matches!(
            create_verification_record(&mut conn, vr_input("missing", 1, "PASS")).unwrap_err(),
            DbError::NotFound(_)
        ));
    }

    #[test]
    fn verification_record_rejects_raw_file_fields_and_reference_mismatch() {
        let mut conn = open_in_memory().unwrap();
        let seq = create_sequence(&mut conn, input("p", "ATGC")).unwrap();
        let mut raw = vr_input(&seq.id, seq.version, "PASS");
        raw.input_files_json = r#"[{"role":"read","name":"x.ab1","raw":"AAAA"}]"#.into();
        assert!(matches!(
            create_verification_record(&mut conn, raw).unwrap_err(),
            DbError::Validation(_)
        ));

        let mut mismatch = vr_input(&seq.id, seq.version, "PASS");
        mismatch.reference_length = 99;
        assert!(matches!(
            create_verification_record(&mut conn, mismatch).unwrap_err(),
            DbError::Conflict(_)
        ));
    }

    #[test]
    fn verification_records_cascade_when_sequence_hard_deleted() {
        let mut conn = open_in_memory().unwrap();
        let seq = create_sequence(&mut conn, input("p", "ATGC")).unwrap();
        create_verification_record(&mut conn, vr_input(&seq.id, seq.version, "FAIL")).unwrap();
        assert_eq!(
            list_latest_verification_statuses(&conn, std::slice::from_ref(&seq.id))
                .unwrap()
                .len(),
            1
        );
        delete_sequence(&conn, &seq.id, false).unwrap();
        delete_sequence(&conn, &seq.id, true).unwrap();
        assert!(list_verification_records(&conn, &seq.id).unwrap().is_empty());
        assert!(
            list_latest_verification_statuses(&conn, std::slice::from_ref(&seq.id))
                .unwrap()
                .is_empty()
        );
        let remaining: i64 = conn
            .query_row(
                "SELECT count(*) FROM verification_records WHERE sequence_id = ?1",
                [&seq.id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(remaining, 0);
    }

    #[test]
    fn update_bumps_version_and_records_history() {
        let mut conn = open_in_memory().unwrap();
        let rec = create_sequence(&mut conn, input("seq", "AAAA")).unwrap();
        let updated = update_sequence(
            &mut conn,
            &rec.id,
            UpdateSequencePatch {
                sequence: Some("TTTT".into()),
                sequence_data_json: Some("{\"sequence\":\"TTTT\"}".into()),
                reason: Some("edit".into()),
                ..Default::default()
            },
            1,
        )
        .unwrap();
        assert_eq!(updated.version, 2);
        assert_eq!(updated.sequence, "TTTT");
        let versions = list_versions(&conn, &rec.id).unwrap();
        assert_eq!(versions.len(), 2); // create v1 + edit v2
        assert_eq!(versions[0].version, 2);
        assert_eq!(versions[1].version, 1);
        assert_eq!(
            get_sequence_version(&conn, &rec.id, 1).unwrap(),
            "{\"name\":\"seq\",\"sequence\":\"AAAA\"}"
        );
        assert!(matches!(
            get_sequence_version(&conn, &rec.id, 99).unwrap_err(),
            DbError::NotFound(_)
        ));
    }

    #[test]
    fn autosave_updates_current_row_without_history_snapshot() {
        let mut conn = open_in_memory().unwrap();
        let rec = create_sequence(&mut conn, input("seq", "AAAA")).unwrap();
        let autosaved = update_sequence(
            &mut conn,
            &rec.id,
            UpdateSequencePatch {
                sequence: Some("AAAT".into()),
                sequence_data_json: Some("{\"sequence\":\"AAAT\"}".into()),
                reason: Some("autosave".into()),
                record_version: Some(false),
                ..Default::default()
            },
            rec.version,
        )
        .unwrap();

        assert_eq!(autosaved.version, 2);
        assert_eq!(autosaved.sequence, "AAAT");
        let versions = list_versions(&conn, &rec.id).unwrap();
        assert_eq!(versions.len(), 1);
        assert_eq!(versions[0].version, 1);
        assert_eq!(versions[0].reason, "create");
    }

    #[test]
    fn invalid_sequence_json_is_rejected_without_changes() {
        let mut conn = open_in_memory().unwrap();
        let mut bad = input("bad", "AAAA");
        bad.sequence_data_json = "not-json".into();
        assert!(matches!(
            create_sequence(&mut conn, bad).unwrap_err(),
            DbError::Validation(_)
        ));

        let rec = create_sequence(&mut conn, input("seq", "AAAA")).unwrap();
        let err = update_sequence(
            &mut conn,
            &rec.id,
            UpdateSequencePatch {
                sequence_data_json: Some("[]".into()),
                ..Default::default()
            },
            1,
        )
        .unwrap_err();
        assert!(matches!(err, DbError::Validation(_)));
        assert_eq!(get_sequence(&conn, &rec.id).unwrap().unwrap().version, 1);
    }

    #[test]
    fn optimistic_conflict_rejected() {
        let mut conn = open_in_memory().unwrap();
        let rec = create_sequence(&mut conn, input("seq", "AAAA")).unwrap();
        let err =
            update_sequence(&mut conn, &rec.id, UpdateSequencePatch::default(), 99).unwrap_err();
        assert!(matches!(err, DbError::Conflict(_)));
        // unchanged after a rejected save
        assert_eq!(get_sequence(&conn, &rec.id).unwrap().unwrap().version, 1);
    }

    #[test]
    fn soft_delete_hides_then_restores() {
        let mut conn = open_in_memory().unwrap();
        let rec = create_sequence(&mut conn, input("seq", "AAAA")).unwrap();
        delete_sequence(&conn, &rec.id, false).unwrap();
        assert!(get_sequence(&conn, &rec.id).unwrap().is_none());
        assert_eq!(
            list_sequences(&conn, ListQuery::default()).unwrap().len(),
            0
        );
        restore_sequence(&conn, &rec.id).unwrap();
        assert!(get_sequence(&conn, &rec.id).unwrap().is_some());
    }

    #[test]
    fn hard_delete_refuses_an_active_sequence() {
        let mut conn = open_in_memory().unwrap();
        let rec = create_sequence(&mut conn, input("active", "AAAA")).unwrap();

        assert!(matches!(
            delete_sequence(&conn, &rec.id, true).unwrap_err(),
            DbError::Validation(_)
        ));
        assert!(get_sequence(&conn, &rec.id).unwrap().is_some());
        assert!(list_deleted_sequences(&conn, 50).unwrap().is_empty());
    }

    #[test]
    fn recycle_bin_lists_then_restores_and_purges() {
        let mut conn = open_in_memory().unwrap();
        let keep = create_sequence(&mut conn, input("keep", "AAAA")).unwrap();
        let trashed = create_sequence(&mut conn, input("trashed", "TTTT")).unwrap();
        delete_sequence(&conn, &trashed.id, false).unwrap();

        // Only the trashed row shows in the bin; the active list excludes it.
        let bin = list_deleted_sequences(&conn, 50).unwrap();
        assert_eq!(bin.len(), 1);
        assert_eq!(bin[0].id, trashed.id);
        assert_eq!(
            list_sequences(&conn, ListQuery::default()).unwrap().len(),
            1
        );

        // Restore brings it back; the bin is empty again.
        restore_sequence(&conn, &trashed.id).unwrap();
        assert_eq!(list_deleted_sequences(&conn, 50).unwrap().len(), 0);
        assert_eq!(
            list_sequences(&conn, ListQuery::default()).unwrap().len(),
            2
        );

        // Purge (hard delete) removes it for good.
        delete_sequence(&conn, &trashed.id, false).unwrap();
        delete_sequence(&conn, &trashed.id, true).unwrap();
        assert_eq!(list_deleted_sequences(&conn, 50).unwrap().len(), 0);
        assert!(get_sequence(&conn, &keep.id).unwrap().is_some());
    }

    #[test]
    fn crash_before_commit_preserves_last_committed_state() {
        let dir =
            std::env::temp_dir().join(format!("ibioflow_crash_test_{}", uuid::Uuid::new_v4()));
        let path = dir.join("library.sqlite");
        let id = {
            let mut conn = open(&path).unwrap();
            let rec = create_sequence(&mut conn, input("committed", "AAAA")).unwrap();
            // Simulate a crash mid-edit: open a transaction, mutate, never commit.
            let tx = conn.transaction().unwrap();
            tx.execute(
                "UPDATE sequences SET name = 'never-saved', version = version + 1 WHERE id = ?1",
                [&rec.id],
            )
            .unwrap();
            drop(tx); // rollback; dropping `conn` next is the "crash"
            rec.id
        };

        // Reopen as if after a crash/restart.
        let conn = open(&path).unwrap();
        let rec = get_sequence(&conn, &id).unwrap().unwrap();
        assert_eq!(rec.name, "committed"); // last committed write survives
        assert_eq!(rec.version, 1); // the uncommitted bump rolled back
        assert_eq!(healthcheck(&conn).unwrap(), "ok");

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn missing_sequence_mutations_return_not_found() {
        let mut conn = open_in_memory().unwrap();
        assert!(matches!(
            delete_sequence(&conn, "missing", false).unwrap_err(),
            DbError::NotFound(_)
        ));
        assert!(matches!(
            restore_sequence(&conn, "missing").unwrap_err(),
            DbError::NotFound(_)
        ));
        assert!(matches!(
            duplicate_sequence(&mut conn, "missing", None).unwrap_err(),
            DbError::NotFound(_)
        ));
        assert!(matches!(
            move_sequence(&conn, "missing", None).unwrap_err(),
            DbError::NotFound(_)
        ));
    }

    #[test]
    fn search_by_name_tag_and_subsequence() {
        let mut conn = open_in_memory().unwrap();
        create_sequence(&mut conn, input("GFP reporter", "ATGCGTACGT")).unwrap();
        create_sequence(&mut conn, input("backbone", "TTTTAAAA")).unwrap();
        assert_eq!(
            search_sequences(&conn, "gfp", 50, None, false)
                .unwrap()
                .len(),
            1
        );
        assert_eq!(
            search_sequences(&conn, "plasmid", 50, None, false)
                .unwrap()
                .len(),
            2
        ); // tag on both
        assert_eq!(
            search_sequences(&conn, "cgtacg", 50, None, false)
                .unwrap()
                .len(),
            1
        ); // subsequence (case-insensitive)
        assert_eq!(
            search_sequences(&conn, "ACGTACGCAT", 50, None, false)
                .unwrap()
                .len(),
            1
        ); // reverse complement
        assert_eq!(
            search_sequences(&conn, "zzzz", 50, None, false)
                .unwrap()
                .len(),
            0
        );
    }

    #[test]
    fn list_and_search_scope_to_folder_or_root() {
        let mut conn = open_in_memory().unwrap();
        let folder = create_folder(&conn, "Vectors", None).unwrap();
        let root_rec = create_sequence(&mut conn, input("root plasmid", "ATGC")).unwrap();
        let folder_rec = create_sequence(&mut conn, input("folder plasmid", "ATGA")).unwrap();
        move_sequence(&conn, &folder_rec.id, Some(folder.id.clone())).unwrap();

        let root_only = list_sequences(
            &conn,
            ListQuery {
                root_only: Some(true),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(root_only.len(), 1);
        assert_eq!(root_only[0].id, root_rec.id);

        let in_folder = search_sequences(&conn, "plasmid", 50, Some(&folder.id), false).unwrap();
        assert_eq!(in_folder.len(), 1);
        assert_eq!(in_folder[0].id, folder_rec.id);

        let root_search = search_sequences(&conn, "plasmid", 50, None, true).unwrap();
        assert_eq!(root_search.len(), 1);
        assert_eq!(root_search[0].id, root_rec.id);

        assert!(matches!(
            search_sequences(&conn, "plasmid", 50, Some(&folder.id), true).unwrap_err(),
            DbError::Validation(_)
        ));
    }

    #[test]
    fn file_backed_library_reopens_with_folder_and_autosave_state() {
        let dir =
            std::env::temp_dir().join(format!("ibioflow_reopen_test_{}", uuid::Uuid::new_v4()));
        let path = dir.join("library.sqlite");
        let (sequence_id, folder_id) = {
            let mut conn = open(&path).unwrap();
            let folder = create_folder(&conn, "Vectors", None).unwrap();
            let rec = create_sequence(&mut conn, input("seq", "AAAA")).unwrap();
            move_sequence(&conn, &rec.id, Some(folder.id.clone())).unwrap();
            let autosaved = update_sequence(
                &mut conn,
                &rec.id,
                UpdateSequencePatch {
                    sequence: Some("AAAT".into()),
                    sequence_data_json: Some("{\"sequence\":\"AAAT\"}".into()),
                    reason: Some("autosave".into()),
                    record_version: Some(false),
                    ..Default::default()
                },
                rec.version,
            )
            .unwrap();
            (autosaved.id, folder.id)
        };

        let conn = open(&path).unwrap();
        let rec = get_sequence(&conn, &sequence_id).unwrap().unwrap();
        assert_eq!(rec.sequence, "AAAT");
        assert_eq!(rec.folder_id.as_deref(), Some(folder_id.as_str()));

        let folders = list_folders(&conn).unwrap();
        assert_eq!(folders.len(), 1);
        assert_eq!(folders[0].id, folder_id);

        let in_folder = search_sequences(&conn, "AAAT", 50, Some(&folder_id), false).unwrap();
        assert_eq!(in_folder.len(), 1);
        assert_eq!(in_folder[0].id, sequence_id);

        let versions = list_versions(&conn, &sequence_id).unwrap();
        assert_eq!(versions.len(), 1);
        assert_eq!(versions[0].reason, "create");

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn verification_record_survives_file_backed_reopen() {
        let dir = std::env::temp_dir().join(format!(
            "clonebench_verification_reopen_{}",
            uuid::Uuid::new_v4()
        ));
        let path = dir.join("library.sqlite");
        let (sequence_id, verification_id) = {
            let mut conn = open(&path).unwrap();
            let sequence = create_sequence(&mut conn, input("verified", "ATGC")).unwrap();
            let verification = create_verification_record(
                &mut conn,
                vr_input(&sequence.id, sequence.version, "PASS_WITH_WARNINGS"),
            )
            .unwrap();
            (sequence.id, verification.id)
        };

        let conn = open(&path).unwrap();
        let records = list_verification_records(&conn, &sequence_id).unwrap();
        assert_eq!(records.len(), 1);
        assert_eq!(records[0].id, verification_id);
        assert_eq!(records[0].verdict, "PASS_WITH_WARNINGS");
        assert!(get_verification_record(&conn, &verification_id)
            .unwrap()
            .is_some());

        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn folders_and_move() {
        let mut conn = open_in_memory().unwrap();
        let folder = create_folder(&conn, "Vectors", None).unwrap();
        let rec = create_sequence(&mut conn, input("seq", "AAAA")).unwrap();
        move_sequence(&conn, &rec.id, Some(folder.id.clone())).unwrap();
        let in_folder = list_sequences(
            &conn,
            ListQuery {
                folder_id: Some(folder.id.clone()),
                ..Default::default()
            },
        )
        .unwrap();
        assert_eq!(in_folder.len(), 1);
        // deleting the folder leaves the sequence at root (ON DELETE SET NULL)
        delete_folder(&conn, &folder.id).unwrap();
        assert_eq!(
            list_sequences(&conn, ListQuery::default()).unwrap().len(),
            1
        );
    }

    #[test]
    fn folder_mutations_validate_targets() {
        let mut conn = open_in_memory().unwrap();
        assert!(matches!(
            create_folder(&conn, "", None).unwrap_err(),
            DbError::Validation(_)
        ));
        assert!(matches!(
            create_folder(&conn, "Nested", Some("missing".into())).unwrap_err(),
            DbError::NotFound(_)
        ));
        assert!(matches!(
            rename_folder(&conn, "missing", "Vectors").unwrap_err(),
            DbError::NotFound(_)
        ));
        assert!(matches!(
            rename_folder(&conn, "missing", "").unwrap_err(),
            DbError::Validation(_)
        ));
        assert!(matches!(
            delete_folder(&conn, "missing").unwrap_err(),
            DbError::NotFound(_)
        ));

        let folder = create_folder(&conn, "Vectors", None).unwrap();
        rename_folder(&conn, &folder.id, "Vectors 2026").unwrap();
        assert!(matches!(
            rename_folder(&conn, &folder.id, "").unwrap_err(),
            DbError::Validation(_)
        ));

        let mut with_missing_folder = input("seq", "AAAA");
        with_missing_folder.folder_id = Some("missing".into());
        assert!(matches!(
            create_sequence(&mut conn, with_missing_folder).unwrap_err(),
            DbError::NotFound(_)
        ));

        let rec = create_sequence(&mut conn, input("seq", "AAAA")).unwrap();
        assert!(matches!(
            move_sequence(&conn, &rec.id, Some("missing".into())).unwrap_err(),
            DbError::NotFound(_)
        ));
        delete_folder(&conn, &folder.id).unwrap();
    }

    #[test]
    fn restore_version_reverts_content() {
        let mut conn = open_in_memory().unwrap();
        let rec = create_sequence(&mut conn, input("seq", "AAAA")).unwrap();
        update_sequence(
            &mut conn,
            &rec.id,
            UpdateSequencePatch {
                sequence: Some("GGGG".into()),
                sequence_data_json: Some("{\"sequence\":\"GGGG\"}".into()),
                ..Default::default()
            },
            1,
        )
        .unwrap();
        let restored = restore_version(&mut conn, &rec.id, 1).unwrap();
        assert_eq!(restored.sequence, "AAAA");
        assert_eq!(restored.version, 3); // restore is itself a new version
    }

    #[test]
    fn integrity_check_passes() {
        let mut conn = open_in_memory().unwrap();
        create_sequence(&mut conn, input("seq", "AAAA")).unwrap();
        assert_eq!(healthcheck(&conn).unwrap(), "ok");
    }

    #[test]
    fn duplicate_does_not_inherit_source_path() {
        let mut conn = open_in_memory().unwrap();
        let mut imported = input("imported", "AAAA");
        imported.source_path = Some("/some/where/plasmid.gb".into());
        let src = create_sequence(&mut conn, imported).unwrap();
        assert_eq!(src.source_path.as_deref(), Some("/some/where/plasmid.gb"));

        let copy = duplicate_sequence(&mut conn, &src.id, None).unwrap();
        assert_eq!(copy.source_path, None, "a copy must not claim file provenance");
        assert_eq!(copy.name, "imported copy");
        assert_eq!(copy.sequence, src.sequence);
    }

    #[test]
    fn version_pruning_keeps_the_create_baseline() {
        let mut conn = open_in_memory().unwrap();
        let rec = create_sequence(&mut conn, input("seq", "AAAA")).unwrap();
        let mut expected = rec.version;
        // 55 milestone saves (v2..v56) — more than KEEP_VERSIONS (50).
        for _ in 0..55 {
            let updated = update_sequence(
                &mut conn,
                &rec.id,
                UpdateSequencePatch {
                    sequence_data_json: Some("{\"sequence\":\"ACGT\"}".into()),
                    ..Default::default()
                },
                expected,
            )
            .unwrap();
            expected = updated.version;
        }
        let versions = list_versions(&conn, &rec.id).unwrap();
        // Kept = the v1 'create' baseline + the 50 most recent milestones.
        assert_eq!(versions.len(), 51);
        assert_eq!(versions[0].version, 56); // newest first
        assert!(
            versions.iter().any(|v| v.version == 1 && v.reason == "create"),
            "the v1 create baseline must survive pruning"
        );
    }

    // Measures the search budget from STORAGE_DESIGN §3 ("subsequence search
    // < 200ms at >=2000 plasmids"). The subsequence path is a full-table
    // instr(upper(sequence), ?) scan on both strands — the perf-sensitive spot.
    // Run `cargo test --release -- --nocapture` to read the real timing; the
    // hard assertion is a generous regression ceiling, not the 200ms budget.
    #[test]
    fn search_is_correct_and_bounded_at_2000_sequences() {
        let mut conn = open_in_memory().unwrap();
        // 21bp motif that never occurs in the ACGT-repeat filler.
        let needle = "GATTACAGATTACAGATTACA";
        let small = "ACGT".repeat(500); // ~2 kb
        let large = "ACGT".repeat(125_000); // ~500 kb (BAC-ish)
        {
            let tx = conn.transaction().unwrap();
            for i in 0..2000 {
                let base = if i < 10 { &large } else { &small };
                let seq = if i == 1500 {
                    format!("{base}{needle}")
                } else {
                    base.clone()
                };
                let sdj = format!("{{\"sequence\":\"{seq}\"}}");
                tx.execute(
                    "INSERT INTO sequences (id, version, name, circular, sequence,
                       sequence_data_json, tags_json, checksum, created_at, updated_at)
                     VALUES (?1, 1, ?2, 1, ?3, ?4, '[\"plasmid\"]', 'x', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')",
                    params![format!("id{i}"), format!("seq{i}"), seq, sdj],
                )
                .unwrap();
            }
            tx.commit().unwrap();
        }

        // Subsequence search (full-scan instr, fwd + reverse-complement).
        let t = std::time::Instant::now();
        let hits = search_sequences(&conn, needle, 50, None, false).unwrap();
        let subseq_ms = t.elapsed();
        eprintln!(
            "[perf] subsequence search over 2000 seqs (~9MB, 10 large): {subseq_ms:?}, hits={}",
            hits.len()
        );
        assert_eq!(hits.len(), 1, "the one motif-bearing row is found");
        assert_eq!(hits[0].id, "id1500");

        // Name search (FTS5-indexed path) should be cheap.
        let t2 = std::time::Instant::now();
        let by_name = search_sequences(&conn, "seq1500", 50, None, false).unwrap();
        eprintln!("[perf] name search: {:?}, hits={}", t2.elapsed(), by_name.len());
        assert!(by_name.iter().any(|s| s.id == "id1500"));

        // Generous regression ceiling (catches a catastrophic blow-up without
        // being flaky on the 200ms budget — read the [perf] lines for that).
        assert!(
            subseq_ms < std::time::Duration::from_secs(5),
            "subsequence search regressed badly: {subseq_ms:?}"
        );
    }
}
