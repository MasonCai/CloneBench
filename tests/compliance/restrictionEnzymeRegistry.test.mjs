import assert from "node:assert/strict";
import test from "node:test";

import {
  aliasedEnzymesByName,
  bundledRestrictionEnzymeDataStatus,
  defaultEnzymesByName,
} from "../../src/view/utils/restrictionEnzymeRegistry.js";

test("default restriction enzyme catalog stays disabled until source rights are verified", () => {
  assert.deepEqual(defaultEnzymesByName, {});
  assert.deepEqual(aliasedEnzymesByName, {});
  assert.equal(bundledRestrictionEnzymeDataStatus, "disabled-unknown-source");
});
