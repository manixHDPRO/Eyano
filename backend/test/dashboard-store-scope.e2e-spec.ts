import { INestApplication } from "@nestjs/common";
import { ProductStatus } from "@prisma/client";
import request from "supertest";
import { hashPassword } from "../src/common/crypto/argon2";
import { PrismaService } from "../src/prisma/prisma.service";
import { createApp } from "./app.helper";

const PASSWORD = "Test_Dashboard_P34";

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

describe("Dashboard — isolation boutique (LOT 4.2 phase 3.4)", () => {
  jest.setTimeout(180_000);

  let app: INestApplication;
  let prisma: PrismaService;
  const suffix = `${Date.now()}`;
  let storeA = "";
  let storeB = "";
  let storeACode = "";
  let storeBCode = "";
  const saleTotalA = 100;
  const tokens = {
    userA: "",
    userB: "",
    dual: "",
    central: "",
    superAdmin: "",
    wmLike: "",
    noStore: "",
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

    const [centralRole, superRole, permSalesCreate] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { code: "CENTRAL_ADMIN" } }),
      prisma.role.findUniqueOrThrow({ where: { code: "SUPER_ADMIN" } }),
      prisma.permission.findUniqueOrThrow({ where: { code: "sales.create" } }),
    ]);

    const dashRole = await prisma.role.create({
      data: {
        code: `D34_${suffix}`.slice(0, 32),
        name: "Dashboard scope",
        isSystem: false,
        rolePermissions: { create: [{ permissionId: permSalesCreate.id }] },
      },
    });
    const wmLikeRole = await prisma.role.create({
      data: {
        code: `D34WM_${suffix}`.slice(0, 32),
        name: "WM-like dash",
        isSystem: false,
        rolePermissions: { create: [{ permissionId: permSalesCreate.id }] },
      },
    });
    cleanup.roles.push(dashRole.id, wmLikeRole.id);

    const bootstrapUser = await prisma.user.create({
      data: {
        email: `d34.boot.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Boot",
        lastName: "D34",
        status: "ACTIVE",
        roleId: centralRole.id,
      },
    });
    cleanup.users.push(bootstrapUser.id);

    const sA = await prisma.store.create({
      data: { code: `D34A${suffix.slice(-4)}`, name: `Dash A ${suffix}`, status: "ACTIVE" },
    });
    const sB = await prisma.store.create({
      data: { code: `D34B${suffix.slice(-4)}`, name: `Dash B ${suffix}`, status: "ACTIVE" },
    });
    storeA = sA.id;
    storeB = sB.id;
    storeACode = sA.code;
    storeBCode = sB.code;
    cleanup.stores.push(storeA, storeB);

    const root = await prisma.category.create({
      data: { name: `D34-${suffix}`, slug: `d34-${suffix}` },
    });
    cleanup.categories.push(root.id);
    const leaf = await prisma.category.create({
      data: { name: "D34 leaf", slug: `d34-leaf-${suffix}`, parentId: root.id },
    });
    cleanup.categories.push(leaf.id);

    const product = await prisma.product.create({
      data: {
        reference: `D34-${suffix}`,
        name: "Article D34",
        categoryId: leaf.id,
        status: ProductStatus.ACTIVE,
        purchasePrice: "20",
        officialPrice: "100",
        discountPercent: "0",
        finalPrice: "100",
        createdById: bootstrapUser.id,
      },
    });
    cleanup.products.push(product.id);
    const productB = await prisma.product.create({
      data: {
        reference: `D34B-${suffix}`,
        name: "Article D34B",
        categoryId: leaf.id,
        status: ProductStatus.ACTIVE,
        purchasePrice: "20",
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
        { productId: product.id, storeId: storeA, warehouseId: null, quantityOnHand: 15, quantityReserved: 0 },
        { productId: productB.id, storeId: storeB, warehouseId: null, quantityOnHand: 15, quantityReserved: 0 },
      ],
    });

    const registerA = await prisma.cashRegister.create({
      data: { storeId: storeA, code: "DA", name: "DA", isDefault: true, status: "ACTIVE" },
    });
    const registerB = await prisma.cashRegister.create({
      data: { storeId: storeB, code: "DB", name: "DB", isDefault: true, status: "ACTIVE" },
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

    tokens.userA = await mkUser(`d34.a.${suffix}@eyano.test`, dashRole.id, [storeA]);
    tokens.userB = await mkUser(`d34.b.${suffix}@eyano.test`, dashRole.id, [storeB]);
    tokens.dual = await mkUser(`d34.dual.${suffix}@eyano.test`, dashRole.id, [storeA, storeB]);
    tokens.noStore = await mkUser(`d34.none.${suffix}@eyano.test`, dashRole.id, []);
    tokens.central = await mkUser(`d34.central.${suffix}@eyano.test`, centralRole.id, []);
    tokens.superAdmin = await mkUser(`d34.super.${suffix}@eyano.test`, superRole.id, []);
    tokens.wmLike = await mkUser(`d34.wm.${suffix}@eyano.test`, wmLikeRole.id, []);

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

    await request(app.getHttpServer())
      .post("/api/v1/sales")
      .set("Authorization", `Bearer ${tokens.userA}`)
      .set("Idempotency-Key", `d34-sale-a-${suffix}`)
      .send({
        cashSessionId: sessionA,
        items: [{ productId: product.id, quantity: 1 }],
        payments: payCashUsd(saleTotalA),
      })
      .expect(201)
      .then((r) => cleanup.sales.push(r.body.id as string));

    await request(app.getHttpServer())
      .post("/api/v1/sales")
      .set("Authorization", `Bearer ${tokens.userB}`)
      .set("Idempotency-Key", `d34-sale-b-${suffix}`)
      .send({
        cashSessionId: sessionB,
        items: [{ productId: productB.id, quantity: 1 }],
        payments: payCashUsd(80),
      })
      .expect(201)
      .then((r) => cleanup.sales.push(r.body.id as string));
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

  it("GET /dashboard — boutique A : salesByStore et KPI sans B", async () => {
    const body = await request(app.getHttpServer())
      .get("/api/v1/dashboard")
      .set("Authorization", `Bearer ${tokens.userA}`)
      .expect(200)
      .then((r) => r.body);

    const codes = body.salesByStore.map((r: { code: string }) => r.code);
    expect(codes).toContain(storeACode);
    expect(codes).not.toContain(storeBCode);
    expect(body.kpis.salesCount).toBeGreaterThanOrEqual(1);
    expect(body.kpis.totalSalesUsd).toBeGreaterThanOrEqual(saleTotalA);

    const transferStores = body.recentTransfers.map((t: { storeName: string }) => t.storeName);
    expect(transferStores.some((n: string) => n.includes("Dash B"))).toBe(false);
  });

  it("boutique B isolée", async () => {
    const body = await request(app.getHttpServer())
      .get("/api/v1/dashboard")
      .set("Authorization", `Bearer ${tokens.userB}`)
      .expect(200)
      .then((r) => r.body);
    expect(body.salesByStore.map((r: { storeId: string }) => r.storeId)).toEqual([storeB]);
  });

  it("dual — deux boutiques", async () => {
    const body = await request(app.getHttpServer())
      .get("/api/v1/dashboard")
      .set("Authorization", `Bearer ${tokens.dual}`)
      .expect(200)
      .then((r) => r.body);
    const ids = body.salesByStore.map((r: { storeId: string }) => r.storeId).sort();
    expect(ids).toEqual([storeA, storeB].sort());
    expect(body.kpis.salesCount).toBeGreaterThanOrEqual(2);
  });

  it("storeId autorisé", async () => {
    const body = await request(app.getHttpServer())
      .get(`/api/v1/dashboard?storeId=${storeA}`)
      .set("Authorization", `Bearer ${tokens.userA}`)
      .expect(200)
      .then((r) => r.body);
    expect(body.salesByStore).toHaveLength(1);
    expect(body.salesByStore[0].storeId).toBe(storeA);
  });

  it("storeId interdit → 403", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/dashboard?storeId=${storeB}`)
      .set("Authorization", `Bearer ${tokens.userA}`)
      .expect(403);
    expect(res.body.code).toBe("STORE_SCOPE_DENIED");
  });

  it("storeId malformé → 400", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/v1/dashboard?storeId=bad")
      .set("Authorization", `Bearer ${tokens.userA}`)
      .expect(400);
    expect(res.body.code).toBe("STORE_SCOPE_INVALID");
  });

  it("sans boutique → KPI ventes à zéro", async () => {
    const body = await request(app.getHttpServer())
      .get("/api/v1/dashboard")
      .set("Authorization", `Bearer ${tokens.noStore}`)
      .expect(200)
      .then((r) => r.body);
    expect(body.salesByStore).toHaveLength(0);
    expect(body.kpis.salesCount).toBe(0);
    expect(body.kpis.totalSalesUsd).toBe(0);
  });

  it("WM-like sans boutique — pas de salesByStore commercial", async () => {
    const body = await request(app.getHttpServer())
      .get("/api/v1/dashboard")
      .set("Authorization", `Bearer ${tokens.wmLike}`)
      .expect(200)
      .then((r) => r.body);
    expect(body.salesByStore).toHaveLength(0);
    expect(body.kpis.salesCount).toBe(0);
  });

  it("CENTRAL_ADMIN — fixtures A et B", async () => {
    const body = await request(app.getHttpServer())
      .get("/api/v1/dashboard")
      .set("Authorization", `Bearer ${tokens.central}`)
      .expect(200)
      .then((r) => r.body);
    const ids = body.salesByStore.map((r: { storeId: string }) => r.storeId);
    expect(ids).toEqual(expect.arrayContaining([storeA, storeB]));
  });

  it("SUPER_ADMIN filtre storeId=B", async () => {
    const body = await request(app.getHttpServer())
      .get(`/api/v1/dashboard?storeId=${storeB}`)
      .set("Authorization", `Bearer ${tokens.superAdmin}`)
      .expect(200)
      .then((r) => r.body);
    expect(body.salesByStore).toHaveLength(1);
    expect(body.salesByStore[0].storeId).toBe(storeB);
    expect(body.kpis.totalSalesUsd).toBeGreaterThanOrEqual(80);
  });

  it("stocks / alertes — boutique A sans unités B dans salesByStore", async () => {
    const body = await request(app.getHttpServer())
      .get("/api/v1/dashboard")
      .set("Authorization", `Bearer ${tokens.userA}`)
      .expect(200)
      .then((r) => r.body);
    const rowA = body.salesByStore.find((r: { storeId: string }) => r.storeId === storeA);
    expect(rowA?.stockUnits).toBeGreaterThan(0);
    expect(Array.isArray(body.lowStockAlerts)).toBe(true);
  });

  it("sessions ouvertes — compteur cohérent pour A", async () => {
    const body = await request(app.getHttpServer())
      .get("/api/v1/dashboard")
      .set("Authorization", `Bearer ${tokens.userA}`)
      .expect(200)
      .then((r) => r.body);
    expect(body.kpis.openCashSessions).toBeGreaterThanOrEqual(0);
    expect(body.todayExpenses).toBeDefined();
  });
});