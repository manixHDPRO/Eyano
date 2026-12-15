import { IsOptional, IsString, MaxLength, MinLength } from "class-validator";

export class VoidSaleDto {
  /**
   * Mot de passe de l'utilisateur connecté : l'annulation est confirmée par une ré-authentification.
   * Optionnel au niveau DTO pour que le contrôle d'accès boutique (403) reste prioritaire ; exigé par le service.
   */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  password?: string;

  /** Motif facultatif (ancien flux et intégrations) ; l'interface ne le demande plus. */
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason?: string;
}
