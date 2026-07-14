import assert from "node:assert/strict";
import { test } from "node:test";

import {
  canDisplayLicensePayload,
  clearLicenseToken,
  LICENSE_CHANGED_EVENT,
  LICENSE_STORAGE_KEY,
  loadLicenseToken,
  readStoredLicense,
  saveLicenseToken,
  subscribeLicenseChanges,
} from "../../src/features/licensing/licenseState.js";

class MemoryStorage {
  values = new Map();

  getItem(key) {
    return this.values.get(key) ?? null;
  }

  setItem(key, value) {
    this.values.set(key, value);
  }

  removeItem(key) {
    this.values.delete(key);
  }
}

test("license state normalizes, stores, and clears the signed snapshot", () => {
  const storage = new MemoryStorage();
  const eventTarget = new EventTarget();
  let changes = 0;
  const unsubscribe = subscribeLicenseChanges(
    () => {
      changes += 1;
    },
    { eventTarget },
  );

  assert.equal(loadLicenseToken({ storage }), "");
  assert.equal(
    saveLicenseToken("  clonebench-license-v1.payload.signature\n", {
      storage,
      eventTarget,
    }),
    true,
  );
  assert.equal(
    storage.getItem(LICENSE_STORAGE_KEY),
    "clonebench-license-v1.payload.signature",
  );
  assert.equal(
    loadLicenseToken({ storage }),
    "clonebench-license-v1.payload.signature",
  );
  assert.equal(changes, 1);

  assert.equal(clearLicenseToken({ storage, eventTarget }), true);
  assert.equal(loadLicenseToken({ storage }), "");
  assert.equal(changes, 2);

  unsubscribe();
  eventTarget.dispatchEvent(new Event(LICENSE_CHANGED_EVENT));
  assert.equal(changes, 2);
});

test("empty storage resolves to the community state without requiring crypto", async () => {
  const result = await readStoredLicense({ storage: new MemoryStorage() });
  assert.equal(result.ok, false);
  assert.equal(result.status, "unregistered");
  assert.equal(result.reason, "missing-token");
});

test("storage failures fail closed without exposing or accepting a token", () => {
  const storage = {
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("blocked");
    },
    removeItem() {
      throw new Error("blocked");
    },
  };

  assert.equal(loadLicenseToken({ storage }), "");
  assert.equal(saveLicenseToken("token", { storage }), false);
  assert.equal(clearLicenseToken({ storage }), false);
});

test("license details are shown only for signature-trusted states", () => {
  const payload = { plan: "lab" };
  assert.equal(canDisplayLicensePayload({ status: "active", payload }), true);
  assert.equal(canDisplayLicensePayload({ status: "expired", payload }), true);
  assert.equal(
    canDisplayLicensePayload({ status: "not-yet-valid", payload }),
    true,
  );
  assert.equal(canDisplayLicensePayload({ status: "invalid", payload }), false);
  assert.equal(
    canDisplayLicensePayload({ status: "unregistered", payload: null }),
    false,
  );
});
