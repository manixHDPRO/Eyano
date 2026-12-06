import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { ACCESS_ERROR } from "../src/common/access/access.constants";
import { hashPassword } from "../src/common/crypto/argon2";
import { ApiException } from "../src/common/exceptions/api.exception";
import type { AuthUser } from "../src/common/types/auth-user";
import { CashSessionsService } from "../src/modules/cash-sessions/cash-sessions.service";
import { PrismaService } from "../src/prisma/prisma.service";
import { createApp } from "./app.helper";

const PASSWORD = "Test_CashSessions_423B";
const MALFORMED_STORE = "not-a-valid-uuid";
const MALFORMED_SESSION = "not-a-session-uuid";
const NON_EXISTENT_SESSION = "00000000-0000-4000-8000-000000000099";

async function login(app: INestApplication, email: string): Promise<string> {
  const response = await request(app.getHttpServer())
    .post("/api/v1/auth/login")
    .send({ email, password: PASSWORD })
    .expect(200);
  return response.body.accessToken as string;
}

async function loadAuthUser(prisma: PrismaService, userId: string): Promise<AuthUser> {
  const row = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: {
      role: { include: { rolePermissions: { include: { permission: true } } } },
      storeMemberships: { include: { store: true }, orderBy: [{ isPrimary: "desc" }] },
    },
  });
  return {
    id: row.id,
    email: row.email,
    firstName: row.firstName,
    lastName: row.lastName,
    phone: row.phone,
    status: row.status,
    role: { id: row.role.id, code: row.role.code, name: row.role.name },
    permissions: row.role.rolePermissions.map((rp) => rp.permission.code).sort(),
    stores: row.storeMemberships.map((m) => ({
      id: m.store.id,
      code: m.store.code,
      name: m.store.name,
      isPrimary: m.isPrimary,
    })),
  };
}

function sessionIds(body: { items?: Array<{ id: string; store?: { id: string } }> }): string[] {
  return (body.items ?? []).map((item) => item.id);
}

function storeIdsFromList(body: { items?: Array<{ store: { id: string } }> }): string[] {
  return [...new Set((body.items ?? []).map((item) => item.store.id))];
}

describe("Cash Sessions — isolation boutique (LOT 4.2.3B)", () => {
  jest.setTimeout(240_000);

  let app: INestApplication;
  let prisma: PrismaService;
  let cashSessionsService: CashSessionsService;
  const suffix = `${Date.now()}`;

  let storeA = "";
  let storeB = "";
  let registerA = "";
  let registerB = "";
  let sessionAId = "";
  let sessionBId = "";

  const userIds = {
    cashierA: "",
    cashierB: "",
    dual: "",
    central: "",
    superAdmin: "",
    accountant: "",
    noStore: "",
  };

  const tokens = {
    cashierA: "",
    cashierB: "",
    dual: "",
    central: "",
    superAdmin: "",
    accountant: "",
    noStore: "",
  };

  const cleanup = {
    users: [] as string[],
    stores: [] as string[],
    registers: [] as string[],
    sessions: [] as string[],
  };

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    cashSessionsService = app.get(CashSessionsService);
    const passwordHash = await hashPassword(PASSWORD);

    const [centralRole, superRole, cashierRole, accountantRole] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { code: "CENTRAL_ADMIN" } }),
      prisma.role.findUniqueOrThrow({ where: { code: "SUPER_ADMIN" } }),
      prisma.role.findUniqueOrThrow({ where: { code: "CASHIER" } }),
      prisma.role.findUniqueOrThrow({ where: { code: "ACCOUNTANT" } }),
    ]);

    const sA = await prisma.store.create({
      data: { code: `CSA${suffix.slice(-4)}`, name: `Cash A ${suffix}`, status: "ACTIVE" },
    });
    const sB = await prisma.store.create({
      data: { code: `CSB${suffix.slice(-4)}`, name: `Cash B ${suffix}`, status: "ACTIVE" },
    });
    storeA = sA.id;
    storeB = sB.id;
    cleanup.stores.push(storeA, storeB);

    const regA = await prisma.cashRegister.create({
      data: { storeId: storeA, code: "CSA", name: "Caisse A", isDefault: true, status: "ACTIVE" },
    });
    const regB = await prisma.cashRegister.create({
      data: { storeId: storeB, code: "CSB", name: "Caisse B", isDefault: true, status: "ACTIVE" },
    });
    registerA = regA.id;
    registerB = regB.id;
    cleanup.registers.push(registerA, registerB);

    const mkUser = async (email: string, roleId: string, storeIds: string[]) => {
      const user = await prisma.user.create({
        data: { email, passwordHash, firstName: "CS", lastName: suffix, status: "ACTIVE", roleId },
      });
      cleanup.users.push(user.id);
      for (const storeId of storeIds) {
        await prisma.storeUser.create({
          data: { userId: user.id, storeId, isPrimary: storeId === storeIds[0] },
        });
      }
      return { id: user.id, token: await login(app, email) };
    };

    const a = await mkUser(`cs423.a.${suffix}@eyano.test`, cashierRole.id, [storeA]);
    const b = await mkUser(`cs423.b.${suffix}@eyano.test`, cashierRole.id, [storeB]);
    const dual = await mkUser(`cs423.dual.${suffix}@eyano.test`, cashierRole.id, [storeA, storeB]);
    const central = await mkUser(`cs423.central.${suffix}@eyano.test`, centralRole.id, []);
    const superAdmin = await mkUser(`cs423.super.${suffix}@eyano.test`, superRole.id, []);
    const accountant = await mkUser(`cs423.acct.${suffix}@eyano.test`, accountantRole.id, [storeA]);
    const noStore = await mkUser(`cs423.none.${suffix}@eyano.test`, cashierRole.id, []);

    userIds.cashierA = a.id;
    userIds.cashierB = b.id;
    userIds.dual = dual.id;
    userIds.central = central.id;
    userIds.superAdmin = superAdmin.id;
    userIds.accountant = accountant.id;
    userIds.noStore = noStore.id;

    tokens.cashierA = a.token;
    tokens.cashierB = b.token;
    tokens.dual = dual.token;
    tokens.central = central.token;
    tokens.superAdmin = superAdmin.token;
    tokens.accountant = accountant.token;
    tokens.noStore = noStore.token;

    const openSession = async (registerId: string, token: string) => {
      const res = await request(app.getHttpServer())
        .post("/api/v1/cash-sessions/open")
        .set("Authorization", `Bearer ${token}`)
        .send({ cashRegisterId: registerId, openingFloatUsd: 50, openingFloatCdf: 10_000 })
        .expect(201);
      const id = res.body.id as string;
      cleanup.sessions.push(id);
      return id;
    };

    sessionAId = await openSession(registerA, tokens.central);
    sessionBId = await openSession(registerB, tokens.central);
  });

  afterAll(async () => {
    if (cleanup.sessions.length) {
      await prisma.cashSession.deleteMany({ where: { id: { in: cleanup.sessions } } }).catch(() => undefined);
    }
    if (cleanup.registers.length) {
      await prisma.cashRegister.deleteMany({ where: { id: { in: cleanup.registers } } }).catch(() => undefined);
    }
    if (cleanup.stores.length) {
      await prisma.store.deleteMany({ where: { id: { in: cleanup.stores } } }).catch(() => undefined);
    }
    if (cleanup.users.length) {
      await prisma.user.deleteMany({ where: { id: { in: cleanup.users } } }).catch(() => undefined);
    }
    await app.close();
  });

  it("1 — caissier A : accès à ses sessions", async () => {
    const list = await request(app.getHttpServer())
      .get("/api/v1/cash-sessions?page=1&pageSize=50")
      .set("Authorization", `Bearer ${tokens.cashierA}`)
      .expect(200);
    expect(sessionIds(list.body)).toContain(sessionAId);
    expect(storeIdsFromList(list.body)).toEqual([storeA]);

    const detail = await request(app.getHttpServer())
      .get(`/api/v1/cash-sessions/${sessionAId}`)
      .set("Authorization", `Bearer ${tokens.cashierA}`)
      .expect(200);
    expect(detail.body.id).toBe(sessionAId);
    expect(detail.body.store.id).toBe(storeA);
  });

  it("2 — caissier A : consultation session boutique B refusée (STORE_SCOPE_DENIED)", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/cash-sessions/${sessionBId}`)
      .set("Authorization", `Bearer ${tokens.cashierA}`)
      .expect(403);
    expect(res.body.code).toBe(ACCESS_ERROR.STORE_SCOPE_DENIED);
  });

  it("3 — caissier A : current sur caisse B refusé", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/cash-sessions/current?cashRegisterId=${registerB}`)
      .set("Authorization", `Bearer ${tokens.cashierA}`)
      .expect(403);
    expect(res.body.code).toBe(ACCESS_ERROR.STORE_SCOPE_DENIED);
  });

  it("4 — caissier A : clôture session boutique B refusée", async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/v1/cash-sessions/${sessionBId}/close`)
      .set("Authorization", `Bearer ${tokens.cashierA}`)
      .send({ countedUsd: 50, countedCdf: 10_000 })
      .expect(403);
    expect(res.body.code).toBe(ACCESS_ERROR.STORE_SCOPE_DENIED);
  });

  it("5 — caissier A : ouverture sur caisse étrangère refusée", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/v1/cash-sessions/open")
      .set("Authorization", `Bearer ${tokens.cashierA}`)
      .send({ cashRegisterId: registerB, openingFloatUsd: 1, openingFloatCdf: 100 })
      .expect(403);
    expect(res.body.code).toBe(ACCESS_ERROR.STORE_SCOPE_DENIED);
  });

  it("6 — liste filtrée aux boutiques assignées (caissier A)", async () => {
    const list = await request(app.getHttpServer())
      .get("/api/v1/cash-sessions?page=1&pageSize=100")
      .set("Authorization", `Bearer ${tokens.cashierA}`)
      .expect(200);
    expect(sessionIds(list.body)).toContain(sessionAId);
    expect(sessionIds(list.body)).not.toContain(sessionBId);
  });

  it("7 — utilisateur dual : sessions des deux boutiques", async () => {
    const list = await request(app.getHttpServer())
      .get("/api/v1/cash-sessions?page=1&pageSize=100")
      .set("Authorization", `Bearer ${tokens.dual}`)
      .expect(200);
    const ids = sessionIds(list.body);
    expect(ids).toContain(sessionAId);
    expect(ids).toContain(sessionBId);
    const stores = storeIdsFromList(list.body);
    expect(stores).toContain(storeA);
    expect(stores).toContain(storeB);
  });

  it("8 — storeId explicite interdit : 403 STORE_SCOPE_DENIED", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/cash-sessions?storeId=${storeB}`)
      .set("Authorization", `Bearer ${tokens.cashierA}`)
      .expect(403);
    expect(res.body.code).toBe(ACCESS_ERROR.STORE_SCOPE_DENIED);
  });

  it("9 — utilisateur sans StoreUser : aucune session", async () => {
    const list = await request(app.getHttpServer())
      .get("/api/v1/cash-sessions?page=1&pageSize=50")
      .set("Authorization", `Bearer ${tokens.noStore}`)
      .expect(200);
    expect(list.body.total).toBe(0);
    expect(sessionIds(list.body)).toHaveLength(0);
  });

  it("10 — SUPER_ADMIN : accès global", async () => {
    const list = await request(app.getHttpServer())
      .get("/api/v1/cash-sessions?page=1&pageSize=100")
      .set("Authorization", `Bearer ${tokens.superAdmin}`)
      .expect(200);
    expect(sessionIds(list.body)).toContain(sessionAId);
    expect(sessionIds(list.body)).toContain(sessionBId);
  });

  it("11 — CENTRAL_ADMIN : accès global", async () => {
    const list = await request(app.getHttpServer())
      .get("/api/v1/cash-sessions?page=1&pageSize=100")
      .set("Authorization", `Bearer ${tokens.central}`)
      .expect(200);
    expect(sessionIds(list.body)).toContain(sessionAId);
    expect(sessionIds(list.body)).toContain(sessionBId);
  });

  it("12 — comptable (reports.read, sans cash.session) : lecture seule", async () => {
    await request(app.getHttpServer())
      .get("/api/v1/cash-sessions?page=1&pageSize=50")
      .set("Authorization", `Bearer ${tokens.accountant}`)
      .expect(200);

    await request(app.getHttpServer())
      .get(`/api/v1/cash-sessions/${sessionAId}`)
      .set("Authorization", `Bearer ${tokens.accountant}`)
      .expect(200);

    await request(app.getHttpServer())
      .post("/api/v1/cash-sessions/open")
      .set("Authorization", `Bearer ${tokens.accountant}`)
      .send({ cashRegisterId: registerA, openingFloatUsd: 0, openingFloatCdf: 0 })
      .expect(403)
      .expect((res) => {
        expect(res.body.code).toBe(ACCESS_ERROR.FORBIDDEN);
      });

    await request(app.getHttpServer())
      .post(`/api/v1/cash-sessions/${sessionAId}/close`)
      .set("Authorization", `Bearer ${tokens.accountant}`)
      .send({ countedUsd: 50, countedCdf: 10_000 })
      .expect(403)
      .expect((res) => {
        expect(res.body.code).toBe(ACCESS_ERROR.FORBIDDEN);
      });
  });

  it("13 — UUID malformés : HTTP 400", async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/cash-sessions?storeId=${MALFORMED_STORE}`)
      .set("Authorization", `Bearer ${tokens.cashierA}`)
      .expect(400);

    await request(app.getHttpServer())
      .get(`/api/v1/cash-sessions/${MALFORMED_SESSION}`)
      .set("Authorization", `Bearer ${tokens.cashierA}`)
      .expect(400);
  });

  it("14 — service direct : storeId interdit lève STORE_SCOPE_DENIED (pas liste vide)", async () => {
    const actor = await loadAuthUser(prisma, userIds.cashierA);
    try {
      await cashSessionsService.list(actor, {
        page: 1,
        pageSize: 10,
        storeId: storeB,
      });
      throw new Error("list aurait dû échouer");
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(ApiException);
      expect((error as ApiException).code).toBe(ACCESS_ERROR.STORE_SCOPE_DENIED);
    }
  });

  it("session inexistante : 404 (périmètre inchangé)", async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/cash-sessions/${NON_EXISTENT_SESSION}`)
      .set("Authorization", `Bearer ${tokens.cashierA}`)
      .expect(404);
  });
});