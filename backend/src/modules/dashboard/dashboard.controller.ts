import { Controller, Get, Query } from "@nestjs/common";
import { StoreScoped } from "../../common/decorators/store-scoped.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthUser } from "../../common/types/auth-user";
import { DashboardQueryDto } from "./dto/dashboard.query.dto";
import { DashboardService } from "./dashboard.service";

@Controller("dashboard")
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get()
  @StoreScoped("query", "storeId", "optional")
  get(@CurrentUser() actor: AuthUser, @Query() query: DashboardQueryDto) {
    return this.dashboard.get(actor, query.storeId);
  }
}