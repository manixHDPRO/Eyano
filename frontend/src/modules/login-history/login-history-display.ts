import type { LoginHistoryItem } from "../../lib/api/types";
import { deviceKindLabel, parseUserAgent } from "../../lib/device/user-agent";

export function loginActorLabel(item: LoginHistoryItem): string {
  if (item.user) {
    return `${item.user.firstName} ${item.user.lastName}`.trim() || item.user.email;
  }
  return "Identité inconnue";
}

export function loginActorSecondary(item: LoginHistoryItem): string | null {
  if (item.user) {
    return item.user.email;
  }
  return "Adresse e-mail sans compte";
}

export function loginOutcomeLabel(success: boolean): string {
  return success ? "Connexion réussie" : "Connexion refusée";
}

export function loginOutcomeTone(success: boolean): "success" | "danger" {
  return success ? "success" : "danger";
}

export function formatLoginWhen(iso: string): string {
  try {
    const date = new Date(iso);
    return new Intl.DateTimeFormat("fr-FR", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(date);
  } catch {
    return iso;
  }
}

export function parseClientHint(userAgent: string | null): { browser: string; os: string } {
  const parsed = parseUserAgent(userAgent);
  if (!parsed) {
    return { browser: "-", os: "-" };
  }
  if (parsed.kind === "app" || parsed.kind === "tool") {
    return { browser: deviceKindLabel(parsed.kind), os: parsed.os ?? "-" };
  }
  return { browser: parsed.browser ?? "Navigateur", os: parsed.os ?? "Système" };
}
