import { clearAccessToken, setAccessToken } from "../auth/session-store";
import { canAccessAdmin } from "../navigation/admin-access";
import { apiRequest } from "./client";
import type { AuthResponse, AuthUser, MeResponse } from "./types";

export async function login(email: string, password: string): Promise<AuthResponse> {
  const session = await apiRequest<AuthResponse>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
    skipAuthRefresh: true,
  });
  setAccessToken(session.accessToken);
  return session;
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
