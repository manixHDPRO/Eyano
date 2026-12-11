import { apiRequest } from "./client";

export type PublicBranding = {
  legalName: string;
  logoUrl: string | null;
  authBackgroundUrl: string | null;
  idleLockMinutes: number;
};

export function fetchPublicBranding(): Promise<PublicBranding> {
  return apiRequest("/settings/branding", { skipAuthRefresh: true });
}

export function uploadBrandingLogo(file: File): Promise<PublicBranding> {
  const body = new FormData();
  body.append("file", file);
  return apiRequest("/settings/branding/logo", { method: "POST", body });
}

export function clearBrandingLogo(): Promise<PublicBranding> {
  return apiRequest("/settings/branding/logo", { method: "DELETE" });
}

export function uploadAuthBackground(file: File): Promise<PublicBranding> {
  const body = new FormData();
  body.append("file", file);
  return apiRequest("/settings/branding/auth-background", { method: "POST", body });
}

export function clearAuthBackground(): Promise<PublicBranding> {
  return apiRequest("/settings/branding/auth-background", { method: "DELETE" });
}
