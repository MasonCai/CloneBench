// Golden integration tests for project-created synthetic AB1 chromatograms.
//
// Fixture source/license: generated deterministically by
// scripts/corpus/generate-ab1-fixtures.py from a project-authored 60 bp
// sequence. They contain no vendor, patient, or SnapGene-private content and
// are explicitly not instrument output.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { chromatogramQc } from "../../src/features/sequencing/chromatogramQc.js";
import {
  parseAndVerify,
  parseSequencingFile,
} from "../../src/features/sequencing/parseSequencingFiles.js";
import { sequencingToAlignmentTracks } from "../../src/features/sequencing/sequencingToAlignmentTracks.js";

const here = dirname(fileURLToPath(import.meta.url));
const corpusDir = join(here, "..", "corpus", "synthetic", "ab1");
const golden = JSON.parse(
  readFileSync(
    join(here, "..", "corpus", "golden", "ab1-synthetic.json"),
    "utf8",
  ),
);
const reference = {
  name: "reference.fasta",
  content: readFileSync(join(corpusDir, "reference.fasta"), "utf8"),
};
const referenceSequence = reference.content
  .split(/\r?\n/)
  .filter((line) => line && !line.startsWith(">"))
  .join("");

const matches = (expected, actual) =>
  Object.entries(expected).every(([key, value]) => actual?.[key] === value);

for (const fixture of golden.cases) {
  test(`synthetic AB1 parses, verifies, and passes QC contract: ${fixture.id}`, async () => {
    const read = {
      name: `${fixture.id}.ab1`,
      content: readFileSync(join(corpusDir, `${fixture.id}.ab1`)),
    };
    const parsedRecords = await parseSequencingFile(read);
    assert.equal(parsedRecords.length, 1);
    const parsed = parsedRecords[0];
    const chromatogram = parsed.chromatogramData;

    assert.equal(parsed.success, true);
    assert.equal(parsed.name, fixture.id);
    assert.equal(parsed.sequence.length, fixture.readLength);
    assert.equal(chromatogram.baseCalls.length, fixture.readLength);
    assert.equal(chromatogram.basePos.length, fixture.readLength);
    assert.equal(chromatogram.qualNums.length, fixture.readLength);
    assert.equal(chromatogram.baseTraces.length, fixture.readLength);
    assert.ok(chromatogram.aTrace.length > fixture.readLength);
    assert.equal(chromatogram.aTrace.length, chromatogram.cTrace.length);
    assert.equal(chromatogram.aTrace.length, chromatogram.gTrace.length);
    assert.equal(chromatogram.aTrace.length, chromatogram.tTrace.length);

    const verification = await parseAndVerify(
      { reference, reads: [read] },
      { circular: true },
    );
    assert.equal(verification.verdict, fixture.verdict);
    assert.equal(verification.evidence.variantCount, fixture.variantCount);
    if (fixture.variant) {
      assert.ok(
        verification.variants.some((variant) =>
          matches(fixture.variant, variant),
        ),
        `missing ${JSON.stringify(fixture.variant)} in ${JSON.stringify(verification.variants)}`,
      );
    }
    if (fixture.crossesOrigin !== undefined) {
      assert.equal(
        verification.reads.find((item) => item.aligned)?.crossesOrigin,
        fixture.crossesOrigin,
      );
    }

    const alignment = sequencingToAlignmentTracks(
      verification,
      referenceSequence,
    );
    const readTrack = alignment.alignmentTracks[1];
    assert.equal(alignment.chromatogramTrackCount, 1);
    assert.equal(alignment.alignmentAnnotationVisibility.chromatogram, true);
    assert.ok(readTrack.chromatogramData);
    assert.equal(
      readTrack.chromatogramData.baseCalls.join(""),
      readTrack.sequenceData.sequence,
    );
    assert.equal(
      readTrack.chromatogramData.baseTraces.length,
      readTrack.sequenceData.sequence.length,
    );
    assert.equal(
      readTrack.chromatogramData.qualNums.length,
      readTrack.sequenceData.sequence.length,
    );

    const qc = chromatogramQc(parsed);
    assert.equal(qc.status, fixture.qcStatus);
    assert.equal(verification.reads[0].chromatogramQc.status, fixture.qcStatus);
    if (fixture.lowQualityCount !== undefined) {
      assert.equal(qc.summary.lowQualityCount, fixture.lowQualityCount);
    }
    if (fixture.mixedPeakCount !== undefined) {
      assert.equal(qc.summary.mixedPeakCount, fixture.mixedPeakCount);
    }
  });
}

test("synthetic AB1 fixtures are deterministic and explicitly labeled", () => {
  const manifest = JSON.parse(
    readFileSync(join(corpusDir, "manifest.json"), "utf8"),
  );
  assert.match(manifest.warning, /not instrument output/i);
  assert.equal(manifest.cases.length, golden.cases.length);
  assert.deepEqual(
    manifest.cases.map(({ id, readLength }) => ({ id, readLength })),
    golden.cases.map(({ id, readLength }) => ({ id, readLength })),
  );
});
