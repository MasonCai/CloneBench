import type { LicenseStatus } from "./types";

export const licenseStatusKey = (status: LicenseStatus) => {
  switch (status) {
    case "active":
      return "userLicense.status.active";
    case "expired":
      return "userLicense.status.expired";
    case "not-yet-valid":
      return "userLicense.status.future";
    case "invalid":
      return "userLicense.status.invalid";
    case "unregistered":
    default:
      return "userLicense.status.community";
  }
};

export const licenseReasonKey = (reason?: string) => {
  switch (reason) {
    case undefined:
      return "userLicense.reason.active";
    case "audience-mismatch":
      return "userLicense.reason.audience";
    case "crypto-unavailable":
      return "userLicense.reason.crypto";
    case "invalid-expires-at":
    case "invalid-issued-at":
      return "userLicense.reason.date";
    case "license-expired":
      return "userLicense.reason.expired";
    case "license-not-yet-valid":
      return "userLicense.reason.future";
    case "malformed-token":
    case "payload-not-object":
      return "userLicense.reason.malformed";
    case "signature-check-failed":
    case "signature-invalid":
      return "userLicense.reason.signature";
    case "missing-token":
    default:
      return "userLicense.reason.none";
  }
};
