import { createHmac, randomInt } from "node:crypto";

/** Alphabet sans caractères ambigus (pas de 0/O, 1/I/L) : codes faciles à recopier depuis le papier. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const RECOVERY_CODE_COUNT = 10;

/** Dix codes de secours au format « XXXXX-XXXXX » (≈ 49 bits chacun). */
export function generateRecoveryCodes(count: number = RECOVERY_CODE_COUNT): string[] {
  return Array.from({ length: count }, () => {
    let raw = "";
    for (let i = 0; i < 10; i += 1) {
      raw += ALPHABET[randomInt(ALPHABET.length)];
    }
    return `${raw.slice(0, 5)}-${raw.slice(5)}`;
  });
}

export function normalizeRecoveryCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * Empreinte d'un code de secours : HMAC-SHA256 avec une clé serveur, liée à l'utilisateur.
 * Une copie de la base seule ne permet ni de retrouver les codes ni de les tester hors ligne.
 */
export function hashRecoveryCode(code: string, userId: string, serverKey: string): string {
  return createHmac("sha256", serverKey).update(`eyano-recovery:${userId}:${normalizeRecoveryCode(code)}`).digest("hex");
}

/** Un code de secours ressemble à 10 caractères alphanumériques (tirets et espaces ignorés). */
export function looksLikeRecoveryCode(code: string): boolean {
  return normalizeRecoveryCode(code).length === 10;
}
