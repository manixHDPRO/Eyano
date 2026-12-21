import { Body, Controller, Get, HttpStatus, Param, ParseUUIDPipe, Post, Query } from "@nestjs/common";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { CurrentRequestMeta } from "../../common/decorators/request-meta.decorator";
import { RequirePermission } from "../../common/decorators/require-permission.decorator";
import { StoreScoped } from "../../common/decorators/store-scoped.decorator";
import { ApiException } from "../../common/exceptions/api.exception";
import type { RequestMeta } from "../../common/http/request-meta";
import type { AuthUser } from "../../common/types/auth-user";
import { ACCESS_ERROR } from "../../common/access/access.constants";
import { VAULT_READ_PERMISSIONS } from "./cash-vault.constants";
import { CashVaultService } from "./cash-vault.service";
import { BiweeklyReportQueryDto } from "./dto/biweekly-report.query.dto";
import { CreateRemittanceDto } from "./dto/create-remittance.dto";
import { CreateRemittanceExpenseDto } from "./dto/create-remittance-expense.dto";
import { CreateVaultMovementDto } from "./dto/create-vault-movement.dto";
import { EligibleSessionsQueryDto } from "./dto/eligible-sessions.query.dto";
import { ListRemittancesQueryDto } from "./dto/list-remittances.query.dto";
import { ListVaultMovementsQueryDto } from "./dto/list-vault-movements.query.dto";
import { PosRemittancesQueryDto } from "./dto/pos-remittances.query.dto";

@Controller("cash-vault")
export class CashVaultController {
  constructor(private readonly vault: CashVaultService) {}

  @Get()
  @RequirePermission(VAULT_READ_PERMISSIONS)
  getVault() {
    return this.vault.getVault();
  }

  @Get("movements")
  @RequirePermission(VAULT_READ_PERMISSIONS)
  listMovements(@Query() query: ListVaultMovementsQueryDto) {
    return this.vault.listMovements(query);
  }

  @Post("movements")
  @RequirePermission(["vault.move", "vault.adjust"])
  createMovement(
    @CurrentUser() actor: AuthUser,
    @CurrentRequestMeta() meta: RequestMeta,
    @Body() dto: CreateVaultMovementDto,
  ) {
    if (
      (dto.type === "ADJUSTMENT_IN" || dto.type === "ADJUSTMENT_OUT") &&
      !actor.permissions.includes("vault.adjust")
    ) {
      throw new ApiException(
        ACCESS_ERROR.FORBIDDEN,
        "Permission vault.adjust requise pour un ajustement.",
        HttpStatus.FORBIDDEN,
      );
    }
    if (
      dto.type !== "ADJUSTMENT_IN" &&
      dto.type !== "ADJUSTMENT_OUT" &&
      !actor.permissions.includes("vault.move")
    ) {
      throw new ApiException(
        ACCESS_ERROR.FORBIDDEN,
        "Permission vault.move requise pour cette sortie.",
        HttpStatus.FORBIDDEN,
      );
    }
    return this.vault.createMovement(actor, dto, meta);
  }

  @Get("available-floats")
  @RequirePermission(["vault.read", "vault.move", "cash.session"])
  availableFloats(@Query("storeId") storeId?: string) {
    return this.vault.listAvailableFloats(storeId);
  }

  @Get("eligible-sessions")
  @RequirePermission(["vault.remit", "vault.read"])
  eligibleSessions(@Query() query: EligibleSessionsQueryDto) {
    return this.vault.listEligibleSessions(query);
  }

  @Get("reports/biweekly")
  @RequirePermission(VAULT_READ_PERMISSIONS)
  biweekly(@Query() query: BiweeklyReportQueryDto) {
    return this.vault.biweeklyReport(query);
  }

  @Get("expense-categories")
  @RequirePermission(["vault.remit", "vault.read"])
  expenseCategories() {
    return this.vault.remittanceExpenseCategories();
  }
}

@Controller("cash-remittances")
export class CashRemittancesController {
  constructor(private readonly vault: CashVaultService) {}

  @Get()
  @RequirePermission(["vault.remit", "vault.read", "vault.deposit"])
  list(@Query() query: ListRemittancesQueryDto) {
    return this.vault.listRemittances(query);
  }

  @Get(":id")
  @RequirePermission(["vault.remit", "vault.read", "vault.deposit"])
  getOne(@Param("id", ParseUUIDPipe) id: string) {
    return this.vault.getRemittance(id);
  }

  @Post()
  @RequirePermission("vault.remit")
  create(
    @CurrentUser() actor: AuthUser,
    @CurrentRequestMeta() meta: RequestMeta,
    @Body() dto: CreateRemittanceDto,
  ) {
    return this.vault.createRemittance(actor, dto, meta);
  }

  @Post(":id/dispatch")
  @RequirePermission("vault.remit")
  dispatch(
    @CurrentUser() actor: AuthUser,
    @CurrentRequestMeta() meta: RequestMeta,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.vault.dispatchRemittance(actor, id, meta);
  }

  @Post(":id/deposit")
  @RequirePermission("vault.deposit")
  deposit(
    @CurrentUser() actor: AuthUser,
    @CurrentRequestMeta() meta: RequestMeta,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.vault.depositRemittance(actor, id, meta);
  }

  @Post(":id/cancel")
  @RequirePermission("vault.remit")
  cancel(
    @CurrentUser() actor: AuthUser,
    @CurrentRequestMeta() meta: RequestMeta,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.vault.cancelRemittance(actor, id, meta);
  }

  @Post(":id/expenses")
  @RequirePermission("vault.remit")
  addExpense(
    @CurrentUser() actor: AuthUser,
    @CurrentRequestMeta() meta: RequestMeta,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: CreateRemittanceExpenseDto,
  ) {
    return this.vault.addRemittanceExpense(actor, id, dto, meta);
  }
}

/** Caisse POS : PV de recouvrement de la boutique, sans les droits du coffre. */
@Controller("pos/remittances")
export class PosRemittancesController {
  constructor(private readonly vault: CashVaultService) {}

  @Get()
  @RequirePermission("cash.session")
  @StoreScoped("query", "storeId", "require-explicit")
  list(@Query() query: PosRemittancesQueryDto) {
    return this.vault.listStoreRemittances(query.storeId);
  }

  @Get(":id")
  @RequirePermission("cash.session")
  @StoreScoped("query", "storeId", "require-explicit")
  getOne(@Param("id", ParseUUIDPipe) id: string, @Query() query: PosRemittancesQueryDto) {
    return this.vault.getStoreRemittance(id, query.storeId);
  }
}
