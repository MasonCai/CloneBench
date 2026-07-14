import "./LicenseCenter.css";

import { Button, Icon, InputGroup, Spinner } from "@blueprintjs/core";
import { type FormEvent, useMemo, useState } from "react";

import { langFormat } from "@/lang";

import { licenseReasonKey, licenseStatusKey } from "../licenseLabels";
import {
  normalizeLicenseInput,
  verifyLicenseToken,
} from "../licenseManager.js";
import {
  canDisplayLicensePayload,
  clearLicenseToken,
  saveLicenseToken,
} from "../licenseState.js";
import type { LicensePayload, LicenseResult } from "../types";
import { useLicenseStatus } from "../useLicenseStatus";

const formatDate = (value?: string) => {
  if (!value) return langFormat("userLicense.field.empty");
  const ms = Date.parse(value);
  return Number.isFinite(ms)
    ? new Date(ms).toLocaleDateString()
    : langFormat("userLicense.field.empty");
};

const displayFields = (payload: LicensePayload) =>
  [
    {
      label: langFormat("userLicense.field.subject"),
      value: payload.subject,
    },
    { label: langFormat("userLicense.field.email"), value: payload.email },
    {
      label: langFormat("userLicense.field.plan"),
      value: payload.plan ?? langFormat("userLicense.field.community"),
    },
    {
      label: langFormat("userLicense.field.licenseId"),
      value: payload.licenseId,
    },
    {
      label: langFormat("userLicense.field.expires"),
      value: payload.expiresAt ? formatDate(payload.expiresAt) : undefined,
    },
    {
      label: langFormat("userLicense.field.devices"),
      value:
        typeof payload.maxDevices === "number"
          ? String(payload.maxDevices)
          : undefined,
    },
    {
      label: langFormat("userLicense.field.features"),
      value: payload.features?.length ? payload.features.join(", ") : undefined,
    },
  ].filter((field): field is { label: string; value: string } =>
    Boolean(field.value),
  );

const LicenseCenter = () => {
  const { result, checking } = useLicenseStatus();
  const [draft, setDraft] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [saving, setSaving] = useState(false);
  const fields = useMemo(
    () =>
      canDisplayLicensePayload(result) && result.payload
        ? displayFields(result.payload)
        : [],
    [result.payload, result.status],
  );

  const register = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalized = normalizeLicenseInput(draft);
    if (!normalized) return;

    setSaving(true);
    try {
      const verified = (await verifyLicenseToken(normalized)) as LicenseResult;
      if (!verified.ok) {
        window.toastr?.error?.(langFormat(licenseReasonKey(verified.reason)));
        return;
      }
      if (!saveLicenseToken(normalized)) {
        window.toastr?.error?.(langFormat("userLicense.toast.saveFailed"));
        return;
      }
      setDraft("");
      setRevealed(false);
      window.toastr?.success?.(langFormat("userLicense.toast.saved"));
    } finally {
      setSaving(false);
    }
  };

  const removeRegistration = () => {
    if (!clearLicenseToken()) {
      window.toastr?.error?.(langFormat("userLicense.toast.clearFailed"));
      return;
    }
    setDraft("");
    window.toastr?.info?.(langFormat("userLicense.toast.cleared"));
  };

  const busy = checking || saving;

  return (
    <main className="ibf-license-center">
      <header className="ibf-license-center__header">
        <div>
          <span className="ibf-license-center__eyebrow">
            {langFormat("userLicense.eyebrow")}
          </span>
          <h1>{langFormat("userLicense.title")}</h1>
          <p>{langFormat("userLicense.lead")}</p>
        </div>
      </header>

      <div className="ibf-license-center__content">
        <section
          className={`ibf-license-center__status is-${result.status}`}
          aria-live="polite"
        >
          <div className="ibf-license-center__status-icon" aria-hidden="true">
            {checking ? (
              <Spinner size={22} />
            ) : (
              <Icon icon="shield" size={22} />
            )}
          </div>
          <div>
            <span className="ibf-license-center__status-label">
              {checking
                ? langFormat("userLicense.status.checking")
                : langFormat(licenseStatusKey(result.status))}
            </span>
            <h2>{langFormat("userLicense.heading")}</h2>
            <p>
              {checking
                ? langFormat("userLicense.checking")
                : langFormat(licenseReasonKey(result.reason))}
            </p>
          </div>
        </section>

        <section className="ibf-license-center__promise">
          <Icon icon="offline" size={18} aria-hidden="true" />
          <div>
            <h2>{langFormat("userLicense.core.title")}</h2>
            <p>{langFormat("userLicense.core.body")}</p>
          </div>
        </section>

        {fields.length ? (
          <section className="ibf-license-center__section">
            <div className="ibf-license-center__section-heading">
              <h2>{langFormat("userLicense.details.title")}</h2>
            </div>
            <div className="ibf-license-center__grid">
              {fields.map((field) => (
                <div className="ibf-license-center__field" key={field.label}>
                  <span>{field.label}</span>
                  <strong>{field.value}</strong>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <section className="ibf-license-center__section">
          <div className="ibf-license-center__section-heading">
            <h2>{langFormat("userLicense.activation.title")}</h2>
            <p>{langFormat("userLicense.activation.body")}</p>
          </div>
          <form className="ibf-license-center__form" onSubmit={register}>
            <label htmlFor="clonebench-license-token">
              {langFormat("userLicense.token")}
            </label>
            <InputGroup
              id="clonebench-license-token"
              value={draft}
              type={revealed ? "text" : "password"}
              autoComplete="off"
              spellCheck={false}
              disabled={busy}
              placeholder={langFormat("userLicense.token.placeholder")}
              onChange={(event) => setDraft(event.currentTarget.value)}
              rightElement={
                <Button
                  minimal
                  type="button"
                  icon={revealed ? "eye-off" : "eye-open"}
                  title={langFormat(
                    revealed
                      ? "userLicense.token.hide"
                      : "userLicense.token.show",
                  )}
                  aria-label={langFormat(
                    revealed
                      ? "userLicense.token.hide"
                      : "userLicense.token.show",
                  )}
                  onClick={() => setRevealed((value) => !value)}
                />
              }
            />
            <div className="ibf-license-center__actions">
              {result.status !== "unregistered" ? (
                <Button
                  minimal
                  type="button"
                  icon="trash"
                  disabled={busy}
                  onClick={removeRegistration}
                >
                  {langFormat("userLicense.clear")}
                </Button>
              ) : null}
              <Button
                intent="primary"
                type="submit"
                icon="key"
                loading={saving}
                disabled={busy || !normalizeLicenseInput(draft)}
              >
                {langFormat("userLicense.save")}
              </Button>
            </div>
          </form>
          <div className="ibf-license-center__note">
            <Icon icon="lock" size={14} aria-hidden="true" />
            <span>{langFormat("userLicense.protection.body")}</span>
          </div>
        </section>
      </div>
    </main>
  );
};

export default LicenseCenter;
