export const AUTH_SETTING_KEYS = {
  accessTtlMinutes: "security.session_access_ttl_min",
  refreshTtlHours: "security.session_refresh_ttl_hours",
  maxFailedLogins: "security.max_failed_logins",
  lockMinutes: "security.lock_minutes",
  twoFactorRequiredForAll: "security.two_factor_required_for_all",
} as const;

/** Rôles pour lesquels la double authentification est toujours obligatoire. */
export const TWO_FACTOR_REQUIRED_ROLES: readonly string[] = ["SUPER_ADMIN", "CENTRAL_ADMIN"];

/** Durée de l'étape « code de vérification » après un mot de passe correct. */
export const TWO_FACTOR_CHALLENGE_TTL_SECONDS = 5 * 60;

export const AUTH_ERROR = {
  INVALID_CREDENTIALS: "INVALID_CREDENTIALS",
  ACCOUNT_LOCKED: "ACCOUNT_LOCKED",
  ACCOUNT_INACTIVE: "ACCOUNT_INACTIVE",
  UNAUTHORIZED: "UNAUTHORIZED",
  TOKEN_EXPIRED: "TOKEN_EXPIRED",
  TOKEN_SUPERSEDED: "TOKEN_SUPERSEDED",
  REFRESH_INVALID: "REFRESH_INVALID",
  REFRESH_REUSE: "REFRESH_REUSE",
  CURRENT_PASSWORD_INVALID: "CURRENT_PASSWORD_INVALID",
  TWO_FACTOR_SETUP_REQUIRED: "TWO_FACTOR_SETUP_REQUIRED",
  TWO_FACTOR_CHALLENGE_INVALID: "TWO_FACTOR_CHALLENGE_INVALID",
  TWO_FACTOR_CODE_INVALID: "TWO_FACTOR_CODE_INVALID",
  TWO_FACTOR_ALREADY_ENABLED: "TWO_FACTOR_ALREADY_ENABLED",
  TWO_FACTOR_NOT_ENABLED: "TWO_FACTOR_NOT_ENABLED",
  TWO_FACTOR_SETUP_NOT_STARTED: "TWO_FACTOR_SETUP_NOT_STARTED",
  TWO_FACTOR_REQUIRED_BY_POLICY: "TWO_FACTOR_REQUIRED_BY_POLICY",
} as const;
