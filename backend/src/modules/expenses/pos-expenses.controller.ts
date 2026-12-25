import { Body, Controller, Get, Post, Query } from "@nestjs/common";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { CurrentRequestMeta } from "../../common/decorators/request-meta.decorator";
import { RequirePermission } from "../../common/decorators/require-permission.decorator";
import type { RequestMeta } from "../../common/http/request-meta";
import type { AuthUser } from "../../common/types/auth-user";
import { CreatePosExpenseDto } from "./dto/create-pos-expense.dto";
import { PosSessionExpensesQueryDto } from "./dto/pos-session-expenses.query.dto";
import { ExpensesService } from "./expenses.service";

/** Dépenses du tiroir côté caisse : la boutique doit autoriser la saisie par la caissière. */
@Controller("pos/expenses")
export class PosExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get()
  @RequirePermission("cash.session")
  list(@CurrentUser() actor: AuthUser, @Query() query: PosSessionExpensesQueryDto) {
    return this.expenses.listForPosSession(actor, query.cashSessionId);
  }

  @Post()
  @RequirePermission("cash.session")
  create(
    @CurrentUser() actor: AuthUser,
    @CurrentRequestMeta() meta: RequestMeta,
    @Body() dto: CreatePosExpenseDto,
  ) {
    return this.expenses.createFromPos(actor, dto, meta);
  }
}
