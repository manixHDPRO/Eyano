import { CurrencyCode, RemittanceExpenseTiming } from "@prisma/client";
import { Type } from "class-transformer";
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from "class-validator";
import { REMITTANCE_EXPENSE_CATEGORIES } from "../cash-vault.constants";

export class CreateRemittanceExpenseDto {
  @IsEnum(RemittanceExpenseTiming)
  timing!: RemittanceExpenseTiming;

  @IsIn([...REMITTANCE_EXPENSE_CATEGORIES])
  category!: (typeof REMITTANCE_EXPENSE_CATEGORIES)[number];

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  amount!: number;

  @IsEnum(CurrencyCode)
  currency!: CurrencyCode;

  @IsOptional()
  @IsDateString()
  spentAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}
