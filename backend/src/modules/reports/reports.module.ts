import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { ReportsController } from "./reports.controller";
import { ReportsExportController } from "./reports-export.controller";
import { ReportBrandingLoader } from "./report-branding";
import { ReportsExportService } from "./reports-export.service";
import { FinancialStatementsService } from "./financial-statements.service";
import { ReportsService } from "./reports.service";

@Module({
  imports: [PrismaModule],
  controllers: [ReportsController, ReportsExportController],
  providers: [ReportsService, ReportsExportService, ReportBrandingLoader, FinancialStatementsService],
})
export class ReportsModule {}