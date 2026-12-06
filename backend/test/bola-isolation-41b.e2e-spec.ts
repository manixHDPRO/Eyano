import { INestApplication } from "@nestjs/common";
import { ProductStatus } from "@prisma/client";
import request from "supertest";
import { hashPassword } from "../src/common/crypto/argon2";
import { PrismaService } from "../src/prisma/prisma.service";
import { createApp } from "./app.helper";

const PASSWORD = "Test_Eyano_BOLA_41b";
const NON_EXISTENT_UUID = "00000000-0000-4000-8000-000000000001";

type Ctx = {
  storeA: { id: string; code: string };
  storeB: { id: string; code: string };
  saleAId: string;
  saleBId: string;
  expenseAId: string;
  expenseBId: string;
  transferBId: string;
  productId: string;
  tokenA: string;
  tokenB: string;
  tokenDual: string;
  tokenAdmin: string;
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

describe("BOLA — micro-lot 4.1b (couverture complémentaire)", () => {
  jest.setTimeout(150_000);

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
    transfers: [] as string[],
  };

  let ctx: Ctx;

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    const passwordHash = await hashPassword(PASSWORD);

    const [centralRole, permSalesCreate, permSalesVoid, permReportsRead, permTransfersCreate, permStockRead] =
      await Promise.all([
        prisma.role.findUniqueOrThrow({ where: { code: "CENTRAL_ADMIN" } }),
        prisma.permission.findUniqueOrThrow({ where: { code: "sales.create" } }),
        prisma.permission.findUniqueOrThrow({ where: { code: "sales.void" } }),
        prisma.permission.findUniqueOrThrow({ where: { code: "reports.read" } }),
        prisma.permission.findUniqueOrThrow({ where: { code: "transfers.create" } }),
        prisma.permission.findUniqueOrThrow({ where: { code: "stock.read" } }),
      ]);

    const scopedRole = await prisma.role.create({
      data: {
        code: `B41B_R_${suffix}`.slice(0, 32),
        name: "BOLA 4.1b scope",
        description: "Ventes, rapports, transferts lecture, stock",
        isSystem: false,
        rolePermissions: {
          create: [
            { permissionId: permSalesCreate.id },
            { permissionId: permSalesVoid.id },
            { permissionId: permReportsRead.id },
            { permissionId: permTransfersCreate.id },
            { permissionId: permStockRead.id },
          ],
        },
      },
    });
    cleanup.roles.push(scopedRole.id);

    const storeA = await prisma.store.create({
      data: { code: `B41A${suffix.slice(-4)}`, name: `B41 A ${suffix}`, status: "ACTIVE" },
    });
    const storeB = await prisma.store.create({
      data: { code: `B41B${suffix.slice(-4)}`, name: `B41 B ${suffix}`, status: "ACTIVE" },
    });
    cleanup.stores.push(storeA.id, storeB.id);

    const admin = await prisma.user.create({
      data: {
        email: `b41b.admin.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Admin",
        lastName: "B41b",
        status: "ACTIVE",
        roleId: centralRole.id,
      },
    });
    const userA = await prisma.user.create({
      data: {
        email: `b41b.user.a.${suffix}@eyano.test`,
        passwordHash,
        firstName: "User",
        lastName: "A",
        status: "ACTIVE",
        roleId: scopedRole.id,
      },
    });
    const userB = await prisma.user.create({
      data: {
        email: `b41b.user.b.${suffix}@eyano.test`,
        passwordHash,
        firstName: "User",
        lastName: "B",
        status: "ACTIVE",
        roleId: scopedRole.id,
      },
    });
    const userDual = await prisma.user.create({
      data: {
        email: `b41b.user.dual.${suffix}@eyano.test`,
        passwordHash,
        firstName: "User",
        lastName: "Dual",
        status: "ACTIVE",
        roleId: scopedRole.id,
      },
    });
    cleanup.users.push(admin.id, userA.id, userB.id, userDual.id);

    await prisma.storeUser.createMany({
      data: [
        { userId: userA.id, storeId: storeA.id, isPrimary: true },
        { userId: userB.id, storeId: storeB.id, isPrimary: true },
        { userId: userDual.id, storeId: storeA.id, isPrimary: true },
        { userId: userDual.id, storeId: storeB.id, isPrimary: false },
      ],
    });

    const parent = await prisma.category.create({
      data: { name: `B41b Cat ${suffix}`, slug: `b41b-cat-${suffix}` },
    });
    const leaf = await prisma.category.create({
      data: { name: `B41b Leaf ${suffix}`, slug: `b41b-leaf-${suffix}`, parentId: parent.id },
    });
    cleanup.categories.push(parent.id, leaf.id);

    const product = await prisma.product.create({
      data: {
        reference: `B41B-P-${suffix}`,
        name: `Produit B41b ${suffix}`,
        categoryId: leaf.id,
        status: ProductStatus.ACTIVE,
        purchasePrice: "5.00",
        officialPrice: "20.00",
        discountPercent: "0",
        finalPrice: "20.00",
        createdById: admin.id,
      },
    });
    cleanup.products.push(product.id);

    for (const storeId of [storeA.id, storeB.id]) {
      await prisma.productStore.create({
        data: { productId: product.id, storeId, isAuthorized: true, authorizedBy: admin.id },
      });
      await prisma.stockLevel.create({
        data: { productId: product.id, storeId, warehouseId: null, quantityOnHand: 8, quantityReserved: 0 },
      });
    }

    const warehouse = await prisma.warehouse.findFirstOrThrow({ where: { status: "ACTIVE" } });

    async function openSession(storeId: string, code: string, adminToken: string) {
      const register = await prisma.cashRegister.create({
        data: { storeId, code, name: `Caisse ${code}`, isDefault: true, status: "ACTIVE" },
      });
      cleanup.registers.push(register.id);
      const open = await request(app.getHttpServer())
        .post("/api/v1/cash-sessions/open")
        .set("Authorization", `Bearer ${adminToken}`)
        .send({ cashRegisterId: register.id, openingFloatUsd: 0, openingFloatCdf: 0 })
        .expect(201);
      return { sessionId: open.body.id as string };
    }

    const tokenAdmin = await login(app, admin.email);
    const sessionA = await openSession(storeA.id, "41A", tokenAdmin);
    const sessionB = await openSession(storeB.id, "41B", tokenAdmin);

    async function createSale(sessionId: string, key: string) {
      const created = await request(app.getHttpServer())
        .post("/api/v1/sales")
        .set("Authorization", `Bearer ${tokenAdmin}`)
        .set("Idempotency-Key", key)
        .send({
          cashSessionId: sessionId,
          items: [{ productId: product.id, quantity: 1 }],
          payments: payCashUsd(20),
        })
        .expect(201);
      cleanup.sales.push(created.body.id as string);
      return created.body.id as string;
    }

    const saleAId = await createSale(sessionA.sessionId, `b41b-sale-a-${suffix}`);
    const saleBId = await createSale(sessionB.sessionId, `b41b-sale-b-${suffix}`);

    const spentAt = new Date();
    const expenseA = await prisma.expense.create({
      data: {
        reference: `EX-B41A-${suffix}`,
        storeId: storeA.id,
        category: "OTHER",
        amount: "5.00",
        currency: "USD",
        spentAt,
        createdById: admin.id,
      },
    });
    const expenseB = await prisma.expense.create({
      data: {
        reference: `EX-B41B-${suffix}`,
        storeId: storeB.id,
        category: "OTHER",
        amount: "8.00",
        currency: "USD",
        spentAt,
        createdById: admin.id,
      },
    });
    cleanup.expenses.push(expenseA.id, expenseB.id);

    const transferB = await prisma.transfer.create({
      data: {
        reference: `TR-B41B-${suffix}`,
        warehouseId: warehouse.id,
        storeId: storeB.id,
        createdById: admin.id,
      },
    });
    cleanup.transfers.push(transferB.id);

    ctx = {
      storeA: { id: storeA.id, code: storeA.code },
      storeB: { id: storeB.id, code: storeB.code },
      saleAId,
      saleBId,
      expenseAId: expenseA.id,
      expenseBId: expenseB.id,
      transferBId: transferB.id,
      productId: product.id,
      tokenA: await login(app, userA.email),
      tokenB: await login(app, userB.email),
      tokenDual: await login(app, userDual.email),
      tokenAdmin: tokenAdmin,
    };
  });

  afterAll(async () => {
    if (cleanup.transfers.length) {
      await prisma.transferItem.deleteMany({ where: { transferId: { in: cleanup.transfers } } });
      await prisma.transfer.deleteMany({ where: { id: { in: cleanup.transfers } } });
    }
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

  describe("1 — Utilisateurs multi-boutiques", () => {
    it("utilisateur A : vente B refusée, vente A autorisée", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/sales/${ctx.saleBId}`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(403);
      await request(app.getHttpServer())
        .get(`/api/v1/sales/${ctx.saleAId}`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(200);
    });

    it("utilisateur B : vente A refusée, vente B autorisée", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/sales/${ctx.saleAId}`)
        .set("Authorization", `Bearer ${ctx.tokenB}`)
        .expect(403);
      await request(app.getHttpServer())
        .get(`/api/v1/sales/${ctx.saleBId}`)
        .set("Authorization", `Bearer ${ctx.tokenB}`)
        .expect(200);
    });

    it("utilisateur A+B : accès aux deux ventes", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/sales/${ctx.saleAId}`)
        .set("Authorization", `Bearer ${ctx.tokenDual}`)
        .expect(200);
      await request(app.getHttpServer())
        .get(`/api/v1/sales/${ctx.saleBId}`)
        .set("Authorization", `Bearer ${ctx.tokenDual}`)
        .expect(200);
    });

    it("CENTRAL_ADMIN : accès aux deux ventes", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/sales/${ctx.saleAId}`)
        .set("Authorization", `Bearer ${ctx.tokenAdmin}`)
        .expect(200);
      await request(app.getHttpServer())
        .get(`/api/v1/sales/${ctx.saleBId}`)
        .set("Authorization", `Bearer ${ctx.tokenAdmin}`)
        .expect(200);
    });

    it("rapports : A voit A seulement, dual voit A et B, admin voit tout", async () => {
      const overviewA = await request(app.getHttpServer())
        .get("/api/v1/reports/overview")
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(200);
      const codesA = (overviewA.body.byStore as Array<{ code: string }>).map((r) => r.code);
      expect(codesA).toContain(ctx.storeA.code);
      expect(codesA).not.toContain(ctx.storeB.code);

      const overviewDual = await request(app.getHttpServer())
        .get("/api/v1/reports/overview")
        .set("Authorization", `Bearer ${ctx.tokenDual}`)
        .expect(200);
      const codesDual = (overviewDual.body.byStore as Array<{ code: string }>).map((r) => r.code);
      expect(codesDual).toEqual(expect.arrayContaining([ctx.storeA.code, ctx.storeB.code]));

      const overviewAdmin = await request(app.getHttpServer())
        .get("/api/v1/reports/overview")
        .set("Authorization", `Bearer ${ctx.tokenAdmin}`)
        .expect(200);
      const codesAdmin = (overviewAdmin.body.byStore as Array<{ code: string }>).map((r) => r.code);
      expect(codesAdmin).toEqual(expect.arrayContaining([ctx.storeA.code, ctx.storeB.code]));
    });

    it("exports : A ne peut pas cibler B ; dual accède aux deux via overview", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/reports/export/sales.xlsx?storeId=${ctx.storeB.id}`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(403);

      await request(app.getHttpServer())
        .get(`/api/v1/reports/export/sales.xlsx?storeId=${ctx.storeA.id}`)
        .set("Authorization", `Bearer ${ctx.tokenDual}`)
        .expect(200);
      await request(app.getHttpServer())
        .get(`/api/v1/reports/export/sales.xlsx?storeId=${ctx.storeB.id}`)
        .set("Authorization", `Bearer ${ctx.tokenDual}`)
        .expect(200);
    });

    it("void inter-boutique refusé dans les deux sens", async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/sales/${ctx.saleBId}/void`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .send({ reason: "BOLA 4.1b test" })
        .expect(403);
      await request(app.getHttpServer())
        .post(`/api/v1/sales/${ctx.saleAId}/void`)
        .set("Authorization", `Bearer ${ctx.tokenB}`)
        .send({ reason: "BOLA 4.1b test" })
        .expect(403);
    });
  });

  describe("2 — UUID et accès par identifiant (conventions documentées)", () => {
    const malformed = "not-a-valid-uuid";

    it("ventes — UUID inexistant : 404 ; autre boutique : 403 ; autorisé : 200", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/sales/${NON_EXISTENT_UUID}`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(404);

      const cross = await request(app.getHttpServer())
        .get(`/api/v1/sales/${ctx.saleBId}`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(403);
      expect(cross.body.code).toBe("SALES_FORBIDDEN_STORE");

      await request(app.getHttpServer())
        .get(`/api/v1/sales/${ctx.saleAId}`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(200);
    });

    it("ventes — UUID malformé : 400 (ParseUUIDPipe)", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/sales/${malformed}`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(400);
    });

    it("dépenses — inexistant 404 ; autre boutique 403 ; autorisé 200", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/expenses/${NON_EXISTENT_UUID}`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(404);

      const cross = await request(app.getHttpServer())
        .get(`/api/v1/expenses/${ctx.expenseBId}`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(403);
      expect(cross.body.code).toBe("EXPENSE_FORBIDDEN_LOCATION");

      await request(app.getHttpServer())
        .get(`/api/v1/expenses/${ctx.expenseAId}`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(200);
    });

    it("dépenses — UUID malformé : 400", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/expenses/${malformed}`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(400);
    });

    it("transferts — inexistant 404 ; destination hors périmètre 403 ; autorisé 200", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/transfers/${NON_EXISTENT_UUID}`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(404);

      const cross = await request(app.getHttpServer())
        .get(`/api/v1/transfers/${ctx.transferBId}`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(403);
      expect(cross.body.code).toBe("TRANSFER_FORBIDDEN_SCOPE");

      await request(app.getHttpServer())
        .get(`/api/v1/transfers/${ctx.transferBId}`)
        .set("Authorization", `Bearer ${ctx.tokenB}`)
        .expect(200);
    });

    it("transferts — UUID malformé : 400", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/transfers/${malformed}`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(400);
    });
  });

  describe("3 — Dépenses, transferts et stocks", () => {
    it("dépenses — liste et storeId falsifié", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/expenses?storeId=${ctx.storeB.id}`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(403);

      const list = await request(app.getHttpServer())
        .get("/api/v1/expenses?page=1&pageSize=50")
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(200);
      const refs = (list.body.items as Array<{ reference: string }>).map((r) => r.reference);
      expect(refs).toContain(`EX-B41A-${suffix}`);
      expect(refs).not.toContain(`EX-B41B-${suffix}`);
    });

    it("transferts — liste A ne contient pas le transfert B", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/transfers?page=1&pageSize=50")
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(200);
      const ids = (list.body.items as Array<{ id: string }>).map((r) => r.id);
      expect(ids).not.toContain(ctx.transferBId);
    });

    it("stocks — mouvements et niveaux : storeId hors périmètre → 403", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/stock/movements?storeId=${ctx.storeB.id}&page=1&pageSize=10`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(403);

      await request(app.getHttpServer())
        .get(`/api/v1/stock/levels?storeId=${ctx.storeB.id}&page=1&pageSize=10`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(403);

      const ownLevels = await request(app.getHttpServer())
        .get(`/api/v1/stock/levels?storeId=${ctx.storeA.id}&page=1&pageSize=10`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(200);
      expect(ownLevels.body.total).toBeGreaterThanOrEqual(1);
    });
  });

  describe("4 — Routes sans @StoreScoped (contrôle implicite)", () => {
    it("GET /sales/:id — périmètre dans SalesService.findOne (pas de décorateur)", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/sales/${ctx.saleBId}`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(403);
    });

    it("GET /sales/summary — agrégation limitée au périmètre implicite", async () => {
      const summaryA = await request(app.getHttpServer())
        .get("/api/v1/sales/summary")
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(200);
      const summaryB = await request(app.getHttpServer())
        .get("/api/v1/sales/summary")
        .set("Authorization", `Bearer ${ctx.tokenB}`)
        .expect(200);
      expect(summaryA.body.todayCount).toBeGreaterThanOrEqual(1);
      expect(summaryB.body.todayCount).toBeGreaterThanOrEqual(1);
    });

    it("GET /payments/summary?storeId= — boutique interdite → 403 STORE_SCOPE_DENIED (LOT 4.2 phase 2)", async () => {
      const forged = await request(app.getHttpServer())
        .get(`/api/v1/payments/summary?storeId=${ctx.storeB.id}`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(403);
      expect(forged.body.code).toBe("STORE_SCOPE_DENIED");

      const scoped = await request(app.getHttpServer())
        .get(`/api/v1/payments/summary?storeId=${ctx.storeA.id}`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(200);
      expect(scoped.body.todayLineCount).toBeGreaterThanOrEqual(1);
    });

    it("GET /transfers/:id — TransfersService.assertCanView (pas de @StoreScoped)", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/transfers/${ctx.transferBId}`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(403);
    });

    it("GET /expenses/:id — ExpensesService.assertCanAccess (pas de @StoreScoped sur :id)", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/expenses/${ctx.expenseBId}`)
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(403);
    });

    it("GET /dashboard — périmètre implicite via DashboardService", async () => {
      const dashA = await request(app.getHttpServer())
        .get("/api/v1/dashboard")
        .set("Authorization", `Bearer ${ctx.tokenA}`)
        .expect(200);
      const dashB = await request(app.getHttpServer())
        .get("/api/v1/dashboard")
        .set("Authorization", `Bearer ${ctx.tokenB}`)
        .expect(200);
      expect(dashA.body).toBeDefined();
      expect(dashB.body).toBeDefined();
      const perfA = (dashA.body.salesByStore as Array<{ code: string }> | undefined) ?? [];
      const codesA = perfA.map((r) => r.code);
      if (codesA.length > 0) {
        expect(codesA).not.toContain(ctx.storeB.code);
        expect(codesA).toContain(ctx.storeA.code);
      }
    });
  });
});