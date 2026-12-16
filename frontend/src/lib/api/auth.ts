import { clearAccessToken, setAccessToken } from "../auth/session-store";
import { canAccessAdmin } from "../navigation/admin-access";
import { apiRequest } from "./client";
import type {
  AuthResponse,
  AuthUser,
  MeResponse,
  TwoFactorChallenge,
  TwoFactorSetup,
  TwoFactorStatus,
} from "./types";

/** Étape 1 : la session est ouverte, ou un code de vérification est demandé. */
export async function login(email: string, password: string): Promise<AuthResponse | TwoFactorChallenge> {
  const result = await apiRequest<AuthResponse | TwoFactorChallenge>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
    skipAuthRefresh: true,
  });
  if ("twoFactorRequired" in result) {
    return result;
  }
  setAccessToken(result.accessToken);
  return result;
}

/** Étape 2 : code de l'application (6 chiffres) ou code de secours. */
export async function verifyLoginCode(challengeToken: string, code: string): Promise<AuthResponse> {
  const session = await apiRequest<AuthResponse>("/auth/login/two-factor", {
    method: "POST",
    body: JSON.stringify({ challengeToken, code }),
    skipAuthRefresh: true,
  });
  setAccessToken(session.accessToken);
  return session;
}

export function fetchTwoFactorStatus(): Promise<TwoFactorStatus> {
  return apiRequest("/auth/two-factor");
}

export function startTwoFactorSetup(password: string): Promise<TwoFactorSetup> {
  return apiRequest("/auth/two-factor/setup", { method: "POST", body: JSON.stringify({ password }) });
}

export function enableTwoFactor(code: string): Promise<{ recoveryCodes: string[] }> {
  return apiRequest("/auth/two-factor/enable", { method: "POST", body: JSON.stringify({ code }) });
}

export function disableTwoFactor(password: string, code: string): Promise<void> {
  return apiRequest("/auth/two-factor/disable", { method: "POST", body: JSON.stringify({ password, code }) });
}

export function renewRecoveryCodes(code: string): Promise<{ recoveryCodes: string[] }> {
  return apiRequest("/auth/two-factor/recovery-codes", { method: "POST", body: JSON.stringify({ code }) });
}

export async function logout(): Promise<void> {
  try {
    await apiRequest<void>("/auth/logout", { method: "POST" });
  } finally {
    clearAccessToken();
  }
}

export async function fetchCurrentUser(): Promise<AuthUser> {
  const payload = await apiRequest<MeResponse>("/auth/me");
  return payload.user;
}

export function homePathForRole(roleCode: string): string {
  return roleCode === "CASHIER" ? "/pos" : "/admin";
}

/**
 * Cible après connexion : l’accueil du rôle, sauf deep-link admin autorisé.
 * Un `from=/pos` ne doit pas détourner un admin de son espace.
 */
export function resolvePostLoginPath(user: AuthUser, from?: string | null): string {
  const home = homePathForRole(user.role.code);
  if (!from || from === "/" || from === "/login") {
    return home;
  }

  const adminAllowed = canAccessAdmin(user);
  if (!adminAllowed) {
    return from.startsWith("/admin") ? "/pos" : from.startsWith("/pos") ? from : "/pos";
  }

  if (from.startsWith("/admin")) {
    return from;
  }

  // Admin : ne pas rester bloqué sur le POS après une redirection caissière / URL /pos.
  if (from === "/pos" || from.startsWith("/pos/")) {
    return home;
  }

  return from;
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await apiRequest<void>("/auth/change-password", {
    method: "POST",
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}
