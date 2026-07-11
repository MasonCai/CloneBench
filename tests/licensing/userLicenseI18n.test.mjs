// I18n coverage for the Library user/license surface.
//
// Fixture source/license: user/license copy keys are project-authored UI
// metadata (CC0/no biological sequence content). Expected values are the
// complete key set consumed by src/pages/Library/UserLicenseDialog.tsx.

import assert from "node:assert/strict";
import { test } from "node:test";

import enUS from "../../src/lang/en-US/index.js";
import zhCN from "../../src/lang/zh-CN/index.js";

const USER_LICENSE_KEYS = [
  "userLicense.menu",
  "userLicense.title",
  "userLicense.heading",
  "userLicense.status.community",
  "userLicense.status.active",
  "userLicense.status.expired",
  "userLicense.status.future",
  "userLicense.status.invalid",
  "userLicense.status.checking",
  "userLicense.checking",
  "userLicense.reason.none",
  "userLicense.reason.signature",
  "userLicense.reason.expired",
  "userLicense.reason.future",
  "userLicense.reason.audience",
  "userLicense.reason.crypto",
  "userLicense.reason.date",
  "userLicense.reason.malformed",
  "userLicense.field.subject",
  "userLicense.field.email",
  "userLicense.field.plan",
  "userLicense.field.licenseId",
  "userLicense.field.expires",
  "userLicense.field.devices",
  "userLicense.field.features",
  "userLicense.field.empty",
  "userLicense.field.community",
  "userLicense.token",
  "userLicense.token.placeholder",
  "userLicense.verify",
  "userLicense.save",
  "userLicense.clear",
  "userLicense.toast.verified",
  "userLicense.toast.saved",
  "userLicense.toast.cleared",
  "userLicense.toast.community",
  "userLicense.protection.title",
  "userLicense.protection.body",
];

test("user/license surface has complete English and Chinese copy", () => {
  for (const key of USER_LICENSE_KEYS) {
    assert.equal(typeof enUS[key], "string", `en-US missing ${key}`);
    assert.equal(typeof zhCN[key], "string", `zh-CN missing ${key}`);
    assert.notEqual(enUS[key].trim(), "", `en-US empty ${key}`);
    assert.notEqual(zhCN[key].trim(), "", `zh-CN empty ${key}`);
    assert.notEqual(enUS[key], "Not has key", `en-US unresolved ${key}`);
    assert.notEqual(zhCN[key], "Not has key", `zh-CN unresolved ${key}`);
  }
});
