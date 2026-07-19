export type LicenseStatus =
  | "unregistered"
  | "active"
  | "expired"
  | "not-yet-valid"
  | "invalid";

export type LicensePayload = {
  licenseId?: string;
  subject?: string;
  email?: string;
  plan?: string;
  issuedAt?: string;
  expiresAt?: string;
  features?: string[];
  maxDevices?: number;
};

export type LicenseResult = {
  ok: boolean;
  status: LicenseStatus;
  payload: LicensePayload | null;
  reason?: string;
  warnings: string[];
};
