import { ACCESS_ERROR } from "./access.constants";
import type { AccessContext } from "../types/access-context";
import type { AuthUser } from "../types/auth-user";
import type { StoreScopeMeta } from "../decorators/store-scoped.decorator";
import type { AuthenticatedRequest } from "../types/authenticated-request";
import {
  accessContextFromActor,
  assertStoreScopeAllowed,
  isGlobalScopeRole,
  isWellFormedStoreUuid,
  normalizeStoreIdParameter,
  parseExplicitStoreIdParameter,
  readStoreIdFromRequest,
  resolveStoreIdsForList,
  toStoreIdWhere,
} from "./store-scope.util";

const STORE_A = "11111111-1111-4111-8111-111111111111";
const STORE_B = "22222222-2222-4222-8222-222222222222";

function cashierContext(): AccessContext {
  return {
    roleCode: "CASHIER",
    permissions: ["sales.create"],
    storeIds: [STORE_A],
    stores: [{ id: STORE_A, code: "A", name: "A", isPrimary: true }],
    isGlobalScope: false,
  };
}

function dualContext(): AccessContext {
  return {
    roleCode: "CASHIER",
    permissions: ["reports.read"],
    storeIds: [STORE_A, STORE_B],
    stores: [
      { id: STORE_A, code: "A", name: "A", isPrimary: true },
      { id: STORE_B, code: "B", name: "B", isPrimary: false },
    ],
    isGlobalScope: false,
  };
}

function centralContext(): AccessContext {
  return {
    roleCode: "CENTRAL_ADMIN",
    permissions: ["reports.read"],
    storeIds: [],
    stores: [],
    isGlobalScope: true,
  };
}

function warehouseContext(): AccessContext {
  return {
    roleCode: "WAREHOUSE_MANAGER",
    permissions: ["stock.read"],
    storeIds: [],
    stores: [],
    isGlobalScope: false,
  };
}

describe("parseExplicitStoreIdParameter", () => {
  it("absent pour undefined, null, vide et espaces", () => {
    expect(parseExplicitStoreIdParameter(undefined)).toEqual({ status: "absent" });
    expect(parseExplicitStoreIdParameter(null)).toEqual({ status: "absent" });
    expect(parseExplicitStoreIdParameter("")).toEqual({ status: "absent" });
    expect(parseExplicitStoreIdParameter("   ")).toEqual({ status: "absent" });
    expect(parseExplicitStoreIdParameter([])).toEqual({ status: "absent" });
  });

  it("malformé pour types non texte et UUID invalide explicite", () => {
    expect(parseExplicitStoreIdParameter(42)).toEqual({ status: "malformed" });
    expect(parseExplicitStoreIdParameter(true)).toEqual({ status: "malformed" });
    expect(parseExplicitStoreIdParameter({ id: STORE_A })).toEqual({ status: "malformed" });
    expect(parseExplicitStoreIdParameter(["x"])).toEqual({ status: "malformed" });
    expect(parseExplicitStoreIdParameter("not-a-uuid")).toEqual({ status: "malformed" });
  });

  it("ok pour UUID valide", () => {
    expect(parseExplicitStoreIdParameter(STORE_A)).toEqual({ status: "ok", storeId: STORE_A });
    expect(parseExplicitStoreIdParameter(`  ${STORE_A}  `)).toEqual({ status: "ok", storeId: STORE_A });
  });
});

describe("assertStoreScopeAllowed", () => {
  const allow = () => true;
  const deny = () => false;

  it("cross-store-only : absent OK, malformé 400, interdit 403", () => {
    expect(() => assertStoreScopeAllowed("cross-store-only", { status: "absent" }, allow)).not.toThrow();
    expect(() => assertStoreScopeAllowed("cross-store-only", { status: "malformed" }, allow)).toThrow(
      expect.objectContaining({ code: ACCESS_ERROR.STORE_SCOPE_INVALID }),
    );
    expect(() =>
      assertStoreScopeAllowed("cross-store-only", { status: "ok", storeId: STORE_B }, deny),
    ).toThrow(expect.objectContaining({ code: ACCESS_ERROR.STORE_SCOPE_DENIED }));
  });

  it("optional : même contrôle explicite que cross-store-only", () => {
    expect(() => assertStoreScopeAllowed("optional", { status: "absent" }, deny)).not.toThrow();
    expect(() =>
      assertStoreScopeAllowed("optional", { status: "ok", storeId: STORE_A }, allow),
    ).not.toThrow();
  });

  it("require-explicit : absent 400, malformé 400, interdit 403, autorisé OK", () => {
    expect(() => assertStoreScopeAllowed("require-explicit", { status: "absent" }, allow)).toThrow(
      expect.objectContaining({ code: ACCESS_ERROR.STORE_SCOPE_REQUIRED }),
    );
    expect(() => assertStoreScopeAllowed("require-explicit", { status: "malformed" }, allow)).toThrow(
      expect.objectContaining({ code: ACCESS_ERROR.STORE_SCOPE_INVALID }),
    );
    expect(() =>
      assertStoreScopeAllowed("require-explicit", { status: "ok", storeId: STORE_B }, deny),
    ).toThrow(expect.objectContaining({ code: ACCESS_ERROR.STORE_SCOPE_DENIED }));
    expect(() =>
      assertStoreScopeAllowed("require-explicit", { status: "ok", storeId: STORE_A }, allow),
    ).not.toThrow();
  });
});

describe("normalizeStoreIdParameter", () => {
  it("trim et ignore vide", () => {
    expect(normalizeStoreIdParameter("  ")).toBeUndefined();
    expect(normalizeStoreIdParameter(`  ${STORE_A}  `)).toBe(STORE_A);
  });

  it("ignore null et non-string", () => {
    expect(normalizeStoreIdParameter(null)).toBeUndefined();
    expect(normalizeStoreIdParameter(undefined)).toBeUndefined();
    expect(normalizeStoreIdParameter(42)).toBeUndefined();
  });
});

describe("readStoreIdFromRequest", () => {
  const meta: StoreScopeMeta = { source: "query", key: "storeId", mode: "cross-store-only" };

  it("lit query avec normalisation", () => {
    const request = { query: { storeId: ` ${STORE_A} ` }, params: {}, body: {} } as unknown as AuthenticatedRequest;
    expect(readStoreIdFromRequest(request, meta)).toBe(STORE_A);
  });

  it("retourne undefined pour query vide", () => {
    const request = { query: { storeId: "" }, params: {}, body: {} } as unknown as AuthenticatedRequest;
    expect(readStoreIdFromRequest(request, meta)).toBeUndefined();
  });
});

describe("resolveStoreIdsForList", () => {
  it("CENTRAL_ADMIN sans storeId → global", () => {
    expect(resolveStoreIdsForList(centralContext())).toEqual({ kind: "global" });
  });

  it("CENTRAL_ADMIN avec storeId → filtre unique", () => {
    expect(resolveStoreIdsForList(centralContext(), STORE_A)).toEqual({
      kind: "filtered",
      storeIds: [STORE_A],
    });
  });

  it("mono-boutique sans storeId → boutique assignée", () => {
    expect(resolveStoreIdsForList(cashierContext())).toEqual({
      kind: "filtered",
      storeIds: [STORE_A],
    });
  });

  it("multi-boutiques sans storeId → union", () => {
    expect(resolveStoreIdsForList(dualContext())).toEqual({
      kind: "filtered",
      storeIds: [STORE_A, STORE_B],
    });
  });

  it("storeId interdit → STORE_SCOPE_DENIED", () => {
    expect(() => resolveStoreIdsForList(cashierContext(), STORE_B)).toThrow(
      expect.objectContaining({ code: ACCESS_ERROR.STORE_SCOPE_DENIED }),
    );
  });

  it("WAREHOUSE_MANAGER sans boutique assignée et sans storeId → ensemble vide", () => {
    expect(resolveStoreIdsForList(warehouseContext())).toEqual({ kind: "filtered", storeIds: [] });
  });

  it("WAREHOUSE_MANAGER n'est pas global", () => {
    expect(isGlobalScopeRole("WAREHOUSE_MANAGER")).toBe(false);
  });

  it("rejectMalformed lève STORE_SCOPE_INVALID", () => {
    expect(() =>
      resolveStoreIdsForList(cashierContext(), "not-a-uuid", { rejectMalformed: true }),
    ).toThrow(expect.objectContaining({ code: ACCESS_ERROR.STORE_SCOPE_INVALID }));
  });
});

describe("toStoreIdWhere", () => {
  it("global → clause vide", () => {
    expect(toStoreIdWhere({ kind: "global" })).toEqual({});
  });

  it("une boutique", () => {
    expect(toStoreIdWhere({ kind: "filtered", storeIds: [STORE_A] })).toEqual({ storeId: STORE_A });
  });

  it("plusieurs boutiques", () => {
    expect(toStoreIdWhere({ kind: "filtered", storeIds: [STORE_A, STORE_B] })).toEqual({
      storeId: { in: [STORE_A, STORE_B] },
    });
  });
});

describe("accessContextFromActor", () => {
  it("dérive isGlobalScope des rôles globaux uniquement", () => {
    const actor: AuthUser = {
      id: "u1",
      email: "a@test",
      firstName: "A",
      lastName: "B",
      phone: null,
      status: "ACTIVE",
      role: { id: "r1", code: "CENTRAL_ADMIN", name: "Central" },
      permissions: [],
      stores: [],
      twoFactor: { enabled: false, required: false },
    };
    expect(accessContextFromActor(actor).isGlobalScope).toBe(true);
    // Le comptable contrôle tout le réseau ; le gestionnaire d'entrepôt et le caissier restent limités.
    expect(accessContextFromActor({ ...actor, role: { ...actor.role, code: "ACCOUNTANT" } }).isGlobalScope).toBe(true);
    expect(accessContextFromActor({ ...actor, role: { ...actor.role, code: "WAREHOUSE_MANAGER" } }).isGlobalScope).toBe(false);
    expect(accessContextFromActor({ ...actor, role: { ...actor.role, code: "CASHIER" } }).isGlobalScope).toBe(false);
  });
});

describe("isWellFormedStoreUuid", () => {
  it("accepte un UUID v4 valide", () => {
    expect(isWellFormedStoreUuid(STORE_A)).toBe(true);
  });

  it("rejette une chaîne non UUID", () => {
    expect(isWellFormedStoreUuid("abc")).toBe(false);
  });
});