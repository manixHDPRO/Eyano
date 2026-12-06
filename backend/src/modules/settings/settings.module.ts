import { Module } from "@nestjs/common";
import { PostgresBackupService } from "../../common/ops/postgres-backup.service";
import { AuditLogsModule } from "../audit-logs/audit-logs.module";
import { SettingsController } from "./settings.controller";
import { SettingsService } from "./settings.service";

@Module({
  imports: [AuditLogsModule],
  controllers: [SettingsController],
  providers: [SettingsService, PostgresBackupService],
  exports: [SettingsService],
})
export class SettingsModule {}