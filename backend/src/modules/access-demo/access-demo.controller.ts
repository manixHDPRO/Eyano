import { Controller, Get, Query } from "@nestjs/common";
import { RequirePermission } from "../../common/decorators/require-permission.decorator";
import { StoreScoped } from "../../common/decorators/store-scoped.decorator";

/** Endpoint de preuve palier 5 : permission + périmètre boutique. */
@Controller("access-demo")
export class AccessDemoController {
  @Get("store-scope")
  @RequirePermission("stock.read")
  @StoreScoped("query", "storeId", "cross-store-only")
  storeScope(@Query("storeId") storeId: string) {
    return { storeId, scoped: true };
  }

  @Get("store-scope-optional")
  @RequirePermission("stock.read")
  @StoreScoped("query", "storeId", "optional")
  storeScopeOptional(@Query("storeId") storeId?: string) {
    return { storeId: storeId ?? null, mode: "optional" };
  }

  @Get("store-scope-required")
  @RequirePermission("stock.read")
  @StoreScoped("query", "storeId", "require-explicit")
  storeScopeRequired(@Query("storeId") storeId: string) {
    return { storeId, mode: "require-explicit" };
  }
}