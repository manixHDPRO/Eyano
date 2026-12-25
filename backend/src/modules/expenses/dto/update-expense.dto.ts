import { CurrencyCode } from "@prisma/client";
import { Type } from "class-transformer";
import { IsEnum, IsIn, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";
import { EXPENSE_CATEGORIES, type ExpenseCategoryCode } from "../expenses.constants";

/**
 * Correction d'une dépense le jour de son enregistrement.
 * Le site et le tiroir ne changent pas : pour cela, supprimer puis ressaisir.
 */
export class UpdateExpenseDto {
  @IsIn([...EXPENSE_CATEGORIES])
  category!: ExpenseCategoryCode;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(999_999_999)
  amount!: number;

  @IsEnum(CurrencyCode)
  currency!: CurrencyCode;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}
