import { Controller, Get, Query } from "@nestjs/common";
import { StoreScoped } from "../../common/decorators/store-scoped.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { RequirePermission } from "../../common/decorators/require-permission.decorator";
import type { AuthUser } from "../../common/types/auth-user";
import { ReportsOverviewQueryDto } from "./dto/reports-overview.query.dto";
import { ReportsPurchaseOrderQueryDto } from "./dto/reports-purchase-order.query.dto";
import { ReportsTopProductsQueryDto } from "./dto/reports-top-products.query.dto";
import { ReportsService } from "./reports.service";

@Controller("reports")
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get("overview")
  @RequirePermission("reports.read")
  @StoreScoped("query", "storeId")
  overview(@CurrentUser() actor: AuthUser, @Query() query: ReportsOverviewQueryDto) {
    return this.reports.overview(actor, query);
  }

  @Get("top-products")
  @RequirePermission("reports.read")
  @StoreScoped("query", "storeId")
  topProductsByQuantity(@CurrentUser() actor: AuthUser, @Query() query: ReportsTopProductsQueryDto) {
    return this.reports.topProductsByQuantity(actor, query);
  }

  @Get("purchase-order-from-sales")
  @RequirePermission("reports.read")
  @StoreScoped("query", "storeId")
  purchaseOrderFromSales(@CurrentUser() actor: AuthUser, @Query() query: ReportsPurchaseOrderQueryDto) {
    return this.reports.purchaseOrderFromSales(actor, query);
  }
}