import { IsString, MaxLength, MinLength } from "class-validator";

export class PosCustomersQueryDto {
  /** Début du numéro ou partie du nom. */
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  search!: string;
}
