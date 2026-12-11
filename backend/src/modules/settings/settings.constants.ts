export const SETTINGS_ERROR = {
  UNKNOWN_KEY: "SETTINGS_UNKNOWN_KEY",
  FORBIDDEN_CRITICAL: "SETTINGS_FORBIDDEN_CRITICAL",
  READ_ONLY: "SETTINGS_READ_ONLY",
  INVALID_VALUE: "SETTINGS_INVALID_VALUE",
  BRANDING_REQUIRED: "SETTINGS_BRANDING_REQUIRED",
  BRANDING_INVALID: "SETTINGS_BRANDING_INVALID",
  BRANDING_TOO_LARGE: "SETTINGS_BRANDING_TOO_LARGE",
} as const;

/** Clés non modifiables via PATCH (invariants ou gérées par upload dédié). */
export const SETTING_READ_ONLY_KEYS = new Set<string>([
  "stock.block_when_insufficient",
  "company.logo_path",
  "company.auth_background_path",
]);

export const SETTING_COMPANY_LOGO_PATH = "company.logo_path";
export const SETTING_COMPANY_AUTH_BACKGROUND_PATH = "company.auth_background_path";
export const SETTING_COMPANY_LEGAL_NAME = "company.legal_name";
export const SETTING_SECURITY_IDLE_LOCK_MINUTES = "security.idle_lock_minutes";

export const BRANDING_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const BRANDING_IMAGE_MIME = ["image/jpeg", "image/png", "image/webp"] as const;

export const SETTINGS_GROUP_ORDER = [
  "commercial",
  "stock",
  "security",
  "cash",
  "notifications",
  "technical",
] as const;