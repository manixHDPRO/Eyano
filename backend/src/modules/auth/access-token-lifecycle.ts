/**
 * Compare l’émission du JWT (claim `iat`, secondes UTC) au dernier changement de mot de passe (timestamptz).
 * Rejet si le jeton a été signé strictement avant `passwordChangedAt`.
 */
export function isAccessTokenStaleForPasswordChange(
  issuedAtSeconds: number | undefined,
  passwordChangedAt: Date | null,
): boolean {
  if (passwordChangedAt === null) {
    return false;
  }
  if (issuedAtSeconds === undefined || !Number.isFinite(issuedAtSeconds)) {
    return true;
  }
  return issuedAtSeconds * 1000 < passwordChangedAt.getTime();
}