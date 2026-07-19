//! Portable selected-batch packages. The directory format is intentionally
//! simple and inspectable: one manifest plus content-addressed objects. Export
//! never records original workstation paths; import verifies every object and
//! creates fresh local identities in one metadata transaction.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};

use crate::data_backup::{self, ObjectEntry};
use crate::db::{self, DbError, DbResult};
use crate::object_store;

const PACKAGE_FORMAT: &str = "clonebench-selected-batches";
const PACKAGE_VERSION: u8 = 1;
const MAX_BATCHES: usize = 1_000;
const MAX_MANIFEST_BYTES: u64 = 64 * 1024 * 1024;

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct PortableTag {
    name: String,
    color: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct PortableAsset {
    source_id: String,
    kind: String,
    format: String,
    original_name: String,
    byte_size: i64,
    checksum: String,
    object_path: String,
    state: String,
    created_at: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct PortableSample {
    source_id: String,
    name: String,
    state: String,
    created_at: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct PortableSampleAsset {
    sample_source_id: String,
    asset_source_id: String,
    role: String,
    source: String,
    confirmed_at: Option<String>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct PortableBatch {
    source_id: String,
    name: String,
    method: String,
    folder_name: Option<String>,
    state: String,
    note: Option<String>,
    created_at: String,
    updated_at: String,
    tags: Vec<PortableTag>,
    assets: Vec<PortableAsset>,
    samples: Vec<PortableSample>,
    sample_assets: Vec<PortableSampleAsset>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct PortableTaskInput {
    source_kind: String,
    source_id: String,
    source_version: Option<i64>,
    checksum: String,
    role: String,
    snapshot_json: String,
    created_at: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct PortableArtifact {
    source_id: String,
    sample_source_id: Option<String>,
    kind: String,
    summary_json: String,
    evidence_json: String,
    created_at: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct PortableTask {
    source_id: String,
    task_type: String,
    method: String,
    status: String,
    params_json: String,
    rerun_of: Option<String>,
    bound_sequence_source_id: Option<String>,
    created_at: String,
    started_at: Option<String>,
    finished_at: Option<String>,
    error_code: Option<String>,
    inputs: Vec<PortableTaskInput>,
    artifacts: Vec<PortableArtifact>,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct PortableReference {
    source_id: String,
    source_version: i64,
    name: String,
    circular: bool,
    sequence_data_json: String,
    checksum: String,
    format_origin: Option<String>,
    created_at: String,
}

#[derive(Debug, Clone, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct PortableManifest {
    package_format: String,
    package_version: u8,
    app_version: String,
    exported_at: String,
    batches: Vec<PortableBatch>,
    references: Vec<PortableReference>,
    tasks: Vec<PortableTask>,
    objects: Vec<ObjectEntry>,
}

#[derive(Debug)]
pub struct ExportPlan {
    manifest: PortableManifest,
    final_dir: PathBuf,
    staging_dir: PathBuf,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchPackageProgress {
    pub copied_objects: u64,
    pub total_objects: u64,
    pub copied_bytes: u64,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchExportReport {
    pub path: String,
    pub batch_count: u64,
    pub asset_count: u64,
    pub task_count: u64,
    pub object_count: u64,
    pub object_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BatchImportReport {
    pub batch_ids: Vec<String>,
    pub batch_count: u64,
    pub asset_count: u64,
    pub task_count: u64,
    pub copied_objects: u64,
    pub reused_objects: u64,
}

#[derive(Debug)]
pub struct ImportPlan {
    manifest: PortableManifest,
    copied_objects: u64,
    reused_objects: u64,
}

fn required_label(value: &str, field: &str) -> DbResult<()> {
    if value.trim().is_empty() || value.len() > 240 {
        return Err(DbError::Validation(format!(
            "portable package {field} must contain 1-240 characters"
        )));
    }
    Ok(())
}

fn json_object(value: &str, field: &str) -> DbResult<()> {
    let parsed: serde_json::Value = serde_json::from_str(value)?;
    if !parsed.is_object() {
        return Err(DbError::Validation(format!(
            "portable package {field} must be a JSON object"
        )));
    }
    Ok(())
}

fn validate_package_dir(path: &Path) -> DbResult<()> {
    data_backup::validate_target(path)?;
    let metadata = fs::symlink_metadata(path).map_err(|error| DbError::Io(error.to_string()))?;
    if metadata.file_type().is_symlink() {
        return Err(DbError::Validation(
            "portable package directory cannot be a symlink".into(),
        ));
    }
    Ok(())
}

fn read_manifest(package_dir: &Path) -> DbResult<PortableManifest> {
    validate_package_dir(package_dir)?;
    let manifest_path = package_dir.join("manifest.json");
    let metadata = fs::symlink_metadata(&manifest_path)
        .map_err(|error| DbError::Io(format!("read package manifest: {error}")))?;
    if metadata.file_type().is_symlink()
        || !metadata.is_file()
        || metadata.len() > MAX_MANIFEST_BYTES
    {
        return Err(DbError::Validation(
            "portable package manifest is not a supported regular file".into(),
        ));
    }
    let manifest: PortableManifest = serde_json::from_slice(
        &fs::read(manifest_path).map_err(|error| DbError::Io(error.to_string()))?,
    )?;
    validate_manifest(&manifest)?;
    Ok(manifest)
}

fn validate_manifest(manifest: &PortableManifest) -> DbResult<()> {
    if manifest.package_format != PACKAGE_FORMAT || manifest.package_version != PACKAGE_VERSION {
        return Err(DbError::Validation(
            "unsupported CloneBench batch package".into(),
        ));
    }
    if manifest.batches.is_empty() || manifest.batches.len() > MAX_BATCHES {
        return Err(DbError::Validation(
            "portable package batch count is outside the supported range".into(),
        ));
    }
    let mut batch_ids = HashSet::new();
    let mut asset_ids = HashSet::new();
    let mut sample_ids = HashSet::new();
    for batch in &manifest.batches {
        required_label(&batch.name, "batch name")?;
        if !batch_ids.insert(batch.source_id.as_str()) {
            return Err(DbError::Validation("duplicate package batch id".into()));
        }
        if !["sanger", "short_read", "long_read", "unknown"].contains(&batch.method.as_str())
            || !["ready", "needs_review", "incomplete"].contains(&batch.state.as_str())
        {
            return Err(DbError::Validation(
                "unsupported batch method or state in package".into(),
            ));
        }
        if let Some(folder) = batch.folder_name.as_deref() {
            required_label(folder, "folder name")?;
        }
        for tag in &batch.tags {
            required_label(&tag.name, "tag name")?;
        }
        let mut batch_asset_ids = HashSet::new();
        let mut batch_sample_ids = HashSet::new();
        for asset in &batch.assets {
            required_label(&asset.original_name, "asset name")?;
            if !asset_ids.insert(asset.source_id.as_str())
                || asset.byte_size < 0
                || asset.checksum.len() != 64
                || !["raw_read", "consensus", "reference", "attachment"]
                    .contains(&asset.kind.as_str())
            {
                return Err(DbError::Validation("invalid package asset".into()));
            }
            batch_asset_ids.insert(asset.source_id.as_str());
            let canonical = object_store::managed_path(Path::new("/package"), &asset.object_path)?;
            if !canonical.starts_with("/package/objects") {
                return Err(DbError::Validation("invalid package object path".into()));
            }
        }
        for sample in &batch.samples {
            required_label(&sample.name, "sample name")?;
            if !sample_ids.insert(sample.source_id.as_str()) {
                return Err(DbError::Validation("duplicate package sample id".into()));
            }
            batch_sample_ids.insert(sample.source_id.as_str());
        }
        for binding in &batch.sample_assets {
            if !batch_sample_ids.contains(binding.sample_source_id.as_str())
                || !batch_asset_ids.contains(binding.asset_source_id.as_str())
            {
                return Err(DbError::Validation(
                    "package sample binding crosses or misses its batch".into(),
                ));
            }
        }
    }

    let mut object_paths = HashMap::<&str, (&str, u64)>::new();
    for entry in &manifest.objects {
        let canonical = object_store::managed_path(Path::new("/package"), &entry.object_path)?;
        if entry.byte_size > i64::MAX as u64
            || entry.checksum.len() != 64
            || !canonical.starts_with("/package/objects")
            || object_paths
                .insert(
                    entry.object_path.as_str(),
                    (entry.checksum.as_str(), entry.byte_size),
                )
                .is_some()
        {
            return Err(DbError::Validation(
                "duplicate or invalid package object metadata".into(),
            ));
        }
    }
    for batch in &manifest.batches {
        for asset in &batch.assets {
            if object_paths.get(asset.object_path.as_str())
                != Some(&(asset.checksum.as_str(), asset.byte_size as u64))
            {
                return Err(DbError::Validation(
                    "package asset does not match its object manifest entry".into(),
                ));
            }
        }
    }

    let mut reference_keys = HashMap::<(&str, i64), &str>::new();
    for reference in &manifest.references {
        required_label(&reference.name, "reference name")?;
        let sequence_data: serde_json::Value = serde_json::from_str(&reference.sequence_data_json)?;
        if reference.source_version < 1
            || reference.checksum.len() != 64
            || !sequence_data.is_object()
            || sequence_data
                .get("sequence")
                .and_then(|value| value.as_str())
                .is_none()
            || db::checksum(&reference.sequence_data_json) != reference.checksum
            || reference_keys
                .insert(
                    (reference.source_id.as_str(), reference.source_version),
                    reference.checksum.as_str(),
                )
                .is_some()
        {
            return Err(DbError::Validation(
                "invalid or duplicate package reference version".into(),
            ));
        }
    }

    let mut task_ids = HashSet::new();
    let mut artifact_ids = HashSet::new();
    for task in &manifest.tasks {
        if !task_ids.insert(task.source_id.as_str())
            || !["sanger", "short_read", "long_read", "unknown"].contains(&task.method.as_str())
            || !["queued", "running", "done", "failed", "cancelled"].contains(&task.status.as_str())
        {
            return Err(DbError::Validation("invalid package task".into()));
        }
        json_object(&task.params_json, "task params")?;
        if task.inputs.is_empty() {
            return Err(DbError::Validation(
                "package task must preserve at least one input".into(),
            ));
        }
        let mut bound_reference_found = task.bound_sequence_source_id.is_none();
        for input in &task.inputs {
            if !["asset", "sequence"].contains(&input.source_kind.as_str())
                || input.checksum.len() != 64
                || (input.source_kind == "asset" && !asset_ids.contains(input.source_id.as_str()))
            {
                return Err(DbError::Validation("invalid package task input".into()));
            }
            if input.source_kind == "sequence" {
                let version = input.source_version.ok_or_else(|| {
                    DbError::Validation("package sequence input has no version".into())
                })?;
                if reference_keys.get(&(input.source_id.as_str(), version))
                    != Some(&input.checksum.as_str())
                {
                    return Err(DbError::Validation(
                        "package task input has no matching reference version".into(),
                    ));
                }
                if task.bound_sequence_source_id.as_deref() == Some(input.source_id.as_str()) {
                    bound_reference_found = true;
                }
            }
            json_object(&input.snapshot_json, "task input snapshot")?;
        }
        if !bound_reference_found {
            return Err(DbError::Validation(
                "package task bound reference is not preserved as an input".into(),
            ));
        }
        for artifact in &task.artifacts {
            if !artifact_ids.insert(artifact.source_id.as_str())
                || artifact
                    .sample_source_id
                    .as_deref()
                    .is_some_and(|id| !sample_ids.contains(id))
            {
                return Err(DbError::Validation("invalid package artifact".into()));
            }
            json_object(&artifact.summary_json, "artifact summary")?;
            json_object(&artifact.evidence_json, "artifact evidence")?;
        }
    }
    Ok(())
}

pub fn prepare_export(
    conn: &Connection,
    target_root: &Path,
    batch_ids: &[String],
    app_version: &str,
) -> DbResult<ExportPlan> {
    data_backup::validate_target(target_root)?;
    let selected = batch_ids.iter().map(String::as_str).collect::<HashSet<_>>();
    if selected.is_empty() || selected.len() != batch_ids.len() || selected.len() > MAX_BATCHES {
        return Err(DbError::Validation(
            "select between 1 and 1,000 unique active batches".into(),
        ));
    }
    let mut batches = Vec::with_capacity(batch_ids.len());
    let mut object_map = BTreeMap::<String, ObjectEntry>::new();
    let mut selected_asset_ids = HashSet::new();
    let mut candidate_task_ids = HashSet::new();

    for batch_id in batch_ids {
        let batch = conn
            .query_row(
                "SELECT b.id, b.name, b.method, f.name, b.state, b.note,
                        b.created_at, b.updated_at
                 FROM data_batches b LEFT JOIN folders f ON f.id = b.folder_id
                 WHERE b.id = ?1 AND b.deleted_at IS NULL",
                [batch_id],
                |row| {
                    Ok(PortableBatch {
                        source_id: row.get(0)?,
                        name: row.get(1)?,
                        method: row.get(2)?,
                        folder_name: row.get(3)?,
                        state: row.get(4)?,
                        note: row.get(5)?,
                        created_at: row.get(6)?,
                        updated_at: row.get(7)?,
                        tags: Vec::new(),
                        assets: Vec::new(),
                        samples: Vec::new(),
                        sample_assets: Vec::new(),
                    })
                },
            )
            .optional()?
            .ok_or_else(|| DbError::NotFound(format!("active batch {batch_id}")))?;
        let mut portable = batch;

        let mut tag_stmt = conn.prepare(
            "SELECT t.name, t.color FROM entity_tags et JOIN tags t ON t.id = et.tag_id
             WHERE et.entity_type = 'data_batch' AND et.entity_id = ?1
             ORDER BY t.name COLLATE NOCASE",
        )?;
        portable.tags = tag_stmt
            .query_map([batch_id], |row| {
                Ok(PortableTag {
                    name: row.get(0)?,
                    color: row.get(1)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;

        let mut asset_stmt = conn.prepare(
            "SELECT id, kind, format, original_name, byte_size, checksum, object_path,
                    state, created_at
             FROM data_assets WHERE batch_id = ?1 AND deleted_at IS NULL
             ORDER BY created_at, id",
        )?;
        portable.assets = asset_stmt
            .query_map([batch_id], |row| {
                Ok(PortableAsset {
                    source_id: row.get(0)?,
                    kind: row.get(1)?,
                    format: row.get(2)?,
                    original_name: row.get(3)?,
                    byte_size: row.get(4)?,
                    checksum: row.get(5)?,
                    object_path: row.get(6)?,
                    state: row.get(7)?,
                    created_at: row.get(8)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        for asset in &portable.assets {
            selected_asset_ids.insert(asset.source_id.clone());
            let entry = ObjectEntry {
                object_path: asset.object_path.clone(),
                checksum: asset.checksum.clone(),
                byte_size: asset.byte_size.max(0) as u64,
            };
            if let Some(existing) = object_map.get(&entry.object_path) {
                if existing.checksum != entry.checksum || existing.byte_size != entry.byte_size {
                    return Err(DbError::CorruptDatabase(
                        "managed object path has inconsistent metadata".into(),
                    ));
                }
            } else {
                object_map.insert(entry.object_path.clone(), entry);
            }
            let mut task_stmt = conn.prepare(
                "SELECT DISTINCT task_id FROM task_inputs
                 WHERE source_kind = 'asset' AND source_id = ?1",
            )?;
            for task_id in task_stmt.query_map([&asset.source_id], |row| row.get::<_, String>(0))? {
                candidate_task_ids.insert(task_id?);
            }
        }

        let mut sample_stmt = conn.prepare(
            "SELECT id, name, state, created_at FROM samples
             WHERE batch_id = ?1 AND deleted_at IS NULL ORDER BY created_at, id",
        )?;
        portable.samples = sample_stmt
            .query_map([batch_id], |row| {
                Ok(PortableSample {
                    source_id: row.get(0)?,
                    name: row.get(1)?,
                    state: row.get(2)?,
                    created_at: row.get(3)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        let mut binding_stmt = conn.prepare(
            "SELECT sa.sample_id, sa.asset_id, sa.role, sa.source, sa.confirmed_at
             FROM sample_assets sa JOIN samples s ON s.id = sa.sample_id
             WHERE s.batch_id = ?1 AND s.deleted_at IS NULL ORDER BY sa.sample_id, sa.asset_id",
        )?;
        portable.sample_assets = binding_stmt
            .query_map([batch_id], |row| {
                Ok(PortableSampleAsset {
                    sample_source_id: row.get(0)?,
                    asset_source_id: row.get(1)?,
                    role: row.get(2)?,
                    source: row.get(3)?,
                    confirmed_at: row.get(4)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        batches.push(portable);
    }

    let mut tasks = Vec::new();
    for task_id in candidate_task_ids {
        let mut input_stmt = conn.prepare(
            "SELECT source_kind, source_id, source_version, checksum, role, snapshot_json, created_at
             FROM task_inputs WHERE task_id = ?1 ORDER BY created_at, id",
        )?;
        let inputs = input_stmt
            .query_map([&task_id], |row| {
                Ok(PortableTaskInput {
                    source_kind: row.get(0)?,
                    source_id: row.get(1)?,
                    source_version: row.get(2)?,
                    checksum: row.get(3)?,
                    role: row.get(4)?,
                    snapshot_json: row.get(5)?,
                    created_at: row.get(6)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        if inputs.iter().any(|input| {
            input.source_kind == "asset" && !selected_asset_ids.contains(&input.source_id)
        }) {
            continue;
        }
        let Some(mut task) = conn
            .query_row(
                "SELECT id, type, method, status, params_json, rerun_of, bound_sequence_id,
                        created_at, started_at, finished_at, error_code
                 FROM analysis_tasks WHERE id = ?1 AND deleted_at IS NULL",
                [&task_id],
                |row| {
                    Ok(PortableTask {
                        source_id: row.get(0)?,
                        task_type: row.get(1)?,
                        method: row.get(2)?,
                        status: row.get(3)?,
                        params_json: row.get(4)?,
                        rerun_of: row.get(5)?,
                        bound_sequence_source_id: row.get(6)?,
                        created_at: row.get(7)?,
                        started_at: row.get(8)?,
                        finished_at: row.get(9)?,
                        error_code: row.get(10)?,
                        inputs,
                        artifacts: Vec::new(),
                    })
                },
            )
            .optional()?
        else {
            continue;
        };
        let mut artifact_stmt = conn.prepare(
            "SELECT id, sample_id, kind, summary_json, evidence_json, created_at
             FROM analysis_artifacts WHERE task_id = ?1 AND deleted_at IS NULL
             ORDER BY created_at, id",
        )?;
        task.artifacts = artifact_stmt
            .query_map([&task_id], |row| {
                Ok(PortableArtifact {
                    source_id: row.get(0)?,
                    sample_source_id: row.get(1)?,
                    kind: row.get(2)?,
                    summary_json: row.get(3)?,
                    evidence_json: row.get(4)?,
                    created_at: row.get(5)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        tasks.push(task);
    }
    tasks.sort_by(|left, right| left.created_at.cmp(&right.created_at));

    let mut reference_map = BTreeMap::<(String, i64), PortableReference>::new();
    for task in &tasks {
        for input in task
            .inputs
            .iter()
            .filter(|input| input.source_kind == "sequence")
        {
            let version = input.source_version.ok_or_else(|| {
                DbError::Conflict(format!(
                    "task {} has a sequence input without an immutable version",
                    task.source_id
                ))
            })?;
            let key = (input.source_id.clone(), version);
            if let Some(existing) = reference_map.get(&key) {
                if existing.checksum != input.checksum {
                    return Err(DbError::CorruptDatabase(
                        "task reference version has conflicting checksums".into(),
                    ));
                }
                continue;
            }
            let reference = conn
                .query_row(
                    "SELECT s.name, s.circular, v.sequence_data_json, v.checksum,
                            s.format_origin, v.created_at
                     FROM sequence_versions v JOIN sequences s ON s.id = v.sequence_id
                     WHERE v.sequence_id = ?1 AND v.version = ?2",
                    params![input.source_id, version],
                    |row| {
                        Ok(PortableReference {
                            source_id: input.source_id.clone(),
                            source_version: version,
                            name: row.get(0)?,
                            circular: row.get::<_, i64>(1)? != 0,
                            sequence_data_json: row.get(2)?,
                            checksum: row.get(3)?,
                            format_origin: row.get(4)?,
                            created_at: row.get(5)?,
                        })
                    },
                )
                .optional()?
                .ok_or_else(|| {
                    DbError::Conflict(format!(
                        "task {} references sequence {} version {} that is no longer available",
                        task.source_id, input.source_id, version
                    ))
                })?;
            if reference.checksum != input.checksum {
                return Err(DbError::CorruptDatabase(
                    "task reference checksum no longer matches its frozen version".into(),
                ));
            }
            reference_map.insert(key, reference);
        }
    }

    let stamp = db::now().replace([':', '.'], "-");
    let final_dir = target_root.join(format!("CloneBench-batches-{stamp}"));
    let staging_dir = target_root.join(format!(".clonebench-batches-{}.part", db::new_id()));
    if final_dir.exists() || staging_dir.exists() {
        return Err(DbError::Conflict(
            "batch package destination already exists".into(),
        ));
    }
    fs::create_dir(&staging_dir).map_err(|error| DbError::Io(error.to_string()))?;
    let manifest = PortableManifest {
        package_format: PACKAGE_FORMAT.into(),
        package_version: PACKAGE_VERSION,
        app_version: app_version.into(),
        exported_at: db::now(),
        batches,
        references: reference_map.into_values().collect(),
        tasks,
        objects: object_map.into_values().collect(),
    };
    validate_manifest(&manifest)?;
    Ok(ExportPlan {
        manifest,
        final_dir,
        staging_dir,
    })
}

pub fn complete_export(
    plan: ExportPlan,
    app_data: &Path,
    mut progress: impl FnMut(BatchPackageProgress),
) -> DbResult<BatchExportReport> {
    let total_bytes = plan
        .manifest
        .objects
        .iter()
        .map(|entry| entry.byte_size)
        .sum();
    let total_objects = plan.manifest.objects.len() as u64;
    let result = (|| {
        let mut copied_bytes = 0_u64;
        for (index, entry) in plan.manifest.objects.iter().enumerate() {
            let source = object_store::managed_path(app_data, &entry.object_path)?;
            let destination = object_store::managed_path(&plan.staging_dir, &entry.object_path)?;
            data_backup::copy_verified(&source, &destination, entry)?;
            copied_bytes = copied_bytes.saturating_add(entry.byte_size);
            progress(BatchPackageProgress {
                copied_objects: index as u64 + 1,
                total_objects,
                copied_bytes,
                total_bytes,
            });
        }
        data_backup::write_json_atomic(&plan.staging_dir.join("manifest.json"), &plan.manifest)?;
        fs::rename(&plan.staging_dir, &plan.final_dir)
            .map_err(|error| DbError::Io(format!("commit batch package: {error}")))?;
        Ok(BatchExportReport {
            path: plan.final_dir.to_string_lossy().into_owned(),
            batch_count: plan.manifest.batches.len() as u64,
            asset_count: plan
                .manifest
                .batches
                .iter()
                .map(|batch| batch.assets.len() as u64)
                .sum(),
            task_count: plan.manifest.tasks.len() as u64,
            object_count: total_objects,
            object_bytes: total_bytes,
        })
    })();
    if result.is_err() {
        let _ = fs::remove_dir_all(&plan.staging_dir);
    }
    result
}

pub fn prepare_import(
    package_dir: &Path,
    app_data: &Path,
    mut progress: impl FnMut(BatchPackageProgress),
) -> DbResult<ImportPlan> {
    let manifest = read_manifest(package_dir)?;
    let total_bytes = manifest.objects.iter().map(|entry| entry.byte_size).sum();
    let total_objects = manifest.objects.len() as u64;
    let mut copied_objects = 0_u64;
    let mut reused_objects = 0_u64;
    let mut copied_bytes = 0_u64;
    for (index, entry) in manifest.objects.iter().enumerate() {
        let source = object_store::managed_path(package_dir, &entry.object_path)?;
        let source_metadata = fs::symlink_metadata(&source)
            .map_err(|error| DbError::Io(format!("read package object: {error}")))?;
        if source_metadata.file_type().is_symlink() || !source_metadata.is_file() {
            return Err(DbError::Validation(
                "package object must be a regular file, not a symlink".into(),
            ));
        }
        object_store::verify_object(
            package_dir,
            &entry.object_path,
            &entry.checksum,
            entry.byte_size as i64,
        )?;
        let destination = object_store::managed_path(app_data, &entry.object_path)?;
        if destination.exists() {
            object_store::verify_object(
                app_data,
                &entry.object_path,
                &entry.checksum,
                entry.byte_size as i64,
            )?;
            reused_objects += 1;
        } else {
            data_backup::copy_verified(&source, &destination, entry)?;
            copied_objects += 1;
        }
        copied_bytes = copied_bytes.saturating_add(entry.byte_size);
        progress(BatchPackageProgress {
            copied_objects: index as u64 + 1,
            total_objects,
            copied_bytes,
            total_bytes,
        });
    }
    Ok(ImportPlan {
        manifest,
        copied_objects,
        reused_objects,
    })
}

pub fn commit_import(conn: &mut Connection, plan: ImportPlan) -> DbResult<BatchImportReport> {
    let tx = conn.transaction()?;
    let mut folder_ids = HashMap::<String, String>::new();
    let mut tag_ids = HashMap::<String, String>::new();
    let mut asset_ids = HashMap::<String, String>::new();
    let mut sample_ids = HashMap::<String, String>::new();
    let mut reference_ids = HashMap::<(String, i64), String>::new();
    let mut imported_batch_ids = Vec::new();

    for reference in &plan.manifest.references {
        let sequence_data: serde_json::Value = serde_json::from_str(&reference.sequence_data_json)?;
        let sequence = sequence_data
            .get("sequence")
            .and_then(|value| value.as_str())
            .ok_or_else(|| DbError::Validation("package reference has no bare sequence".into()))?;
        let new_sequence_id = db::new_id();
        tx.execute(
            "INSERT INTO sequences
               (id, version, name, circular, sequence, sequence_data_json, format_origin,
                source_path, folder_id, tags_json, checksum, created_at, updated_at)
             VALUES (?1, 1, ?2, ?3, ?4, ?5, ?6, NULL, NULL, '[]', ?7, ?8, ?8)",
            params![
                new_sequence_id,
                reference.name,
                reference.circular as i64,
                sequence,
                reference.sequence_data_json,
                reference.format_origin,
                reference.checksum,
                reference.created_at
            ],
        )?;
        tx.execute(
            "INSERT INTO sequence_versions
               (id, sequence_id, version, sequence_data_json, editor_state_json,
                reason, checksum, created_at)
             VALUES (?1, ?2, 1, ?3, NULL, 'package_import', ?4, ?5)",
            params![
                db::new_id(),
                new_sequence_id,
                reference.sequence_data_json,
                reference.checksum,
                reference.created_at
            ],
        )?;
        db::insert_event(&tx, "sequence", &new_sequence_id, "package_import", "{}")?;
        reference_ids.insert(
            (reference.source_id.clone(), reference.source_version),
            new_sequence_id,
        );
    }

    for batch in &plan.manifest.batches {
        let folder_id = if let Some(name) = batch.folder_name.as_deref() {
            if let Some(id) = folder_ids.get(name) {
                Some(id.clone())
            } else {
                let existing = tx
                    .query_row(
                        "SELECT id FROM folders WHERE name = ?1 COLLATE NOCASE
                         AND parent_id IS NULL AND deleted_at IS NULL LIMIT 1",
                        [name],
                        |row| row.get::<_, String>(0),
                    )
                    .optional()?;
                let id = existing.unwrap_or_else(db::new_id);
                tx.execute(
                    "INSERT OR IGNORE INTO folders
                       (id, name, parent_id, sort_order, created_at, updated_at)
                     VALUES (?1, ?2, NULL, 0, ?3, ?3)",
                    params![id, name, db::now()],
                )?;
                folder_ids.insert(name.into(), id.clone());
                Some(id)
            }
        } else {
            None
        };
        let new_batch_id = db::new_id();
        tx.execute(
            "INSERT INTO data_batches
               (id, name, method, folder_id, state, note, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                new_batch_id,
                batch.name,
                batch.method,
                folder_id,
                batch.state,
                batch.note,
                batch.created_at,
                batch.updated_at
            ],
        )?;
        db::insert_event(&tx, "data_batch", &new_batch_id, "package_import", "{}")?;
        imported_batch_ids.push(new_batch_id.clone());

        for tag in &batch.tags {
            let key = tag.name.to_lowercase();
            let tag_id = if let Some(id) = tag_ids.get(&key) {
                id.clone()
            } else {
                let existing = tx
                    .query_row(
                        "SELECT id FROM tags WHERE name = ?1 COLLATE NOCASE",
                        [&tag.name],
                        |row| row.get::<_, String>(0),
                    )
                    .optional()?;
                let id = existing.unwrap_or_else(db::new_id);
                tx.execute(
                    "INSERT OR IGNORE INTO tags(id, name, color, created_at, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?4)",
                    params![id, tag.name, tag.color, db::now()],
                )?;
                tag_ids.insert(key, id.clone());
                id
            };
            tx.execute(
                "INSERT OR IGNORE INTO entity_tags(entity_type, entity_id, tag_id, created_at)
                 VALUES ('data_batch', ?1, ?2, ?3)",
                params![new_batch_id, tag_id, db::now()],
            )?;
        }

        for asset in &batch.assets {
            let new_asset_id = db::new_id();
            tx.execute(
                "INSERT INTO data_assets
                   (id, batch_id, kind, format, original_name, byte_size, checksum,
                    storage_mode, object_path, source_path, state, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 'managed', ?8, NULL, ?9, ?10)",
                params![
                    new_asset_id,
                    new_batch_id,
                    asset.kind,
                    asset.format,
                    asset.original_name,
                    asset.byte_size,
                    asset.checksum,
                    asset.object_path,
                    asset.state,
                    asset.created_at
                ],
            )?;
            asset_ids.insert(asset.source_id.clone(), new_asset_id);
        }
        for sample in &batch.samples {
            let new_sample_id = db::new_id();
            tx.execute(
                "INSERT INTO samples(id, batch_id, name, state, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![
                    new_sample_id,
                    new_batch_id,
                    sample.name,
                    sample.state,
                    sample.created_at
                ],
            )?;
            sample_ids.insert(sample.source_id.clone(), new_sample_id);
        }
    }

    for batch in &plan.manifest.batches {
        for binding in &batch.sample_assets {
            tx.execute(
                "INSERT INTO sample_assets(sample_id, asset_id, role, source, confirmed_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![
                    sample_ids.get(&binding.sample_source_id).ok_or_else(
                        || DbError::Validation("package sample mapping is missing".into())
                    )?,
                    asset_ids
                        .get(&binding.asset_source_id)
                        .ok_or_else(|| DbError::Validation(
                            "package asset mapping is missing".into()
                        ))?,
                    binding.role,
                    binding.source,
                    binding.confirmed_at
                ],
            )?;
        }
    }

    let task_ids = plan
        .manifest
        .tasks
        .iter()
        .map(|task| (task.source_id.clone(), db::new_id()))
        .collect::<HashMap<_, _>>();
    for task in &plan.manifest.tasks {
        let new_task_id = task_ids
            .get(&task.source_id)
            .ok_or_else(|| DbError::Validation("package task mapping is missing".into()))?;
        let bound_sequence_id = task
            .bound_sequence_source_id
            .as_deref()
            .and_then(|source_id| {
                task.inputs
                    .iter()
                    .find(|input| input.source_kind == "sequence" && input.source_id == source_id)
                    .and_then(|input| input.source_version)
                    .and_then(|version| reference_ids.get(&(source_id.to_string(), version)))
            });
        tx.execute(
            "INSERT INTO analysis_tasks
               (id, type, method, status, params_json, rerun_of, bound_sequence_id,
                created_at, started_at, finished_at, error_code)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)",
            params![
                new_task_id,
                task.task_type,
                task.method,
                task.status,
                task.params_json,
                task.rerun_of.as_ref().and_then(|id| task_ids.get(id)),
                bound_sequence_id,
                task.created_at,
                task.started_at,
                task.finished_at,
                task.error_code
            ],
        )?;
        for input in &task.inputs {
            let (source_id, source_version) = if input.source_kind == "asset" {
                (
                    asset_ids.get(&input.source_id).cloned().ok_or_else(|| {
                        DbError::Validation("package task asset mapping is missing".into())
                    })?,
                    None,
                )
            } else {
                let version = input.source_version.ok_or_else(|| {
                    DbError::Validation("package task reference version is missing".into())
                })?;
                (
                    reference_ids
                        .get(&(input.source_id.clone(), version))
                        .cloned()
                        .ok_or_else(|| {
                            DbError::Validation("package task reference mapping is missing".into())
                        })?,
                    Some(1_i64),
                )
            };
            tx.execute(
                "INSERT INTO task_inputs
                   (id, task_id, source_kind, source_id, source_version, checksum,
                    role, snapshot_json, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
                params![
                    db::new_id(),
                    new_task_id,
                    input.source_kind,
                    source_id,
                    source_version,
                    input.checksum,
                    input.role,
                    input.snapshot_json,
                    input.created_at
                ],
            )?;
        }
        for artifact in &task.artifacts {
            tx.execute(
                "INSERT INTO analysis_artifacts
                   (id, task_id, sample_id, kind, summary_json, evidence_json, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![
                    db::new_id(),
                    new_task_id,
                    artifact
                        .sample_source_id
                        .as_ref()
                        .and_then(|id| sample_ids.get(id)),
                    artifact.kind,
                    artifact.summary_json,
                    artifact.evidence_json,
                    artifact.created_at
                ],
            )?;
        }
        db::insert_event(&tx, "analysis_task", new_task_id, "package_import", "{}")?;
    }
    tx.commit()?;
    Ok(BatchImportReport {
        batch_ids: imported_batch_ids,
        batch_count: plan.manifest.batches.len() as u64,
        asset_count: plan
            .manifest
            .batches
            .iter()
            .map(|batch| batch.assets.len() as u64)
            .sum(),
        task_count: plan.manifest.tasks.len() as u64,
        copied_objects: plan.copied_objects,
        reused_objects: plan.reused_objects,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::assets;
    use crate::db::models::{
        CreateAnalysisArtifactInput, CreateAnalysisTaskInput, CreateDataBatchInput,
        CreateSequenceInput, RegisterDataAssetInput, TaskInputDraft,
    };
    use crate::db::{library, tasks};

    fn temp_dir(label: &str) -> PathBuf {
        std::env::temp_dir().join(format!("clonebench_package_{label}_{}", db::new_id()))
    }

    #[test]
    fn selected_batch_package_roundtrips_objects_tags_samples_and_task_evidence() {
        let source_data = temp_dir("source");
        let target_root = temp_dir("target");
        let imported_data = temp_dir("imported");
        let corrupt_data = temp_dir("corrupt");
        fs::create_dir_all(&source_data).unwrap();
        fs::create_dir_all(&target_root).unwrap();
        fs::create_dir_all(&imported_data).unwrap();
        fs::create_dir_all(&corrupt_data).unwrap();
        let source_file = source_data.join("read.ab1");
        fs::write(&source_file, b"portable managed read").unwrap();
        let object = object_store::store_file(&source_data, &source_file).unwrap();
        let mut source_conn = db::open_in_memory().unwrap();
        let batch = assets::create_batch(
            &mut source_conn,
            CreateDataBatchInput {
                name: "Portable run".into(),
                method: "sanger".into(),
                folder_id: None,
                note: Some("local package".into()),
            },
        )
        .unwrap();
        let asset = assets::register_asset(
            &mut source_conn,
            RegisterDataAssetInput {
                batch_id: batch.id.clone(),
                kind: "raw_read".into(),
                format: "ab1".into(),
                original_name: "read.ab1".into(),
                byte_size: object.byte_size,
                checksum: object.checksum,
                object_path: object.relative_path,
                source_path: Some("/private/source/read.ab1".into()),
            },
        )
        .unwrap();
        let sample = assets::create_sample(&source_conn, &batch.id, "A01").unwrap();
        assets::assign_asset(&source_conn, &sample.id, &asset.id, "read", "user", true).unwrap();
        let tag = assets::create_tag(&source_conn, "priority", Some("#3355AA")).unwrap();
        assets::set_batch_tags(&mut source_conn, std::slice::from_ref(&batch.id), &[tag.id])
            .unwrap();
        let reference_json =
            r#"{"name":"Portable reference","circular":false,"sequence":"ACGTACGT"}"#;
        let reference = library::create_sequence(
            &mut source_conn,
            CreateSequenceInput {
                name: "Portable reference".into(),
                circular: false,
                sequence: "ACGTACGT".into(),
                sequence_data_json: reference_json.into(),
                format_origin: Some("fasta".into()),
                source_path: Some("/private/source/reference.fasta".into()),
                folder_id: None,
                tags: Vec::new(),
            },
        )
        .unwrap();
        let task = tasks::create_task(
            &mut source_conn,
            CreateAnalysisTaskInput {
                task_type: "sequencing_verify".into(),
                method: "sanger".into(),
                params_json: "{}".into(),
                rerun_of: None,
                bound_sequence_id: Some(reference.id.clone()),
                inputs: vec![
                    TaskInputDraft {
                        source_kind: "sequence".into(),
                        source_id: reference.id.clone(),
                        source_version: Some(reference.version),
                        checksum: reference.checksum.clone(),
                        role: "reference".into(),
                        snapshot_json: "{\"name\":\"Portable reference\",\"circular\":false}"
                            .into(),
                    },
                    TaskInputDraft {
                        source_kind: "asset".into(),
                        source_id: asset.id,
                        source_version: None,
                        checksum: asset.checksum,
                        role: "read".into(),
                        snapshot_json: "{\"name\":\"read.ab1\"}".into(),
                    },
                ],
            },
        )
        .unwrap();
        tasks::update_task_status(&source_conn, &task.id, "running", None).unwrap();
        tasks::create_artifact(
            &source_conn,
            CreateAnalysisArtifactInput {
                task_id: task.id.clone(),
                sample_id: Some(sample.id),
                kind: "sequencing_verification".into(),
                summary_json: "{\"verdict\":\"PASS\"}".into(),
                evidence_json: "{\"coverage\":1.0}".into(),
            },
        )
        .unwrap();
        tasks::update_task_status(&source_conn, &task.id, "done", None).unwrap();

        let plan = prepare_export(
            &source_conn,
            &target_root,
            std::slice::from_ref(&batch.id),
            "test",
        )
        .unwrap();
        let export = complete_export(plan, &source_data, |_| {}).unwrap();
        let package_dir = PathBuf::from(&export.path);
        let manifest_text = fs::read_to_string(package_dir.join("manifest.json")).unwrap();
        assert!(!manifest_text.contains("/private/source"));
        assert_eq!(export.batch_count, 1);
        assert_eq!(export.task_count, 1);

        let import_plan = prepare_import(&package_dir, &imported_data, |_| {}).unwrap();
        let mut imported_conn = db::open_in_memory().unwrap();
        let report = commit_import(&mut imported_conn, import_plan).unwrap();
        assert_eq!(report.batch_count, 1);
        assert_eq!(report.asset_count, 1);
        assert_eq!(report.task_count, 1);
        assert_eq!(report.copied_objects, 1);
        let batches = assets::list_batches(&imported_conn, Default::default()).unwrap();
        assert_eq!(batches[0].name, "Portable run");
        assert_eq!(batches[0].tags, vec!["priority"]);
        let imported_assets = assets::list_assets(&imported_conn, &batches[0].id).unwrap();
        assert_eq!(imported_assets.len(), 1);
        let sample_count: i64 = imported_conn
            .query_row(
                "SELECT COUNT(*) FROM samples WHERE batch_id = ?1",
                [&batches[0].id],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(sample_count, 1);
        let tasks = tasks::list_tasks(&imported_conn, 10, 0).unwrap();
        assert_eq!(tasks.len(), 1);
        assert_eq!(tasks[0].latest_verdict.as_deref(), Some("PASS"));
        let imported_reference_id = tasks[0].bound_sequence_id.as_deref().unwrap();
        assert_ne!(imported_reference_id, reference.id);
        let imported_reference = library::get_sequence(&imported_conn, imported_reference_id)
            .unwrap()
            .unwrap();
        assert_eq!(imported_reference.version, 1);
        assert_eq!(imported_reference.sequence, "ACGTACGT");
        assert_eq!(imported_reference.checksum, reference.checksum);
        assert!(imported_reference.source_path.is_none());
        let detail = tasks::get_task_detail(&imported_conn, &tasks[0].id)
            .unwrap()
            .unwrap();
        let imported_sequence_input = detail
            .inputs
            .iter()
            .find(|input| input.source_kind == "sequence")
            .unwrap();
        assert_eq!(imported_sequence_input.source_id, imported_reference_id);
        assert_eq!(imported_sequence_input.source_version, Some(1));
        let (object_path, _, _) = assets::asset_object_ref(&imported_conn, &imported_assets[0].id)
            .unwrap()
            .unwrap();
        object_store::verify_object(
            &imported_data,
            &object_path,
            &imported_assets[0].checksum,
            imported_assets[0].byte_size,
        )
        .unwrap();

        let second_plan = prepare_import(&package_dir, &imported_data, |_| {}).unwrap();
        let second_report = commit_import(&mut imported_conn, second_plan).unwrap();
        assert_eq!(second_report.copied_objects, 0);
        assert_eq!(second_report.reused_objects, 1);
        assert_eq!(
            assets::list_batches(&imported_conn, Default::default())
                .unwrap()
                .len(),
            2
        );
        assert_eq!(tasks::list_tasks(&imported_conn, 10, 0).unwrap().len(), 2);

        fs::write(
            object_store::managed_path(&package_dir, &object_path).unwrap(),
            b"tampered managed read",
        )
        .unwrap();
        assert!(matches!(
            prepare_import(&package_dir, &corrupt_data, |_| {}).unwrap_err(),
            DbError::CorruptDatabase(_)
        ));
        let _ = fs::remove_dir_all(source_data);
        let _ = fs::remove_dir_all(target_root);
        let _ = fs::remove_dir_all(imported_data);
        let _ = fs::remove_dir_all(corrupt_data);
    }
}
