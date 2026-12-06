import { INestApplication } from "@nestjs/common";
import { ProductStatus } from "@prisma/client";
import ExcelJS from "exceljs";
import request from "supertest";
import { hashPassword } from "../src/common/crypto/argon2";
import { PrismaService } from "../src/prisma/prisma.service";
import { createApp } from "./app.helper";

const PASSWORD = "Test_Eyano_BOLA_41";

type SetupContext = {
  storeA: { id: string; code: string; name: string };
  storeB: { id: string; code: string; name: string };
  saleBId: string;
  saleBNumber: string;
  productRef: string;
  adminToken: string;
  cashierAToken: string;
  cashierDualToken?: string;
};

async function login(app: INestApplication, email: string): Promise<string> {
  const response = await request(app.getHttpServer())
    .post("/api/v1/auth/login")
    .send({ email, password: PASSWORD })
    .expect(200);
  return response.body.accessToken as string;
}

function payCashUsd(amount: number) {
  return [{ method: "CASH" as const, currency: "USD" as const, amount }];
}

async function fetchBinary(
  app: INestApplication,
  path: string,
  token: string,
): Promise<{ status: number; body: Buffer; headers: Record<string, string | string[] | undefined> }> {
  const response = await request(app.getHttpServer())
    .get(path)
    .set("Authorization", `Bearer ${token}`)
    .buffer(true)
    .parse((res, callback) => {
      const chunks: Buffer[] = [];
      res.on("data", (chunk: Buffer) => chunks.push(chunk));
      res.on("end", () => callback(null, Buffer.concat(chunks)));
    });
  return { status: response.status, body: response.body as Buffer, headers: response.headers };
}

async function readSalesExportRows(buffer: Buffer): Promise<string[][]> {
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

async function createSaleInStore(
  app: INestApplication,
  token: string,
  opts: {
    storeId: string;
    registerId: string;
    sessionId: string;
    productId: string;
    idempotencyKey: string;
    amount: number;
  },
): Promise<{ id: string; number: string }> {
  const created = await request(app.getHttpServer())
    .post("/api/v1/sales")
    .set("Authorization", `Bearer ${token}`)
    .set("Idempotency-Key", opts.idempotencyKey)
    .send({
      cashSessionId: opts.sessionId,
      items: [{ productId: opts.productId, quantity: 1 }],
      payments: payCashUsd(opts.amount),
    })
    .expect(201);
  return { id: created.body.id as string, number: created.body.number as string };
}

describe("BOLA / isolation multi-boutiques (LOT 4.1)", () => {
  jest.setTimeout(120_000);

  let app: INestApplication;
  let prisma: PrismaService;
  const suffix = `${Date.now()}`;
  const cleanup = {
    users: [] as string[],
    roles: [] as string[],
    stores: [] as string[],
    products: [] as string[],
    categories: [] as string[],
    sales: [] as string[],
    registers: [] as string[],
    expenses: [] as string[],
  };

  let ctx: SetupContext;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    const passwordHash = await hashPassword(PASSWORD);

    const [centralRole, permSalesCreate, permSalesVoid, permReportsRead] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { code: "CENTRAL_ADMIN" } }),
      prisma.permission.findUniqueOrThrow({ where: { code: "sales.create" } }),
      prisma.permission.findUniqueOrThrow({ where: { code: "sales.void" } }),
      prisma.permission.findUniqueOrThrow({ where: { code: "reports.read" } }),
    ]);

    const bolaCashierRole = await prisma.role.create({
      data: {
        code: `BOLA_CSH_${suffix}`.slice(0, 32),
        name: "Caissier BOLA test",
        description: "LOT 4.1 — ventes + void + rapports, périmètre boutique",
        isSystem: false,
        rolePermissions: {
          create: [
            { permissionId: permSalesCreate.id },
            { permissionId: permSalesVoid.id },
            { permissionId: permReportsRead.id },
          ],
        },
      },
    });
    cleanup.roles.push(bolaCashierRole.id);

    const storeA = await prisma.store.create({
      data: { code: `BOLA-A${suffix.slice(-4)}`, name: `BOLA Boutique A ${suffix}`, status: "ACTIVE" },
    });
    const storeB = await prisma.store.create({
      data: { code: `BOLA-B${suffix.slice(-4)}`, name: `BOLA Boutique B ${suffix}`, status: "ACTIVE" },
    });
    cleanup.stores.push(storeA.id, storeB.id);

    const admin = await prisma.user.create({
      data: {
        email: `bola.admin.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Admin",
        lastName: "BOLA",
        status: "ACTIVE",
        roleId: centralRole.id,
      },
    });
    const cashierA = await prisma.user.create({
      data: {
        email: `bola.cashier.a.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Caisse",
        lastName: "A",
        status: "ACTIVE",
        roleId: bolaCashierRole.id,
      },
    });
    cleanup.users.push(admin.id, cashierA.id);
    await prisma.storeUser.create({ data: { userId: cashierA.id, storeId: storeA.id, isPrimary: true } });

    const parent = await prisma.category.create({
      data: { name: `BOLA Cat ${suffix}`, slug: `bola-cat-${suffix}` },
    });
    const leaf = await prisma.category.create({
      data: { name: `BOLA Leaf ${suffix}`, slug: `bola-leaf-${suffix}`, parentId: parent.id },
    });
    cleanup.categories.push(parent.id, leaf.id);

    const productRef = `BOLA-P-${suffix}`;
    const product = await prisma.product.create({
      data: {
        reference: productRef,
        name: `Produit BOLA ${suffix}`,
        categoryId: leaf.id,
        status: ProductStatus.ACTIVE,
        purchasePrice: "8.00",
        officialPrice: "30.00",
        discountPercent: "0",
        finalPrice: "30.00",
        createdById: admin.id,
      },
    });
    cleanup.products.push(product.id);

    for (const storeId of [storeA.id, storeB.id]) {
      await prisma.productStore.create({
        data: { productId: product.id, storeId, isAuthorized: true, authorizedBy: admin.id },
      });
      await prisma.stockLevel.create({
        data: { productId: product.id, storeId, warehouseId: null, quantityOnHand: 5, quantityReserved: 0 },
      });
    }

    async function registerAndSession(storeId: string, code: string) {
      const register = await prisma.cashRegister.create({
        data: { storeId, code, name: `Caisse ${code}`, isDefault: true, status: "ACTIVE" },
      });
      cleanup.registers.push(register.id);
      const adminToken = await login(app, admin.email);
      const open = await request(app.getHttpServer())
        .post("/api/v1/cash-sessions/open")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ cashRegisterId: register.id, openingFloatUsd: 0, openingFloatCdf: 0 })
        .expect(201);
      return { registerId: register.id, sessionId: open.body.id as string, adminToken };
    }

    const storeASession = await registerAndSession(storeA.id, "CA");
    const storeBSession = await registerAndSession(storeB.id, "CB");

    const saleB = await createSaleInStore(app, storeBSession.adminToken, {
      storeId: storeB.id,
      registerId: storeBSession.registerId,
      sessionId: storeBSession.sessionId,
      productId: product.id,
      idempotencyKey: `bola-sale-b-${suffix}`,
      amount: 30,
    });
    cleanup.sales.push(saleB.id);

    const saleA = await createSaleInStore(app, storeASession.adminToken, {
      storeId: storeA.id,
      registerId: storeASession.registerId,
      sessionId: storeASession.sessionId,
      productId: product.id,
      idempotencyKey: `bola-sale-a-${suffix}`,
      amount: 30,
    });
    cleanup.sales.push(saleA.id);

    const spentAt = new Date();
    await prisma.expense
      .create({
        data: {
          reference: `DP-BOLA-B-${suffix}`,
          storeId: storeB.id,
          category: "OTHER",
          amount: "99.50",
          currency: "USD",
          spentAt,
          createdById: admin.id,
        },
      })
      .then((row) => cleanup.expenses.push(row.id));

    await prisma.expense
      .create({
        data: {
          reference: `DP-BOLA-A-${suffix}`,
          storeId: storeA.id,
          category: "OTHER",
          amount: "12.00",
          currency: "USD",
          spentAt,
          createdById: admin.id,
        },
      })
      .then((row) => cleanup.expenses.push(row.id));

    ctx = {
      storeA: { id: storeA.id, code: storeA.code, name: storeA.name },
      storeB: { id: storeB.id, code: storeB.code, name: storeB.name },
      saleBId: saleB.id,
      saleBNumber: saleB.number,
      productRef,
      adminToken: storeASession.adminToken,
      cashierAToken: await login(app, cashierA.email),
    };
  });

  afterAll(async () => {
    if (cleanup.sales.length) {
      await prisma.payment.deleteMany({ where: { saleId: { in: cleanup.sales } } });
      await prisma.saleIdempotencyKey.deleteMany({ where: { saleId: { in: cleanup.sales } } });
      await prisma.saleItem.deleteMany({ where: { saleId: { in: cleanup.sales } } });
      await prisma.sale.deleteMany({ where: { id: { in: cleanup.sales } } });
    }
    if (cleanup.expenses.length) {
      await prisma.expense.deleteMany({ where: { id: { in: cleanup.expenses } } });
    }
    if (cleanup.registers.length) {
      await prisma.cashSession.deleteMany({ where: { cashRegisterId: { in: cleanup.registers } } });
      await prisma.cashRegister.deleteMany({ where: { id: { in: cleanup.registers } } });
    }
    if (cleanup.products.length) {
      await prisma.stockMovement.deleteMany({ where: { productId: { in: cleanup.products } } });
    }
    for (const storeId of cleanup.stores) {
      await prisma.stockLevel.deleteMany({ where: { storeId } });
      await prisma.productStore.deleteMany({ where: { storeId } });
    }
    if (cleanup.products.length) {
      await prisma.product.deleteMany({ where: { id: { in: cleanup.products } } });
    }
    if (cleanup.categories.length) {
      await prisma.category.deleteMany({ where: { id: { in: cleanup.categories } } });
    }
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
    await app?.close();
  });

  describe("T1 — isolation des ventes", () => {
    it("refuse GET /sales/:id pour une vente de la boutique B", async () => {
      const response = await request(app.getHttpServer())
        .get(`/api/v1/sales/${ctx.saleBId}`)
        .set("Authorization", `Bearer ${ctx.cashierAToken}`)
        .expect(403);
      expect(response.body.code).toBe("SALES_FORBIDDEN_STORE");
    });

    it("refuse GET /sales?storeId= boutique B", async () => {
      const response = await request(app.getHttpServer())
        .get(`/api/v1/sales?storeId=${ctx.storeB.id}`)
        .set("Authorization", `Bearer ${ctx.cashierAToken}`)
        .expect(403);
      expect(response.body.code).toBe("STORE_SCOPE_DENIED");
    });

    it("liste sans storeId : n’expose pas la vente B", async () => {
      const response = await request(app.getHttpServer())
        .get("/api/v1/sales")
        .set("Authorization", `Bearer ${ctx.cashierAToken}`)
        .expect(200);
      const ids = (response.body.items as Array<{ id: string }>).map((row) => row.id);
      expect(ids).not.toContain(ctx.saleBId);
    });

    it("refuse POST /sales/:id/void sur une vente de la boutique B", async () => {
      const response = await request(app.getHttpServer())
        .post(`/api/v1/sales/${ctx.saleBId}/void`)
        .set("Authorization", `Bearer ${ctx.cashierAToken}`)
        .send({ reason: "Tentative BOLA" })
        .expect(403);
      expect(response.body.code).toBe("SALES_FORBIDDEN_STORE");
    });

    it("refuse la création de vente avec session d’une autre boutique (body/session)", async () => {
      const registerB = await prisma.cashRegister.findFirstOrThrow({
        where: { storeId: ctx.storeB.id },
      });
      const sessionB = await prisma.cashSession.findFirstOrThrow({
        where: { cashRegisterId: registerB.id },
      });
      const product = await prisma.product.findFirstOrThrow({
        where: { reference: ctx.productRef },
      });
      await request(app.getHttpServer())
        .post("/api/v1/sales")
        .set("Authorization", `Bearer ${ctx.cashierAToken}`)
        .set("Idempotency-Key", `bola-cross-store-${suffix}`)
        .send({
          cashSessionId: sessionB.id,
          items: [{ productId: product.id, quantity: 1 }],
          payments: payCashUsd(30),
        })
        .expect(403);
      // Guard ou service — dans tous les cas, pas de vente créée sur B.
    });
  });

  describe("T5 — isolation des rapports", () => {
    it("refuse GET /reports/overview?storeId= boutique B", async () => {
      const response = await request(app.getHttpServer())
        .get(`/api/v1/reports/overview?storeId=${ctx.storeB.id}`)
        .set("Authorization", `Bearer ${ctx.cashierAToken}`)
        .expect(403);
      expect(response.body.code).toBe("STORE_SCOPE_DENIED");
    });

    it("sans storeId : overview n’agrège pas la boutique B", async () => {
      const response = await request(app.getHttpServer())
        .get("/api/v1/reports/overview")
        .set("Authorization", `Bearer ${ctx.cashierAToken}`)
        .expect(200);
      const codes = (response.body.byStore as Array<{ code: string }>).map((row) => row.code);
      expect(codes).not.toContain(ctx.storeB.code);
      expect(codes).toContain(ctx.storeA.code);
    });

    it("refuse l’export XLSX avec storeId= boutique B", async () => {
      const { status } = await fetchBinary(
        app,
        `/api/v1/reports/export/sales.xlsx?storeId=${ctx.storeB.id}`,
        ctx.cashierAToken,
      );
      expect(status).toBe(403);
    });

    it("refuse l’export PDF avec storeId= boutique B", async () => {
      const { status } = await fetchBinary(
        app,
        `/api/v1/reports/export/overview.pdf?storeId=${ctx.storeB.id}`,
        ctx.cashierAToken,
      );
      expect(status).toBe(403);
    });

    it("top-products avec storeId falsifié : 403", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/reports/top-products?storeId=${ctx.storeB.id}`)
        .set("Authorization", `Bearer ${ctx.cashierAToken}`)
        .expect(403);
    });

    it("l’administrateur central conserve l’accès trans-boutiques", async () => {
      const response = await request(app.getHttpServer())
        .get("/api/v1/reports/overview")
        .set("Authorization", `Bearer ${ctx.adminToken}`)
        .expect(200);
      const codes = (response.body.byStore as Array<{ code: string }>).map((row) => row.code);
      expect(codes).toEqual(expect.arrayContaining([ctx.storeA.code, ctx.storeB.code]));
    });
  });

  describe("T10 — contenu des exports (fuite de données)", () => {
    it("sales.xlsx filtré boutique A : pas de code ni CA boutique B", async () => {
      const { status, body } = await fetchBinary(
        app,
        `/api/v1/reports/export/sales.xlsx?storeId=${ctx.storeA.id}`,
        ctx.cashierAToken,
      );
      expect(status).toBe(200);
      const rows = await readSalesExportRows(body);
      const flat = rows.flat().join("\n");
      expect(flat).toContain(ctx.storeA.code);
      expect(flat).not.toContain(ctx.storeB.code);
      expect(flat).not.toContain(ctx.storeB.name);
      expect(flat).not.toContain(ctx.saleBNumber);
      expect(flat).not.toContain(`DP-BOLA-B-${suffix}`);
    });

    it("sales.xlsx sans storeId (caissier A) : pas de boutique B dans la feuille ventes", async () => {
      const { status, body } = await fetchBinary(
        app,
        `/api/v1/reports/export/sales.xlsx`,
        ctx.cashierAToken,
      );
      expect(status).toBe(200);
      const rows = await readSalesExportRows(body);
      const flat = rows.flat().join("\n");
      expect(flat).not.toContain(ctx.storeB.code);
      expect(flat).not.toContain(`DP-BOLA-B-${suffix}`);
    });

    it("overview.pdf boutique A : pas de marqueurs boutique B dans le binaire", async () => {
      const { status, body } = await fetchBinary(
        app,
        `/api/v1/reports/export/overview.pdf?storeId=${ctx.storeA.id}`,
        ctx.cashierAToken,
      );
      expect(status).toBe(200);
      expect(body.subarray(0, 5).toString("utf8")).toBe("%PDF-");
      const text = body.toString("latin1");
      expect(text).not.toContain(ctx.storeB.code);
      expect(text).not.toContain(ctx.storeB.name);
      expect(text).not.toContain(`DP-BOLA-B-${suffix}`);
    });

    it("stocks.xlsx périmètre A : pas de ligne boutique B", async () => {
      const { status, body } = await fetchBinary(
        app,
        `/api/v1/reports/export/stocks.xlsx?storeId=${ctx.storeA.id}`,
        ctx.cashierAToken,
      );
      expect(status).toBe(200);
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(body as unknown as Parameters<ExcelJS.Workbook["xlsx"]["load"]>[0]);
      const sheet = workbook.getWorksheet("Stocks");
      expect(sheet).toBeDefined();
      const flat: string[] = [];
      sheet?.eachRow((row) => {
        row.eachCell((cell) => flat.push(String(cell.value ?? "")));
      });
      const joined = flat.join(" ");
      expect(joined).not.toContain(ctx.storeB.code);
    });
  });
});