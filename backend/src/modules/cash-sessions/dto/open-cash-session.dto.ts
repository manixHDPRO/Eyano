import { Type } from "class-transformer";
import { IsNumber, IsOptional, IsUUID, Min } from "class-validator";

export class OpenCashSessionDto {
  @IsUUID()
  cashRegisterId!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  openingFloatUsd!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 0 })
  @Min(0)
  openingFloatCdf!: number;

  /** Remise de fond coffre à consommer (optionnel). */
  @IsOptional()
  @IsUUID()
  floatMovementId?: string;
}