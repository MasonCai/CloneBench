# PlasmidPro Product-Idea Integration Plan

> Scope: integrate useful product ideas from `plasmidpro-visualizer/` and
> Plasmidsaurus-style result interpretation into ibioflow. Do not copy
> PlasmidPro code, data, parsers, enzyme tables, mock generators, or UI stack.
>
> Last reviewed: 2026-06-28.

## 1. Positioning

ibioflow should not become a sequencing results portal. The product center stays
the local plasmid library and editor. PlasmidPro is useful as a product reference
because it explains sequencing evidence well: verdict, coverage, variants,
reads, virtual gel, read distribution, and batch status are presented as a
customer-readable result.

The integration goal is:

> Make ibioflow the best local-first desktop place to consume Plasmidsaurus,
> Sanger, and nanopore results, verify them against the user's design, and save
> the evidence back into the plasmid's history.

The default user question is simple:

> Is this clone correct, what evidence proves it, and what should I do next?

## 2. Non-Goals

- Do not import or adapt PlasmidPro implementation code.
- Do not replace OVE or rewrite `src/view/`.
- Do not add a complex dashboard as the default editor experience.
- Do not treat mock coverage, mock variants, or mock plate data as product
  truth.
- Do not use PlasmidPro's hand-written GenBank/FASTA parsing, simple enzyme
  matching, default enzyme constants, or export routines.
- Do not add biological conclusions without deterministic engines and golden
  tests.
- Do not upload private sequence data for AI, vendor, or cloud workflows without
  explicit user action and second confirmation where required.

## 3. Product Principles

### 3.1 Simple First, Evidence On Demand

The main editor should show only the conclusion and the few facts needed to
trust it. More technical evidence should be one click deeper.

Default:

- verdict: Verified / Warning / Failed / Cannot verify yet
- coverage percent
- aligned reads / total reads
- variant count
- one human-readable reason

Expanded evidence:

- alignment tracks
- coverage gaps
- variant table
- per-read status
- import warnings
- downloadable CSV/report

### 3.2 Evidence Lives With The Plasmid

Plasmidsaurus-style output is currently an external result. ibioflow should turn
it into a local verification record tied to the design version.

A useful verification record should eventually include:

- reference design id and version
- input files and source labels
- verdict
- coverage summary
- variants and positions
- per-read alignment status
- import warnings
- created time
- user note
- optional exported report

Storage schema changes must be designed and reviewed before implementation.

### 3.3 Deterministic Verdict, Optional AI Explanation

PASS / PASS_WITH_WARNINGS / FAIL must come only from deterministic engines. AI
may explain the result, summarize failures, and suggest next actions, but it
must not be the source of biological truth.

### 3.4 Local-First Vendor Integration

Vendor integration should start as local result consumption: files or folders
selected by the user. Ordering, upload, cloud handoff, and hosted AI belong to
later milestones and must preserve explicit consent.

### 3.5 Two Surfaces, Shared Engines

The product should split ordinary plasmid editing from sequencing-result review.
They can share deterministic parsers, alignment, verdict, and report engines,
but they should not share the same primary UI surface.

| Surface                      | User question                                                          | Belongs here                                                                                                                                                                                                                                 | Does not belong here                                                   |
| ---------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Editor Compare dock          | How does this one consensus/read sequence differ from the open design? | One selected sequence, alignment tracks, coverage, variants, import warnings, save-to-history action.                                                                                                                                        | Batch inbox, plate view, vendor package browser, project dashboard.    |
| Sequencing Results Workspace | What happened across my sequencing results?                            | Today: AB1 traces and FASTA/GenBank consensus sequences, explicit reference assignment, saved analysis records, one-result handoff to the editor. P6: folder/zip import, sample grouping, NGS/Nanopore raw-file summaries, plate/read views. | Direct sequence editing, annotation editing, OVE-first map operations. |

Rule of thumb: if the workflow starts from a plasmid, stay in the editor; if it
starts from a pile of result files, start in the results workspace and link back
to plasmid records only after reference assignment is explicit.

## 4. Product Ideas To Keep

| Product idea                 | ibioflow interpretation                                                                                                                    | Phase     |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | --------- |
| Comparison result banner     | A compact editor banner that states match, review, difference, or blocked analysis without exposing engine enum names as product language. | A3 / v0.2 |
| Evidence minimap             | A small strip showing coverage, variants, and current view over the plasmid.                                                               | A3 / v0.2 |
| Variant table                | A concise table with type, position, change, read source, and evidence.                                                                    | A3 / v0.2 |
| Reference assignment         | Default to current design, allow choosing another local library design when needed.                                                        | A3 / v0.2 |
| Synteny/structural detail    | Optional deep detail for rearrangements, large indels, or unexpected topology.                                                             | B / P4    |
| Virtual digest / gel         | Use ibioflow's own restriction/digest engines to present a simple visual check.                                                            | B         |
| Sequencing Results Workspace | A separate local workspace for many imported NGS/Nanopore/Sanger results.                                                                  | P6        |
| Plate view                   | Optional high-density view for 96/384-well customer workflows.                                                                             | P6        |
| Read histogram               | Evidence view when raw read length or summary data is available.                                                                           | P6        |
| Shareable report             | Read-only verification report for collaborators or customers.                                                                              | P8        |
| AI result explanation        | Plain-language summary and next-step suggestions after deterministic verification.                                                         | P5        |

## 5. Product Ideas To Avoid Or Defer

| Idea                                | Decision | Reason                                                                              |
| ----------------------------------- | -------- | ----------------------------------------------------------------------------------- |
| Full PlasmidPro dashboard in editor | Avoid    | Too complex for the main workflow.                                                  |
| Custom D3 circular viewer           | Avoid    | Conflicts with the no-OVE-rewrite boundary.                                         |
| PlasmidPro parsers/exporters        | Avoid    | Hand-written and not fidelity-tested enough.                                        |
| PlasmidPro enzyme model             | Avoid    | Too simple; lacks required provenance and biochemical detail.                       |
| Mock project generator              | Avoid    | Demo data is not product data.                                                      |
| Minimap2 WASM as default engine     | Defer    | Interesting research path, but current T8/T9 verified engine owns v0.2 correctness. |
| Protein-impact variant calls        | Defer    | Needs annotation, translation, coordinate, and golden-test backing.                 |
| Plate-first workflow                | Defer    | Useful for batch customers, not the default local editor workflow.                  |

## 6. Target User Journeys

### 6.1 Single-Sequence Comparison

1. User opens a plasmid from the local library.
2. User clicks "Compare" in the editor side panel.
3. User adds one AB1 trace or FASTA/GenBank consensus sequence.
4. ibioflow uses the current design as the default reference.
5. ibioflow runs deterministic comparison.
6. The editor shows the result, coverage, variants, and alignment evidence.
7. User saves the analysis record to the plasmid's history.

This is the near-term flagship workflow.

### 6.2 Compare Against Another Local Reference

1. User opens a result or design.
2. User chooses "Verify against another plasmid".
3. ibioflow suggests likely local references by name and length.
4. User confirms the reference.
5. ibioflow runs the same deterministic verification flow.

This keeps reference matching transparent and avoids silent false assumptions.

### 6.3 Sequencing Results Workspace

The current v0.2 slice starts with individual AB1 and FASTA/GenBank consensus
files. Folder/zip ingestion and raw NGS/Nanopore management remain P6 work.

1. User imports one or more currently supported result sequences.
2. ibioflow groups files into samples.
3. ibioflow suggests local references.
4. User reviews unmatched or ambiguous samples.
5. ibioflow runs deterministic comparison for the selected inputs.
6. User sees a compact list: sample, reference, result, coverage, variants,
   warnings.
7. User saves selected analysis records back to the library or opens one
   selected sequence as an editor comparison track.

This belongs after the single-plasmid flow is reliable and should not be placed
inside the editor dock.

### 6.4 Customer-Readable Report

1. User opens a saved verification record.
2. User exports a report.
3. The report includes the verdict, reference name/version, input files,
   evidence summary, key variants, and a map/evidence image.

This should be simple, local, and exportable before it becomes a web sharing
feature.

## 7. Milestone Mapping

### 7.1 A3 / v0.2: Editor Verification Experience

Goal: make "verify current plasmid" feel complete and trustworthy without adding
a separate results portal.

Deliverables:

- editor-side Verify entry
- verdict banner
- evidence summary cards
- coverage/variant minimap
- variant table
- per-read evidence list
- import warnings
- OVE `AlignmentView` tracks
- "save verification record" design draft

Acceptance:

- no biological verdict comes from UI-only logic
- all verdict behavior remains backed by sequencing golden tests
- cross-origin coordinates remain correct
- user can understand why a result passed, warned, failed, or was blocked

### 7.2 A3.5: Verification Records

Goal: turn a verification run into a local artifact attached to a plasmid
version.

Deliverables:

- storage design update for verification records
- local-only record metadata
- record list in plasmid history
- record detail view
- export CSV/report from a saved record

Acceptance:

- no raw private sequence leaves the machine
- records survive app restart
- records point to the exact reference version used
- failed and warning states are preserved, not overwritten by later passes

### 7.3 B: Evidence Visualization Deepening

Goal: add useful visual checks without overwhelming the default editor.

Deliverables:

- virtual digest/gel powered by ibioflow restriction engines
- coverage/variant overlay polish
- optional synteny/structural view for rearrangements
- map display toggles for evidence layers

Acceptance:

- restriction/digest views use ibioflow's own verified enzyme data and engines
- unsupported biological interpretations are labeled unverified or hidden
- visual layers do not rewrite OVE internals

### 7.4 P5: AI Result Explanation

Goal: let AI make deterministic evidence easier to understand.

Deliverables:

- plain-language result summary
- suggested next actions
- customer/email-ready summary text
- second-confirmation workflow before sending private sequence content to hosted
  AI

Acceptance:

- AI cannot change verdicts
- AI output clearly depends on deterministic evidence
- private sequence upload is explicit and optional

### 7.5 P6: Sequencing Results Workspace

The current product contract and phased boundary are maintained in
[`SEQUENCING_RESULTS_WORKSPACE.md`](./SEQUENCING_RESULTS_WORKSPACE.md). That
document does not authorize the future dataset storage schema.

Goal: consume Plasmidsaurus and other Sanger/NGS/Nanopore vendor results at
batch scale without turning the plasmid editor into a dashboard.

Deliverables:

- separate results route/workspace
- folder/zip import
- sample grouping
- reference suggestion
- unresolved sample review
- batch verification progress
- results table
- optional plate view
- optional read histogram

Acceptance:

- ambiguous reference matches require user confirmation
- batch workflows remain local by default
- per-sample evidence can be saved to plasmid history
- opening a result for sequence editing is an explicit transition into the editor
- all new visible copy is present in `src/lang/zh-CN` and `src/lang/en-US`

### 7.6 P8: Shareable Verification Report

Goal: make verification evidence portable.

Deliverables:

- local HTML/PDF report
- optional static read-only web view
- redaction controls
- explicit publish/export step

Acceptance:

- private sequence data is not uploaded by default
- report content identifies reference version and verification time
- warnings and unverified limitations remain visible

## 8. First Execution Slice

The next implementation slice should be small and reviewable:

**A3-VX1: Verify Panel Evidence Summary**

Scope:

- keep current sequencing engines unchanged
- keep OVE as the alignment host
- improve the editor verification surface around the existing result object
- add a compact evidence minimap if current result data is sufficient
- add a clearer variant/evidence table if current result data is sufficient
- move any new copy through `src/lang/zh-CN` and `src/lang/en-US`

Out of scope:

- storage schema changes
- batch inbox
- plate view
- AI explanation
- new alignment engine
- new parser

Suggested acceptance:

- a clean PASS, warning, fail, and blocked result are each visually distinct
- coverage, aligned reads, and variant count are visible without opening a deep
  detail view
- variants are traceable to position and read evidence
- current OVE alignment view still renders
- `corepack yarn check-types` and relevant sequencing tests pass

**A3-VX2: Sequencing Results Workspace Boundary Scaffold**

Scope:

- add a separate `/sequencing-results` route for result-file-first workflows
- expose it from Library as both a header `Results` action and a workspace card
- keep the page local-only and storage-free for now
- consume the existing deterministic `parseAndVerify` pipeline
- show sample-level, per-read, variant, and import-warning tables
- keep ordinary plasmid editing and OVE map operations out of this workspace
- move all new visible copy through `src/lang/zh-CN` and `src/lang/en-US`

Out of scope:

- folder/zip grouping
- plate layout
- read-length histogram
- vendor package auto-detection
- saving verification records
- reference auto-suggestion from the local library

Suggested acceptance:

- the Library exposes a clear Results entry separate from Tools and Editor Verify
- `/sequencing-results` renders in English and Chinese
- the page can run the existing local verification pipeline when files are chosen
- no new biological verdict logic is introduced in the UI
- no storage schema change is made before verification-record design review

**A3.5-D1: Verification Record Storage Design**

Status: draft created in
[`VERIFICATION_RECORDS_DESIGN.md`](./VERIFICATION_RECORDS_DESIGN.md).
Storage-neutral payload builder implemented in
`src/features/sequencing/verificationRecord.js`; the Sequencing Results
workspace now shows an evidence-record preview after a run. SQLite/Rust
persistence is still waiting on the design decision below.

Decision to review before implementation:

- use a first-class `verification_records` table
- keep `library_events` as an audit trail, not the primary record store
- attach records to exact `sequence_id` and `sequence_version`
- store evidence summaries and file metadata by default, not raw result bytes
- require optimistic version checks before saving evidence

## 9. Review Questions Before Implementation

- Should verification records be stored as first-class records or as
  `library_events` with attached JSON payloads?
- What exact files from a Plasmidsaurus result package should be treated as
  authoritative inputs?
- Should ibioflow keep raw uploaded result files, only parsed summaries, or both?
- What is the minimum real authorized Plasmidsaurus/Sanger fixture set needed to
  close v0.2?
- Should "Verified" require 100% coverage, or can user-configurable policies
  exist later?

## 10. Product North Star Check

This plan supports ibioflow's current north star:

- local-first by default
- no private-sequence upload without explicit action
- deterministic engines own biological truth
- AI explains but does not decide
- Plasmidsaurus is integrated as a result source, not treated as an enemy
- OVE remains the editor core
- the customer sees a simpler workflow than a full results portal
