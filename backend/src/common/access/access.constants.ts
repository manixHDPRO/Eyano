/**
 * Rôles à vue réseau : toutes les boutiques, l'entrepôt et le coffre, sans affectation.
 * Le comptable en fait partie (contrôle financier de tout le réseau) ; ses actions restent
 * limitées par ses permissions (aucune caisse, transfert ni inventaire).
 */
export const GLOBAL_SCOPE_ROLE_CODES = ["SUPER_ADMIN", "CENTRAL_ADMIN", "ACCOUNTANT"] as const;

export type GlobalScopeRoleCode = (typeof GLOBAL_SCOPE_ROLE_CODES)[number];

export const ACCESS_ERROR = {
  FORBIDDEN: "FORBIDDEN",
  STORE_SCOPE_DENIED: "STORE_SCOPE_DENIED",
  STORE_SCOPE_INVALID: "STORE_SCOPE_INVALID",
  STORE_SCOPE_REQUIRED: "STORE_SCOPE_REQUIRED",
  USER_POLICY: "USER_POLICY",
  ROLE_POLICY: "ROLE_POLICY",
} as const;

export const PROTECTED_SUPER_ADMIN_PERMISSION = "roles.manage";