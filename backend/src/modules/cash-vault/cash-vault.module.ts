import { Module } from "@nestjs/common";
import { AccessModule } from "../../common/access/access.module";
import { SequencesModule } from "../../common/sequences/sequences.module";
import { PrismaModule } from "../../prisma/prisma.module";
import { AuditLogsModule } from "../audit-logs/audit-logs.module";
import { CashRemittancesController, CashVaultController, PosRemittancesController } from "./cash-vault.controller";
import { CashVaultService } from "./cash-vault.service";

@Module({
  imports: [PrismaModule, AccessModule, SequencesModule, AuditLogsModule],
  controllers: [CashVaultController, CashRemittancesController, PosRemittancesController],
  providers: [CashVaultService],
  exports: [CashVaultService],
})
export class CashVaultModule {}
