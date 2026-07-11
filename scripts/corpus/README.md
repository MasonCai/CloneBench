# corpus scripts

Planned:

- `verify-corpus.mjs` validates fixture presence and metadata.
- `format-roundtrip.mjs` verifies parse/export/parse fidelity for `.dna`, GenBank, FASTA, EMBL, ApE, and Teselagen JSON.

These scripts must never print private sequence contents. Report fixture IDs, paths, checksums, and status only.

