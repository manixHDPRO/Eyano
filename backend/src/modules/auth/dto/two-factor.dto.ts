import { IsString, MaxLength, MinLength } from "class-validator";

/** Code à 6 chiffres de l'application, ou code de secours « XXXXX-XXXXX ». */
class CodeField {
  @IsString()
  @MinLength(6, { message: "Code requis." })
  @MaxLength(20)
  code!: string;
}

export class TwoFactorLoginDto extends CodeField {
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  challengeToken!: string;
}

export class TwoFactorSetupDto {
  @IsString()
  @MinLength(1, { message: "Mot de passe requis." })
  @MaxLength(200)
  password!: string;
}

export class TwoFactorCodeDto extends CodeField {}

export class TwoFactorDisableDto extends CodeField {
  @IsString()
  @MinLength(1, { message: "Mot de passe requis." })
  @MaxLength(200)
  password!: string;
}
