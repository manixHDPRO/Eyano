import { INestApplication } from "@nestjs/common";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import request from "supertest";
import { hashPassword } from "../src/common/crypto/argon2";
import { resolveUploadRoot } from "../src/common/uploads/upload-root";
import { EXPENSE_ERROR } from "../src/modules/expenses/expenses.constants";
import { PrismaService } from "../src/prisma/prisma.service";
import { createApp } from "./app.helper";

const PASSWORD = "Test_Receipt_Static_Sec";

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAD0lEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function login(app: INestApplication, email: string): Promise<string> {
  const response = await request(app.getHttpServer())
    .post("/api/v1/auth/login")
    .send({ email, password: PASSWORD })
    .expect(200);
  return response.body.accessToken as string;
}

describe("Justificatifs dépenses — blocage static /uploads/expenses", () => {
  jest.setTimeout(120_000);

  let app: INestApplication;
  let prisma: PrismaService;
  const suffix = `${Date.now()}`;
  let centralToken = "";
  let cashierToken = "";
  let expenseId = "";
  let receiptRelative = "";
  let uploadRoot = "";
  let storeA = "";
  let storeB = "";

  const cleanup = {
    users: [] as string[],
    stores: [] as string[],
    expenses: [] as string[],
    productPaths: [] as string[],
  };

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    uploadRoot = resolveUploadRoot(process.env.UPLOAD_DIR);
    const passwordHash = await hashPassword(PASSWORD);

    const centralRole = await prisma.role.findUniqueOrThrow({ where: { code: "CENTRAL_ADMIN" } });
    const cashierRole = await prisma.role.findUniqueOrThrow({ where: { code: "CASHIER" } });

    const central = await prisma.user.create({
      data: {
        email: `recsec.central.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Central",
        lastName: "Rec",
        status: "ACTIVE",
        roleId: centralRole.id,
      },
    });
    cleanup.users.push(central.id);
    centralToken = await login(app, central.email);

    storeA = (
      await prisma.store.create({
        data: { code: `RSA${suffix.slice(-4)}`, name: "Rec A", status: "ACTIVE" },
      })
    ).id;
    storeB = (
      await prisma.store.create({
        data: { code: `RSB${suffix.slice(-4)}`, name: "Rec B", status: "ACTIVE" },
      })
    ).id;
    cleanup.stores.push(storeA, storeB);

    const created = await request(app.getHttpServer())
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${centralToken}`)
      .send({
        scopeType: "STORE",
        storeId: storeA,
        category: "OTHER",
        amount: 11,
        currency: "USD",
        fromCashDrawer: false,
      })
      .expect(201);
    expenseId = created.body.id as string;
    cleanup.expenses.push(expenseId);

    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${expenseId}/receipt`)
      .set("Authorization", `Bearer ${centralToken}`)
      .attach("file", PNG_1X1, { filename: "receipt.png", contentType: "image/png" })
      .expect(201);

    receiptRelative = `expenses/${expenseId}.png`;

    const cashier = await prisma.user.create({
      data: {
        email: `recsec.cash.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Cash",
        lastName: "B",
        status: "ACTIVE",
        roleId: cashierRole.id,
        storeMemberships: { create: [{ storeId: storeB, isPrimary: true }] },
      },
    });
    cleanup.users.push(cashier.id);
    cashierToken = await login(app, cashier.email);

    const productPublic = `products/recsec-${suffix}.png`;
    const productAbs = join(uploadRoot, productPublic);
    await writeFile(productAbs, PNG_1X1);
    cleanup.productPaths.push(productAbs);
  });

  afterAll(async () => {
    if (cleanup.expenses.length) {
      await prisma.expense.deleteMany({ where: { id: { in: cleanup.expenses } } });
    }
    if (cleanup.users.length) {
      await prisma.storeUser.deleteMany({ where: { userId: { in: cleanup.users } } });
      await prisma.user.deleteMany({ where: { id: { in: cleanup.users } } });
    }
    if (cleanup.stores.length) {
      await prisma.store.deleteMany({ where: { id: { in: cleanup.stores } } });
    }
    await app.close();
  });

  async function expectStaticBlocked(path: string): Promise<void> {
    const response = await request(app.getHttpServer()).get(path);
    expect(response.status).toBe(404);
    expect(response.headers["content-type"] ?? "").not.toMatch(/image\/png/i);
    const buffer = Buffer.isBuffer(response.body)
      ? response.body
      : Buffer.from(typeof response.body === "string" ? response.body : "");
    expect(buffer.length).not.toBe(PNG_1X1.length);
    if (buffer.length >= 4) {
      expect(buffer.subarray(0, 4).toString("hex")).not.toBe("89504e47");
    }
  }

  async function expectStaticPublicOk(path: string): Promise<void> {
    const response = await request(app.getHttpServer()).get(path).expect(200);
    const len = Buffer.isBuffer(response.body) ? response.body.length : 0;
    expect(len).toBeGreaterThan(8);
  }

  it("fichier présent sur disque mais inaccessible en statique (anonyme)", async () => {
    await expectStaticBlocked(`/uploads/${receiptRelative}`);
  });

  it("fichier présent sur disque mais inaccessible en statique (JWT)", async () => {
    await request(app.getHttpServer())
      .get(`/uploads/${receiptRelative}`)
      .set("Authorization", `Bearer ${centralToken}`);
    await expectStaticBlocked(`/uploads/${receiptRelative}`);
  });

  it("répertoire /uploads/expenses et /uploads/expenses/", async () => {
    await expectStaticBlocked("/uploads/expenses");
    await expectStaticBlocked("/uploads/expenses/");
  });

  it("fichier inexistant sous expenses : 404", async () => {
    await expectStaticBlocked("/uploads/expenses/00000000-0000-4000-8000-000000000099.png");
  });

  it("variantes encodage et casse", async () => {
    await expectStaticBlocked(`/uploads/%65xpenses/${expenseId}.png`);
    await expectStaticBlocked(`/uploads//expenses//${expenseId}.png`);
    await expectStaticBlocked(`/uploads/EXPENSES/${expenseId}.png`);
  });

  it("double encodage et chemins malformés (fichier réel sur disque)", async () => {
    const fileName = `${expenseId}.png`;
    const paths = [
      `/uploads/%2565xpenses/${fileName}`,
      `/uploads/%252Fexpenses/${fileName}`,
      `/uploads/expenses%252F${fileName}`,
      `/uploads/%252e%252e/expenses/${fileName}`,
      `/uploads/expenses/../expenses/${fileName}`,
      `/uploads/%2565XPENSES/${fileName}`,
      `/uploads/expenses/${fileName}%`,
      `/uploads/expenses/bad%zz.png`,
    ];
    for (const path of paths) {
      await expectStaticBlocked(path);
    }
  });

  it("API sans JWT : 401", async () => {
    await request(app.getHttpServer()).get(`/api/v1/expenses/${expenseId}/receipt`).expect(401);
  });

  it("API avec périmètre autorisé : 200 et contenu image", async () => {
    const response = await request(app.getHttpServer())
      .get(`/api/v1/expenses/${expenseId}/receipt`)
      .set("Authorization", `Bearer ${centralToken}`)
      .expect(200);
    expect(response.headers["content-type"]).toMatch(/image\/png/);
    const size = Buffer.isBuffer(response.body) ? response.body.length : 0;
    expect(size).toBeGreaterThan(8);
  });

  it("API hors périmètre : 403", async () => {
    await request(app.getHttpServer())
      .get(`/api/v1/expenses/${expenseId}/receipt`)
      .set("Authorization", `Bearer ${cashierToken}`)
      .expect(403)
      .expect((res) => {
        expect(res.body.code).toBe(EXPENSE_ERROR.FORBIDDEN_LOCATION);
      });
  });

  it("photos produits : /uploads/products reste public", async () => {
    await expectStaticPublicOk(`/uploads/products/recsec-${suffix}.png`);
  });
});