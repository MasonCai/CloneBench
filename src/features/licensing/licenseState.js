import { normalizeLicenseInput, verifyLicenseToken } from "./licenseManager.js";

export const LICENSE_STORAGE_KEY = "ibioflow.licenseToken.v1";
export const LICENSE_CHANGED_EVENT = "clonebench:license-changed";

const defaultStorage = () => {
  try {
    return globalThis.localStorage;
  } catch {
    return null;
  }
};

const defaultEventTarget = () => globalThis.window ?? null;

export const loadLicenseToken = ({ storage = defaultStorage() } = {}) => {
  try {
    return normalizeLicenseInput(storage?.getItem(LICENSE_STORAGE_KEY) ?? "");
  } catch {
    return "";
  }
};

const notifyLicenseChanged = (eventTarget = defaultEventTarget()) => {
  try {
    eventTarget?.dispatchEvent(new Event(LICENSE_CHANGED_EVENT));
  } catch {
    // Non-browser tests and privacy-restricted runtimes may not expose Event.
  }
};

export const saveLicenseToken = (
  token,
  { storage = defaultStorage(), eventTarget = defaultEventTarget() } = {},
) => {
  const normalized = normalizeLicenseInput(token);
  if (!normalized) return false;
  try {
    storage?.setItem(LICENSE_STORAGE_KEY, normalized);
    notifyLicenseChanged(eventTarget);
    return true;
  } catch {
    return false;
  }
};

export const clearLicenseToken = ({
  storage = defaultStorage(),
  eventTarget = defaultEventTarget(),
} = {}) => {
  try {
    storage?.removeItem(LICENSE_STORAGE_KEY);
    notifyLicenseChanged(eventTarget);
    return true;
  } catch {
    return false;
  }
};

export const readStoredLicense = async ({ storage, ...verifyOptions } = {}) =>
  verifyLicenseToken(loadLicenseToken({ storage }), verifyOptions);

export const canDisplayLicensePayload = (result) =>
  Boolean(
    result?.payload &&
      ["active", "expired", "not-yet-valid"].includes(result.status),
  );

export const subscribeLicenseChanges = (
  listener,
  { eventTarget = defaultEventTarget() } = {},
) => {
  if (!eventTarget?.addEventListener) return () => {};

  const onStorage = (event) => {
    if (!event?.key || event.key === LICENSE_STORAGE_KEY) listener();
  };
  eventTarget.addEventListener(LICENSE_CHANGED_EVENT, listener);
  eventTarget.addEventListener("storage", onStorage);
  return () => {
    eventTarget.removeEventListener(LICENSE_CHANGED_EVENT, listener);
    eventTarget.removeEventListener("storage", onStorage);
  };
};
