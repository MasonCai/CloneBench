// Tests for the CloneBench local license manager.
//
// Fixture source/license: license payloads are synthetic project-authored
// examples for CloneBench registration UX (CC0/no biological sequence content).
// Expected values are derived from the documented token contract:
// prefix.base64url(JSON).base64url(ECDSA-P256-SHA256 signature). Tests use
// Node WebCrypto to sign with an ephemeral private key and verify with the
// exported public key, so tamper/expiry cases exercise real signature checks.

import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { webcrypto } from "node:crypto";
import { test } from "node:test";

import {
  decodeLicenseToken,
  LICENSE_AUDIENCE,
  LICENSE_TOKEN_PREFIX,
  normalizeLicenseInput,
  summarizeLicense,
  verifyLicenseToken,
} from "../../src/features/licensing/licenseManager.js";

const NOW = new Date("2026-06-28T00:00:00Z");

const basePayload = {
  licenseId: "lic_2026_lab_001",
  subject: "Acme Biology Lab",
  email: "lab@example.org",
  plan: "lab",
  audience: LICENSE_AUDIENCE,
  issuedAt: "2026-01-01T00:00:00Z",
  expiresAt: "2027-01-01T00:00:00Z",
  features: ["local-library", "updates"],
  maxDevices: 3,
};

const base64url = (bytes) =>
  Buffer.from(bytes)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");

const payloadPart = (payload) =>
  base64url(Buffer.from(JSON.stringify(payload), "utf8"));

const createSigner = async () => {
  const keyPair = await webcrypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const publicKeyJwk = await webcrypto.subtle.exportKey(
    "jwk",
    keyPair.publicKey,
  );

  const sign = async (payload) => {
    const body = payloadPart(payload);
    const signingInput = `${LICENSE_TOKEN_PREFIX}.${body}`;
    const signature = await webcrypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      keyPair.privateKey,
      new TextEncoder().encode(signingInput),
    );
    return `${signingInput}.${base64url(new Uint8Array(signature))}`;
  };

  return { publicKeyJwk, sign };
};

test("verifies an active signed local license", async () => {
  const { publicKeyJwk, sign } = await createSigner();
  const token = await sign(basePayload);

  const result = await verifyLicenseToken(token, {
    publicKeyJwk,
    now: NOW,
    subtle: webcrypto.subtle,
  });

  assert.equal(result.ok, true);
  assert.equal(result.status, "active");
  assert.equal(result.payload.licenseId, "lic_2026_lab_001");
  assert.deepEqual(result.payload.features, ["local-library", "updates"]);
  assert.deepEqual(result.warnings, []);
});

test("decodeLicenseToken exposes payload but does not validate trust", async () => {
  const { sign } = await createSigner();
  const token = await sign(basePayload);
  const decoded = decodeLicenseToken(`  ${token}\n`);

  assert.equal(decoded.ok, true);
  assert.equal(decoded.payload.subject, "Acme Biology Lab");
  assert.equal(
    decoded.signingInput.startsWith(`${LICENSE_TOKEN_PREFIX}.`),
    true,
  );
  assert.ok(decoded.signatureBytes instanceof Uint8Array);
});

test("rejects tampered payloads even when the JSON still parses", async () => {
  const { publicKeyJwk, sign } = await createSigner();
  const token = await sign(basePayload);
  const [prefix, , signature] = token.split(".");
  const tampered = `${prefix}.${payloadPart({ ...basePayload, plan: "enterprise" })}.${signature}`;

  const result = await verifyLicenseToken(tampered, {
    publicKeyJwk,
    now: NOW,
    subtle: webcrypto.subtle,
  });

  assert.equal(result.ok, false);
  assert.equal(result.status, "invalid");
  assert.equal(result.reason, "signature-invalid");
});

test("reports expired and future licenses after signature validation", async () => {
  const { publicKeyJwk, sign } = await createSigner();
  const expiredToken = await sign({
    ...basePayload,
    expiresAt: "2025-01-01T00:00:00Z",
  });
  const futureToken = await sign({
    ...basePayload,
    issuedAt: "2026-07-01T00:00:00Z",
  });

  const expired = await verifyLicenseToken(expiredToken, {
    publicKeyJwk,
    now: NOW,
    subtle: webcrypto.subtle,
  });
  const future = await verifyLicenseToken(futureToken, {
    publicKeyJwk,
    now: NOW,
    subtle: webcrypto.subtle,
  });

  assert.equal(expired.ok, false);
  assert.equal(expired.status, "expired");
  assert.equal(expired.reason, "license-expired");
  assert.equal(future.ok, false);
  assert.equal(future.status, "not-yet-valid");
  assert.equal(future.reason, "license-not-yet-valid");
});

test("rejects a signed token for another audience", async () => {
  const { publicKeyJwk, sign } = await createSigner();
  const token = await sign({
    ...basePayload,
    audience: "clonebench-cloud-admin",
  });

  const result = await verifyLicenseToken(token, {
    publicKeyJwk,
    now: NOW,
    subtle: webcrypto.subtle,
  });

  assert.equal(result.ok, false);
  assert.equal(result.status, "invalid");
  assert.equal(result.reason, "audience-mismatch");
});

test("handles missing, malformed, and crypto-unavailable inputs explicitly", async () => {
  const { publicKeyJwk, sign } = await createSigner();
  const token = await sign(basePayload);

  assert.deepEqual(normalizeLicenseInput("\n abc \t"), "abc");
  assert.deepEqual(decodeLicenseToken(""), {
    ok: false,
    reason: "missing-token",
  });
  assert.deepEqual(decodeLicenseToken("not-a-license"), {
    ok: false,
    reason: "malformed-token",
  });

  const missing = await verifyLicenseToken("", {
    publicKeyJwk,
    now: NOW,
    subtle: webcrypto.subtle,
  });
  const unavailable = await verifyLicenseToken(token, {
    publicKeyJwk,
    now: NOW,
    subtle: null,
  });

  assert.equal(missing.status, "unregistered");
  assert.equal(missing.reason, "missing-token");
  assert.equal(unavailable.status, "invalid");
  assert.equal(unavailable.reason, "crypto-unavailable");
});

test("summarizeLicense warns for incomplete but signed-compatible payloads", () => {
  const summary = summarizeLicense(
    {
      audience: LICENSE_AUDIENCE,
      issuedAt: "2026-01-01T00:00:00Z",
    },
    { now: NOW },
  );

  assert.equal(summary.ok, true);
  assert.equal(summary.status, "active");
  assert.deepEqual(summary.warnings.sort(), [
    "missing-expires-at",
    "missing-license-id",
    "missing-subject",
  ]);
});
