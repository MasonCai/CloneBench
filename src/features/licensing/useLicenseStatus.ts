import { useCallback, useEffect, useState } from "react";

import { readStoredLicense, subscribeLicenseChanges } from "./licenseState.js";
import type { LicenseResult } from "./types";

export const EMPTY_LICENSE_RESULT: LicenseResult = {
  ok: false,
  status: "unregistered",
  payload: null,
  reason: "missing-token",
  warnings: [],
};

export const useLicenseStatus = () => {
  const [result, setResult] = useState<LicenseResult>(EMPTY_LICENSE_RESULT);
  const [checking, setChecking] = useState(true);

  const refresh = useCallback(async () => {
    setChecking(true);
    try {
      setResult((await readStoredLicense()) as LicenseResult);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    return subscribeLicenseChanges(() => void refresh());
  }, [refresh]);

  return { result, checking, refresh };
};
