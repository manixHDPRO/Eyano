import { INestApplication } from "@nestjs/common";
import request from "supertest";
import { hashPassword } from "../src/common/crypto/argon2";
import { PrismaService } from "../src/prisma/prisma.service";
import { createApp } from "./app.helper";

const PASSWORD = "Test_StoreScope_Phase2";

async function login(app: INestApplication, email: string): Promise<string> {
  const response = await request(app.getHttpServer())
    .post("/api/v1/auth/login")
    .send({ email, password: PASSWORD })
    .expect(200);
  return response.body.accessToken as string;
}

describe("StoreScope PermissionsGuard (LOT 4.2 phase 2)", () => {
  jest.setTimeout(90_000);

  let app: INestApplication;
  let prisma: PrismaService;
  const suffix = `${Date.now()}`;
  let storeA = "";
  let storeB = "";
  let cashierToken = "";
  let adminToken = "";
  let wmToken = "";
  let transferReaderToken = "";
  const cleanup = { users: [] as string[], stores: [] as string[], roles: [] as string[] };

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    const passwordHash = await hashPassword(PASSWORD);

    const [cashierRole, centralRole, wmRole, permStockRead, permTransfersCreate] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { code: "CASHIER" } }),
      prisma.role.findUniqueOrThrow({ where: { code: "CENTRAL_ADMIN" } }),
      prisma.role.findUniqueOrThrow({ where: { code: "WAREHOUSE_MANAGER" } }),
      prisma.permission.findUniqueOrThrow({ where: { code: "stock.read" } }),
      prisma.permission.findUniqueOrThrow({ where: { code: "transfers.create" } }),
    ]);

    const wmTestRole = await prisma.role.create({
      data: {
        code: `SS_WM_${suffix}`.slice(0, 32),
        name: "WM scope test",
        isSystem: false,
        rolePermissions: {
          create: [
            { permissionId: permStockRead.id },
            { permissionId: permTransfersCreate.id },
          ],
        },
      },
    });
    const transferReaderRole = await prisma.role.create({
      data: {
        code: `SS_TR_${suffix}`.slice(0, 32),
        name: "Transfer reader A",
        isSystem: false,
        rolePermissions: { create: [{ permissionId: permTransfersCreate.id }] },
      },
    });
    cleanup.roles.push(wmTestRole.id, transferReaderRole.id);

    const sA = await prisma.store.create({
      data: { code: `SSA${suffix.slice(-4)}`, name: `SS A ${suffix}`, status: "ACTIVE" },
    });
    const sB = await prisma.store.create({
      data: { code: `SSB${suffix.slice(-4)}`, name: `SS B ${suffix}`, status: "ACTIVE" },
    });
    storeA = sA.id;
    storeB = sB.id;
    cleanup.stores.push(storeA, storeB);

    const cashier = await prisma.user.create({
      data: {
        email: `ss.cashier.${suffix}@eyano.test`,
        passwordHash,
        firstName: "C",
        lastName: "Scope",
        status: "ACTIVE",
        roleId: cashierRole.id,
      },
    });
    await prisma.storeUser.create({ data: { userId: cashier.id, storeId: storeA, isPrimary: true } });

    const admin = await prisma.user.create({
      data: {
        email: `ss.admin.${suffix}@eyano.test`,
        passwordHash,
        firstName: "A",
        lastName: "Scope",
        status: "ACTIVE",
        roleId: centralRole.id,
      },
    });

    const wm = await prisma.user.create({
      data: {
        email: `ss.wm.${suffix}@eyano.test`,
        passwordHash,
        firstName: "W",
        lastName: "M",
        status: "ACTIVE",
        roleId: wmTestRole.id,
      },
    });

    const transferReader = await prisma.user.create({
      data: {
        email: `ss.tr.${suffix}@eyano.test`,
        passwordHash,
        firstName: "T",
        lastName: "R",
        status: "ACTIVE",
        roleId: transferReaderRole.id,
      },
    });
    await prisma.storeUser.create({ data: { userId: transferReader.id, storeId: storeA, isPrimary: true } });

    cleanup.users.push(cashier.id, admin.id, wm.id, transferReader.id);
    cashierToken = await login(app, cashier.email);
    adminToken = await login(app, admin.email);
    wmToken = await login(app, wm.email);
    transferReaderToken = await login(app, transferReader.email);
  });

  afterAll(async () => {
    if (cleanup.users.length) {
      await prisma.storeUser.deleteMany({ where: { userId: { in: cleanup.users } } });
      await prisma.refreshToken.deleteMany({ where: { userId: { in: cleanup.users } } });
      await prisma.loginHistory.deleteMany({ where: { userId: { in: cleanup.users } } });
      await prisma.user.deleteMany({ where: { id: { in: cleanup.users } } });
    }
    if (cleanup.stores.length) {
      await prisma.store.deleteMany({ where: { id: { in: cleanup.stores } } });
    }
    if (cleanup.roles.length) {
      await prisma.rolePermission.deleteMany({ where: { roleId: { in: cleanup.roles } } });
      await prisma.role.deleteMany({ where: { id: { in: cleanup.roles } } });
    }
    await app.close();
  });

  describe("access-demo — modes", () => {
    it("cross-store-only : absent 200, interdit 403, malformé 400, autorisé 200", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/access-demo/store-scope")
        .set("Authorization", `Bearer ${cashierToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .get(`/api/v1/access-demo/store-scope?storeId=${storeB}`)
        .set("Authorization", `Bearer ${cashierToken}`)
        .expect(403);

      const bad = await request(app.getHttpServer())
        .get("/api/v1/access-demo/store-scope?storeId=not-a-uuid")
        .set("Authorization", `Bearer ${cashierToken}`)
        .expect(400);
      expect(bad.body.code).toBe("STORE_SCOPE_INVALID");

      await request(app.getHttpServer())
        .get(`/api/v1/access-demo/store-scope?storeId=${storeA}`)
        .set("Authorization", `Bearer ${cashierToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .get("/api/v1/access-demo/store-scope?storeId=%20%20")
        .set("Authorization", `Bearer ${cashierToken}`)
        .expect(200);
    });

    it("optional : idem sur paramètres explicites", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/access-demo/store-scope-optional")
        .set("Authorization", `Bearer ${cashierToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .get(`/api/v1/access-demo/store-scope-optional?storeId=${storeB}`)
        .set("Authorization", `Bearer ${cashierToken}`)
        .expect(403);
    });

    it("require-explicit : absent 400, autorisé 200", async () => {
      const missing = await request(app.getHttpServer())
        .get("/api/v1/access-demo/store-scope-required")
        .set("Authorization", `Bearer ${cashierToken}`)
        .expect(400);
      expect(missing.body.code).toBe("STORE_SCOPE_REQUIRED");

      await request(app.getHttpServer())
        .get(`/api/v1/access-demo/store-scope-required?storeId=${storeA}`)
        .set("Authorization", `Bearer ${cashierToken}`)
        .expect(200);
    });

    it("CENTRAL_ADMIN : storeId arbitraire autorisé", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/access-demo/store-scope?storeId=${storeB}`)
        .set("Authorization", `Bearer ${adminToken}`)
        .expect(200);
    });
  });

  describe("payments/summary (@StoreScoped optional)", () => {
    it("sans storeId : 200", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/payments/summary")
        .set("Authorization", `Bearer ${cashierToken}`)
        .expect(200);
    });

    it("storeId interdit : 403", async () => {
      const response = await request(app.getHttpServer())
        .get(`/api/v1/payments/summary?storeId=${storeB}`)
        .set("Authorization", `Bearer ${cashierToken}`)
        .expect(403);
      expect(response.body.code).toBe("STORE_SCOPE_DENIED");
    });

    it("storeId autorisé : 200", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/payments/summary?storeId=${storeA}`)
        .set("Authorization", `Bearer ${cashierToken}`)
        .expect(200);
    });

    it("UUID malformé : 400", async () => {
      const response = await request(app.getHttpServer())
        .get("/api/v1/payments/summary?storeId=123")
        .set("Authorization", `Bearer ${cashierToken}`)
        .expect(400);
      expect(response.body.code).toBe("STORE_SCOPE_INVALID");
    });
  });

  describe("transfers list (@StoreScoped optional)", () => {
    it("WAREHOUSE_MANAGER sans storeId : 200 (filtrage implicite buildScope)", async () => {
      await request(app.getHttpServer())
        .get("/api/v1/transfers?page=1&pageSize=5")
        .set("Authorization", `Bearer ${wmToken}`)
        .expect(200);
    });

    it("utilisateur mono-boutique : storeId interdit → 403", async () => {
      const response = await request(app.getHttpServer())
        .get(`/api/v1/transfers?page=1&pageSize=5&storeId=${storeB}`)
        .set("Authorization", `Bearer ${transferReaderToken}`)
        .expect(403);
      expect(response.body.code).toBe("STORE_SCOPE_DENIED");
    });

    it("utilisateur mono-boutique : storeId autorisé → 200", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/transfers?page=1&pageSize=5&storeId=${storeA}`)
        .set("Authorization", `Bearer ${transferReaderToken}`)
        .expect(200);
    });

    it("malformé : 400", async () => {
      const response = await request(app.getHttpServer())
        .get("/api/v1/transfers?storeId=bad")
        .set("Authorization", `Bearer ${transferReaderToken}`)
        .expect(400);
      expect(response.body.code).toBe("STORE_SCOPE_INVALID");
    });
  });
});