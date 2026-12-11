import { HttpStatus, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { unlink, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";
import { ApiException } from "../../common/exceptions/api.exception";
import { assertBufferMatchesDeclaredMime } from "../../common/uploads/file-signature";
import { ensureUploadDirectories, resolveUploadRoot } from "../../common/uploads/upload-root";
import {
  BRANDING_IMAGE_MAX_BYTES,
  BRANDING_IMAGE_MIME,
  SETTINGS_ERROR,
} from "./settings.constants";

const EXTENSION_BY_MIME: Record<(typeof BRANDING_IMAGE_MIME)[number], string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

export type BrandingAssetKind = "logo" | "auth-background";

@Injectable()
export class BrandingAssetsService {
  private readonly uploadRoot: string;

  constructor(config: ConfigService) {
    this.uploadRoot = resolveUploadRoot(config.get<string>("UPLOAD_DIR"));
    ensureUploadDirectories(this.uploadRoot);
  }

  async store(kind: BrandingAssetKind, file: Express.Multer.File, previousPath: string | null): Promise<string> {
    if (!file) {
      throw new ApiException(
        SETTINGS_ERROR.BRANDING_REQUIRED,
        "Ajoutez une image (JPEG, PNG ou WebP).",
        HttpStatus.BAD_REQUEST,
      );
    }
    if (file.size > BRANDING_IMAGE_MAX_BYTES) {
      throw new ApiException(
        SETTINGS_ERROR.BRANDING_TOO_LARGE,
        "L’image dépasse 2 Mo.",
        HttpStatus.BAD_REQUEST,
      );
    }
    const mime = file.mimetype as (typeof BRANDING_IMAGE_MIME)[number];
    if (!BRANDING_IMAGE_MIME.includes(mime)) {
      throw new ApiException(
        SETTINGS_ERROR.BRANDING_INVALID,
        "Format refusé. Utilisez JPEG, PNG ou WebP.",
        HttpStatus.BAD_REQUEST,
      );
    }
    try {
      assertBufferMatchesDeclaredMime(file.buffer, mime);
    } catch {
      throw new ApiException(
        SETTINGS_ERROR.BRANDING_INVALID,
        "Le contenu du fichier ne correspond pas au format déclaré.",
        HttpStatus.BAD_REQUEST,
      );
    }

    const extension = EXTENSION_BY_MIME[mime] ?? extname(file.originalname).toLowerCase();
    const relative = `branding/${kind}${extension}`;
    const absolute = join(this.uploadRoot, relative);
    await writeFile(absolute, file.buffer);
    if (previousPath && previousPath !== relative) {
      await this.remove(previousPath);
    }
    return relative;
  }

  async remove(assetPath: string | null): Promise<void> {
    if (!assetPath) {
      return;
    }
    const absolute = join(this.uploadRoot, assetPath);
    try {
      await unlink(absolute);
    } catch {
      // Fichier déjà absent.
    }
  }

  toPublicUrl(assetPath: string | null): string | null {
    if (!assetPath) {
      return null;
    }
    const trimmed = assetPath.trim();
    if (!trimmed) {
      return null;
    }
    return `/uploads/${trimmed.replace(/^\/+/, "")}`;
  }
}
