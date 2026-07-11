// Golden tests for localSimilaritySearch.js.
//
// Fixture source/license: all query/library sequences are synthetic local
// search examples written for this test file (CC0/no third-party sequence
// content). No public database, BLAST output, proprietary vendor data, REBASE,
// pLannotate, SnapGene private content, or Apple font is bundled.
//
// Expected values are hand-derived from the documented ungapped model:
// identity = exact base matches / alignedLength, reverse-complement search scans
// reverseComplement(query) against the stored subject, circular hits may wrap
// the origin, and queryCoverage falls below 1 when the subject is shorter than
// the query.
//
// Boundary coverage: exact hit, one mismatch, reverse-complement hit, circular
// origin-spanning hit, query longer than subject, minIdentity filtering,
// reverse-complement opt-out, skipped bad records, and explicit invalid inputs.
import assert from "node:assert/strict";
import { test } from "node:test";

import { localSimilaritySearch } from "../../src/features/analysis/localSimilaritySearch.js";

test("ranks exact, reverse-complement, circular, and mismatch hits deterministically", () => {
  const search = localSimilaritySearch(
    "AAACCCGGG",
    [
      { id: "exact", name: "exact-hit", sequence: "TTTAAACCCGGGTTT" },
      { id: "one", name: "one-mismatch", sequence: "TTTAAACCTGGGTTT" },
      { id: "rc", name: "reverse-hit", sequence: "TTTCCCGGGTTTAAA" },
      {
        id: "wrap",
        name: "wrap-hit",
        sequence: "CCCGGGAAA",
        circular: true,
      },
      { id: "low", name: "low-hit", sequence: "TTTAAAAAAGGGTTT" },
    ],
    { minIdentity: 0.75, maxResults: 10 },
  );

  assert.equal(search.ok, true);
  assert.deepEqual(search.summary, {
    queryLength: 9,
    recordCount: 5,
    searchedCount: 5,
    reportedCount: 4,
  });
  assert.deepEqual(
    search.matches.map((match) => [
      match.recordId,
      match.strand,
      match.identity,
      match.subjectStart,
      match.subjectEnd,
      match.subjectWindow,
    ]),
    [
      ["exact", 1, 1, 3, 12, "AAACCCGGG"],
      ["rc", -1, 1, 3, 12, "CCCGGGTTT"],
      ["wrap", 1, 1, 6, 6, "AAACCCGGG"],
      ["one", 1, 0.8889, 3, 12, "AAACCTGGG"],
    ],
  );
  assert.equal(search.matches[2].circular, true);
  assert.equal(search.matches[3].mismatches, 1);
});

test("handles query longer than subject with partial query coverage", () => {
  const search = localSimilaritySearch(
    "TTTAAACCCGGG",
    [{ id: "short", name: "short-subject", sequence: "AAACCC" }],
    { minIdentity: 1, minAlignedLength: 6 },
  );

  assert.equal(search.ok, true);
  assert.deepEqual(search.matches, [
    {
      recordId: "short",
      name: "short-subject",
      strand: 1,
      circular: false,
      identity: 1,
      matches: 6,
      mismatches: 0,
      alignedLength: 6,
      queryCoverage: 0.5,
      queryStart: 3,
      queryEnd: 9,
      subjectStart: 0,
      subjectEnd: 6,
      subjectWindow: "AAACCC",
    },
  ]);
});

test("minIdentity and reverse-complement opt-out filter matches explicitly", () => {
  const records = [
    { id: "rc", name: "reverse-hit", sequence: "TTTCCCGGGTTTAAA" },
    { id: "one", name: "one-mismatch", sequence: "TTTAAACCTGGGTTT" },
  ];

  const strict = localSimilaritySearch("AAACCCGGG", records, {
    minIdentity: 0.95,
    includeReverseComplement: false,
  });
  assert.deepEqual(strict.matches, []);

  const withRc = localSimilaritySearch("AAACCCGGG", records, {
    minIdentity: 0.95,
    includeReverseComplement: true,
  });
  assert.deepEqual(
    withRc.matches.map((match) => match.recordId),
    ["rc"],
  );
});

test("skips invalid records with warnings but still searches valid records", () => {
  const search = localSimilaritySearch(
    "AAACCC",
    [
      null,
      { id: "empty", name: "empty", sequence: "---" },
      { id: "short", name: "short", sequence: "AAA" },
      { id: "ok", name: "ok", sequence: "TTTAAACCC" },
    ],
    { minAlignedLength: 6, minIdentity: 1 },
  );

  assert.equal(search.ok, true);
  assert.deepEqual(search.summary, {
    queryLength: 6,
    recordCount: 4,
    searchedCount: 1,
    reportedCount: 1,
  });
  assert.deepEqual(
    search.matches.map((match) => match.recordId),
    ["ok"],
  );
  assert.equal(search.warnings.length, 3);
  assert.ok(
    search.warnings.some((warning) => /not a sequence record/.test(warning)),
  );
  assert.ok(search.warnings.some((warning) => /no DNA bases/.test(warning)));
  assert.ok(search.warnings.some((warning) => /shorter/.test(warning)));
});

test("invalid numeric options fall back to defaults instead of dropping all results", () => {
  // Regression: an empty UI field parsed to NaN (or explicit undefined) for
  // maxResults/minIdentity/minAlignedLength used to silently return zero
  // matches — `x >= NaN` is false, and `.slice(0, Math.max(1, Math.trunc(NaN)))`
  // is empty. Invalid numerics must fall back to the documented defaults.
  const records = [{ id: "r", name: "rec", sequence: "TTTAAACCCGGGTTT" }];
  const query = "AAACCCGGG";
  const baseline = localSimilaritySearch(query, records).matches.length;
  assert.ok(baseline >= 1, "sanity: default search finds the exact hit");

  for (const bad of [
    { maxResults: Number.NaN },
    { maxResults: undefined },
    { maxResults: Number.parseInt("", 10) },
    { minIdentity: Number.NaN },
    { minAlignedLength: undefined },
  ]) {
    assert.equal(
      localSimilaritySearch(query, records, bad).matches.length,
      baseline,
      `invalid option ${JSON.stringify(bad)} should fall back to default`,
    );
  }

  // A valid maxResults still caps the result count.
  const two = [
    { id: "a", name: "a", sequence: "TTTAAACCCGGGTTT" },
    { id: "b", name: "b", sequence: "GGGAAACCCGGGAAA" },
  ];
  assert.equal(
    localSimilaritySearch(query, two, { maxResults: 1 }).matches.length,
    1,
  );
});

test("returns explicit reasons for invalid query, records, and short query", () => {
  const empty = localSimilaritySearch("---", []);
  assert.equal(empty.ok, false);
  assert.match(empty.reason, /query must contain DNA/);

  const badRecords = localSimilaritySearch("AAACCC", null);
  assert.equal(badRecords.ok, false);
  assert.match(badRecords.reason, /records must be an array/);

  const short = localSimilaritySearch("AAA", [], { minAlignedLength: 6 });
  assert.equal(short.ok, false);
  assert.match(short.reason, /shorter than minAlignedLength/);
});
