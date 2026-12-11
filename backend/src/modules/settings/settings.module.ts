import { Module } from "@nestjs/common";
import { PostgresBackupService } from "../../common/ops/postgres-backup.service";
import { AuditLogsModule } from "../audit-logs/audit-logs.module";
import { BrandingAssetsService } from "./branding-assets.service";
import { SettingsController } from "./settings.controller";
import { SettingsService } from "./settings.service";

@Module({
  imports: [AuditLogsModule],
  controllers: [SettingsController],
  providers: [SettingsService, BrandingAssetsService, PostgresBackupService],
  exports: [SettingsService],
})
export class SettingsModule {}