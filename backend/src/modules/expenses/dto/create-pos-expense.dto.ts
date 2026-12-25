import { CurrencyCode } from "@prisma/client";
import { Type } from "class-transformer";
import { IsEnum, IsIn, IsNumber, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from "class-validator";
import { POS_CASHIER_EXPENSE_CATEGORIES, type PosCashierExpenseCategory } from "../expenses.constants";

/** Dépense courante saisie par la caissière, payée par le tiroir de la session ouverte. */
export class CreatePosExpenseDto {
  @IsUUID()
  cashSessionId!: string;

  @IsIn([...POS_CASHIER_EXPENSE_CATEGORIES])
  category!: PosCashierExpenseCategory;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(99_999_999)
  amount!: number;

  @IsEnum(CurrencyCode)
  currency!: CurrencyCode;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;
}
