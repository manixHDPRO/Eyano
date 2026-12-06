import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { ReportsController } from "./reports.controller";
import { ReportsExportController } from "./reports-export.controller";
import { ReportsExportService } from "./reports-export.service";
import { ReportsService } from "./reports.service";

@Module({
  imports: [PrismaModule],
  controllers: [ReportsController, ReportsExportController],
  providers: [ReportsService, ReportsExportService],
})
export class ReportsModule {}