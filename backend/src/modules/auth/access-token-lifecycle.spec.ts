import { isAccessTokenStaleForPasswordChange } from "./access-token-lifecycle";

describe("isAccessTokenStaleForPasswordChange", () => {
  it("ignore si passwordChangedAt est null", () => {
    expect(isAccessTokenStaleForPasswordChange(1_700_000_000, null)).toBe(false);
  });

  it("rejette si iat est absent", () => {
    expect(isAccessTokenStaleForPasswordChange(undefined, new Date("2026-01-01T00:00:00.000Z"))).toBe(true);
  });

  it("rejette un jeton émis avant le changement de mot de passe", () => {
    const changedAt = new Date("2026-06-01T12:00:00.500Z");
    const iatSeconds = Math.floor(new Date("2026-06-01T12:00:00.000Z").getTime() / 1000);
    expect(isAccessTokenStaleForPasswordChange(iatSeconds, changedAt)).toBe(true);
  });

  it("accepte un jeton émis au même instant ou après le changement", () => {
    const changedAt = new Date("2026-06-01T12:00:00.000Z");
    const iatSameSecond = Math.floor(changedAt.getTime() / 1000);
    expect(isAccessTokenStaleForPasswordChange(iatSameSecond, changedAt)).toBe(false);

    const iatAfter = Math.floor(new Date("2026-06-01T12:00:01.000Z").getTime() / 1000);
    expect(isAccessTokenStaleForPasswordChange(iatAfter, changedAt)).toBe(false);
  });
});