import { Type } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { CreateSalePaymentDto } from "../../payments/dto/create-sale-payment.dto";

export class CreateSaleLineDto {
  @IsUUID()
  productId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(9_999)
  quantity!: number;
}

export class CreateSaleDto {
  @IsUUID()
  cashSessionId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateSaleLineDto)
  items!: CreateSaleLineDto[];

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreateSalePaymentDto)
  payments!: CreateSalePaymentDto[];

  /** Client facultatif : nom imprimé sur le ticket. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  customerName?: string;

  /** Numéro du client : retrouve ou crée sa fiche (chiffres, espaces, « + », « - », « . »). */
  @IsOptional()
  @IsString()
  @MaxLength(24)
  @Matches(/^[+\d\s.-]*$/, { message: "Numéro du client invalide." })
  customerPhone?: string;
}