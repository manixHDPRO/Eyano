import { IsOptional, IsUUID } from "class-validator";

export class EligibleSessionsQueryDto {
  @IsOptional()
  @IsUUID()
  storeId?: string;
}
