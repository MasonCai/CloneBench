import "./UserLicenseDialog.css";

import { Button, Dialog, Spinner } from "@blueprintjs/core";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  normalizeLicenseInput,
  verifyLicenseToken,
} from "@/features/licensing/licenseManager.js";
import { langFormat } from "@/lang";

const LICENSE_STORAGE_KEY = "ibioflow.licenseToken.v1";

type LicenseStatus =
  | "unregistered"
  | "active"
  | "expired"
  | "not-yet-valid"
  | "invalid";

type LicensePayload = {
  licenseId?: string;
  subject?: string;
  email?: string;
  plan?: string;
  issuedAt?: string;
  expiresAt?: string;
  features?: string[];
  maxDevices?: number;
};

type LicenseResult = {
  ok: boolean;
  status: LicenseStatus;
  payload: LicensePayload | null;
  reason?: string;
  warnings: string[];
};

const DialogBox = Dialog as unknown as (props: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  icon: string;
  className: string;
  children: ReactNode;
}) => JSX.Element;

const EMPTY_RESULT: LicenseResult = {
  ok: false,
  status: "unregistered",
  payload: null,
  reason: "missing-token",
  warnings: [],
};

const statusKey = (status: LicenseStatus) => {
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

const reasonKey = (reason?: string) => {
  switch (reason) {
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

const formatDate = (value?: string) => {
  if (!value) return langFormat("userLicense.field.empty");
  const ms = Date.parse(value);
  return Number.isFinite(ms)
    ? new Date(ms).toLocaleDateString()
    : langFormat("userLicense.field.empty");
};

const getStoredToken = () => {
  try {
    return localStorage.getItem(LICENSE_STORAGE_KEY) ?? "";
  } catch {
    return "";
  }
};

const setStoredToken = (token: string) => {
  try {
    localStorage.setItem(LICENSE_STORAGE_KEY, token);
  } catch {
    // Browser storage may be unavailable in privacy-restricted contexts.
  }
};

const clearStoredToken = () => {
  try {
    localStorage.removeItem(LICENSE_STORAGE_KEY);
  } catch {
    // Browser storage may be unavailable in privacy-restricted contexts.
  }
};

const UserLicenseDialog = ({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) => {
  const [token, setToken] = useState("");
  const [result, setResult] = useState<LicenseResult>(EMPTY_RESULT);
  const [checking, setChecking] = useState(false);

  const runVerification = useCallback(async (nextToken: string) => {
    const normalized = normalizeLicenseInput(nextToken);
    if (!normalized) {
      setResult(EMPTY_RESULT);
      return EMPTY_RESULT;
    }

    setChecking(true);
    try {
      const next = (await verifyLicenseToken(normalized)) as LicenseResult;
      setResult(next);
      return next;
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const stored = getStoredToken();
    setToken(stored);
    void runVerification(stored);
  }, [isOpen, runVerification]);

  const payload = result.payload;
  const features = useMemo(() => {
    if (!payload?.features?.length)
      return langFormat("userLicense.field.empty");
    return payload.features.join(", ");
  }, [payload]);

  const fields = [
    {
      label: langFormat("userLicense.field.subject"),
      value: payload?.subject ?? langFormat("userLicense.field.empty"),
    },
    {
      label: langFormat("userLicense.field.email"),
      value: payload?.email ?? langFormat("userLicense.field.empty"),
    },
    {
      label: langFormat("userLicense.field.plan"),
      value: payload?.plan ?? langFormat("userLicense.field.community"),
    },
    {
      label: langFormat("userLicense.field.licenseId"),
      value: payload?.licenseId ?? langFormat("userLicense.field.empty"),
    },
    {
      label: langFormat("userLicense.field.expires"),
      value: formatDate(payload?.expiresAt),
    },
    {
      label: langFormat("userLicense.field.devices"),
      value:
        typeof payload?.maxDevices === "number"
          ? String(payload.maxDevices)
          : langFormat("userLicense.field.empty"),
    },
    {
      label: langFormat("userLicense.field.features"),
      value: features,
    },
  ];

  const verifyNow = async () => {
    const next = await runVerification(token);
    if (next.ok) {
      window.toastr?.success?.(langFormat("userLicense.toast.verified"));
    } else if (next.status === "unregistered") {
      window.toastr?.info?.(langFormat("userLicense.toast.community"));
    } else {
      window.toastr?.error?.(langFormat(reasonKey(next.reason)));
    }
  };

  const saveToken = async () => {
    const next = await runVerification(token);
    if (!next.ok) {
      window.toastr?.error?.(langFormat(reasonKey(next.reason)));
      return;
    }
    setStoredToken(normalizeLicenseInput(token));
    window.toastr?.success?.(langFormat("userLicense.toast.saved"));
  };

  const clearToken = () => {
    clearStoredToken();
    setToken("");
    setResult(EMPTY_RESULT);
    window.toastr?.info?.(langFormat("userLicense.toast.cleared"));
  };

  return (
    <DialogBox
      isOpen={isOpen}
      onClose={onClose}
      title={langFormat("userLicense.title")}
      icon="key"
      className="ibf-user-license"
    >
      <div className="ibf-user-license__body">
        <section
          className={`ibf-user-license__status ibf-user-license__status--${result.status}`}
        >
          <div>
            <span className="ibf-user-license__badge">
              {checking
                ? langFormat("userLicense.status.checking")
                : langFormat(statusKey(result.status))}
            </span>
            <h3>{langFormat("userLicense.heading")}</h3>
            <p>
              {checking
                ? langFormat("userLicense.checking")
                : langFormat(reasonKey(result.reason))}
            </p>
          </div>
          {checking ? <Spinner size={22} /> : null}
        </section>

        <div className="ibf-user-license__grid">
          {fields.map((field) => (
            <div className="ibf-user-license__field" key={field.label}>
              <span>{field.label}</span>
              <strong>{field.value}</strong>
            </div>
          ))}
        </div>

        <label className="ibf-user-license__token">
          <span>{langFormat("userLicense.token")}</span>
          <textarea
            value={token}
            spellCheck={false}
            placeholder={langFormat("userLicense.token.placeholder")}
            onChange={(event) => setToken(event.currentTarget.value)}
          />
        </label>

        <div className="ibf-user-license__actions">
          <Button
            icon="tick"
            loading={checking}
            disabled={checking}
            onClick={() => void verifyNow()}
          >
            {langFormat("userLicense.verify")}
          </Button>
          <Button
            intent="primary"
            icon="floppy-disk"
            loading={checking}
            disabled={checking || !normalizeLicenseInput(token)}
            onClick={() => void saveToken()}
          >
            {langFormat("userLicense.save")}
          </Button>
          <Button icon="trash" minimal disabled={checking} onClick={clearToken}>
            {langFormat("userLicense.clear")}
          </Button>
        </div>

        <div className="ibf-user-license__note">
          <strong>{langFormat("userLicense.protection.title")}</strong>
          <span>{langFormat("userLicense.protection.body")}</span>
        </div>
      </div>
    </DialogBox>
  );
};

export default UserLicenseDialog;
