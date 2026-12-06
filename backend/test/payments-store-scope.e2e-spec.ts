import { INestApplication } from "@nestjs/common";
import { ProductStatus } from "@prisma/client";
import request from "supertest";
import { hashPassword } from "../src/common/crypto/argon2";
import { PrismaService } from "../src/prisma/prisma.service";
import { createApp } from "./app.helper";

const PASSWORD = "Test_Payments_P3";

type Tokens = {
  cashierA: string;
  cashierB: string;
  dual: string;
  central: string;
  superAdmin: string;
  warehouseLike: string;
  noStore: string;
};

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

describe("Payments — isolation boutique (LOT 4.2 phase 3)", () => {
  jest.setTimeout(180_000);

  let app: INestApplication;
  let prisma: PrismaService;
  const suffix = `${Date.now()}`;
  let storeA = "";
  let storeB = "";
  const paymentAmountA = 100;
  const paymentAmountB = 100;
  let tokens: Tokens;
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

    const [centralRole, superRole, permReportsRead, permSalesCreate] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { code: "CENTRAL_ADMIN" } }),
      prisma.role.findUniqueOrThrow({ where: { code: "SUPER_ADMIN" } }),
      prisma.permission.findUniqueOrThrow({ where: { code: "reports.read" } }),
      prisma.permission.findUniqueOrThrow({ where: { code: "sales.create" } }),
    ]);

    const cashierRole = await prisma.role.create({
      data: {
        code: `P3CSH_${suffix}`.slice(0, 32),
        name: "P3 caissier rapports",
        isSystem: false,
        rolePermissions: {
          create: [
            { permissionId: permReportsRead.id },
            { permissionId: permSalesCreate.id },
          ],
        },
      },
    });
    const warehouseLikeRole = await prisma.role.create({
      data: {
        code: `P3WM_${suffix}`.slice(0, 32),
        name: "P3 profil WM rapports (e2e)",
        description: "Non global, sans boutique — équivalent périmètre WM pour paiements",
        isSystem: false,
        rolePermissions: { create: [{ permissionId: permReportsRead.id }] },
      },
    });
    cleanup.roles.push(cashierRole.id, warehouseLikeRole.id);

    const bootstrapUser = await prisma.user.create({
      data: {
        email: `p3.boot.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Boot",
        lastName: "P3",
        status: "ACTIVE",
        roleId: centralRole.id,
      },
    });
    cleanup.users.push(bootstrapUser.id);

    const sA = await prisma.store.create({
      data: { code: `P3A${suffix.slice(-4)}`, name: `Pay A ${suffix}`, status: "ACTIVE" },
    });
    const sB = await prisma.store.create({
      data: { code: `P3B${suffix.slice(-4)}`, name: `Pay B ${suffix}`, status: "ACTIVE" },
    });
    storeA = sA.id;
    storeB = sB.id;
    cleanup.stores.push(storeA, storeB);

    const root = await prisma.category.create({
      data: { name: `P3-${suffix}`, slug: `p3-${suffix}` },
    });
    cleanup.categories.push(root.id);
    const leaf = await prisma.category.create({
      data: { name: `P3 leaf`, slug: `p3-leaf-${suffix}`, parentId: root.id },
    });
    cleanup.categories.push(leaf.id);

    const product = await prisma.product.create({
      data: {
        reference: `P3-${suffix}`,
        name: "Article paiements P3",
        categoryId: leaf.id,
        status: ProductStatus.ACTIVE,
        purchasePrice: "10",
        officialPrice: "100",
        discountPercent: "0",
        finalPrice: "100",
        createdById: bootstrapUser.id,
      },
    });
    cleanup.products.push(product.id);
    await prisma.productStore.createMany({
      data: [
        { productId: product.id, storeId: storeA, isAuthorized: true, authorizedBy: bootstrapUser.id },
        { productId: product.id, storeId: storeB, isAuthorized: true, authorizedBy: bootstrapUser.id },
      ],
    });
    await prisma.stockLevel.createMany({
      data: [
        { productId: product.id, storeId: storeA, warehouseId: null, quantityOnHand: 20, quantityReserved: 0 },
        { productId: product.id, storeId: storeB, warehouseId: null, quantityOnHand: 20, quantityReserved: 0 },
      ],
    });

    const makeRegister = async (storeId: string, code: string) => {
      const reg = await prisma.cashRegister.create({
        data: { storeId, code, name: `Caisse ${code}`, isDefault: true, status: "ACTIVE" },
      });
      cleanup.registers.push(reg.id);
      return reg.id;
    };
    const registerA = await makeRegister(storeA, "PA");
    const registerB = await makeRegister(storeB, "PB");

    const mkUser = async (email: string, roleId: string, storeIds: string[]) => {
      const user = await prisma.user.create({
        data: {
          email,
          passwordHash,
          firstName: "T",
          lastName: suffix,
          status: "ACTIVE",
          roleId,
        },
      });
      cleanup.users.push(user.id);
      for (const storeId of storeIds) {
        await prisma.storeUser.create({
          data: { userId: user.id, storeId, isPrimary: storeId === storeIds[0] },
        });
      }
      return user.email;
    };

    const emailA = await mkUser(`p3.a.${suffix}@eyano.test`, cashierRole.id, [storeA]);
    const emailB = await mkUser(`p3.b.${suffix}@eyano.test`, cashierRole.id, [storeB]);
    const emailDual = await mkUser(`p3.dual.${suffix}@eyano.test`, cashierRole.id, [storeA, storeB]);
    const emailNoStore = await mkUser(`p3.none.${suffix}@eyano.test`, cashierRole.id, []);
    const emailCentral = await mkUser(`p3.central.${suffix}@eyano.test`, centralRole.id, []);
    const emailSuper = await mkUser(`p3.super.${suffix}@eyano.test`, superRole.id, []);
    const emailWmLike = await mkUser(`p3.wm.${suffix}@eyano.test`, warehouseLikeRole.id, []);

    const bootstrapToken = await login(app, bootstrapUser.email);
    const tokenA = await login(app, emailA);
    const tokenB = await login(app, emailB);
    const tokenDual = await login(app, emailDual);
    const tokenCentral = await login(app, emailCentral);
    const tokenSuper = await login(app, emailSuper);
    const tokenWmLike = await login(app, emailWmLike);
    const tokenNoStore = await login(app, emailNoStore);

    tokens = {
      cashierA: tokenA,
      cashierB: tokenB,
      dual: tokenDual,
      central: tokenCentral,
      superAdmin: tokenSuper,
      warehouseLike: tokenWmLike,
      noStore: tokenNoStore,
    };

    const openSession = async (token: string, registerId: string) => {
      const session = await request(app.getHttpServer())
        .post("/api/v1/cash-sessions/open")
        .set("Authorization", `Bearer ${token}`)
        .send({ cashRegisterId: registerId, openingFloatUsd: 0, openingFloatCdf: 0 })
        .expect(201);
      cleanup.sessions.push(session.body.id as string);
      return session.body.id as string;
    };

    const sessionA = await openSession(bootstrapToken, registerA);
    const sessionB = await openSession(bootstrapToken, registerB);

    const saleA = await request(app.getHttpServer())
      .post("/api/v1/sales")
      .set("Authorization", `Bearer ${tokenA}`)
      .set("Idempotency-Key", `p3-sale-a-${suffix}`)
      .send({
        cashSessionId: sessionA,
        items: [{ productId: product.id, quantity: 1 }],
        payments: payCashUsd(paymentAmountA),
      })
      .expect(201);
    cleanup.sales.push(saleA.body.id as string);

    const saleB = await request(app.getHttpServer())
      .post("/api/v1/sales")
      .set("Authorization", `Bearer ${tokenB}`)
      .set("Idempotency-Key", `p3-sale-b-${suffix}`)
      .send({
        cashSessionId: sessionB,
        items: [{ productId: product.id, quantity: 1 }],
        payments: payCashUsd(paymentAmountB),
      })
      .expect(201);
    cleanup.sales.push(saleB.body.id as string);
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
    if (cleanup.users.length) {
      await prisma.refreshToken.deleteMany({ where: { userId: { in: cleanup.users } } });
      await prisma.loginHistory.deleteMany({ where: { userId: { in: cleanup.users } } });
      await prisma.user.deleteMany({ where: { id: { in: cleanup.users } } });
    }
    if (cleanup.categories.length) {
      await prisma.category.deleteMany({ where: { id: { in: cleanup.categories } } });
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

  it("WAREHOUSE_MANAGER seed : pas reports.read → 403 sur liste", async () => {
    const passwordHash = await hashPassword(PASSWORD);
    const wm = await prisma.user.create({
      data: {
        email: `p3.wm.seed.${suffix}@eyano.test`,
        passwordHash,
        firstName: "W",
        lastName: "M",
        status: "ACTIVE",
        roleId: (await prisma.role.findUniqueOrThrow({ where: { code: "WAREHOUSE_MANAGER" } })).id,
      },
    });
    cleanup.users.push(wm.id);
    const wmToken = await login(app, wm.email);
    await request(app.getHttpServer()).get("/api/v1/payments").set("Authorization", `Bearer ${wmToken}`).expect(403);
  });

  describe("GET /payments", () => {
    it("caissier A sans storeId : uniquement boutique A", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/payments?page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.cashierA}`)
        .expect(200);
      expect(list.body.total).toBeGreaterThanOrEqual(1);
      expect(storeIdsFromList(list.body)).toEqual([storeA]);
    });

    it("caissier B sans storeId : uniquement boutique B", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/payments?page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.cashierB}`)
        .expect(200);
      expect(storeIdsFromList(list.body)).toEqual([storeB]);
    });

    it("utilisateur A+B sans storeId : les deux boutiques", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/payments?page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.dual}`)
        .expect(200);
      const ids = storeIdsFromList(list.body).sort();
      expect(ids).toEqual([storeA, storeB].sort());
    });

    it("storeId autorisé A pour caissier A", async () => {
      const list = await request(app.getHttpServer())
        .get(`/api/v1/payments?page=1&pageSize=50&storeId=${storeA}`)
        .set("Authorization", `Bearer ${tokens.cashierA}`)
        .expect(200);
      expect(storeIdsFromList(list.body)).toEqual([storeA]);
    });

    it("storeId interdit → 403", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/payments?page=1&pageSize=50&storeId=${storeB}`)
        .set("Authorization", `Bearer ${tokens.cashierA}`)
        .expect(403);
    });

    it("sans boutique assignée → liste vide", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/payments?page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.noStore}`)
        .expect(200);
      expect(list.body.total).toBe(0);
      expect(list.body.items).toHaveLength(0);
    });

    it("profil non global type WM → liste vide", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/payments?page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.warehouseLike}`)
        .expect(200);
      expect(list.body.total).toBe(0);
    });

    it("CENTRAL_ADMIN sans filtre → voit les paiements A et B", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/payments?page=1&pageSize=100")
        .set("Authorization", `Bearer ${tokens.central}`)
        .expect(200);
      const scoped = list.body.items.filter((row: { store: { id: string } }) =>
        [storeA, storeB].includes(row.store.id),
      );
      const ids = [...new Set(scoped.map((row: { store: { id: string } }) => row.store.id))].sort();
      expect(ids).toEqual([storeA, storeB].sort());
      expect(scoped.length).toBeGreaterThanOrEqual(2);
    });

    it("SUPER_ADMIN filtre storeId=B", async () => {
      const list = await request(app.getHttpServer())
        .get(`/api/v1/payments?page=1&pageSize=50&storeId=${storeB}`)
        .set("Authorization", `Bearer ${tokens.superAdmin}`)
        .expect(200);
      expect(storeIdsFromList(list.body)).toEqual([storeB]);
    });
  });

  describe("GET /payments/summary", () => {
    it("caissier A : agrégats boutique A uniquement", async () => {
      const summary = await request(app.getHttpServer())
        .get("/api/v1/payments/summary")
        .set("Authorization", `Bearer ${tokens.cashierA}`)
        .expect(200);
      expect(summary.body.todayLineCount).toBe(1);
      expect(summary.body.todayAmountUsd).toBe(paymentAmountA);
    });

    it("caissier B : agrégats boutique B", async () => {
      const summary = await request(app.getHttpServer())
        .get("/api/v1/payments/summary")
        .set("Authorization", `Bearer ${tokens.cashierB}`)
        .expect(200);
      expect(summary.body.todayLineCount).toBe(1);
      expect(summary.body.todayAmountUsd).toBe(paymentAmountB);
    });

    it("dual sans storeId : somme A+B", async () => {
      const summary = await request(app.getHttpServer())
        .get("/api/v1/payments/summary")
        .set("Authorization", `Bearer ${tokens.dual}`)
        .expect(200);
      expect(summary.body.todayLineCount).toBe(2);
      expect(summary.body.todayAmountUsd).toBe(200);
    });

    it("storeId vide traité comme absent", async () => {
      const summary = await request(app.getHttpServer())
        .get("/api/v1/payments/summary?storeId=%20%20")
        .set("Authorization", `Bearer ${tokens.cashierA}`)
        .expect(200);
      expect(summary.body.todayAmountUsd).toBe(paymentAmountA);
    });

    it("storeId interdit summary → 403", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/payments/summary?storeId=${storeB}`)
        .set("Authorization", `Bearer ${tokens.cashierA}`)
        .expect(403);
    });

    it("sans boutique → zéros", async () => {
      const summary = await request(app.getHttpServer())
        .get("/api/v1/payments/summary")
        .set("Authorization", `Bearer ${tokens.noStore}`)
        .expect(200);
      expect(summary.body.todayLineCount).toBe(0);
      expect(summary.body.todayAmountUsd).toBe(0);
    });

    it("CENTRAL filtre explicite A", async () => {
      const summary = await request(app.getHttpServer())
        .get(`/api/v1/payments/summary?storeId=${storeA}`)
        .set("Authorization", `Bearer ${tokens.central}`)
        .expect(200);
      expect(summary.body.todayAmountUsd).toBe(paymentAmountA);
    });
  });
});