//! Data structures for the local sequence library. Serialized to the frontend
//! in camelCase (see `serde(rename_all)`).
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SequenceSummary {
    pub id: String,
    pub name: String,
    pub circular: bool,
    pub length: i64,
    pub folder_id: Option<String>,
    pub tags: Vec<String>,
    pub format_origin: Option<String>,
    pub updated_at: String,
    pub last_opened_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SequenceRecord {
    pub id: String,
    pub version: i64,
    pub name: String,
    pub circular: bool,
    pub sequence: String,
    /// Raw OVE `sequenceData` JSON, stored verbatim; the frontend parses it.
    pub sequence_data_json: String,
    pub format_origin: Option<String>,
    pub source_path: Option<String>,
    pub folder_id: Option<String>,
    pub tags: Vec<String>,
    pub checksum: String,
    pub created_at: String,
    pub updated_at: String,
    pub last_opened_at: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateSequenceInput {
    pub name: String,
    #[serde(default)]
    pub circular: bool,
    #[serde(default)]
    pub sequence: String,
    pub sequence_data_json: String,
    #[serde(default)]
    pub format_origin: Option<String>,
    #[serde(default)]
    pub source_path: Option<String>,
    #[serde(default)]
    pub folder_id: Option<String>,
    #[serde(default)]
    pub tags: Vec<String>,
}

/// Fields the editor save updates. `None` means "leave unchanged".
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateSequencePatch {
    pub name: Option<String>,
    pub circular: Option<bool>,
    pub sequence: Option<String>,
    pub sequence_data_json: Option<String>,
    pub tags: Option<Vec<String>>,
    /// Why this milestone version was created (e.g. "save", "import", "rename").
    pub reason: Option<String>,
    /// False for autosave/current-row updates that must not create history rows.
    pub record_version: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FolderRecord {
    pub id: String,
    pub name: String,
    pub parent_id: Option<String>,
    pub sort_order: i64,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VersionSummary {
    pub id: String,
    pub version: i64,
    pub reason: String,
    pub created_at: String,
}

/// Filters for `list_sequences`. All optional.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListQuery {
    pub folder_id: Option<String>,
    pub root_only: Option<bool>,
    pub tag: Option<String>,
    pub limit: Option<i64>,
    pub offset: Option<i64>,
    /// "recent" (updated_at desc, default) or "name".
    pub sort: Option<String>,
}

/// A saved sequencing-verification record (v0.2 / T9 persistence). Summaries
/// only — raw read/reference bytes are intentionally not stored.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VerificationRecord {
    pub id: String,
    pub sequence_id: String,
    pub sequence_version: i64,
    pub source_surface: String,
    pub reference_name: String,
    pub reference_checksum: String,
    pub reference_length: i64,
    pub reference_circular: bool,
    pub verdict: String,
    pub coverage: f64,
    pub total_reads: i64,
    pub aligned_reads: i64,
    pub variant_count: i64,
    pub evidence_json: String,
    pub import_report_json: String,
    pub input_files_json: String,
    pub user_note: Option<String>,
    pub created_at: String,
}

/// Lightweight row for listing a sequence's verification history.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VerificationRecordSummary {
    pub id: String,
    pub sequence_version: i64,
    pub source_surface: String,
    pub reference_name: String,
    pub verdict: String,
    pub coverage: f64,
    pub total_reads: i64,
    pub aligned_reads: i64,
    pub variant_count: i64,
    pub created_at: String,
}

/// Library-facing projection of the newest saved verification for a sequence.
/// All record fields are optional so callers can distinguish an unverified
/// sequence from a missing sequence without fetching verification history.
/// Raw sequence, alignment, and evidence JSON are intentionally excluded.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LatestVerificationStatus {
    pub sequence_id: String,
    pub record_id: Option<String>,
    pub method: Option<String>,
    pub verdict: Option<String>,
    pub created_at: Option<String>,
    pub sequence_version: Option<i64>,
    pub current_sequence_version: i64,
    pub coverage: Option<f64>,
    pub variant_count: Option<i64>,
    pub warning_count: Option<i64>,
    pub stale: bool,
}

/// Payload for `create_verification_record`. The frontend builds the evidence /
/// import-report / input-file JSON from the deterministic verification result.
#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateVerificationRecordInput {
    pub sequence_id: String,
    pub expected_sequence_version: i64,
    pub source_surface: String,
    pub reference_name: String,
    pub reference_checksum: String,
    pub reference_length: i64,
    pub reference_circular: bool,
    pub verdict: String,
    pub coverage: f64,
    pub total_reads: i64,
    pub aligned_reads: i64,
    pub variant_count: i64,
    pub evidence_json: String,
    pub import_report_json: String,
    pub input_files_json: String,
    #[serde(default)]
    pub user_note: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DataBatchSummary {
    pub id: String,
    pub name: String,
    pub method: String,
    pub folder_id: Option<String>,
    pub folder_name: Option<String>,
    pub state: String,
    pub note: Option<String>,
    pub asset_count: i64,
    pub sample_count: i64,
    pub total_bytes: i64,
    pub tags: Vec<String>,
    pub has_reference: bool,
    pub latest_task_id: Option<String>,
    pub latest_task_status: Option<String>,
    pub latest_verdict: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateDataBatchInput {
    pub name: String,
    pub method: String,
    #[serde(default)]
    pub folder_id: Option<String>,
    #[serde(default)]
    pub note: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateDataBatchPatch {
    pub name: Option<String>,
    pub method: Option<String>,
    pub folder_id: Option<Option<String>>,
    pub note: Option<Option<String>>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListDataBatchesQuery {
    pub query: Option<String>,
    pub method: Option<String>,
    pub state: Option<String>,
    pub folder_id: Option<String>,
    pub root_only: Option<bool>,
    pub asset_kind: Option<String>,
    pub smart_view: Option<String>,
    pub tag: Option<String>,
    pub deleted: Option<bool>,
    pub limit: Option<i64>,
    pub offset: Option<i64>,
    pub sort: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DataAssetRecord {
    pub id: String,
    pub batch_id: String,
    pub kind: String,
    pub format: String,
    pub original_name: String,
    pub byte_size: i64,
    pub checksum: String,
    pub storage_mode: String,
    pub state: String,
    pub created_at: String,
    pub deleted_at: Option<String>,
}

#[derive(Debug, Clone)]
pub struct RegisterDataAssetInput {
    pub batch_id: String,
    pub kind: String,
    pub format: String,
    pub original_name: String,
    pub byte_size: i64,
    pub checksum: String,
    pub object_path: String,
    pub source_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SampleAssetBindingRecord {
    pub asset_id: String,
    pub role: String,
    pub source: String,
    pub confirmed_at: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SampleRecord {
    pub id: String,
    pub batch_id: String,
    pub name: String,
    pub state: String,
    pub created_at: String,
    pub bindings: Vec<SampleAssetBindingRecord>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TagRecord {
    pub id: String,
    pub name: String,
    pub color: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskInputDraft {
    pub source_kind: String,
    pub source_id: String,
    pub source_version: Option<i64>,
    pub checksum: String,
    pub role: String,
    pub snapshot_json: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateAnalysisTaskInput {
    pub task_type: String,
    pub method: String,
    pub params_json: String,
    #[serde(default)]
    pub rerun_of: Option<String>,
    #[serde(default)]
    pub bound_sequence_id: Option<String>,
    pub inputs: Vec<TaskInputDraft>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisTaskRecord {
    pub id: String,
    pub task_type: String,
    pub method: String,
    pub status: String,
    pub params_json: String,
    pub rerun_of: Option<String>,
    pub bound_sequence_id: Option<String>,
    pub input_count: i64,
    pub artifact_count: i64,
    pub source_batch_id: Option<String>,
    pub source_batch_name: Option<String>,
    pub latest_verdict: Option<String>,
    pub created_at: String,
    pub started_at: Option<String>,
    pub finished_at: Option<String>,
    pub error_code: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TaskInputRecord {
    pub id: String,
    pub task_id: String,
    pub source_kind: String,
    pub source_id: String,
    pub source_version: Option<i64>,
    pub checksum: String,
    pub role: String,
    pub snapshot_json: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisTaskDetail {
    pub task: AnalysisTaskRecord,
    pub inputs: Vec<TaskInputRecord>,
    pub artifacts: Vec<AnalysisArtifactRecord>,
    pub source_batch_id: Option<String>,
    pub source_batch_name: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateAnalysisArtifactInput {
    pub task_id: String,
    #[serde(default)]
    pub sample_id: Option<String>,
    pub kind: String,
    pub summary_json: String,
    pub evidence_json: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalysisArtifactRecord {
    pub id: String,
    pub task_id: String,
    pub sample_id: Option<String>,
    pub kind: String,
    pub summary_json: String,
    pub evidence_json: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportDataFileInput {
    pub source_path: String,
    #[serde(default)]
    pub kind: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportDataFilesInput {
    pub session_id: String,
    pub batch_id: String,
    pub files: Vec<ImportDataFileInput>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportDataFileOutcome {
    pub original_name: String,
    pub asset: Option<DataAssetRecord>,
    pub reused_object: bool,
    pub error_kind: Option<String>,
    pub error_message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportDataFilesReport {
    pub batch_id: String,
    pub imported: i64,
    pub failed: i64,
    pub reused_objects: i64,
    pub cancelled: bool,
    pub outcomes: Vec<ImportDataFileOutcome>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ManagedAssetContent {
    pub asset: DataAssetRecord,
    pub bytes: Vec<u8>,
}
