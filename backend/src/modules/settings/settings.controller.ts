import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import { CurrentRequestMeta } from "../../common/decorators/request-meta.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Public } from "../../common/decorators/public.decorator";
import { RequirePermission } from "../../common/decorators/require-permission.decorator";
import type { RequestMeta } from "../../common/http/request-meta";
import type { AuthUser } from "../../common/types/auth-user";
import { BRANDING_IMAGE_MAX_BYTES } from "./settings.constants";
import { UpdateSettingsDto } from "./dto/update-settings.dto";
import { SettingsService } from "./settings.service";

const SETTINGS_READ_PERMISSIONS = ["settings.update", "settings.update_critical"] as const;

@Controller("settings")
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Public()
  @Get("branding")
  branding() {
    return this.settings.getPublicBranding();
  }

  @Get()
  @RequirePermission(SETTINGS_READ_PERMISSIONS)
  list() {
    return this.settings.list();
  }

  @Patch()
  @RequirePermission(SETTINGS_READ_PERMISSIONS)
  update(@CurrentUser() actor: AuthUser, @CurrentRequestMeta() meta: RequestMeta, @Body() dto: UpdateSettingsDto) {
    return this.settings.update(actor, dto, meta);
  }

  @Post("branding/logo")
  @RequirePermission(SETTINGS_READ_PERMISSIONS)
  @UseInterceptors(
    FileInterceptor("file", {
      storage: memoryStorage(),
      limits: { fileSize: BRANDING_IMAGE_MAX_BYTES },
    }),
  )
  uploadLogo(
    @CurrentUser() actor: AuthUser,
    @CurrentRequestMeta() meta: RequestMeta,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.settings.uploadBrandingAsset(actor, "logo", file, meta);
  }

  @Delete("branding/logo")
  @RequirePermission(SETTINGS_READ_PERMISSIONS)
  clearLogo(@CurrentUser() actor: AuthUser, @CurrentRequestMeta() meta: RequestMeta) {
    return this.settings.clearBrandingAsset(actor, "logo", meta);
  }

  @Post("branding/auth-background")
  @RequirePermission(SETTINGS_READ_PERMISSIONS)
  @UseInterceptors(
    FileInterceptor("file", {
      storage: memoryStorage(),
      limits: { fileSize: BRANDING_IMAGE_MAX_BYTES },
    }),
  )
  uploadAuthBackground(
    @CurrentUser() actor: AuthUser,
    @CurrentRequestMeta() meta: RequestMeta,
    @UploadedFile() file: Express.Multer.File,
  ) {
    return this.settings.uploadBrandingAsset(actor, "auth-background", file, meta);
  }

  @Delete("branding/auth-background")
  @RequirePermission(SETTINGS_READ_PERMISSIONS)
  clearAuthBackground(@CurrentUser() actor: AuthUser, @CurrentRequestMeta() meta: RequestMeta) {
    return this.settings.clearBrandingAsset(actor, "auth-background", meta);
  }

  @Post("backup/run")
  @RequirePermission("settings.update_critical")
  runBackup(@CurrentUser() actor: AuthUser, @CurrentRequestMeta() meta: RequestMeta) {
    return this.settings.runDatabaseBackup(actor, meta);
  }
}
