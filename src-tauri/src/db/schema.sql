-- ibioflow local library schema (v1). Idempotent: safe to run on every open.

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
