-- CloneBench local library and data-drive schema (v4). Idempotent: safe to run on every open.

CREATE TABLE IF NOT EXISTS app_meta (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS folders (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  parent_id  TEXT REFERENCES folders(id) ON DELETE SET NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);

CREATE TABLE IF NOT EXISTS sequences (
  id                 TEXT PRIMARY KEY,
  version            INTEGER NOT NULL DEFAULT 1,
  name               TEXT NOT NULL,
  circular           INTEGER NOT NULL DEFAULT 1,
  sequence           TEXT NOT NULL,            -- bare bps, for substring search
  sequence_data_json TEXT NOT NULL,            -- full OVE sequenceData (lossless)
  format_origin      TEXT,
  source_path        TEXT,
  folder_id          TEXT REFERENCES folders(id) ON DELETE SET NULL,
  tags_json          TEXT NOT NULL DEFAULT '[]',
  checksum           TEXT NOT NULL,
  created_at         TEXT NOT NULL,
  updated_at         TEXT NOT NULL,
  last_opened_at     TEXT,
  deleted_at         TEXT
);
CREATE INDEX IF NOT EXISTS idx_sequences_folder  ON sequences(folder_id);
CREATE INDEX IF NOT EXISTS idx_sequences_updated ON sequences(updated_at);
CREATE INDEX IF NOT EXISTS idx_sequences_deleted ON sequences(deleted_at);

-- Name/tag search uses FTS5. The indexed tag text is still stored as JSON in
-- v0.1; SQLite tokenizes the tag strings well enough until tags are normalized.
CREATE VIRTUAL TABLE IF NOT EXISTS sequences_fts USING fts5(
  name,
  tags_json,
  content='sequences',
  content_rowid='rowid',
  tokenize='unicode61 remove_diacritics 2'
);

CREATE TRIGGER IF NOT EXISTS sequences_fts_ai AFTER INSERT ON sequences BEGIN
  INSERT INTO sequences_fts(rowid, name, tags_json)
  VALUES (new.rowid, new.name, new.tags_json);
END;

CREATE TRIGGER IF NOT EXISTS sequences_fts_ad AFTER DELETE ON sequences BEGIN
  INSERT INTO sequences_fts(sequences_fts, rowid, name, tags_json)
  VALUES ('delete', old.rowid, old.name, old.tags_json);
END;

CREATE TRIGGER IF NOT EXISTS sequences_fts_au
AFTER UPDATE OF name, tags_json, deleted_at ON sequences BEGIN
  INSERT INTO sequences_fts(sequences_fts, rowid, name, tags_json)
  VALUES ('delete', old.rowid, old.name, old.tags_json);
  INSERT INTO sequences_fts(rowid, name, tags_json)
  VALUES (new.rowid, new.name, new.tags_json);
END;

CREATE TABLE IF NOT EXISTS sequence_versions (
  id                 TEXT PRIMARY KEY,
  sequence_id        TEXT NOT NULL REFERENCES sequences(id) ON DELETE CASCADE,
  version            INTEGER NOT NULL,
  sequence_data_json TEXT NOT NULL,
  editor_state_json  TEXT,
  reason             TEXT NOT NULL,
  checksum           TEXT NOT NULL,
  created_at         TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_versions_seq ON sequence_versions(sequence_id, version);

CREATE TABLE IF NOT EXISTS library_events (
  id           TEXT PRIMARY KEY,
  entity_type  TEXT NOT NULL,
  entity_id    TEXT NOT NULL,
  event_type   TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at   TEXT NOT NULL
);

-- Durable sequencing verification evidence, attached to a plasmid design
-- version (schema v3). Summaries only — no raw read/reference file bytes.
CREATE TABLE IF NOT EXISTS verification_records (
  id                  TEXT PRIMARY KEY,
  sequence_id         TEXT NOT NULL REFERENCES sequences(id) ON DELETE CASCADE,
  sequence_version    INTEGER NOT NULL,
  source_surface      TEXT NOT NULL,   -- editor | results_workspace
  reference_name      TEXT NOT NULL,
  reference_checksum  TEXT NOT NULL,
  reference_length    INTEGER NOT NULL,
  reference_circular  INTEGER NOT NULL,
  verdict             TEXT NOT NULL,   -- PASS | PASS_WITH_WARNINGS | FAIL | BLOCKED
  coverage            REAL NOT NULL,
  total_reads         INTEGER NOT NULL,
  aligned_reads       INTEGER NOT NULL,
  variant_count       INTEGER NOT NULL,
  evidence_json       TEXT NOT NULL,
  import_report_json  TEXT NOT NULL,
  input_files_json    TEXT NOT NULL,
  user_note           TEXT,
  created_at          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_verification_records_sequence
  ON verification_records(sequence_id, sequence_version, created_at);
CREATE INDEX IF NOT EXISTS idx_verification_records_verdict
  ON verification_records(verdict, created_at);

-- Local data-drive metadata (schema v4). Large file bytes live in the
-- content-addressed objects directory; SQLite stores only identity, ownership,
-- audit state, and immutable analysis snapshots.
CREATE TABLE IF NOT EXISTS data_batches (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  method     TEXT NOT NULL, -- sanger | short_read | long_read | unknown
  folder_id  TEXT REFERENCES folders(id) ON DELETE SET NULL,
  state      TEXT NOT NULL DEFAULT 'ready',
  note       TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_data_batches_folder
  ON data_batches(folder_id, deleted_at, updated_at);
CREATE INDEX IF NOT EXISTS idx_data_batches_method
  ON data_batches(method, deleted_at, updated_at);

CREATE TABLE IF NOT EXISTS data_assets (
  id            TEXT PRIMARY KEY,
  batch_id      TEXT NOT NULL REFERENCES data_batches(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL, -- raw_read | consensus | reference | attachment
  format        TEXT NOT NULL,
  original_name TEXT NOT NULL,
  byte_size     INTEGER NOT NULL CHECK(byte_size >= 0),
  checksum      TEXT NOT NULL,
  storage_mode  TEXT NOT NULL DEFAULT 'managed',
  object_path   TEXT NOT NULL,
  source_path   TEXT,
  state         TEXT NOT NULL DEFAULT 'ready',
  created_at    TEXT NOT NULL,
  deleted_at    TEXT
);
CREATE INDEX IF NOT EXISTS idx_data_assets_batch
  ON data_assets(batch_id, deleted_at, created_at);
CREATE INDEX IF NOT EXISTS idx_data_assets_checksum
  ON data_assets(checksum);

CREATE TABLE IF NOT EXISTS samples (
  id         TEXT PRIMARY KEY,
  batch_id   TEXT NOT NULL REFERENCES data_batches(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  state      TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  deleted_at TEXT,
  UNIQUE(batch_id, name)
);
CREATE INDEX IF NOT EXISTS idx_samples_batch
  ON samples(batch_id, deleted_at, name);

CREATE TABLE IF NOT EXISTS sample_assets (
  sample_id   TEXT NOT NULL REFERENCES samples(id) ON DELETE CASCADE,
  asset_id    TEXT NOT NULL REFERENCES data_assets(id) ON DELETE CASCADE,
  role        TEXT NOT NULL,
  source      TEXT NOT NULL,
  confirmed_at TEXT,
  PRIMARY KEY(sample_id, asset_id, role)
);

CREATE TABLE IF NOT EXISTS analysis_tasks (
  id                TEXT PRIMARY KEY,
  type              TEXT NOT NULL,
  method            TEXT NOT NULL,
  status            TEXT NOT NULL,
  params_json       TEXT NOT NULL,
  rerun_of          TEXT REFERENCES analysis_tasks(id) ON DELETE SET NULL,
  bound_sequence_id TEXT REFERENCES sequences(id) ON DELETE SET NULL,
  created_at        TEXT NOT NULL,
  started_at        TEXT,
  finished_at       TEXT,
  error_code        TEXT,
  deleted_at        TEXT
);
CREATE INDEX IF NOT EXISTS idx_analysis_tasks_status
  ON analysis_tasks(status, created_at);
CREATE INDEX IF NOT EXISTS idx_analysis_tasks_sequence
  ON analysis_tasks(bound_sequence_id, created_at);

CREATE TABLE IF NOT EXISTS task_inputs (
  id             TEXT PRIMARY KEY,
  task_id        TEXT NOT NULL REFERENCES analysis_tasks(id) ON DELETE CASCADE,
  source_kind    TEXT NOT NULL,
  source_id      TEXT NOT NULL,
  source_version INTEGER,
  checksum       TEXT NOT NULL,
  role           TEXT NOT NULL,
  snapshot_json  TEXT NOT NULL,
  created_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_task_inputs_task ON task_inputs(task_id);
CREATE INDEX IF NOT EXISTS idx_task_inputs_source ON task_inputs(source_kind, source_id);

CREATE TRIGGER IF NOT EXISTS task_inputs_immutable
BEFORE UPDATE ON task_inputs BEGIN
  SELECT RAISE(ABORT, 'task inputs are immutable');
END;

CREATE TABLE IF NOT EXISTS analysis_artifacts (
  id           TEXT PRIMARY KEY,
  task_id      TEXT NOT NULL REFERENCES analysis_tasks(id) ON DELETE CASCADE,
  sample_id    TEXT REFERENCES samples(id) ON DELETE SET NULL,
  kind         TEXT NOT NULL,
  summary_json TEXT NOT NULL,
  evidence_json TEXT NOT NULL,
  checksum     TEXT,
  object_path  TEXT,
  created_at   TEXT NOT NULL,
  deleted_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_analysis_artifacts_task
  ON analysis_artifacts(task_id, sample_id, created_at);

CREATE TABLE IF NOT EXISTS tags (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL COLLATE NOCASE UNIQUE,
  color      TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS entity_tags (
  entity_type TEXT NOT NULL,
  entity_id   TEXT NOT NULL,
  tag_id      TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  created_at  TEXT NOT NULL,
  PRIMARY KEY(entity_type, entity_id, tag_id)
);
CREATE INDEX IF NOT EXISTS idx_entity_tags_tag
  ON entity_tags(tag_id, entity_type, entity_id);
