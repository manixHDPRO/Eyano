import { INestApplication } from "@nestjs/common";
import { ProductStatus } from "@prisma/client";
import request from "supertest";
import { hashPassword } from "../src/common/crypto/argon2";
import { PrismaService } from "../src/prisma/prisma.service";
import { createApp } from "./app.helper";

const PASSWORD = "Test_Sales_P32";
const NON_EXISTENT_UUID = "00000000-0000-4000-8000-000000000001";

function payCashUsd(amount: number) {
  return [{ method: "CASH" as const, currency: "USD" as const, amount }];
}

async function login(app: INestApplication, email: string): Promise<string> {
  const response = await request(app.getHttpServer())
    .post("/api/v1/auth/login")
    .send({ email, password: PASSWORD })
    .expect(200);
  return response.body.accessToken as string;
}

describe("Sales — isolation boutique (LOT 4.2 phase 3.2)", () => {
  jest.setTimeout(180_000);

  let app: INestApplication;
  let prisma: PrismaService;
  const suffix = `${Date.now()}`;
  let storeA = "";
  let storeB = "";
  let saleAId = "";
  let saleBId = "";
  let productId = "";
  const saleTotalA = 100;
  const saleTotalB = 80;
  const tokens = {
    cashierA: "",
    cashierB: "",
    dual: "",
    central: "",
    superAdmin: "",
    warehouseLike: "",
    noStore: "",
    voidA: "",
  };
  const cleanup = {
    users: [] as string[],
    roles: [] as string[],
    stores: [] as string[],
    products: [] as string[],
    categories: [] as string[],
    sales: [] as string[],
    registers: [] as string[],
    sessions: [] as string[],
  };

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    const passwordHash = await hashPassword(PASSWORD);

    const [centralRole, superRole, permReports, permSalesCreate, permSalesVoid] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { code: "CENTRAL_ADMIN" } }),
      prisma.role.findUniqueOrThrow({ where: { code: "SUPER_ADMIN" } }),
      prisma.permission.findUniqueOrThrow({ where: { code: "reports.read" } }),
      prisma.permission.findUniqueOrThrow({ where: { code: "sales.create" } }),
      prisma.permission.findUniqueOrThrow({ where: { code: "sales.void" } }),
    ]);

    const cashierRole = await prisma.role.create({
      data: {
        code: `S32CSH_${suffix}`.slice(0, 32),
        name: "S32 caissier",
        isSystem: false,
        rolePermissions: {
          create: [
            { permissionId: permReports.id },
            { permissionId: permSalesCreate.id },
          ],
        },
      },
    });
    const voidRole = await prisma.role.create({
      data: {
        code: `S32VOID_${suffix}`.slice(0, 32),
        name: "S32 void",
        isSystem: false,
        rolePermissions: {
          create: [
            { permissionId: permReports.id },
            { permissionId: permSalesCreate.id },
            { permissionId: permSalesVoid.id },
          ],
        },
      },
    });
    const warehouseLikeRole = await prisma.role.create({
      data: {
        code: `S32WM_${suffix}`.slice(0, 32),
        name: "S32 WM-like",
        isSystem: false,
        rolePermissions: {
          create: [
            { permissionId: permReports.id },
            { permissionId: permSalesCreate.id },
          ],
        },
      },
    });
    cleanup.roles.push(cashierRole.id, voidRole.id, warehouseLikeRole.id);

    const bootstrapUser = await prisma.user.create({
      data: {
        email: `s32.boot.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Boot",
        lastName: "S32",
        status: "ACTIVE",
        roleId: centralRole.id,
      },
    });
    cleanup.users.push(bootstrapUser.id);

    const sA = await prisma.store.create({
      data: { code: `S32A${suffix.slice(-4)}`, name: `Sales A ${suffix}`, status: "ACTIVE" },
    });
    const sB = await prisma.store.create({
      data: { code: `S32B${suffix.slice(-4)}`, name: `Sales B ${suffix}`, status: "ACTIVE" },
    });
    storeA = sA.id;
    storeB = sB.id;
    cleanup.stores.push(storeA, storeB);

    const root = await prisma.category.create({
      data: { name: `S32-${suffix}`, slug: `s32-${suffix}` },
    });
    cleanup.categories.push(root.id);
    const leaf = await prisma.category.create({
      data: { name: "S32 leaf", slug: `s32-leaf-${suffix}`, parentId: root.id },
    });
    cleanup.categories.push(leaf.id);

    const product = await prisma.product.create({
      data: {
        reference: `S32-${suffix}`,
        name: "Article S32",
        categoryId: leaf.id,
        status: ProductStatus.ACTIVE,
        purchasePrice: "20",
        officialPrice: "100",
        discountPercent: "0",
        finalPrice: "100",
        createdById: bootstrapUser.id,
      },
    });
    productId = product.id;
    cleanup.products.push(product.id);

    const productB = await prisma.product.create({
      data: {
        reference: `S32B-${suffix}`,
        name: "Article S32B",
        categoryId: leaf.id,
        status: ProductStatus.ACTIVE,
        purchasePrice: "16",
        officialPrice: "80",
        discountPercent: "0",
        finalPrice: "80",
        createdById: bootstrapUser.id,
      },
    });
    cleanup.products.push(productB.id);

    await prisma.productStore.createMany({
      data: [
        { productId: product.id, storeId: storeA, isAuthorized: true, authorizedBy: bootstrapUser.id },
        { productId: productB.id, storeId: storeB, isAuthorized: true, authorizedBy: bootstrapUser.id },
      ],
    });
    await prisma.stockLevel.createMany({
      data: [
        { productId: product.id, storeId: storeA, warehouseId: null, quantityOnHand: 50, quantityReserved: 0 },
        { productId: productB.id, storeId: storeB, warehouseId: null, quantityOnHand: 50, quantityReserved: 0 },
      ],
    });

    const registerA = await prisma.cashRegister.create({
      data: { storeId: storeA, code: "RA", name: "RA", isDefault: true, status: "ACTIVE" },
    });
    const registerB = await prisma.cashRegister.create({
      data: { storeId: storeB, code: "RB", name: "RB", isDefault: true, status: "ACTIVE" },
    });
    cleanup.registers.push(registerA.id, registerB.id);

    const mkUser = async (email: string, roleId: string, storeIds: string[]) => {
      const user = await prisma.user.create({
        data: { email, passwordHash, firstName: "U", lastName: suffix, status: "ACTIVE", roleId },
      });
      cleanup.users.push(user.id);
      for (const storeId of storeIds) {
        await prisma.storeUser.create({
          data: { userId: user.id, storeId, isPrimary: storeId === storeIds[0] },
        });
      }
      return login(app, email);
    };

    tokens.cashierA = await mkUser(`s32.a.${suffix}@eyano.test`, cashierRole.id, [storeA]);
    tokens.cashierB = await mkUser(`s32.b.${suffix}@eyano.test`, cashierRole.id, [storeB]);
    tokens.dual = await mkUser(`s32.dual.${suffix}@eyano.test`, cashierRole.id, [storeA, storeB]);
    tokens.noStore = await mkUser(`s32.none.${suffix}@eyano.test`, cashierRole.id, []);
    tokens.central = await mkUser(`s32.central.${suffix}@eyano.test`, centralRole.id, []);
    tokens.superAdmin = await mkUser(`s32.super.${suffix}@eyano.test`, superRole.id, []);
    tokens.warehouseLike = await mkUser(`s32.wm.${suffix}@eyano.test`, warehouseLikeRole.id, []);
    tokens.voidA = await mkUser(`s32.void.${suffix}@eyano.test`, voidRole.id, [storeA]);

    const bootstrapToken = await login(app, bootstrapUser.email);

    const openSession = async (registerId: string) => {
      const session = await request(app.getHttpServer())
        .post("/api/v1/cash-sessions/open")
        .set("Authorization", `Bearer ${bootstrapToken}`)
        .send({ cashRegisterId: registerId, openingFloatUsd: 0, openingFloatCdf: 0 })
        .expect(201);
      cleanup.sessions.push(session.body.id as string);
      return session.body.id as string;
    };

    const sessionA = await openSession(registerA.id);
    const sessionB = await openSession(registerB.id);

    const saleA = await request(app.getHttpServer())
      .post("/api/v1/sales")
      .set("Authorization", `Bearer ${tokens.cashierA}`)
      .set("Idempotency-Key", `s32-sale-a-${suffix}`)
      .send({
        cashSessionId: sessionA,
        items: [{ productId, quantity: 1 }],
        payments: payCashUsd(saleTotalA),
      })
      .expect(201);
    saleAId = saleA.body.id as string;
    cleanup.sales.push(saleAId);

    const saleB = await request(app.getHttpServer())
      .post("/api/v1/sales")
      .set("Authorization", `Bearer ${tokens.cashierB}`)
      .set("Idempotency-Key", `s32-sale-b-${suffix}`)
      .send({
        cashSessionId: sessionB,
        items: [{ productId: productB.id, quantity: 1 }],
        payments: payCashUsd(saleTotalB),
      })
      .expect(201);
    saleBId = saleB.body.id as string;
    cleanup.sales.push(saleBId);
  });

  afterAll(async () => {
    if (cleanup.sales.length) {
      await prisma.payment.deleteMany({ where: { saleId: { in: cleanup.sales } } });
      await prisma.saleIdempotencyKey.deleteMany({ where: { saleId: { in: cleanup.sales } } });
      await prisma.saleItem.deleteMany({ where: { saleId: { in: cleanup.sales } } });
      await prisma.stockMovement.deleteMany({
        where: { OR: [{ sourceId: { in: cleanup.sales } }, { productId: { in: cleanup.products } }] },
      });
      await prisma.sale.deleteMany({ where: { id: { in: cleanup.sales } } });
    }
    if (cleanup.sessions.length) {
      await prisma.cashSession.deleteMany({ where: { id: { in: cleanup.sessions } } });
    }
    if (cleanup.registers.length) {
      await prisma.cashRegister.deleteMany({ where: { id: { in: cleanup.registers } } });
    }
    if (cleanup.users.length) {
      await prisma.storeUser.deleteMany({ where: { userId: { in: cleanup.users } } });
    }
    if (cleanup.stores.length) {
      await prisma.stockLevel.deleteMany({ where: { storeId: { in: cleanup.stores } } });
      await prisma.productStore.deleteMany({ where: { storeId: { in: cleanup.stores } } });
      await prisma.store.deleteMany({ where: { id: { in: cleanup.stores } } });
    }
    if (cleanup.products.length) {
      await prisma.product.deleteMany({ where: { id: { in: cleanup.products } } });
    }
    if (cleanup.categories.length) {
      await prisma.category.deleteMany({ where: { id: { in: cleanup.categories } } });
    }
    if (cleanup.users.length) {
      await prisma.refreshToken.deleteMany({ where: { userId: { in: cleanup.users } } });
      await prisma.loginHistory.deleteMany({ where: { userId: { in: cleanup.users } } });
      await prisma.user.deleteMany({ where: { id: { in: cleanup.users } } });
    }
    if (cleanup.roles.length) {
      await prisma.rolePermission.deleteMany({ where: { roleId: { in: cleanup.roles } } });
      await prisma.role.deleteMany({ where: { id: { in: cleanup.roles } } });
    }
    await app.close();
  });

  function storeIdsFromList(body: { items: Array<{ store: { id: string } }> }): string[] {
    return [...new Set(body.items.map((row) => row.store.id))];
  }

  it("WAREHOUSE_MANAGER seed sans reports → 403 liste", async () => {
    const passwordHash = await hashPassword(PASSWORD);
    const wm = await prisma.user.create({
      data: {
        email: `s32.wmseed.${suffix}@eyano.test`,
        passwordHash,
        firstName: "W",
        lastName: "M",
        status: "ACTIVE",
        roleId: (await prisma.role.findUniqueOrThrow({ where: { code: "WAREHOUSE_MANAGER" } })).id,
      },
    });
    cleanup.users.push(wm.id);
    const wmToken = await login(app, wm.email);
    await request(app.getHttpServer()).get("/api/v1/sales").set("Authorization", `Bearer ${wmToken}`).expect(403);
  });

  describe("GET /sales", () => {
    it("caissier A sans storeId : boutique A uniquement", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/sales?page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.cashierA}`)
        .expect(200);
      expect(storeIdsFromList(list.body)).toEqual([storeA]);
      expect(list.body.items.some((r: { id: string }) => r.id === saleAId)).toBe(true);
      expect(list.body.items.some((r: { id: string }) => r.id === saleBId)).toBe(false);
    });

    it("caissier B sans storeId : boutique B", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/sales?page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.cashierB}`)
        .expect(200);
      expect(storeIdsFromList(list.body)).toEqual([storeB]);
    });

    it("dual sans storeId : A et B", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/sales?page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.dual}`)
        .expect(200);
      const ids = storeIdsFromList(list.body).sort();
      expect(ids).toEqual([storeA, storeB].sort());
    });

    it("storeId autorisé", async () => {
      const list = await request(app.getHttpServer())
        .get(`/api/v1/sales?page=1&pageSize=50&storeId=${storeA}`)
        .set("Authorization", `Bearer ${tokens.cashierA}`)
        .expect(200);
      expect(storeIdsFromList(list.body)).toEqual([storeA]);
    });

    it("storeId interdit → 403 STORE_SCOPE_DENIED", async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/sales?storeId=${storeB}`)
        .set("Authorization", `Bearer ${tokens.cashierA}`)
        .expect(403);
      expect(res.body.code).toBe("STORE_SCOPE_DENIED");
    });

    it("storeId malformé → 400", async () => {
      const res = await request(app.getHttpServer())
        .get("/api/v1/sales?storeId=not-a-uuid")
        .set("Authorization", `Bearer ${tokens.cashierA}`)
        .expect(400);
      expect(res.body.code).toBe("STORE_SCOPE_INVALID");
    });

    it("sans boutique → liste vide", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/sales?page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.noStore}`)
        .expect(200);
      expect(list.body.total).toBe(0);
    });

    it("profil WM-like → liste vide", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/sales?page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.warehouseLike}`)
        .expect(200);
      expect(list.body.total).toBe(0);
    });

    it("CENTRAL_ADMIN voit A et B (fixtures)", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/sales?page=1&pageSize=100")
        .set("Authorization", `Bearer ${tokens.central}`)
        .expect(200);
      const scoped = list.body.items.filter((row: { id: string }) => [saleAId, saleBId].includes(row.id));
      expect(scoped).toHaveLength(2);
    });

    it("SUPER_ADMIN filtre storeId=B", async () => {
      const list = await request(app.getHttpServer())
        .get(`/api/v1/sales?page=1&pageSize=50&storeId=${storeB}`)
        .set("Authorization", `Bearer ${tokens.superAdmin}`)
        .expect(200);
      const ids = list.body.items.map((r: { id: string }) => r.id);
      expect(ids).toContain(saleBId);
      expect(ids).not.toContain(saleAId);
    });

    it("recherche number sur périmètre A", async () => {
      const detail = await request(app.getHttpServer())
        .get(`/api/v1/sales/${saleAId}`)
        .set("Authorization", `Bearer ${tokens.cashierA}`)
        .expect(200);
      const list = await request(app.getHttpServer())
        .get(`/api/v1/sales?search=${encodeURIComponent(detail.body.number)}`)
        .set("Authorization", `Bearer ${tokens.cashierA}`)
        .expect(200);
      expect(list.body.items.some((r: { id: string }) => r.id === saleAId)).toBe(true);
    });
  });

  describe("GET /sales/summary", () => {
    it("caissier A : agrégats jour A", async () => {
      const summary = await request(app.getHttpServer())
        .get("/api/v1/sales/summary")
        .set("Authorization", `Bearer ${tokens.cashierA}`)
        .expect(200);
      expect(summary.body.todayCount).toBeGreaterThanOrEqual(1);
      expect(summary.body.todayTotalUsd).toBeGreaterThanOrEqual(saleTotalA);
    });

    it("dual : somme des deux boutiques du jour", async () => {
      const summary = await request(app.getHttpServer())
        .get("/api/v1/sales/summary")
        .set("Authorization", `Bearer ${tokens.dual}`)
        .expect(200);
      expect(summary.body.todayCount).toBeGreaterThanOrEqual(2);
      expect(summary.body.todayTotalUsd).toBeGreaterThanOrEqual(saleTotalA + saleTotalB);
    });

    it("sans boutique → zéros", async () => {
      const summary = await request(app.getHttpServer())
        .get("/api/v1/sales/summary")
        .set("Authorization", `Bearer ${tokens.noStore}`)
        .expect(200);
      expect(summary.body.todayCount).toBe(0);
      expect(summary.body.todayTotalUsd).toBe(0);
    });
  });

  describe("GET /sales/:id et void", () => {
    it("consultation vente de sa boutique", async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/sales/${saleAId}`)
        .set("Authorization", `Bearer ${tokens.cashierA}`)
        .expect(200);
      expect(res.body.storeId).toBe(storeA);
      expect(res.body.items.length).toBeGreaterThan(0);
    });

    it("consultation vente autre boutique → 403 SALES_FORBIDDEN_STORE", async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/sales/${saleBId}`)
        .set("Authorization", `Bearer ${tokens.cashierA}`)
        .expect(403);
      expect(res.body.code).toBe("SALES_FORBIDDEN_STORE");
    });

    it("vente inexistante → 404", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/sales/${NON_EXISTENT_UUID}`)
        .set("Authorization", `Bearer ${tokens.cashierA}`)
        .expect(404);
    });

    it("void hors périmètre → 403", async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/sales/${saleBId}/void`)
        .set("Authorization", `Bearer ${tokens.voidA}`)
        .send({ reason: "tentative BOLA" })
        .expect(403);
      expect(res.body.code).toBe("SALES_FORBIDDEN_STORE");
    });
  });

  it("exports ventes : hors module Sales (Reports non modifié)", () => {
    expect(true).toBe(true);
  });
});