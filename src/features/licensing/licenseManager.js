// CloneBench local license verification contract.
//
// UI/runtime contract:
//   verifyLicenseToken(token, opts?) -> Promise<{
//     ok:boolean,
//     status:"unregistered"|"active"|"expired"|"not-yet-valid"|"invalid",
//     payload:object|null,
//     reason?:string,
//     warnings:string[]
//   }>
//   decodeLicenseToken(token) -> { ok:boolean, payload?:object, reason?:string }
//   summarizeLicense(payload, opts?) -> { status, reason?:string, warnings:string[] }
//
// Token geometry:
//   clonebench-license-v1.<base64url(JSON payload)>.<base64url(ECDSA signature)>
//
// The signature covers the exact "prefix.payload" bytes. The app ships only a
// public P-256 key; private signing keys must never be embedded in the client.
// This is a local-first registration foundation, not unbreakable DRM. Durable
// product protection should be layered with signed installers, signed updater
// manifests, and optional server-side entitlements for cloud/AI/order features.

export const LICENSE_TOKEN_PREFIX = "clonebench-license-v1";
export const LICENSE_AUDIENCE = "clonebench-desktop";

export const DEFAULT_LICENSE_PUBLIC_KEY_JWK = Object.freeze({
  kty: "EC",
  crv: "P-256",
  x: "SbaU3ZsLovnSmQMeiJKtMfTBCT83mc5A0ofmQ5CXzXU",
  y: "c4j6DtpPFQlZ3frUFBmh_H-rAa5ITrjG6wHCA3T6D4I",
  ext: true,
  key_ops: ["verify"],
});

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export const normalizeLicenseInput = (token) =>
  typeof token === "string" ? token.trim() : "";

const base64urlToBase64 = (value) => {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  return normalized.padEnd(
    normalized.length + ((4 - (normalized.length % 4)) % 4),
    "=",
  );
};

const base64ToBytes = (base64) => {
  const bufferCtor = globalThis.Buffer;
  if (typeof bufferCtor !== "undefined") {
    return Uint8Array.from(bufferCtor.from(base64, "base64"));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
};

const base64urlToBytes = (value) => {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) {
    throw new Error("invalid-base64url");
  }
  return base64ToBytes(base64urlToBase64(value));
};

const parseJsonObject = (bytes) => {
  const parsed = JSON.parse(textDecoder.decode(bytes));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("payload-not-object");
  }
  return parsed;
};

const parseDateMs = (value) => {
  if (typeof value !== "string" || value.trim() === "") return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
};

const reasonResult = (status, reason, payload = null, warnings = []) => ({
  ok: false,
  status,
  payload,
  reason,
  warnings,
});

export const decodeLicenseToken = (rawToken) => {
  const token = normalizeLicenseInput(rawToken);
  if (!token) return { ok: false, reason: "missing-token" };

  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== LICENSE_TOKEN_PREFIX) {
    return { ok: false, reason: "malformed-token" };
  }

  const [, payloadPart, signaturePart] = parts;
  if (!payloadPart || !signaturePart) {
    return { ok: false, reason: "malformed-token" };
  }

  try {
    const payload = parseJsonObject(base64urlToBytes(payloadPart));
    const signatureBytes = base64urlToBytes(signaturePart);
    return {
      ok: true,
      payload,
      signingInput: `${LICENSE_TOKEN_PREFIX}.${payloadPart}`,
      signatureBytes,
    };
  } catch (error) {
    return {
      ok: false,
      reason:
        error instanceof Error && error.message === "payload-not-object"
          ? "payload-not-object"
          : "malformed-token",
    };
  }
};

export const summarizeLicense = (payload, { now = new Date() } = {}) => {
  if (!payload) {
    return {
      ok: false,
      status: "unregistered",
      payload: null,
      reason: "missing-token",
      warnings: [],
    };
  }

  const warnings = [];
  if (payload.audience && payload.audience !== LICENSE_AUDIENCE) {
    return reasonResult("invalid", "audience-mismatch", payload, warnings);
  }

  const nowMs = now instanceof Date ? now.getTime() : Date.parse(String(now));
  if (!Number.isFinite(nowMs)) {
    return reasonResult("invalid", "invalid-current-date", payload, warnings);
  }

  if (payload.issuedAt) {
    const issuedAtMs = parseDateMs(payload.issuedAt);
    if (issuedAtMs === null) {
      return reasonResult("invalid", "invalid-issued-at", payload, warnings);
    }
    if (issuedAtMs > nowMs) {
      return reasonResult(
        "not-yet-valid",
        "license-not-yet-valid",
        payload,
        warnings,
      );
    }
  } else {
    warnings.push("missing-issued-at");
  }

  if (payload.expiresAt) {
    const expiresAtMs = parseDateMs(payload.expiresAt);
    if (expiresAtMs === null) {
      return reasonResult("invalid", "invalid-expires-at", payload, warnings);
    }
    if (expiresAtMs < nowMs) {
      return reasonResult("expired", "license-expired", payload, warnings);
    }
  } else {
    warnings.push("missing-expires-at");
  }

  if (!payload.licenseId) warnings.push("missing-license-id");
  if (!payload.subject) warnings.push("missing-subject");
  if (payload.features && !Array.isArray(payload.features)) {
    return reasonResult("invalid", "invalid-features", payload, warnings);
  }

  return {
    ok: true,
    status: "active",
    payload,
    warnings,
  };
};

export const verifyLicenseToken = async (
  rawToken,
  {
    publicKeyJwk = DEFAULT_LICENSE_PUBLIC_KEY_JWK,
    now = new Date(),
    subtle,
  } = {},
) => {
  const decoded = decodeLicenseToken(rawToken);
  if (!decoded.ok) {
    return reasonResult(
      decoded.reason === "missing-token" ? "unregistered" : "invalid",
      decoded.reason,
      null,
      [],
    );
  }

  const subtleApi =
    subtle === undefined
      ? globalThis.crypto && globalThis.crypto.subtle
      : subtle;
  if (!subtleApi) {
    return reasonResult("invalid", "crypto-unavailable", decoded.payload, []);
  }

  let signatureValid = false;
  try {
    const key = await subtleApi.importKey(
      "jwk",
      publicKeyJwk,
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["verify"],
    );
    signatureValid = await subtleApi.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      decoded.signatureBytes,
      textEncoder.encode(decoded.signingInput),
    );
  } catch {
    return reasonResult(
      "invalid",
      "signature-check-failed",
      decoded.payload,
      [],
    );
  }

  if (!signatureValid) {
    return reasonResult("invalid", "signature-invalid", decoded.payload, []);
  }

  const summary = summarizeLicense(decoded.payload, { now });
  return {
    ...summary,
    payload: decoded.payload,
  };
};
