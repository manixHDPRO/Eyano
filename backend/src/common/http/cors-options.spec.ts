import { buildHttpCorsOptions, buildSocketCorsOptions, isOriginAllowed, parseCorsOrigins } from "./cors-options";

describe("cors-options", () => {
  it("parse les origines multiples", () => {
    expect(parseCorsOrigins("https://a.test, https://b.test")).toEqual(["https://a.test", "https://b.test"]);
  });

  it("refuse une origine inconnue en production", () => {
    const allowed = ["https://eyano.test"];
    expect(isOriginAllowed("https://evil.test", allowed, "production")).toBe(false);
    expect(isOriginAllowed("https://eyano.test", allowed, "production")).toBe(true);
  });

  it("autorise l’absence d’Origin hors production uniquement", () => {
    const allowed = ["http://localhost:5173"];
    expect(isOriginAllowed(undefined, allowed, "development")).toBe(true);
    expect(isOriginAllowed(undefined, allowed, "production")).toBe(false);
  });

  it("expose une liste fermée Socket.IO en production", () => {
    const options = buildSocketCorsOptions({
      nodeEnv: "production",
      corsOrigin: "https://eyano.test",
    });
    expect(options.origin).toEqual(["https://eyano.test"]);
    expect(options.credentials).toBe(true);
  });

  it("utilise un validateur d’origine en développement HTTP", () => {
    const options = buildHttpCorsOptions({
      nodeEnv: "development",
      corsOrigin: "http://localhost:5173",
    });
    expect(typeof options.origin).toBe("function");
  });
});