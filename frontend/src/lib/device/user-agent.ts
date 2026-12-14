/**
 * Lecture d'un agent utilisateur (« Mozilla/5.0 (Windows NT 10.0…) ») en informations compréhensibles :
 * navigateur, système, type d'appareil. Partagé par le journal d'audit et l'historique des connexions.
 */
export type DeviceKind = "computer" | "phone" | "tablet" | "app" | "tool" | "unknown";

export type ParsedUserAgent = {
  browser: string | null;
  browserVersion: string | null;
  os: string | null;
  osVersion: string | null;
  kind: DeviceKind;
};

const KIND_LABELS: Record<DeviceKind, string> = {
  computer: "Ordinateur",
  phone: "Téléphone",
  tablet: "Tablette",
  app: "Application mobile",
  tool: "Script ou outil technique",
  unknown: "Appareil non identifié",
};

function major(version: string | undefined): string | null {
  return version ? version.split(/[._]/)[0] ?? null : null;
}

export function parseUserAgent(userAgent: string | null): ParsedUserAgent | null {
  const ua = userAgent?.trim();
  if (!ua) return null;

  let browser: string | null = null;
  let browserVersion: string | null = null;
  const pick = (name: string, pattern: RegExp) => {
    const match = ua.match(pattern);
    if (match && !browser) {
      browser = name;
      browserVersion = major(match[1]);
    }
  };
  pick("Edge", /Edg(?:A|iOS)?\/([\d.]+)/);
  pick("Opera", /OPR\/([\d.]+)/);
  pick("Samsung Internet", /SamsungBrowser\/([\d.]+)/);
  pick("Firefox", /(?:Firefox|FxiOS)\/([\d.]+)/);
  pick("Chrome", /(?:Chrome|CriOS)\/([\d.]+)/);
  if (!browser && /Safari\//.test(ua)) pick("Safari", /Version\/([\d.]+)/);

  let os: string | null = null;
  let osVersion: string | null = null;
  const windows = ua.match(/Windows NT ([\d.]+)/);
  const android = ua.match(/Android ([\d.]+)/);
  const ios = ua.match(/(?:iPhone|CPU) OS ([\d_]+)/);
  const mac = ua.match(/Mac OS X ([\d_]+)/);
  if (windows) {
    os = "Windows";
    osVersion = windows[1] === "10.0" ? "10 ou 11" : windows[1] === "6.3" ? "8.1" : windows[1] === "6.1" ? "7" : null;
  } else if (android) {
    os = "Android";
    osVersion = major(android[1]);
  } else if (/iPhone|iPad|iPod/.test(ua)) {
    os = /iPad/.test(ua) ? "iPadOS" : "iOS";
    osVersion = major(ios?.[1]);
  } else if (mac) {
    os = "macOS";
  } else if (/CrOS/.test(ua)) {
    os = "ChromeOS";
  } else if (/Linux/.test(ua)) {
    os = "Linux";
  }

  let kind: DeviceKind = "unknown";
  if (/okhttp|Dart\/|Expo|ReactNative|CFNetwork/i.test(ua)) kind = "app";
  else if (/curl|PostmanRuntime|axios|node-fetch|undici|python-requests|jest/i.test(ua)) kind = "tool";
  else if (/iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) kind = "tablet";
  else if (/Mobile|iPhone|Android/.test(ua)) kind = "phone";
  else if (os) kind = "computer";

  return { browser, browserVersion, os, osVersion, kind };
}

export function deviceKindLabel(kind: DeviceKind): string {
  return KIND_LABELS[kind];
}

/** Libellé court : « Chrome sur Windows », « Application mobile », « Appareil non identifié ». */
export function deviceSummary(userAgent: string | null): string | null {
  const parsed = parseUserAgent(userAgent);
  if (!parsed) return null;
  if (parsed.kind === "app" || parsed.kind === "tool") return KIND_LABELS[parsed.kind];
  if (parsed.browser && parsed.os) return `${parsed.browser} sur ${parsed.os}`;
  return parsed.browser ?? parsed.os ?? KIND_LABELS.unknown;
}
