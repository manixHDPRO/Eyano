import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../../prisma/prisma.service";
import { AUTH_SETTING_KEYS, TWO_FACTOR_REQUIRED_ROLES } from "../auth.constants";

const CACHE_MS = 30_000;

/** Qui doit utiliser la double authentification : rôles d'administration toujours, tous si le réglage l'impose. */
@Injectable()
export class TwoFactorPolicyService {
  private cache: { value: boolean; at: number } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  /** Réglage « obligatoire pour tous », relu au plus toutes les 30 secondes. */
  async requiredForAll(): Promise<boolean> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) {
      return this.cache.value;
    }
    const row = await this.prisma.appSetting.findUnique({ where: { key: AUTH_SETTING_KEYS.twoFactorRequiredForAll } });
    const value = row?.value === true;
    this.cache = { value, at: Date.now() };
    return value;
  }

  isRequired(roleCode: string, requiredForAll: boolean): boolean {
    return requiredForAll || TWO_FACTOR_REQUIRED_ROLES.includes(roleCode);
  }

  async isRequiredFor(roleCode: string): Promise<boolean> {
    return this.isRequired(roleCode, await this.requiredForAll());
  }
}
