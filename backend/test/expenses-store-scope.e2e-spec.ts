import { INestApplication } from "@nestjs/common";
import { CurrencyCode, ExpenseStatus, ReferentialStatus } from "@prisma/client";
import request from "supertest";
import { ACCESS_ERROR } from "../src/common/access/access.constants";
import { hashPassword } from "../src/common/crypto/argon2";
import { ApiException } from "../src/common/exceptions/api.exception";
import type { AuthUser } from "../src/common/types/auth-user";
import { EXPENSE_ERROR } from "../src/modules/expenses/expenses.constants";
import { ExpensesService } from "../src/modules/expenses/expenses.service";
import { PrismaService } from "../src/prisma/prisma.service";
import { createApp } from "./app.helper";

const PASSWORD = "Test_Expenses_P422";
const NON_EXISTENT_UUID = "00000000-0000-4000-8000-000000000001";
const MALFORMED_STORE = "not-a-valid-uuid";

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

describe("Dépenses — isolation boutique (LOT 4.2 phase 4.2.2)", () => {
  jest.setTimeout(240_000);

  let app: INestApplication;
  let prisma: PrismaService;
  let expensesService: ExpensesService;
  const suffix = `${Date.now()}`;

  let storeA = "";
  let storeB = "";
  let warehouseId = "";
  let expenseStoreAId = "";
  let expenseStoreBId = "";
  let expenseWarehouseId = "";
  const amountA = 42.5;
  const amountB = 88;

  const userIds = {
    userA: "",
    userB: "",
    dual: "",
    central: "",
    superAdmin: "",
    wm: "",
    noStore: "",
  };

  const tokens = {
    userA: "",
    userB: "",
    dual: "",
    central: "",
    superAdmin: "",
    wm: "",
    noStore: "",
  };

  const cleanup = {
    users: [] as string[],
    roles: [] as string[],
    stores: [] as string[],
    expenses: [] as string[],
  };

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    expensesService = app.get(ExpensesService);
    const passwordHash = await hashPassword(PASSWORD);

    const [centralRole, superRole, wmRole, permManage, permReports] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { code: "CENTRAL_ADMIN" } }),
      prisma.role.findUniqueOrThrow({ where: { code: "SUPER_ADMIN" } }),
      prisma.role.findUniqueOrThrow({ where: { code: "WAREHOUSE_MANAGER" } }),
      prisma.permission.findUniqueOrThrow({ where: { code: "expenses.manage" } }),
      prisma.permission.findUniqueOrThrow({ where: { code: "reports.read" } }),
    ]);

    const scopedRole = await prisma.role.create({
      data: {
        code: `EX422_${suffix}`.slice(0, 32),
        name: "EX422 scope",
        isSystem: false,
        rolePermissions: {
          create: [{ permissionId: permManage.id }, { permissionId: permReports.id }],
        },
      },
    });
    cleanup.roles.push(scopedRole.id);

    const central = await prisma.user.create({
      data: {
        email: `ex422.central.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Central",
        lastName: "EX422",
        status: "ACTIVE",
        roleId: centralRole.id,
      },
    });
    const superAdmin = await prisma.user.create({
      data: {
        email: `ex422.super.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Super",
        lastName: "EX422",
        status: "ACTIVE",
        roleId: superRole.id,
      },
    });
    cleanup.users.push(central.id, superAdmin.id);
    tokens.central = await login(app, central.email);
    tokens.superAdmin = await login(app, superAdmin.email);

    const wh = await prisma.warehouse.findFirstOrThrow({ where: { status: ReferentialStatus.ACTIVE } });
    warehouseId = wh.id;

    const sA = await prisma.store.create({
      data: { code: `EXA${suffix.slice(-4)}`, name: `Expense A ${suffix}`, status: ReferentialStatus.ACTIVE },
    });
    const sB = await prisma.store.create({
      data: { code: `EXB${suffix.slice(-4)}`, name: `Expense B ${suffix}`, status: ReferentialStatus.ACTIVE },
    });
    storeA = sA.id;
    storeB = sB.id;
    cleanup.stores.push(storeA, storeB);

    const userA = await prisma.user.create({
      data: {
        email: `ex422.a.${suffix}@eyano.test`,
        passwordHash,
        firstName: "User",
        lastName: "A",
        status: "ACTIVE",
        roleId: scopedRole.id,
        storeMemberships: { create: [{ storeId: storeA, isPrimary: true }] },
      },
    });
    const userB = await prisma.user.create({
      data: {
        email: `ex422.b.${suffix}@eyano.test`,
        passwordHash,
        firstName: "User",
        lastName: "B",
        status: "ACTIVE",
        roleId: scopedRole.id,
        storeMemberships: { create: [{ storeId: storeB, isPrimary: true }] },
      },
    });
    const dual = await prisma.user.create({
      data: {
        email: `ex422.dual.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Dual",
        lastName: "AB",
        status: "ACTIVE",
        roleId: scopedRole.id,
        storeMemberships: {
          create: [
            { storeId: storeA, isPrimary: true },
            { storeId: storeB, isPrimary: false },
          ],
        },
      },
    });
    const wm = await prisma.user.create({
      data: {
        email: `ex422.wm.${suffix}@eyano.test`,
        passwordHash,
        firstName: "WM",
        lastName: "Exp",
        status: "ACTIVE",
        roleId: wmRole.id,
      },
    });
    const noStore = await prisma.user.create({
      data: {
        email: `ex422.ns.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Sans",
        lastName: "Store",
        status: "ACTIVE",
        roleId: scopedRole.id,
      },
    });
    cleanup.users.push(userA.id, userB.id, dual.id, wm.id, noStore.id);
    userIds.userA = userA.id;
    userIds.userB = userB.id;
    tokens.userA = await login(app, userA.email);
    tokens.userB = await login(app, userB.email);
    tokens.dual = await login(app, dual.email);
    tokens.wm = await login(app, wm.email);
    tokens.noStore = await login(app, noStore.email);

    expenseStoreAId = (
      await prisma.expense.create({
        data: {
          reference: `EX422A${suffix.slice(-4)}`,
          status: ExpenseStatus.CONFIRMED,
          category: "OTHER",
          amount: amountA,
          currency: CurrencyCode.USD,
          spentAt: new Date(),
          storeId: storeA,
          createdById: central.id,
        },
      })
    ).id;
    expenseStoreBId = (
      await prisma.expense.create({
        data: {
          reference: `EX422B${suffix.slice(-4)}`,
          status: ExpenseStatus.CONFIRMED,
          category: "OTHER",
          amount: amountB,
          currency: CurrencyCode.USD,
          spentAt: new Date(),
          storeId: storeB,
          createdById: central.id,
        },
      })
    ).id;
    expenseWarehouseId = (
      await prisma.expense.create({
        data: {
          reference: `EX422W${suffix.slice(-4)}`,
          status: ExpenseStatus.CONFIRMED,
          category: "HANDLING",
          amount: 15,
          currency: CurrencyCode.USD,
          spentAt: new Date(),
          warehouseId,
          createdById: central.id,
        },
      })
    ).id;
    cleanup.expenses.push(expenseStoreAId, expenseStoreBId, expenseWarehouseId);
  });

  afterAll(async () => {
    if (cleanup.expenses.length) {
      await prisma.expense.deleteMany({ where: { id: { in: cleanup.expenses } } });
    }
    if (cleanup.users.length) {
      await prisma.storeUser.deleteMany({ where: { userId: { in: cleanup.users } } });
      await prisma.refreshToken.deleteMany({ where: { userId: { in: cleanup.users } } });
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

  function expenseIds(body: { items: Array<{ id: string; store?: { id: string } | null }> }): string[] {
    return body.items.map((row) => row.id);
  }

  function storeIdsFromList(body: { items: Array<{ store: { id: string } | null }> }): string[] {
    return [...new Set(body.items.map((row) => row.store?.id).filter(Boolean))] as string[];
  }

  describe("Liste et agrégats", () => {
    it("utilisateur A sans storeId : uniquement boutique A", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/expenses?page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.userA}`)
        .expect(200);
      expect(expenseIds(list.body)).toContain(expenseStoreAId);
      expect(expenseIds(list.body)).not.toContain(expenseStoreBId);
      expect(storeIdsFromList(list.body)).toEqual([storeA]);
    });

    it("utilisateur B : pas de données boutique A", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/expenses?page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.userB}`)
        .expect(200);
      expect(expenseIds(list.body)).toContain(expenseStoreBId);
      expect(expenseIds(list.body)).not.toContain(expenseStoreAId);
    });

    it("multi-boutiques : union A+B", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/expenses?page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.dual}`)
        .expect(200);
      const ids = expenseIds(list.body);
      expect(ids).toEqual(expect.arrayContaining([expenseStoreAId, expenseStoreBId]));
    });

    it("storeId autorisé : filtre boutique A", async () => {
      const list = await request(app.getHttpServer())
        .get(`/api/v1/expenses?storeId=${storeA}&page=1&pageSize=50`)
        .set("Authorization", `Bearer ${tokens.dual}`)
        .expect(200);
      expect(expenseIds(list.body)).toEqual([expenseStoreAId]);
    });

    it("storeId interdit : 403 STORE_SCOPE_DENIED", async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/expenses?storeId=${storeB}`)
        .set("Authorization", `Bearer ${tokens.userA}`)
        .expect(403);
      expect(res.body.code).toBe(ACCESS_ERROR.STORE_SCOPE_DENIED);
    });

    it("storeId malformé : 400", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/expenses?storeId=${MALFORMED_STORE}`)
        .set("Authorization", `Bearer ${tokens.userA}`)
        .expect(400)
        .expect((res) => {
          expect(res.body.code).toBe(ACCESS_ERROR.STORE_SCOPE_INVALID);
        });
    });

    it("summary : montants boutique A isolés", async () => {
      const summary = await request(app.getHttpServer())
        .get("/api/v1/expenses/summary")
        .set("Authorization", `Bearer ${tokens.userA}`)
        .expect(200);
      expect(summary.body.monthAmountUsd).toBeGreaterThanOrEqual(amountA);
    });

    it("sans boutique : liste vide", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/expenses?page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.noStore}`)
        .expect(200);
      expect(list.body.total).toBe(0);
    });

    it("CENTRAL_ADMIN : accès global", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/expenses?page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.central}`)
        .expect(200);
      expect(expenseIds(list.body)).toEqual(
        expect.arrayContaining([expenseStoreAId, expenseStoreBId, expenseWarehouseId]),
      );
    });

    it("SUPER_ADMIN filtre storeId", async () => {
      const list = await request(app.getHttpServer())
        .get(`/api/v1/expenses?storeId=${storeB}&page=1&pageSize=50`)
        .set("Authorization", `Bearer ${tokens.superAdmin}`)
        .expect(200);
      expect(expenseIds(list.body)).toEqual([expenseStoreBId]);
    });
  });

  describe("WAREHOUSE_MANAGER", () => {
    it("voit les dépenses entrepôt, pas commerce global implicite des boutiques", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/expenses?page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.wm}`)
        .expect(200);
      const ids = expenseIds(list.body);
      expect(ids).toContain(expenseWarehouseId);
      expect(ids).not.toContain(expenseStoreBId);
    });

    it("scopeType=WAREHOUSE", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/expenses?scopeType=WAREHOUSE&page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.wm}`)
        .expect(200);
      expect(expenseIds(list.body)).toContain(expenseWarehouseId);
    });

    it("storeId explicite interdit : 403", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/expenses?storeId=${storeA}`)
        .set("Authorization", `Bearer ${tokens.wm}`)
        .expect(403);
    });
  });

  describe("Consultation et reçus", () => {
    it("GET :id boutique B refusé pour utilisateur A", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/expenses/${expenseStoreBId}`)
        .set("Authorization", `Bearer ${tokens.userA}`)
        .expect(403)
        .expect((res) => {
          expect(res.body.code).toBe(EXPENSE_ERROR.FORBIDDEN_LOCATION);
        });
    });

    it("GET :id autorisé", async () => {
      const detail = await request(app.getHttpServer())
        .get(`/api/v1/expenses/${expenseStoreAId}`)
        .set("Authorization", `Bearer ${tokens.userA}`)
        .expect(200);
      expect(detail.body.amount).toBe(amountA);
      expect(detail.body.store?.id).toBe(storeA);
    });

    it("reçu absent : 404", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/expenses/${expenseStoreAId}/receipt`)
        .set("Authorization", `Bearer ${tokens.userA}`)
        .expect(404);
    });

    it("reçu hors périmètre : 403", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/expenses/${expenseStoreBId}/receipt`)
        .set("Authorization", `Bearer ${tokens.userA}`)
        .expect(403);
    });

    it("inexistant : 404", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/expenses/${NON_EXISTENT_UUID}`)
        .set("Authorization", `Bearer ${tokens.userA}`)
        .expect(404);
    });
  });

  describe("Création (périmètre)", () => {
    it("création boutique assignée autorisée", async () => {
      const created = await request(app.getHttpServer())
        .post("/api/v1/expenses")
        .set("Authorization", `Bearer ${tokens.userA}`)
        .send({
          scopeType: "STORE",
          storeId: storeA,
          category: "OTHER",
          amount: 12,
          currency: "USD",
          description: `Création scope ${suffix}`,
        })
        .expect(201);
      cleanup.expenses.push(created.body.id as string);
      expect(created.body.store?.id).toBe(storeA);
    });

    it("création boutique hors périmètre : 403", async () => {
      await request(app.getHttpServer())
        .post("/api/v1/expenses")
        .set("Authorization", `Bearer ${tokens.userA}`)
        .send({
          scopeType: "STORE",
          storeId: storeB,
          category: "OTHER",
          amount: 9,
          currency: "USD",
        })
        .expect(403);
    });

    it("WM : dépense entrepôt autorisée", async () => {
      const created = await request(app.getHttpServer())
        .post("/api/v1/expenses")
        .set("Authorization", `Bearer ${tokens.wm}`)
        .send({
          scopeType: "WAREHOUSE",
          warehouseId,
          category: "HANDLING",
          amount: 7,
          currency: "USD",
        })
        .expect(201);
      cleanup.expenses.push(created.body.id as string);
      expect(created.body.warehouse?.id).toBe(warehouseId);
    });
  });

  describe("Service — hors garde HTTP", () => {
    it("summary(storeId interdit) lève STORE_SCOPE_DENIED", async () => {
      const actor = await loadAuthUser(prisma, userIds.userA);
      try {
        await expensesService.summary(actor, storeB);
        throw new Error("summary aurait dû échouer");
      } catch (error: unknown) {
        expect(error).toBeInstanceOf(ApiException);
        expect((error as ApiException).code).toBe(ACCESS_ERROR.STORE_SCOPE_DENIED);
      }
    });

    it("list via buildScopeFilter avec storeId interdit", async () => {
      const actor = await loadAuthUser(prisma, userIds.userA);
      try {
        await expensesService.list(actor, {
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
  });
});