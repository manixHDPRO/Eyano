import { buildHelmetOptions } from "./security-headers";

describe("security-headers", () => {
  it("désactive la CSP API et active nosniff", () => {
    const options = buildHelmetOptions({ nodeEnv: "development", enableHsts: false });
    expect(options.contentSecurityPolicy).toBe(false);
    expect(options.xContentTypeOptions).toBe(true);
    expect(options.frameguard).toEqual({ action: "deny" });
    expect(options.hsts).toBe(false);
  });

  it("active HSTS uniquement en production si demandé", () => {
    const options = buildHelmetOptions({ nodeEnv: "production", enableHsts: true });
    expect(options.hsts).toMatchObject({ maxAge: 31_536_000, includeSubDomains: true });
  });
});