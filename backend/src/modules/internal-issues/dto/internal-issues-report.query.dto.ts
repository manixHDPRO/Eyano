import { InternalIssueReason, InternalIssueStatus, ScopeType } from "@prisma/client";
import { IsEnum, IsISO8601, IsOptional, IsUUID } from "class-validator";

/** Filtres du rapport imprimable des sorties internes (période sur la date de demande). */
export class InternalIssuesReportQueryDto {
  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;

  @IsOptional()
  @IsEnum(InternalIssueStatus)
  status?: InternalIssueStatus;

  @IsOptional()
  @IsEnum(ScopeType)
  scopeType?: ScopeType;

  @IsOptional()
  @IsUUID()
  storeId?: string;

  @IsOptional()
  @IsUUID()
  warehouseId?: string;

  @IsOptional()
  @IsEnum(InternalIssueReason)
  reasonCode?: InternalIssueReason;
}
