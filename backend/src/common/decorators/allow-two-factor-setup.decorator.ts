import { SetMetadata } from "@nestjs/common";

export const ALLOW_TWO_FACTOR_SETUP_KEY = "allowTwoFactorSetup";

/**
 * Route accessible à un utilisateur qui doit encore activer la double authentification
 * (profil, activation, déconnexion). Toutes les autres routes lui sont refusées.
 */
export const AllowTwoFactorSetup = (): MethodDecorator & ClassDecorator =>
  SetMetadata(ALLOW_TWO_FACTOR_SETUP_KEY, true);
