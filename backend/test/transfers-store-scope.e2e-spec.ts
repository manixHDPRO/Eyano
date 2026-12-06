import { INestApplication } from "@nestjs/common";
import { ProductStatus, ReferentialStatus, TransferStatus } from "@prisma/client";
import request from "supertest";
import { hashPassword } from "../src/common/crypto/argon2";
import { ACCESS_ERROR } from "../src/common/access/access.constants";
import { TRANSFER_ERROR } from "../src/modules/transfers/transfers.constants";
import { PrismaService } from "../src/prisma/prisma.service";
import { createApp } from "./app.helper";

const PASSWORD = "Test_Transfers_P421";
const NON_EXISTENT_UUID = "00000000-0000-4000-8000-000000000001";

async function login(app: INestApplication, email: string): Promise<string> {
  const response = await request(app.getHttpServer())
    .post("/api/v1/auth/login")
    .send({ email, password: PASSWORD })
    .expect(200);
  return response.body.accessToken as string;
}

describe("Transferts — isolation boutique / entrepôt (LOT 4.2 phase 4.2.1)", () => {
  jest.setTimeout(240_000);

  let app: INestApplication;
  let prisma: PrismaService;
  const suffix = `${Date.now()}`;

  let warehouseCentralId = "";
  let warehouseOtherId = "";
  let storeA = "";
  let storeB = "";
  let storeC = "";
  let productId = "";
  let transferCentAId = "";
  let transferCentBId = "";
  let transferOtherBId = "";

  const tokens = {
    wm: "",
    managerA: "",
    dual: "",
    central: "",
    superAdmin: "",
    noStore: "",
    cashierB: "",
  };

  const cleanup = {
    users: [] as string[],
    roles: [] as string[],
    stores: [] as string[],
    products: [] as string[],
    categories: [] as string[],
    transfers: [] as string[],
    warehouses: [] as string[],
  };

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    const passwordHash = await hashPassword(PASSWORD);

    const [centralRole, superRole, wmRole, permTransfersCreate, permPrepare, permReceive] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { code: "CENTRAL_ADMIN" } }),
      prisma.role.findUniqueOrThrow({ where: { code: "SUPER_ADMIN" } }),
      prisma.role.findUniqueOrThrow({ where: { code: "WAREHOUSE_MANAGER" } }),
      prisma.permission.findUniqueOrThrow({ where: { code: "transfers.create" } }),
      prisma.permission.findUniqueOrThrow({ where: { code: "transfers.prepare_ship" } }),
      prisma.permission.findUniqueOrThrow({ where: { code: "transfers.receive" } }),
    ]);

    const managerRole = await prisma.role.create({
      data: {
        code: `TR421M_${suffix}`.slice(0, 32),
        name: "TR421 manager",
        isSystem: false,
        rolePermissions: { create: [{ permissionId: permTransfersCreate.id }] },
      },
    });
    const cashierRole = await prisma.role.create({
      data: {
        code: `TR421C_${suffix}`.slice(0, 32),
        name: "TR421 cashier",
        isSystem: false,
        rolePermissions: {
          create: [
            { permissionId: permTransfersCreate.id },
            { permissionId: permReceive.id },
          ],
        },
      },
    });
    cleanup.roles.push(managerRole.id, cashierRole.id);

    const central = await prisma.user.create({
      data: {
        email: `tr421.central.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Central",
        lastName: "TR421",
        status: "ACTIVE",
        roleId: centralRole.id,
      },
    });
    const superAdmin = await prisma.user.create({
      data: {
        email: `tr421.super.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Super",
        lastName: "TR421",
        status: "ACTIVE",
        roleId: superRole.id,
      },
    });
    cleanup.users.push(central.id, superAdmin.id);
    tokens.central = await login(app, central.email);
    tokens.superAdmin = await login(app, superAdmin.email);

    const centralWh = await prisma.warehouse.findFirstOrThrow({ where: { status: ReferentialStatus.ACTIVE } });
    warehouseCentralId = centralWh.id;

    const otherWh = await prisma.warehouse.create({
      data: {
        code: `OTH${suffix.slice(-6)}`.slice(0, 16),
        name: `Entrepôt isolé ${suffix}`,
        status: ReferentialStatus.ACTIVE,
      },
    });
    warehouseOtherId = otherWh.id;
    cleanup.warehouses.push(otherWh.id);

    const sA = await prisma.store.create({
      data: { code: `TRAA${suffix.slice(-4)}`, name: `TR A ${suffix}`, status: ReferentialStatus.ACTIVE },
    });
    const sB = await prisma.store.create({
      data: { code: `TRAB${suffix.slice(-4)}`, name: `TR B ${suffix}`, status: ReferentialStatus.ACTIVE },
    });
    const sC = await prisma.store.create({
      data: { code: `TRAC${suffix.slice(-4)}`, name: `TR C isolée ${suffix}`, status: ReferentialStatus.ACTIVE },
    });
    storeA = sA.id;
    storeB = sB.id;
    storeC = sC.id;
    cleanup.stores.push(storeA, storeB, storeC);

    const root = await prisma.category.create({
      data: { name: `TR421-${suffix}`, slug: `tr421-${suffix}` },
    });
    cleanup.categories.push(root.id);
    const product = await prisma.product.create({
      data: {
        reference: `TR421-${suffix}`,
        name: "Article TR421",
        categoryId: root.id,
        status: ProductStatus.ACTIVE,
        purchasePrice: "5",
        officialPrice: "15",
        discountPercent: "0",
        finalPrice: "15",
        createdById: central.id,
      },
    });
    productId = product.id;
    cleanup.products.push(productId);

    await prisma.productStore.createMany({
      data: [
        { productId, storeId: storeA, isAuthorized: true, authorizedBy: central.id },
        { productId, storeId: storeB, isAuthorized: true, authorizedBy: central.id },
      ],
    });

    await prisma.stockLevel.create({
      data: { productId, warehouseId: warehouseCentralId, quantityOnHand: 100, quantityReserved: 0 },
    });
    await prisma.stockLevel.create({
      data: { productId, warehouseId: warehouseOtherId, quantityOnHand: 50, quantityReserved: 0 },
    });

    const wm = await prisma.user.create({
      data: {
        email: `tr421.wm.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Wm",
        lastName: "Ops",
        status: "ACTIVE",
        roleId: wmRole.id,
      },
    });
    cleanup.users.push(wm.id);
    tokens.wm = await login(app, wm.email);

    const managerA = await prisma.user.create({
      data: {
        email: `tr421.ma.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Mgr",
        lastName: "A",
        status: "ACTIVE",
        roleId: managerRole.id,
        storeMemberships: { create: [{ storeId: storeA, isPrimary: true }] },
      },
    });
    cleanup.users.push(managerA.id);
    tokens.managerA = await login(app, managerA.email);

    const dual = await prisma.user.create({
      data: {
        email: `tr421.dual.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Dual",
        lastName: "AB",
        status: "ACTIVE",
        roleId: managerRole.id,
        storeMemberships: {
          create: [
            { storeId: storeA, isPrimary: true },
            { storeId: storeB, isPrimary: false },
          ],
        },
      },
    });
    cleanup.users.push(dual.id);
    tokens.dual = await login(app, dual.email);

    const cashierB = await prisma.user.create({
      data: {
        email: `tr421.cb.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Cash",
        lastName: "B",
        status: "ACTIVE",
        roleId: cashierRole.id,
        storeMemberships: { create: [{ storeId: storeB, isPrimary: true }] },
      },
    });
    cleanup.users.push(cashierB.id);
    tokens.cashierB = await login(app, cashierB.email);

    const noStore = await prisma.user.create({
      data: {
        email: `tr421.ns.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Sans",
        lastName: "Boutique",
        status: "ACTIVE",
        roleId: managerRole.id,
      },
    });
    cleanup.users.push(noStore.id);
    tokens.noStore = await login(app, noStore.email);

    transferCentAId = (
      await prisma.transfer.create({
        data: {
          reference: `TR421A${suffix.slice(-4)}`,
          warehouseId: warehouseCentralId,
          storeId: storeA,
          status: TransferStatus.VALIDATED,
          createdById: central.id,
          validatedById: central.id,
          validatedAt: new Date(),
          items: { create: [{ productId, quantityRequested: 3, quantityShipped: 3 }] },
        },
      })
    ).id;
    transferCentBId = (
      await prisma.transfer.create({
        data: {
          reference: `TR421B${suffix.slice(-4)}`,
          warehouseId: warehouseCentralId,
          storeId: storeB,
          status: TransferStatus.VALIDATED,
          createdById: central.id,
          validatedById: central.id,
          validatedAt: new Date(),
          items: { create: [{ productId, quantityRequested: 2, quantityShipped: 2 }] },
        },
      })
    ).id;
    transferOtherBId = (
      await prisma.transfer.create({
        data: {
          reference: `TR421O${suffix.slice(-4)}`,
          warehouseId: warehouseOtherId,
          storeId: storeB,
          status: TransferStatus.VALIDATED,
          createdById: central.id,
          validatedById: central.id,
          validatedAt: new Date(),
          items: { create: [{ productId, quantityRequested: 1, quantityShipped: 1 }] },
        },
      })
    ).id;
    cleanup.transfers.push(transferCentAId, transferCentBId, transferOtherBId);

    await prisma.warehouse.update({
      where: { id: warehouseOtherId },
      data: { status: ReferentialStatus.INACTIVE },
    });
  });

  afterAll(async () => {
    if (cleanup.transfers.length) {
      await prisma.transferItem.deleteMany({ where: { transferId: { in: cleanup.transfers } } });
      await prisma.transfer.deleteMany({ where: { id: { in: cleanup.transfers } } });
    }
    if (cleanup.products.length) {
      await prisma.stockLevel.deleteMany({ where: { productId: { in: cleanup.products } } });
      await prisma.productStore.deleteMany({ where: { productId: { in: cleanup.products } } });
      await prisma.product.deleteMany({ where: { id: { in: cleanup.products } } });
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
    if (cleanup.warehouses.length) {
      await prisma.warehouse.deleteMany({ where: { id: { in: cleanup.warehouses } } });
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

  function transferIds(body: { items: Array<{ id: string }> }): string[] {
    return body.items.map((row) => row.id);
  }

  function destinationStoreIds(body: { items: Array<{ id: string }> }): string[] {
    return body.items.map((row) => row.id);
  }

  describe("WAREHOUSE_MANAGER", () => {
    it("GET /transfers sans storeId : entrepôt opérationnel uniquement (hors entrepôt inactif)", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/transfers?page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.wm}`)
        .expect(200);
      const ids = transferIds(list.body);
      expect(ids).toContain(transferCentAId);
      expect(ids).toContain(transferCentBId);
      expect(ids).not.toContain(transferOtherBId);
    });

    it("GET /transfers?storeId= interdit : 403 STORE_SCOPE_DENIED", async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/transfers?storeId=${storeB}&page=1&pageSize=50`)
        .set("Authorization", `Bearer ${tokens.wm}`)
        .expect(403);
      expect(res.body.code).toBe(ACCESS_ERROR.STORE_SCOPE_DENIED);
    });

    it("GET /transfers/:id autorisé (entrepôt central)", async () => {
      const detail = await request(app.getHttpServer())
        .get(`/api/v1/transfers/${transferCentAId}`)
        .set("Authorization", `Bearer ${tokens.wm}`)
        .expect(200);
      expect(detail.body.id).toBe(transferCentAId);
      expect(detail.body.warehouse.id).toBe(warehouseCentralId);
    });

    it("GET /transfers/:id interdit (entrepôt inactif / hors périmètre)", async () => {
      const res = await request(app.getHttpServer())
        .get(`/api/v1/transfers/${transferOtherBId}`)
        .set("Authorization", `Bearer ${tokens.wm}`)
        .expect(403);
      expect(res.body.code).toBe(TRANSFER_ERROR.FORBIDDEN_SCOPE);
    });

    it("GET /transfers/destinations : pas toutes les boutiques actives", async () => {
      const dest = await request(app.getHttpServer())
        .get("/api/v1/transfers/destinations")
        .set("Authorization", `Bearer ${tokens.wm}`)
        .expect(200);
      const ids = destinationStoreIds(dest.body);
      expect(ids).toContain(storeA);
      expect(ids).toContain(storeB);
      expect(ids).not.toContain(storeC);
    });

    it("GET /transfers/catalog : lien opérationnel requis pour WM", async () => {
      await request(app.getHttpServer())
        .get(
          `/api/v1/transfers/catalog?storeId=${storeA}&warehouseId=${warehouseCentralId}&pageSize=10`,
        )
        .set("Authorization", `Bearer ${tokens.wm}`)
        .expect(200);

      await request(app.getHttpServer())
        .get(
          `/api/v1/transfers/catalog?storeId=${storeC}&warehouseId=${warehouseCentralId}&pageSize=10`,
        )
        .set("Authorization", `Bearer ${tokens.wm}`)
        .expect(403)
        .expect((res) => {
          expect(res.body.code).toBe(TRANSFER_ERROR.FORBIDDEN_SCOPE);
        });
    });

    it("workflow logistique : prepare sur transfert autorisé", async () => {
      await request(app.getHttpServer())
        .post(`/api/v1/transfers/${transferCentAId}/prepare`)
        .set("Authorization", `Bearer ${tokens.wm}`)
        .expect(200)
        .expect((res) => {
          expect(res.body.status).toBe(TransferStatus.PREPARING);
        });
    });
  });

  describe("WAREHOUSE_MANAGER sans entrepôt opérationnel", () => {
    it("liste vide si aucun entrepôt actif", async () => {
      await prisma.warehouse.updateMany({
        where: { status: ReferentialStatus.ACTIVE },
        data: { status: ReferentialStatus.INACTIVE },
      });
      try {
        const list = await request(app.getHttpServer())
          .get("/api/v1/transfers?page=1&pageSize=50")
          .set("Authorization", `Bearer ${tokens.wm}`)
          .expect(200);
        expect(list.body.total).toBe(0);
        expect(transferIds(list.body)).toEqual([]);
      } finally {
        await prisma.warehouse.update({
          where: { id: warehouseCentralId },
          data: { status: ReferentialStatus.ACTIVE },
        });
      }
    });
  });

  describe("STORE_MANAGER mono-boutique", () => {
    it("liste limitée à la boutique A", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/transfers?page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.managerA}`)
        .expect(200);
      const ids = transferIds(list.body);
      expect(ids).toContain(transferCentAId);
      expect(ids).not.toContain(transferCentBId);
    });

    it("détail transfert B : 403", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/transfers/${transferCentBId}`)
        .set("Authorization", `Bearer ${tokens.managerA}`)
        .expect(403)
        .expect((res) => {
          expect(res.body.code).toBe(TRANSFER_ERROR.FORBIDDEN_SCOPE);
        });
    });

    it("storeId explicite B interdit : 403", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/transfers?storeId=${storeB}&page=1&pageSize=50`)
        .set("Authorization", `Bearer ${tokens.managerA}`)
        .expect(403)
        .expect((res) => {
          expect(res.body.code).toBe(ACCESS_ERROR.STORE_SCOPE_DENIED);
        });
    });
  });

  describe("Utilisateur multi-boutiques", () => {
    it("union A et B", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/transfers?page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.dual}`)
        .expect(200);
      const ids = transferIds(list.body);
      expect(ids).toContain(transferCentAId);
      expect(ids).toContain(transferCentBId);
    });
  });

  describe("Utilisateur sans boutique", () => {
    it("liste vide", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/transfers?page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.noStore}`)
        .expect(200);
      expect(list.body.total).toBe(0);
    });
  });

  describe("Administration globale", () => {
    it("CENTRAL_ADMIN voit tous les transferts", async () => {
      const list = await request(app.getHttpServer())
        .get("/api/v1/transfers?page=1&pageSize=50")
        .set("Authorization", `Bearer ${tokens.central}`)
        .expect(200);
      const ids = transferIds(list.body);
      expect(ids).toEqual(expect.arrayContaining([transferCentAId, transferCentBId, transferOtherBId]));
    });

    it("SUPER_ADMIN filtre optionnel storeId", async () => {
      const list = await request(app.getHttpServer())
        .get(`/api/v1/transfers?storeId=${storeA}&page=1&pageSize=50`)
        .set("Authorization", `Bearer ${tokens.superAdmin}`)
        .expect(200);
      expect(transferIds(list.body)).toEqual([transferCentAId]);
    });
  });

  describe("Réception boutique", () => {
    it("caissier B peut consulter le transfert vers B", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/transfers/${transferCentBId}`)
        .set("Authorization", `Bearer ${tokens.cashierB}`)
        .expect(200);
    });

    it("inexistant : 404", async () => {
      await request(app.getHttpServer())
        .get(`/api/v1/transfers/${NON_EXISTENT_UUID}`)
        .set("Authorization", `Bearer ${tokens.cashierB}`)
        .expect(404);
    });
  });

  describe("Résumé", () => {
    it("WM summary aligné sur le périmètre entrepôt", async () => {
      const summary = await request(app.getHttpServer())
        .get("/api/v1/transfers/summary")
        .set("Authorization", `Bearer ${tokens.wm}`)
        .expect(200);
      const openPipeline =
        Number(summary.body.validated ?? 0) +
        Number(summary.body.preparing ?? 0) +
        Number(summary.body.toPrepare ?? 0);
      expect(openPipeline).toBeGreaterThanOrEqual(2);
    });
  });
});