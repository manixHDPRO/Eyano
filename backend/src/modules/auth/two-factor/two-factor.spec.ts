import { ConfigService } from "@nestjs/config";
import { JwtTokenService } from "../jwt-token.service";
import { generateRecoveryCodes, hashRecoveryCode, looksLikeRecoveryCode } from "./recovery-codes";
import { SecretBox } from "./secret-box";
import { base32Decode, base32Encode, hotp, otpauthUrl, timeStep, verifyTotp } from "./totp";
import { TwoFactorService } from "./two-factor.service";

const KEY = "test-key-for-two-factor-encryption-0123456789";
// Clé des vecteurs de test RFC 6238 (SHA-1) : « 12345678901234567890 ».
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("TOTP (RFC 6238)", () => {
  it("base32 aller-retour", () => {
    const bytes = Buffer.from("Eyano 2FA!");
    expect(base32Decode(base32Encode(bytes))).toEqual(bytes);
    expect(base32Encode(Buffer.from("12345678901234567890"))).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  });

  it("vecteurs officiels (8 chiffres)", () => {
    const secret = base32Decode(RFC_SECRET);
    expect(hotp(secret, timeStep(59_000), 8)).toBe("94287082");
    expect(hotp(secret, timeStep(1_111_111_109_000), 8)).toBe("07081804");
    expect(hotp(secret, timeStep(2_000_000_000_000), 8)).toBe("69279037");
  });

  it("accepte le code courant et ±30 s, refuse au-delà", () => {
    const now = 1_765_000_000_000;
    const code = hotp(base32Decode(RFC_SECRET), timeStep(now));
    expect(verifyTotp(RFC_SECRET, code, { nowMs: now })).toBe(timeStep(now));
    expect(verifyTotp(RFC_SECRET, code, { nowMs: now + 30_000 })).toBe(timeStep(now));
    expect(verifyTotp(RFC_SECRET, code, { nowMs: now + 90_000 })).toBeNull();
    expect(verifyTotp(RFC_SECRET, "12345", { nowMs: now })).toBeNull();
  });

  it("un code déjà utilisé (même pas de temps) est refusé", () => {
    const now = 1_765_000_000_000;
    const code = hotp(base32Decode(RFC_SECRET), timeStep(now));
    expect(verifyTotp(RFC_SECRET, code, { nowMs: now, lastUsedStep: timeStep(now) })).toBeNull();
  });

  it("lien otpauth lisible par les applications", () => {
    const url = otpauthUrl("LMK Lajoie", "admin@lajoie.cd", "ABCDEFGH");
    expect(url).toBe(
      "otpauth://totp/LMK%20Lajoie%3Aadmin%40lajoie.cd?secret=ABCDEFGH&issuer=LMK+Lajoie&algorithm=SHA1&digits=6&period=30",
    );
  });
});

describe("Chiffrement des secrets", () => {
  it("chiffre et déchiffre ; un autre secret donne un texte différent ; mauvaise clé refusée", () => {
    const box = new SecretBox(KEY);
    const sealed = box.seal("JBSWY3DPEHPK3PXP");
    expect(sealed.startsWith("v1.")).toBe(true);
    expect(sealed).not.toContain("JBSWY3DPEHPK3PXP");
    expect(box.seal("JBSWY3DPEHPK3PXP")).not.toBe(sealed);
    expect(box.open(sealed)).toBe("JBSWY3DPEHPK3PXP");
    expect(() => new SecretBox(`${KEY}-autre`).open(sealed)).toThrow();
  });
});

describe("Codes de secours", () => {
  it("dix codes distincts au format XXXXX-XXXXX, empreinte liée à l'utilisateur", () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) expect(code).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
    expect(hashRecoveryCode("abcde fghjk", "u1", KEY)).toBe(hashRecoveryCode("ABCDE-FGHJK", "u1", KEY));
    expect(hashRecoveryCode("ABCDE-FGHJK", "u2", KEY)).not.toBe(hashRecoveryCode("ABCDE-FGHJK", "u1", KEY));
    expect(looksLikeRecoveryCode("ABCDE-FGHJK")).toBe(true);
    expect(looksLikeRecoveryCode("123456")).toBe(false);
  });
});

describe("Jeton de l'étape « code de vérification »", () => {
  const tokens = new JwtTokenService({ getOrThrow: () => "jwt-secret-for-tests-0123456789abcdef" } as unknown as ConfigService);

  it("n'est jamais accepté comme jeton d'accès, et inversement", () => {
    const challenge = tokens.signChallenge("user-1", 300);
    expect(tokens.verifyChallenge(challenge)).toBe("user-1");
    expect(() => tokens.verify(challenge)).toThrow();
    const access = tokens.sign({ sub: "user-1", email: "a@b.c", role: "CASHIER" }, 60);
    expect(() => tokens.verifyChallenge(access)).toThrow();
  });
});

describe("TwoFactorService", () => {
  const box = new SecretBox(KEY);
  const config = { getOrThrow: () => KEY } as unknown as ConfigService;
  const audit = { write: jest.fn().mockResolvedValue(undefined) };
  const passwords = { verify: jest.fn() };
  const policy = { isRequiredFor: jest.fn() };
  const prisma = {
    user: { findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    appSetting: { findUnique: jest.fn() },
  };
  const service = new TwoFactorService(prisma as never, passwords as never, audit as never, policy as never, config);
  const actor = { id: "u1", role: { code: "CENTRAL_ADMIN" } } as never;
  const meta = { ip: null, userAgent: null };
  const secret = "JBSWY3DPEHPK3PXP";
  const currentCode = () => hotp(base32Decode(secret), timeStep());

  const baseUser = {
    id: "u1",
    email: "admin@lajoie.cd",
    passwordHash: "hash",
    twoFactorSecret: null as string | null,
    twoFactorPendingSecret: null as string | null,
    twoFactorEnabledAt: null as Date | null,
    twoFactorLastStep: null as number | null,
    twoFactorRecoveryCodes: [] as string[],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.user.update.mockResolvedValue({});
    prisma.user.updateMany.mockResolvedValue({ count: 1 });
    prisma.appSetting.findUnique.mockResolvedValue({ value: "LMK Lajoie" });
  });

  it("mise en place : exige le mot de passe et garde la clé en attente, chiffrée", async () => {
    prisma.user.findUnique.mockResolvedValue({ ...baseUser });
    passwords.verify.mockResolvedValue(false);
    await expect(service.beginSetup(actor, "faux")).rejects.toMatchObject({ code: "CURRENT_PASSWORD_INVALID" });

    passwords.verify.mockResolvedValue(true);
    const setup = await service.beginSetup(actor, "bon");
    expect(setup.issuer).toBe("LMK Lajoie");
    expect(setup.otpauthUrl).toContain("otpauth://totp/LMK%20Lajoie%3Aadmin%40lajoie.cd");
    const stored = prisma.user.update.mock.calls[0][0].data.twoFactorPendingSecret as string;
    expect(box.open(stored)).toBe(setup.secret.replace(/ /g, ""));
  });

  it("activation : code juste → secret actif, 10 codes de secours hachés, audit", async () => {
    prisma.user.findUnique.mockResolvedValue({ ...baseUser, twoFactorPendingSecret: box.seal(secret) });
    await expect(service.enable(actor, "000000", meta)).rejects.toMatchObject({ code: "TWO_FACTOR_CODE_INVALID" });

    const { recoveryCodes } = await service.enable(actor, currentCode(), meta);
    expect(recoveryCodes).toHaveLength(10);
    const data = prisma.user.update.mock.calls[0][0].data;
    expect(box.open(data.twoFactorSecret)).toBe(secret);
    expect(data.twoFactorPendingSecret).toBeNull();
    expect(data.twoFactorRecoveryCodes).toHaveLength(10);
    expect(data.twoFactorRecoveryCodes).not.toContain(recoveryCodes[0]);
    expect(audit.write).toHaveBeenCalledWith(expect.objectContaining({ action: "TWO_FACTOR_ENABLED" }));
  });

  it("connexion : code d'application consommé une seule fois, code de secours retiré", async () => {
    const hash = hashRecoveryCode("ABCDE-FGHJK", "u1", `recovery:${KEY}`);
    const enabled = {
      ...baseUser,
      twoFactorSecret: box.seal(secret),
      twoFactorEnabledAt: new Date(),
      twoFactorRecoveryCodes: [hash, "autre"],
    };
    expect(await service.consumeCode(enabled, currentCode())).toBe("totp");
    prisma.user.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await service.consumeCode(enabled, currentCode())).toBeNull();

    expect(await service.consumeCode(enabled, "abcde fghjk")).toBe("recovery");
    expect(prisma.user.updateMany).toHaveBeenLastCalledWith({
      where: { id: "u1", twoFactorRecoveryCodes: { has: hash } },
      data: { twoFactorRecoveryCodes: ["autre"] },
    });
    expect(await service.consumeCode(enabled, "ZZZZZ-ZZZZZ")).toBeNull();
  });

  it("désactivation refusée quand le rôle l'impose", async () => {
    prisma.user.findUnique.mockResolvedValue({ ...baseUser, twoFactorEnabledAt: new Date() });
    policy.isRequiredFor.mockResolvedValue(true);
    await expect(service.disable(actor, "bon", "123456", meta)).rejects.toMatchObject({
      code: "TWO_FACTOR_REQUIRED_BY_POLICY",
    });
    expect(prisma.user.update).not.toHaveBeenCalled();
  });
});
