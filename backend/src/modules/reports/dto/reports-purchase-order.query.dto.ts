import { Type } from "class-transformer";
import { IsIn, IsISO8601, IsInt, IsOptional, IsUUID, Max, Min } from "class-validator";

export const PURCHASE_ORDER_BASIS = ["sold", "replenish"] as const;
export type PurchaseOrderBasis = (typeof PURCHASE_ORDER_BASIS)[number];

export class ReportsPurchaseOrderQueryDto {
  @IsOptional()
  @IsUUID()
  storeId?: string;

  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(300)
  limit?: number;

  /** sold = quantités vendues ; replenish = ventes moins stock entrepôt (min 0). */
  @IsOptional()
  @IsIn(PURCHASE_ORDER_BASIS)
  basis?: PurchaseOrderBasis;
}