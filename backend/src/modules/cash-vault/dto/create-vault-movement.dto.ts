import { Type } from "class-transformer";
import {
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from "class-validator";

export class CreateVaultMovementDto {
  @IsIn(["FLOAT_OUT", "PURCHASE_PAYMENT", "BANK_DEPOSIT", "PAYMENT", "ADJUSTMENT_IN", "ADJUSTMENT_OUT"])
  type!:
    | "FLOAT_OUT"
    | "PURCHASE_PAYMENT"
    | "BANK_DEPOSIT"
    | "PAYMENT"
    | "ADJUSTMENT_IN"
    | "ADJUSTMENT_OUT";

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  amountUsd!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 0 })
  @Min(0)
  amountCdf!: number;

  @IsOptional()
  @IsUUID()
  storeId?: string;

  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  reference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsOptional()
  @IsDateString()
  occurredAt?: string;
}
