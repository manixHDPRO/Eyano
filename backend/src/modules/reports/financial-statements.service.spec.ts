import { CurrencyCode, ExchangeRateType, ExpenseStatus, MovementDirection, Prisma } from "@prisma/client";
import type { AuthUser } from "../../common/types/auth-user";
import { FinancialStatementsService } from "./financial-statements.service";

const admin: AuthUser = {
  id: "u1",
  email: "admin@eyano.test",
  firstName: "Ada",
  lastName: "Admin",
  phone: null,
  status: "ACTIVE",
  role: { id: "r1", code: "CENTRAL_ADMIN", name: "Administrateur central" },
  permissions: ["reports.read"],
  stores: [],
  twoFactor: { enabled: true, required: true },
};

const d = (value: number) => new Prisma.Decimal(value);

function buildPrisma() {
  return {
    exchangeRate: {
      findMany: jest.fn().mockResolvedValue([
        { rateType: ExchangeRateType.ENCAISSEMENT, rate: d(2850) },
        { rateType: ExchangeRateType.DECAISSEMENT, rate: d(2800) },
      ]),
    },
    sale: {
      groupBy: jest.fn().mockResolvedValue([
        { storeId: "s1", _sum: { total: d(1000), discountTotal: d(50) }, _count: { _all: 10 } },
        { storeId: "s2", _sum: { total: d(400), discountTotal: d(0) }, _count: { _all: 4 } },
      ]),
    },
    saleItem: {
      findMany: jest.fn().mockResolvedValue([
        { quantity: 10, purchasePriceSnapshot: d(60), sale: { storeId: "s1" } },
        { quantity: 4, purchasePriceSnapshot: d(50), sale: { storeId: "s2" } },
      ]),
    },
    expense: {
      findMany: jest
        .fn()
        // Lignes d'agrégation, puis liste détaillée.
        .mockResolvedValueOnce([
          { amount: d(100), currency: CurrencyCode.USD, category: "TRANSPORT", storeId: "s1", warehouseId: null },
          { amount: d(280000), currency: CurrencyCode.CDF, category: "ELECTRICITY", storeId: "s2", warehouseId: null },
          { amount: d(30), currency: CurrencyCode.USD, category: "TRANSPORT", storeId: null, warehouseId: "w1" },
        ])
        .mockResolvedValueOnce([
          {
            id: "e1",
            reference: "DEP-1",
            spentAt: new Date("2026-12-02T10:00:00Z"),
            category: "TRANSPORT",
            amount: d(100),
            currency: CurrencyCode.USD,
            status: ExpenseStatus.CONFIRMED,
            description: "Taxi livraison",
            cashSessionId: "cs1",
            store: { code: "GOM", name: "Gombe" },
            warehouse: null,
          },
        ]),
      count: jest.fn().mockResolvedValue(3),
    },
    store: {
      findMany: jest.fn().mockResolvedValue([
        { id: "s1", code: "GOM", name: "Gombe" },
        { id: "s2", code: "LIM", name: "Limete" },
      ]),
    },
    warehouse: { findMany: jest.fn().mockResolvedValue([{ id: "w1", code: "CENTRAL", name: "Entrepôt central" }]) },
    cashSession: { findMany: jest.fn().mockResolvedValue([]) },
    cashVault: { findFirst: jest.fn().mockResolvedValue({ id: "v1" }) },
    vaultMovement: {
      groupBy: jest
        .fn()
        // Mouvements antérieurs (solde d'ouverture), puis mouvements de la période.
        .mockResolvedValueOnce([
          { direction: MovementDirection.IN, _sum: { amountUsd: d(500), amountCdf: d(1000000) } },
          { direction: MovementDirection.OUT, _sum: { amountUsd: d(100), amountCdf: d(0) } },
        ])
        .mockResolvedValueOnce([
          { type: "REMITTANCE_DEPOSIT", direction: MovementDirection.IN, _sum: { amountUsd: d(800), amountCdf: d(560000) }, _count: { _all: 2 } },
          { type: "BANK_DEPOSIT", direction: MovementDirection.OUT, _sum: { amountUsd: d(600), amountCdf: d(0) }, _count: { _all: 1 } },
        ]),
    },
  };
}

describe("FinancialStatementsService", () => {
  it("compte de résultat : ventes brutes, marge, taux, charges centrales et résultat net", async () => {
    const service = new FinancialStatementsService(buildPrisma() as never);
    const result = await service.build(admin, { from: "2026-12-01T00:00:00.000Z", to: "2026-12-15T23:59:59.000Z" });

    const [gombe, limete, central] = result.income.columns;
    expect(gombe).toMatchObject({ grossSalesUsd: 1050, revenueUsd: 1000, costUsd: 600, grossMarginUsd: 400, grossMarginRate: 40, expensesUsd: 100, netResultUsd: 300 });
    // 280 000 CDF au taux de décaissement 2 800 = 100 USD.
    expect(limete).toMatchObject({ revenueUsd: 400, costUsd: 200, expensesUsd: 100, netResultUsd: 100 });
    expect(central).toMatchObject({ key: "central", expensesUsd: 30, netResultUsd: -30 });
    expect(result.income.total).toMatchObject({ revenueUsd: 1400, costUsd: 800, grossMarginUsd: 600, expensesUsd: 230, netResultUsd: 370, salesCount: 14 });
  });

  it("état des dépenses : par catégorie (montants d'origine et équivalent USD) et par site", async () => {
    const service = new FinancialStatementsService(buildPrisma() as never);
    const result = await service.build(admin, { from: "2026-12-01T00:00:00.000Z", to: "2026-12-15T23:59:59.000Z" });

    expect(result.expenses.totalUsd).toBe(230);
    expect(result.expenses.byCategory).toEqual([
      { category: "TRANSPORT", count: 2, usd: 130, cdf: 0, amountUsd: 130 },
      { category: "ELECTRICITY", count: 1, usd: 0, cdf: 280000, amountUsd: 100 },
    ]);
    expect(result.expenses.bySite.map((row) => [row.code, row.amountUsd])).toEqual([
      ["GOM", 100],
      ["LIM", 100],
      ["CENTRAL", 30],
    ]);
    expect(result.expenses.items[0]).toMatchObject({ siteLabel: "GOM · Gombe", fromDrawer: true });
    expect(result.expenses.truncated).toBe(true);
  });

  it("coffre : solde d'ouverture des mouvements antérieurs, entrées, sorties et solde de clôture", async () => {
    const service = new FinancialStatementsService(buildPrisma() as never);
    const result = await service.build(admin, { from: "2026-12-01T00:00:00.000Z", to: "2026-12-15T23:59:59.000Z" });

    expect(result.treasury.vault).toEqual({
      openingUsd: 400,
      openingCdf: 1000000,
      inflows: [{ type: "REMITTANCE_DEPOSIT", count: 2, usd: 800, cdf: 560000 }],
      outflows: [{ type: "BANK_DEPOSIT", count: 1, usd: 600, cdf: 0 }],
      closingUsd: 600,
      closingCdf: 1560000,
    });
  });

  it("filtre boutique : ni charges centrales ni coffre", async () => {
    const prisma = buildPrisma();
    const service = new FinancialStatementsService(prisma as never);
    const result = await service.build(admin, { storeId: "s1" });

    expect(result.income.columns.some((col) => col.key === "central")).toBe(false);
    expect(result.treasury.vault).toBeNull();
    expect(prisma.cashVault.findFirst).not.toHaveBeenCalled();
  });
});
