// Contract tests for the OVE restriction-enzyme adapter.
//
// Fixture source/license: synthetic EcoRI-containing DNA sequence and
// project-authored enzyme entry. Expected coordinates are hand-derived from
// EcoRI G^AATTC canonical geometry; no third-party enzyme database is used.
import assert from "node:assert/strict";
import { test } from "node:test";

import { getCutsitesFromSequence } from "@teselagen/sequence-utils";

import {
  CLONEBENCH_OVE_RESTRICTION_ENZYMES,
  toOveRestrictionEnzyme,
} from "../../src/features/enzymes/oveRestrictionEnzymes.js";
import ENZYMES from "../../src/features/enzymes/restrictionEnzymes.js";

test("CloneBench curated enzymes are available to OVE by lower-case name", () => {
  const eco = CLONEBENCH_OVE_RESTRICTION_ENZYMES.ecori;
  assert.equal(eco.name, "EcoRI");
  assert.equal(eco.site, "GAATTC");
  assert.equal(eco.forwardRegex, "GAATTC");
  assert.equal(eco.reverseRegex, "GAATTC");
  assert.equal(eco.topSnipOffset, 1);
  assert.equal(eco.bottomSnipOffset, 5);
});

test("toOveRestrictionEnzyme creates OVE-compatible cutsites", () => {
  const enzyme = {
    cutBottom: 5,
    cutTop: 1,
    length: 6,
    name: "EcoRI",
    site: "GAATTC",
  };
  const cutsites = getCutsitesFromSequence("AAAAGAATTCTTTT", false, [
    toOveRestrictionEnzyme(enzyme),
  ]);

  assert.equal(cutsites.EcoRI.length, 1);
  assert.equal(cutsites.EcoRI[0].name, "EcoRI");
  assert.equal(cutsites.EcoRI[0].topSnipPosition, 5);
  assert.equal(cutsites.EcoRI[0].bottomSnipPosition, 9);
  assert.deepEqual(cutsites.EcoRI[0].recognitionSiteRange, {
    start: 4,
    end: 9,
  });
});

test("OVE adapter preserves Type IIS downstream cut geometry", () => {
  const bsa = toOveRestrictionEnzyme(
    ENZYMES.find((enzyme) => enzyme.name === "BsaI"),
  );
  const cutsites = getCutsitesFromSequence("AAAAAGGTCTCAAAAAA", false, [bsa]);

  assert.equal(cutsites.BsaI.length, 1);
  assert.equal(cutsites.BsaI[0].topSnipPosition, 12);
  assert.equal(cutsites.BsaI[0].bottomSnipPosition, 16);
  assert.equal(cutsites.BsaI[0].restrictionEnzyme.isType2S, true);
});
