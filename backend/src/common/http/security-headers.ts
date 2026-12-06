import helmet from "helmet";
import type { HelmetOptions } from "helmet";

export type SecurityHeadersConfig = {
  nodeEnv: string;
  /** HSTS côté API (Nginx peut aussi l’envoyer en prod). */
  enableHsts: boolean;
};

/**
 * En-têtes HTTP pour l’API JSON Eyano.
 * CSP volontairement désactivée ici : le shell React est servi par Nginx (voir deploy/nginx/eyano.conf).
 */
export function buildHelmetOptions(config: SecurityHeadersConfig): HelmetOptions {
  const isProduction = config.nodeEnv === "production";

  return {
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: "cross-origin" },
    referrerPolicy: { policy: "strict-origin-when-cross-origin" },
    frameguard: { action: "deny" },
    xContentTypeOptions: true,
    hsts:
      isProduction && config.enableHsts
        ? {
            maxAge: 31_536_000,
            includeSubDomains: true,
            preload: false,
          }
        : false,
  };
}

export function registerSecurityHeaders(app: { use: (handler: unknown) => void }, config: SecurityHeadersConfig): void {
  app.use(helmet(buildHelmetOptions(config)));
}