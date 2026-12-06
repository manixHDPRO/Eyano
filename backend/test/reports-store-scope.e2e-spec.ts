import { INestApplication } from "@nestjs/common";
import { ProductStatus } from "@prisma/client";
import ExcelJS from "exceljs";
import request from "supertest";
import { hashPassword } from "../src/common/crypto/argon2";
import { PrismaService } from "../src/prisma/prisma.service";
import { createApp } from "./app.helper";

const PASSWORD = "Test_Reports_P33";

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

async function readSalesSheet(buffer: Buffer): Promise<string[][]> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as Parameters<ExcelJS.Workbook["xlsx"]["load"]>[0]);
  const sheet = workbook.getWorksheet("Ventes par boutique");
  if (!sheet) {
    throw new Error('Feuille "Ventes par boutique" absente.');
  }
  const rows: string[][] = [];
  sheet.eachRow((row) => {
    const cells: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell) => {
      cells.push(String(cell.value ?? ""));
    });
    rows.push(cells);
  });
  return rows;
}

describe("Reports — isolation boutique (LOT 4.2 phase 3.3)", () => {
  jest.setTimeout(180_000);

  let app: INestApplication;
  let prisma: PrismaService;
  const suffix = `${Date.now()}`;
  let storeA = "";
  let storeB = "";
  let storeAName = "";
  let storeBName = "";
  const saleTotalA = 100;
  const tokens = {
    reportsA: "",
    reportsB: "",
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

    const [centralRole, superRole, permReports, permSalesCreate] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { code: "CENTRAL_ADMIN" } }),
      prisma.role.findUniqueOrThrow({ where: { code: "SUPER_ADMIN" } }),
      prisma.permission.findUniqueOrThrow({ where: { code: "reports.read" } }),
      prisma.permission.findUniqueOrThrow({ where: { code: "sales.create" } }),
    ]);

    const reportsRole = await prisma.role.create({
      data: {
        code: `R33_${suffix}`.slice(0, 32),
        name: "Reports scope",
        isSystem: false,
        rolePermissions: {
          create: [
            { permissionId: permReports.id },
            { permissionId: permSalesCreate.id },
          ],
        },
      },
    });
    const wmLikeRole = await prisma.role.create({
      data: {
        code: `R33WM_${suffix}`.slice(0, 32),
        name: "WM-like reports",
        isSystem: false,
        rolePermissions: { create: [{ permissionId: permReports.id }] },
      },
    });
    cleanup.roles.push(reportsRole.id, wmLikeRole.id);

    const bootstrapUser = await prisma.user.create({
      data: {
        email: `r33.boot.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Boot",
        lastName: "R33",
        status: "ACTIVE",
        roleId: centralRole.id,
      },
    });
    cleanup.users.push(bootstrapUser.id);

    const sA = await prisma.store.create({
      data: { code: `R33A${suffix.slice(-4)}`, name: `Rep A ${suffix}`, status: "ACTIVE" },
    });
    const sB = await prisma.store.create({
      data: { code: `R33B${suffix.slice(-4)}`, name: `Rep B ${suffix}`, status: "ACTIVE" },
    });
    storeA = sA.id;
    storeB = sB.id;
    storeAName = sA.name;
    storeBName = sB.name;
    cleanup.stores.push(storeA, storeB);

    const root = await prisma.category.create({
      data: { name: `R33-${suffix}`, slug: `r33-${suffix}` },
    });
    cleanup.categories.push(root.id);
    const leaf = await prisma.category.create({
      data: { name: "R33 leaf", slug: `r33-leaf-${suffix}`, parentId: root.id },
    });
    cleanup.categories.push(leaf.id);

    const product = await prisma.product.create({
      data: {
        reference: `R33-${suffix}`,
        name: "Article R33",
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
        reference: `R33B-${suffix}`,
        name: "Article R33B",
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
        { productId: product.id, storeId: storeA, warehouseId: null, quantityOnHand: 30, quantityReserved: 0 },
        { productId: productB.id, storeId: storeB, warehouseId: null, quantityOnHand: 30, quantityReserved: 0 },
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

    tokens.reportsA = await mkUser(`r33.a.${suffix}@eyano.test`, reportsRole.id, [storeA]);
    tokens.reportsB = await mkUser(`r33.b.${suffix}@eyano.test`, reportsRole.id, [storeB]);
    tokens.dual = await mkUser(`r33.dual.${suffix}@eyano.test`, reportsRole.id, [storeA, storeB]);
    tokens.noStore = await mkUser(`r33.none.${suffix}@eyano.test`, reportsRole.id, []);
    tokens.central = await mkUser(`r33.central.${suffix}@eyano.test`, centralRole.id, []);
    tokens.superAdmin = await mkUser(`r33.super.${suffix}@eyano.test`, superRole.id, []);
    tokens.wmLike = await mkUser(`r33.wm.${suffix}@eyano.test`, wmLikeRole.id, []);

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
      .set("Authorization", `Bearer ${tokens.reportsA}`)
      .set("Idempotency-Key", `r33-sale-a-${suffix}`)
      .send({
        cashSessionId: sessionA,
        items: [{ productId: product.id, quantity: 1 }],
        payments: payCashUsd(saleTotalA),
      })
      .expect(201)
      .then((r) => cleanup.sales.push(r.body.id as string));

    await request(app.getHttpServer())
      .post("/api/v1/sales")
      .set("Authorization", `Bearer ${tokens.reportsB}`)
      .set("Idempotency-Key", `r33-sale-b-${suffix}`)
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

  it("WAREHOUSE_MANAGER seed sans reports.read → 403", async () => {
    const passwordHash = await hashPassword(PASSWORD);
    const wm = await prisma.user.create({
      data: {
        email: `r33.wmseed.${suffix}@eyano.test`,
        passwordHash,
        firstName: "W",
        lastName: "M",
        status: "ACTIVE",
        roleId: (await prisma.role.findUniqueOrThrow({ where: { code: "WAREHOUSE_MANAGER" } })).id,
      },
    });
    cleanup.users.push(wm.id);
    const wmToken = await login(app, wm.email);
    await request(app.getHttpServer()).get("/api/v1/reports/overview").set("Authorization", `Bearer ${wmToken}`).expect(403);
  });

  describe("GET /reports/overview", () => {
    it("boutique A : byStore et CA limités à A", async () => {
      const body = await request(app.getHttpServer())
        .get("/api/v1/reports/overview")
        .set("Authorization", `Bearer ${tokens.reportsA}`)
        .expect(200)
        .then((r) => r.body);

      const storeIds = body.byStore.map((row: { storeId: string }) => row.storeId);
      expect(storeIds).toEqual([storeA]);
      expect(body.financialSummary.revenueUsd).toBeGreaterThanOrEqual(saleTotalA);
      expect(body.recentSales.every((s: { storeName: string }) => s.storeName === storeAName)).toBe(true);
      expect(body.byStore.some((r: { storeId: string; name: string }) => r.storeId === storeB || r.name === storeBName)).toBe(
        false,
      );
    });

    it("boutique B isolée", async () => {
      const body = await request(app.getHttpServer())
        .get("/api/v1/reports/overview")
        .set("Authorization", `Bearer ${tokens.reportsB}`)
        .expect(200)
        .then((r) => r.body);
      expect(body.byStore.map((r: { storeId: string }) => r.storeId)).toEqual([storeB]);
    });

    it("dual : les deux boutiques dans byStore", async () => {
      const body = await request(app.getHttpServer())
        .get("/api/v1/reports/overview")
        .set("Authorization", `Bearer ${tokens.dual}`)
        .expect(200)
        .then((r) => r.body);
      const ids = body.byStore.map((r: { storeId: string }) => r.storeId).sort();
      expect(ids).toEqual([storeA, storeB].sort());
      expect(body.financialSummary.salesCount).toBeGreaterThanOrEqual(2);
    });

    it("storeId autorisé A", async () => {
      const body = await request(app.getHttpServer())
        .get(`/api/v1/reports/overview?storeId=${storeA}`)
        .set("Authorization", `Bearer ${tokens.reportsA}`)
        .expect(200)
        .then((r) => r.body);
      expect(body.storeId).toBe(storeA);
      expect(body.byStore).toHaveLength(1);
    });

    it("storeId interdit → 403", async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/reports/overview?storeId=${storeB}`)
        .set("Authorization", `Bearer ${tokens.reportsA}`)
        .expect(403);
      expect(res.body.code).toBe("STORE_SCOPE_DENIED");
    });

    it("storeId malformé → 400", async () => {
      const res = await request(app.getHttpServer())
        .get("/api/v1/reports/overview?storeId=bad")
        .set("Authorization", `Bearer ${tokens.reportsA}`)
        .expect(400);
      expect(res.body.code).toBe("STORE_SCOPE_INVALID");
    });

    it("sans boutique → agrégats vides", async () => {
      const body = await request(app.getHttpServer())
        .get("/api/v1/reports/overview")
        .set("Authorization", `Bearer ${tokens.noStore}`)
        .expect(200)
        .then((r) => r.body);
      expect(body.byStore).toHaveLength(0);
      expect(body.financialSummary.salesCount).toBe(0);
      expect(body.financialSummary.revenueUsd).toBe(0);
    });

    it("profil WM-like → pas de fuite commerciale", async () => {
      const body = await request(app.getHttpServer())
        .get("/api/v1/reports/overview")
        .set("Authorization", `Bearer ${tokens.wmLike}`)
        .expect(200)
        .then((r) => r.body);
      expect(body.byStore).toHaveLength(0);
      expect(body.financialSummary.salesCount).toBe(0);
    });

    it("CENTRAL_ADMIN voit les fixtures A+B", async () => {
      const body = await request(app.getHttpServer())
        .get("/api/v1/reports/overview")
        .set("Authorization", `Bearer ${tokens.central}`)
        .expect(200)
        .then((r) => r.body);
      const ids = body.byStore.map((r: { storeId: string }) => r.storeId);
      expect(ids).toEqual(expect.arrayContaining([storeA, storeB]));
    });
  });

  describe("GET /reports/top-products", () => {
    it("storeId autorisé avec données", async () => {
      const body = await request(app.getHttpServer())
        .get(`/api/v1/reports/top-products?storeId=${storeA}`)
        .set("Authorization", `Bearer ${tokens.reportsA}`)
        .expect(200)
        .then((r) => r.body);
      expect(body.store.id).toBe(storeA);
      expect(body.totalQtySold).toBeGreaterThanOrEqual(1);
    });

    it("storeId interdit → 403", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/reports/top-products?storeId=${storeB}`)
        .set("Authorization", `Bearer ${tokens.reportsA}`)
        .expect(403);
    });
  });

  describe("Exports", () => {
    it("sales.xlsx sans fuite boutique B pour A", async () => {
      const res = await request(app.getHttpServer())
        .get("/api/v1/reports/export/sales.xlsx")
        .set("Authorization", `Bearer ${tokens.reportsA}`)
        .buffer(true)
        .parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on("data", (c: Buffer) => chunks.push(c));
          r.on("end", () => cb(null, Buffer.concat(chunks)));
        })
        .expect(200);
      const rows = await readSalesSheet(res.body as Buffer);
      const flat = rows.flat().join("|");
      expect(flat).toContain(storeAName);
      expect(flat).not.toContain(storeBName);
    });

    it("sales.xlsx storeId=B pour SUPER_ADMIN", async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/reports/export/sales.xlsx?storeId=${storeB}`)
        .set("Authorization", `Bearer ${tokens.superAdmin}`)
        .buffer(true)
        .parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on("data", (c: Buffer) => chunks.push(c));
          r.on("end", () => cb(null, Buffer.concat(chunks)));
        })
        .expect(200);
      const rows = await readSalesSheet(res.body as Buffer);
      const flat = rows.flat().join("|");
      expect(flat).toContain(storeBName);
      expect(flat).not.toContain(storeAName);
    });

    it("overview.pdf 200 pour A", async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/reports/export/overview.pdf?storeId=${storeA}`)
        .set("Authorization", `Bearer ${tokens.reportsA}`)
        .expect(200);
      expect(res.headers["content-type"]).toMatch(/pdf/);
      expect((res.body as Buffer).length).toBeGreaterThan(100);
    });

    it("stocks.xlsx storeId interdit → 403", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/reports/export/stocks.xlsx?storeId=${storeB}`)
        .set("Authorization", `Bearer ${tokens.reportsA}`)
        .expect(403);
    });
  });
});