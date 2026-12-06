import type { CorsOptions } from "@nestjs/common/interfaces/external/cors-options.interface";

export function parseCorsOrigins(raw: string): string[] {
  return raw
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
}

export type CorsRuntimeConfig = {
  nodeEnv: string;
  corsOrigin: string;
};

export function isOriginAllowed(origin: string | undefined, allowed: string[], nodeEnv: string): boolean {
  const isProduction = nodeEnv === "production";
  if (!origin) {
    return !isProduction;
  }
  return allowed.includes(origin);
}

export function buildHttpCorsOptions(config: CorsRuntimeConfig): CorsOptions {
  const allowed = parseCorsOrigins(config.corsOrigin);
  const isProduction = config.nodeEnv === "production";

  return {
    credentials: true,
    methods: ["GET", "HEAD", "PUT", "PATCH", "POST", "DELETE", "OPTIONS"],
    allowedHeaders: ["Accept", "Authorization", "Content-Type"],
    origin: (origin, callback) => {
      if (isOriginAllowed(origin, allowed, config.nodeEnv)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
  };
}

/** Options CORS Socket.IO (liste blanche, jamais `origin: true` en production). */
export function buildSocketCorsOptions(config: CorsRuntimeConfig): CorsOptions {
  const allowed = parseCorsOrigins(config.corsOrigin);
  const isProduction = config.nodeEnv === "production";

  if (isProduction && allowed.length === 0) {
    throw new Error("CORS_ORIGIN doit définir au moins une origine en production.");
  }

  const fallback = allowed.length > 0 ? allowed : ["http://localhost:5173"];

  return {
    credentials: true,
    origin: isProduction
      ? fallback
      : (origin, callback) => {
          if (isOriginAllowed(origin, fallback, config.nodeEnv)) {
            callback(null, true);
            return;
          }
          callback(null, false);
        },
  };
}

export function resolveSocketCorsOptionsFromEnv(): CorsOptions {
  return buildSocketCorsOptions({
    nodeEnv: process.env.NODE_ENV ?? "development",
    corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  });
}