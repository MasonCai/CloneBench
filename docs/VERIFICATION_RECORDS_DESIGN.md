# VERIFICATION_RECORDS_DESIGN — verification record design draft

> Status: draft for review. Do not implement storage changes until this is
> confirmed against `docs/STORAGE_DESIGN.md`.
>
> Last reviewed: 2026-06-28.

## 1. Goal

Verification runs should become durable local evidence attached to a specific
plasmid design version. The user should be able to answer:

- which reference design was used
- which result/read files were checked
- what verdict was produced
- what evidence supports the verdict
- whether any import or coverage limitations remain

This is the bridge between the editor Verify dock and the separate Sequencing
Results workspace. Both surfaces should save the same record shape.

## 2. Product Boundary

Editor Verify:

- starts from an open plasmid
- uses the open sequence as the default reference
- shows OVE read tracks and compact evidence
- saves one verification record to that plasmid/version

Sequencing Results workspace:

- starts from result files
- lets the user choose or assign a local reference
- shows a result table and per-read evidence
- saves selected results after reference assignment is explicit

Do not mix these surfaces. They can share parsers, alignment, verdict, and saved
record data.

## 3. Storage Strategy

Recommended first implementation:

- Add a dedicated `verification_records` table.
- Use `library_events` only for an audit event that a record was created.
- Store parsed evidence summaries in SQLite.
- Do not store raw private read/reference file bytes in v0.2 by default.

Reasoning:

- `library_events.payload_json` alone is too weak for listing/filtering records.
- A first-class table allows future history views, report export, and result
  filtering without scanning every event JSON blob.
- Raw file retention has larger privacy/storage implications and should remain a
  separate user-confirmed option.

## 4. Proposed Table

```sql
CREATE TABLE verification_records (
  id TEXT PRIMARY KEY,
  sequence_id TEXT NOT NULL REFERENCES sequences(id) ON DELETE CASCADE,
  sequence_version INTEGER NOT NULL,
  source_surface TEXT NOT NULL, -- editor | results_workspace
  reference_name TEXT NOT NULL,
  reference_checksum TEXT NOT NULL,
  reference_length INTEGER NOT NULL,
  reference_circular INTEGER NOT NULL,
  verdict TEXT NOT NULL, -- PASS | PASS_WITH_WARNINGS | FAIL | BLOCKED
  coverage REAL NOT NULL,
  total_reads INTEGER NOT NULL,
  aligned_reads INTEGER NOT NULL,
  variant_count INTEGER NOT NULL,
  evidence_json TEXT NOT NULL,
  import_report_json TEXT NOT NULL,
  input_files_json TEXT NOT NULL,
  user_note TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX idx_verification_records_sequence
  ON verification_records(sequence_id, sequence_version, created_at);

CREATE INDEX idx_verification_records_verdict
  ON verification_records(verdict, created_at);
```

`sequence_version` intentionally snapshots the reference version number used at
verification time. If the sequence later changes, old records still point to the
design they actually verified.

## 5. JSON Payload Shape

`evidence_json` should be produced from the deterministic verification result,
not recomputed by UI code:

```json
{
  "engine": "verifySequencing",
  "engineVersion": "v0.2-exact-match",
  "referenceLength": 5299,
  "circular": true,
  "coverage": 0.91,
  "variantsByType": {
    "snv": 1,
    "insertion": 0,
    "deletion": 0
  },
  "reads": [
    {
      "id": "sample-read",
      "aligned": true,
      "identity": 0.998,
      "refStart": 10,
      "refEnd": 651,
      "strand": 1,
      "variantCount": 1
    }
  ],
  "variants": [
    {
      "type": "snv",
      "refPos": 120,
      "ref": "A",
      "read": "G",
      "readId": "sample-read"
    }
  ]
}
```

`input_files_json` should record file names and derived hashes only:

```json
[
  {
    "role": "reference",
    "name": "design.gbk",
    "sha256": "derived-from-normalized-content",
    "bytes": 12413
  },
  {
    "role": "read",
    "name": "sample.ab1",
    "sha256": "derived-from-file-content",
    "bytes": 38241
  }
]
```

Raw file bytes are out of scope unless the user explicitly opts in later.

Storage-neutral frontend implementation:

- `src/features/sequencing/verificationRecord.js` builds the create payload from
  the deterministic verification result.
- The builder converts blocked import reports to the durable `BLOCKED` verdict.
- The builder strips raw read/reference sequence content, quality arrays, and
  gapped alignment strings before evidence is persisted.
- `tests/sequencing/verificationRecord.test.mjs` covers version binding,
  PASS/FAIL/BLOCKED preservation, input file metadata cleaning, and invalid
  source rejection.

## 6. Rust Commands

Suggested command surface:

```rust
library_create_verification_record(input) -> VerificationRecord
library_list_verification_records(sequence_id) -> Vec<VerificationRecordSummary>
library_get_verification_record(id) -> VerificationRecord
library_delete_verification_record(id) -> ()
```

`library_create_verification_record` must:

1. Load the target sequence by `sequence_id`.
2. Validate `expected_sequence_version`.
3. Validate verdict/evidence shape.
4. Insert `verification_records`.
5. Insert `library_events` with event_type `verification_record.create`.
6. Commit in one transaction.

If the sequence version changed, return a conflict instead of saving evidence
against the wrong reference.

## 7. Frontend Flow

Editor Verify save:

1. User runs verification in the editor dock.
2. User clicks save evidence.
3. Frontend sends current `sequence_id`, current DB `version`, result summary,
   import report, and file metadata.
4. Library history shows a new verification record row.

Results workspace save:

1. User imports result/read files.
2. User assigns a local reference sequence.
3. App verifies against that reference.
4. User saves selected result rows.
5. Records appear in each referenced sequence history.

## 8. Privacy Rules

- Do not log raw sequence, raw read content, or full `evidence_json`.
- Do not store raw result files by default.
- Do not upload records, reads, or reference content.
- If future AI explains a saved record, it must use a second explicit
  confirmation before private sequence content leaves the machine.

## 9. Acceptance For First Implementation

- A saved record is tied to exact `sequence_id` and `sequence_version`.
- Conflict is returned if the reference sequence changed after verification.
- Listing records for a plasmid works after app restart.
- PASS / PASS_WITH_WARNINGS / FAIL / BLOCKED are preserved exactly.
- Import warnings are visible in the saved record detail.
- No raw private file bytes are stored unless a future explicit option is added.
- Tests cover conflict, delete cascade, restart persistence, blocked result, and
  warning/fail preservation.

## 10. Open Questions

- Should `BLOCKED` be stored as its own verdict, or as
  `PASS_WITH_WARNINGS + blocked=true` to mirror the current engine output?
- Should file hashes use raw bytes, normalized sequence content, or both?
- Should `verification_records` include a report snapshot for stable PDF/HTML
  export, or should reports always render from record JSON?
- How long should records be retained if the sequence is soft-deleted and later
  permanently deleted?
