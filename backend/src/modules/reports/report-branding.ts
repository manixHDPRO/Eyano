import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { resolveUploadRoot } from "../../common/uploads/upload-root";
import { PrismaService } from "../../prisma/prisma.service";
import {
  SETTING_COMPANY_AUTH_BACKGROUND_PATH,
  SETTING_COMPANY_LEGAL_NAME,
  SETTING_COMPANY_LOGO_PATH,
} from "../settings/settings.constants";

/** Image prête à intégrer dans un PDF (pdf-lib ne lit que PNG et JPEG). */
export type ReportImage = { kind: "png" | "jpg"; bytes: Uint8Array };

/**
 * Identité visuelle des documents PDF, alignée sur les impressions de l'application :
 * marque en en-tête = image documents, sinon logo ; filigrane = image documents.
 */
export type ReportBranding = {
  name: string;
  mark: ReportImage | null;
  watermark: ReportImage | null;
};

export const DEFAULT_REPORT_BRANDING: ReportBranding = { name: "Eyano", mark: null, watermark: null };

@Injectable()
export class ReportBrandingLoader {
  private readonly logger = new Logger(ReportBrandingLoader.name);
  private readonly uploadRoot: string;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.uploadRoot = resolve(resolveUploadRoot(config.get<string>("UPLOAD_DIR")));
  }

  async load(): Promise<ReportBranding> {
    const rows = await this.prisma.appSetting.findMany({
      where: { key: { in: [SETTING_COMPANY_LEGAL_NAME, SETTING_COMPANY_LOGO_PATH, SETTING_COMPANY_AUTH_BACKGROUND_PATH] } },
    });
    const byKey = new Map(rows.map((row) => [row.key, row.value]));
    const name = asText(byKey.get(SETTING_COMPANY_LEGAL_NAME)) ?? DEFAULT_REPORT_BRANDING.name;
    const documentImage = await this.readImage(asText(byKey.get(SETTING_COMPANY_AUTH_BACKGROUND_PATH)));
    const logo = documentImage ? null : await this.readImage(asText(byKey.get(SETTING_COMPANY_LOGO_PATH)));
    return { name, mark: documentImage ?? logo, watermark: documentImage ?? logo };
  }

  /** Lit une image de marque sous le dossier d'upload ; tout échec (absente, WebP, hors dossier) donne null. */
  private async readImage(assetPath: string | null): Promise<ReportImage | null> {
    if (!assetPath) return null;
    const absolute = resolve(this.uploadRoot, assetPath.replace(/^[/\\]+/, ""));
    if (!absolute.startsWith(this.uploadRoot + sep)) {
      this.logger.warn(`Chemin d'image de marque hors du dossier d'upload ignoré : ${assetPath}`);
      return null;
    }
    try {
      const bytes = new Uint8Array(await readFile(absolute));
      const kind = sniffImage(bytes);
      return kind ? { kind, bytes } : null;
    } catch {
      return null;
    }
  }
}

function asText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function sniffImage(bytes: Uint8Array): ReportImage["kind"] | null {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "png";
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  return null;
}
