import { HttpStatus, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { User } from "@prisma/client";
import { ApiException } from "../../../common/exceptions/api.exception";
import type { AuthUser } from "../../../common/types/auth-user";
import { PrismaService } from "../../../prisma/prisma.service";
import { AUDIT_ACTION, AUDIT_ENTITY } from "../../audit-logs/audit-logs.constants";
import { AuditLogsService } from "../../audit-logs/audit-logs.service";
import { SETTING_COMPANY_LEGAL_NAME } from "../../settings/settings.constants";
import { AUTH_ERROR } from "../auth.constants";
import type { RequestMeta } from "../auth.types";
import { PasswordService } from "../password.service";
import { generateRecoveryCodes, hashRecoveryCode, looksLikeRecoveryCode } from "./recovery-codes";
import { SecretBox } from "./secret-box";
import { generateTotpSecret, otpauthUrl, verifyTotp } from "./totp";
import { TwoFactorPolicyService } from "./two-factor-policy.service";

export type TwoFactorStatus = {
  enabled: boolean;
  required: boolean;
  enabledAt: string | null;
  recoveryCodesRemaining: number;
};

export type TwoFactorSetup = {
  /** Clé à saisir à la main si le QR code ne peut pas être lu (groupes de 4 caractères). */
  secret: string;
  otpauthUrl: string;
  issuer: string;
  account: string;
};

export type SecondFactorMethod = "totp" | "recovery";

type TwoFactorUser = Pick<
  User,
  "id" | "email" | "twoFactorSecret" | "twoFactorEnabledAt" | "twoFactorLastStep" | "twoFactorRecoveryCodes"
>;

@Injectable()
export class TwoFactorService {
  private readonly box: SecretBox;
  private readonly recoveryKey: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly audit: AuditLogsService,
    private readonly policy: TwoFactorPolicyService,
    config: ConfigService,
  ) {
    const keyMaterial = config.getOrThrow<string>("auth.twoFactorKey");
    this.box = new SecretBox(keyMaterial);
    this.recoveryKey = `recovery:${keyMaterial}`;
  }

  async status(actor: AuthUser): Promise<TwoFactorStatus> {
    const user = await this.loadUser(actor.id);
    return {
      enabled: user.twoFactorEnabledAt !== null,
      required: await this.policy.isRequiredFor(actor.role.code),
      enabledAt: user.twoFactorEnabledAt?.toISOString() ?? null,
      recoveryCodesRemaining: user.twoFactorRecoveryCodes.length,
    };
  }

  /** Étape 1 : mot de passe confirmé, nouvelle clé en attente (rien n'est encore activé). */
  async beginSetup(actor: AuthUser, password: string): Promise<TwoFactorSetup> {
    const user = await this.loadUser(actor.id);
    if (user.twoFactorEnabledAt !== null) {
      throw new ApiException(
        AUTH_ERROR.TWO_FACTOR_ALREADY_ENABLED,
        "La double authentification est déjà activée.",
        HttpStatus.CONFLICT,
      );
    }
    await this.assertPassword(user.passwordHash, password);

    const secret = generateTotpSecret();
    await this.prisma.user.update({
      where: { id: user.id },
      data: { twoFactorPendingSecret: this.box.seal(secret) },
    });
    const issuer = await this.issuerName();
    return {
      secret: secret.replace(/(.{4})/g, "$1 ").trim(),
      otpauthUrl: otpauthUrl(issuer, user.email, secret),
      issuer,
      account: user.email,
    };
  }

  /** Étape 2 : premier code juste, la double authentification est active ; renvoie les codes de secours. */
  async enable(actor: AuthUser, code: string, meta: RequestMeta): Promise<{ recoveryCodes: string[] }> {
    const user = await this.loadUser(actor.id);
    if (user.twoFactorEnabledAt !== null) {
      throw new ApiException(
        AUTH_ERROR.TWO_FACTOR_ALREADY_ENABLED,
        "La double authentification est déjà activée.",
        HttpStatus.CONFLICT,
      );
    }
    if (!user.twoFactorPendingSecret) {
      throw new ApiException(
        AUTH_ERROR.TWO_FACTOR_SETUP_NOT_STARTED,
        "Recommencez la configuration : aucune clé en attente.",
        HttpStatus.BAD_REQUEST,
      );
    }
    const secret = this.box.open(user.twoFactorPendingSecret);
    const step = verifyTotp(secret, code);
    if (step === null) {
      throw this.invalidCode();
    }

    const recoveryCodes = generateRecoveryCodes();
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorSecret: this.box.seal(secret),
        twoFactorPendingSecret: null,
        twoFactorEnabledAt: new Date(),
        twoFactorLastStep: step,
        twoFactorRecoveryCodes: recoveryCodes.map((value) => hashRecoveryCode(value, user.id, this.recoveryKey)),
      },
    });
    await this.writeAudit(actor.id, user.id, AUDIT_ACTION.TWO_FACTOR_ENABLED, { email: user.email }, meta);
    return { recoveryCodes };
  }

  /** Désactivation par l'utilisateur : mot de passe et code exigés ; refusée si son rôle l'impose. */
  async disable(actor: AuthUser, password: string, code: string, meta: RequestMeta): Promise<void> {
    const user = await this.loadUser(actor.id);
    if (await this.policy.isRequiredFor(actor.role.code)) {
      throw new ApiException(
        AUTH_ERROR.TWO_FACTOR_REQUIRED_BY_POLICY,
        "La double authentification est obligatoire pour votre rôle.",
        HttpStatus.FORBIDDEN,
      );
    }
    this.assertEnabled(user);
    await this.assertPassword(user.passwordHash, password);
    if (!(await this.consumeCode(user, code))) {
      throw this.invalidCode();
    }
    await this.prisma.user.update({
      where: { id: user.id },
      data: clearedTwoFactor(),
    });
    await this.writeAudit(actor.id, user.id, AUDIT_ACTION.TWO_FACTOR_DISABLED, { email: user.email }, meta);
  }

  /** Nouveaux codes de secours (les anciens cessent de fonctionner). */
  async regenerateRecoveryCodes(actor: AuthUser, code: string, meta: RequestMeta): Promise<{ recoveryCodes: string[] }> {
    const user = await this.loadUser(actor.id);
    this.assertEnabled(user);
    if (!(await this.consumeCode(user, code, { totpOnly: true }))) {
      throw this.invalidCode();
    }
    const recoveryCodes = generateRecoveryCodes();
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        twoFactorRecoveryCodes: recoveryCodes.map((value) => hashRecoveryCode(value, user.id, this.recoveryKey)),
      },
    });
    await this.writeAudit(actor.id, user.id, AUDIT_ACTION.TWO_FACTOR_RECOVERY_CODES_RENEWED, { email: user.email }, meta);
    return { recoveryCodes };
  }

  /**
   * Vérifie un code (application ou code de secours) et le consomme : un code d'application ne sert
   * qu'une fois, un code de secours est retiré. Renvoie la méthode utilisée, ou null si le code est faux.
   */
  async consumeCode(
    user: TwoFactorUser,
    code: string,
    options: { totpOnly?: boolean } = {},
  ): Promise<SecondFactorMethod | null> {
    if (!user.twoFactorSecret || user.twoFactorEnabledAt === null) {
      return null;
    }
    const trimmed = code.trim();

    if (/^\d{3}\s?\d{3}$/.test(trimmed)) {
      const step = verifyTotp(this.box.open(user.twoFactorSecret), trimmed, { lastUsedStep: user.twoFactorLastStep });
      if (step === null) {
        return null;
      }
      // Mise à jour conditionnelle : deux requêtes simultanées avec le même code, une seule passe.
      const updated = await this.prisma.user.updateMany({
        where: { id: user.id, OR: [{ twoFactorLastStep: null }, { twoFactorLastStep: { lt: step } }] },
        data: { twoFactorLastStep: step },
      });
      return updated.count === 1 ? "totp" : null;
    }

    if (options.totpOnly || !looksLikeRecoveryCode(trimmed)) {
      return null;
    }
    const hash = hashRecoveryCode(trimmed, user.id, this.recoveryKey);
    if (!user.twoFactorRecoveryCodes.includes(hash)) {
      return null;
    }
    const updated = await this.prisma.user.updateMany({
      where: { id: user.id, twoFactorRecoveryCodes: { has: hash } },
      data: { twoFactorRecoveryCodes: user.twoFactorRecoveryCodes.filter((value) => value !== hash) },
    });
    return updated.count === 1 ? "recovery" : null;
  }

  private async loadUser(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new ApiException(AUTH_ERROR.UNAUTHORIZED, "Authentification requise.", HttpStatus.UNAUTHORIZED);
    }
    return user;
  }

  private assertEnabled(user: TwoFactorUser): void {
    if (user.twoFactorEnabledAt === null) {
      throw new ApiException(
        AUTH_ERROR.TWO_FACTOR_NOT_ENABLED,
        "La double authentification n'est pas activée.",
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  private async assertPassword(passwordHash: string, password: string): Promise<void> {
    if (!(await this.passwords.verify(password, passwordHash))) {
      throw new ApiException(AUTH_ERROR.CURRENT_PASSWORD_INVALID, "Mot de passe incorrect.", HttpStatus.BAD_REQUEST);
    }
  }

  private invalidCode(): ApiException {
    return new ApiException(
      AUTH_ERROR.TWO_FACTOR_CODE_INVALID,
      "Code incorrect ou expiré. Saisissez le code affiché maintenant dans l'application.",
      HttpStatus.BAD_REQUEST,
    );
  }

  private async issuerName(): Promise<string> {
    const row = await this.prisma.appSetting.findUnique({ where: { key: SETTING_COMPANY_LEGAL_NAME } });
    const name = typeof row?.value === "string" ? row.value.trim() : "";
    return name || "Eyano";
  }

  private async writeAudit(
    actorId: string,
    userId: string,
    action: string,
    newValue: Record<string, unknown>,
    meta: RequestMeta,
  ): Promise<void> {
    await this.audit.write({
      actorId,
      action,
      entityType: AUDIT_ENTITY.USER,
      entityId: userId,
      newValue,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  }
}

/** Remise à zéro complète (désactivation, ou réinitialisation par un administrateur). */
export function clearedTwoFactor() {
  return {
    twoFactorSecret: null,
    twoFactorPendingSecret: null,
    twoFactorEnabledAt: null,
    twoFactorLastStep: null,
    twoFactorRecoveryCodes: [] as string[],
  };
}
