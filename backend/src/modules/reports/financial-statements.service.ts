import { Injectable } from "@nestjs/common";
import {
  CashSessionStatus,
  CurrencyCode,
  ExchangeRateType,
  ExpenseStatus,
  MovementDirection,
  Prisma,
  ReferentialStatus,
  SaleStatus,
  type VaultMovementType,
} from "@prisma/client";
import {
  accessContextFromActor,
  resolveStoreIdsForList,
  type StoreListScopeResolution,
  toStoreIdWhere,
} from "../../common/access/store-scope.util";
import type { AuthUser } from "../../common/types/auth-user";
import { PrismaService } from "../../prisma/prisma.service";
import type { ReportsOverviewQueryDto } from "./dto/reports-overview.query.dto";
import type {
  FinancialStatementsResponse,
  IncomeStatementColumn,
  TreasuryVaultLine,
} from "./financial-statements.types";

/** Au-delà, la liste détaillée des dépenses est tronquée (les totaux restent complets). */
const EXPENSE_ITEMS_LIMIT = 1000;

/**
 * États financiers de la période : compte de résultat, état des dépenses, situation de trésorerie.
 * Mêmes règles que la synthèse : CA = total des ventes validées, coût = prix d'achat figé sur la ligne,
 * dépenses non annulées converties en USD au taux de décaissement en vigueur.
 */
@Injectable()
export class FinancialStatementsService {
  constructor(private readonly prisma: PrismaService) {}

  async build(actor: AuthUser, query: ReportsOverviewQueryDto): Promise<FinancialStatementsResponse> {
    const context = accessContextFromActor(actor);
    const resolution = resolveStoreIdsForList(context, query.storeId);
    const storeClause = toStoreIdWhere(resolution);
    const period = dateFilter(query.from, query.to);
    // Charges sans boutique (entrepôt, siège) : seulement en vue globale, sans filtre boutique.
    const includeCentral = resolution.kind === "global";

    const rates = await this.prisma.exchangeRate.findMany({
      where: { validTo: null },
      select: { rateType: true, rate: true },
    });
    const encRate = rates.find((row) => row.rateType === ExchangeRateType.ENCAISSEMENT);
    const decRate = rates.find((row) => row.rateType === ExchangeRateType.DECAISSEMENT);
    const decaissementRate = decRate ? Number(decRate.rate) : null;

    const saleWhere: Prisma.SaleWhereInput = {
      ...storeClause,
      status: SaleStatus.COMPLETED,
      ...(period ? { completedAt: period } : {}),
    };
    const expenseWhere: Prisma.ExpenseWhereInput = {
      ...storeClause,
      status: { not: ExpenseStatus.CANCELLED },
      ...(period ? { spentAt: period } : {}),
    };

    const [saleGroups, saleItems, expenseRows, expenseItems, expenseCount] = await Promise.all([
      this.prisma.sale.groupBy({
        by: ["storeId"],
        where: saleWhere,
        _sum: { total: true, discountTotal: true },
        _count: { _all: true },
      }),
      this.prisma.saleItem.findMany({
        where: { sale: saleWhere },
        select: { quantity: true, purchasePriceSnapshot: true, sale: { select: { storeId: true } } },
      }),
      this.prisma.expense.findMany({
        where: expenseWhere,
        select: { amount: true, currency: true, category: true, storeId: true, warehouseId: true },
      }),
      this.prisma.expense.findMany({
        where: expenseWhere,
        orderBy: [{ spentAt: "asc" }, { reference: "asc" }],
        take: EXPENSE_ITEMS_LIMIT,
        select: {
          id: true,
          reference: true,
          spentAt: true,
          category: true,
          amount: true,
          currency: true,
          status: true,
          description: true,
          cashSessionId: true,
          store: { select: { code: true, name: true } },
          warehouse: { select: { code: true, name: true } },
        },
      }),
      this.prisma.expense.count({ where: expenseWhere }),
    ]);

    // Boutiques du périmètre : actives, plus celles qui ont une activité sur la période.
    const activeIds = new Set<string>([
      ...saleGroups.map((row) => row.storeId),
      ...expenseRows.flatMap((row) => (row.storeId ? [row.storeId] : [])),
    ]);
    const stores = await this.prisma.store.findMany({
      where: {
        ...storeIdFilter(resolution),
        OR: [{ status: ReferentialStatus.ACTIVE }, { id: { in: [...activeIds] } }],
      },
      orderBy: [{ code: "asc" }],
      select: { id: true, code: true, name: true },
    });

    // ── Compte de résultat ────────────────────────────────────────────────
    const salesByStore = new Map(saleGroups.map((row) => [row.storeId, row]));
    const costByStore = new Map<string, number>();
    for (const item of saleItems) {
      const cost = Number(item.purchasePriceSnapshot) * item.quantity;
      costByStore.set(item.sale.storeId, (costByStore.get(item.sale.storeId) ?? 0) + cost);
    }
    const expensesBySite = new Map<string, number>();
    let centralExpensesUsd = 0;
    for (const row of expenseRows) {
      const usd = toUsd(Number(row.amount), row.currency, decaissementRate);
      if (row.storeId) {
        expensesBySite.set(row.storeId, (expensesBySite.get(row.storeId) ?? 0) + usd);
      } else {
        centralExpensesUsd += usd;
      }
    }

    const columns: IncomeStatementColumn[] = stores.map((store) => {
      const sales = salesByStore.get(store.id);
      const revenueUsd = money(sales?._sum.total);
      const discountsUsd = money(sales?._sum.discountTotal);
      const costUsd = round2(costByStore.get(store.id) ?? 0);
      const expensesUsd = round2(expensesBySite.get(store.id) ?? 0);
      return incomeColumn({
        key: store.id,
        label: store.name,
        code: store.code,
        salesCount: sales?._count._all ?? 0,
        revenueUsd,
        discountsUsd,
        costUsd,
        expensesUsd,
      });
    });
    if (includeCentral && centralExpensesUsd > 0) {
      columns.push(
        incomeColumn({
          key: "central",
          label: "Entrepôt et charges centrales",
          code: null,
          salesCount: 0,
          revenueUsd: 0,
          discountsUsd: 0,
          costUsd: 0,
          expensesUsd: round2(centralExpensesUsd),
        }),
      );
    }
    const total = incomeColumn({
      key: "total",
      label: "Total",
      code: null,
      salesCount: columns.reduce((sum, col) => sum + col.salesCount, 0),
      revenueUsd: round2(columns.reduce((sum, col) => sum + col.revenueUsd, 0)),
      discountsUsd: round2(columns.reduce((sum, col) => sum + col.discountsUsd, 0)),
      costUsd: round2(columns.reduce((sum, col) => sum + col.costUsd, 0)),
      expensesUsd: round2(columns.reduce((sum, col) => sum + col.expensesUsd, 0)),
    });

    // ── État des dépenses ─────────────────────────────────────────────────
    const byCategory = new Map<string, { count: number; usd: number; cdf: number; amountUsd: number }>();
    const bySite = new Map<string, { label: string; code: string | null; kind: "store" | "warehouse"; count: number; amountUsd: number }>();
    const storeById = new Map(stores.map((store) => [store.id, store]));
    const warehouseIds = [...new Set(expenseRows.flatMap((row) => (row.warehouseId ? [row.warehouseId] : [])))];
    const warehouses = warehouseIds.length
      ? await this.prisma.warehouse.findMany({ where: { id: { in: warehouseIds } }, select: { id: true, code: true, name: true } })
      : [];
    const warehouseById = new Map(warehouses.map((row) => [row.id, row]));

    for (const row of expenseRows) {
      const amount = Number(row.amount);
      const usd = toUsd(amount, row.currency, decaissementRate);
      const cat = byCategory.get(row.category) ?? { count: 0, usd: 0, cdf: 0, amountUsd: 0 };
      cat.count += 1;
      cat.amountUsd += usd;
      if (row.currency === CurrencyCode.USD) cat.usd += amount;
      else cat.cdf += amount;
      byCategory.set(row.category, cat);

      const siteKey = row.storeId ?? (row.warehouseId ? `w:${row.warehouseId}` : "none");
      const site =
        bySite.get(siteKey) ??
        (row.storeId
          ? { label: storeById.get(row.storeId)?.name ?? "Boutique", code: storeById.get(row.storeId)?.code ?? null, kind: "store" as const, count: 0, amountUsd: 0 }
          : {
              label: row.warehouseId ? (warehouseById.get(row.warehouseId)?.name ?? "Entrepôt") : "Sans site",
              code: row.warehouseId ? (warehouseById.get(row.warehouseId)?.code ?? null) : null,
              kind: "warehouse" as const,
              count: 0,
              amountUsd: 0,
            });
      site.count += 1;
      site.amountUsd += usd;
      bySite.set(siteKey, site);
    }

    const expensesTotalUsd = round2([...byCategory.values()].reduce((sum, row) => sum + row.amountUsd, 0));

    // ── Situation de trésorerie ───────────────────────────────────────────
    const registerWhere: Prisma.CashRegisterWhereInput =
      resolution.kind === "global" ? {} : { storeId: { in: [...resolution.storeIds] } };
    const sessionSelect = {
      id: true,
      openedAt: true,
      closedAt: true,
      openingFloatUsd: true,
      openingFloatCdf: true,
      expectedUsd: true,
      expectedCdf: true,
      countedUsd: true,
      countedCdf: true,
      varianceUsd: true,
      varianceCdf: true,
      note: true,
      openedBy: { select: { firstName: true, lastName: true } },
      closedBy: { select: { firstName: true, lastName: true } },
      cashRegister: { select: { code: true, name: true, store: { select: { code: true, name: true } } } },
    } satisfies Prisma.CashSessionSelect;

    const [closedSessions, openSessions] = await Promise.all([
      this.prisma.cashSession.findMany({
        where: {
          status: CashSessionStatus.CLOSED,
          cashRegister: registerWhere,
          ...(period ? { closedAt: period } : {}),
        },
        orderBy: [{ closedAt: "asc" }],
        select: sessionSelect,
      }),
      this.prisma.cashSession.findMany({
        where: { status: CashSessionStatus.OPEN, cashRegister: registerWhere },
        orderBy: [{ openedAt: "asc" }],
        select: sessionSelect,
      }),
    ]);

    const vault = includeCentral ? await this.buildVaultSection(query.from, query.to) : null;

    return {
      generatedAt: new Date().toISOString(),
      period: { from: query.from ?? null, to: query.to ?? null },
      storeId: query.storeId?.trim() || null,
      exchangeRates: {
        encaissementRate: encRate ? Number(encRate.rate) : null,
        decaissementRate,
      },
      income: {
        columns,
        total,
        expensesByCategory: [...byCategory.entries()]
          .map(([category, row]) => ({ category, amountUsd: round2(row.amountUsd) }))
          .sort((a, b) => b.amountUsd - a.amountUsd),
      },
      expenses: {
        totalUsd: expensesTotalUsd,
        count: expenseCount,
        byCategory: [...byCategory.entries()]
          .map(([category, row]) => ({
            category,
            count: row.count,
            usd: round2(row.usd),
            cdf: Math.round(row.cdf),
            amountUsd: round2(row.amountUsd),
          }))
          .sort((a, b) => b.amountUsd - a.amountUsd),
        bySite: [...bySite.values()]
          .map((row) => ({ ...row, amountUsd: round2(row.amountUsd) }))
          .sort((a, b) => b.amountUsd - a.amountUsd),
        items: expenseItems.map((row) => ({
          id: row.id,
          reference: row.reference,
          spentAt: row.spentAt.toISOString(),
          category: row.category,
          siteLabel: row.store ? `${row.store.code} · ${row.store.name}` : row.warehouse ? `${row.warehouse.code} · ${row.warehouse.name}` : "Sans site",
          description: row.description,
          amount: Number(row.amount),
          currency: row.currency,
          amountUsd: round2(toUsd(Number(row.amount), row.currency, decaissementRate)),
          status: row.status,
          fromDrawer: row.cashSessionId !== null,
        })),
        truncated: expenseCount > expenseItems.length,
      },
      treasury: {
        closedSessions: closedSessions.map(sessionRow),
        openSessions: openSessions.map(sessionRow),
        vault,
      },
    };
  }

  /** Coffre : solde d'ouverture (mouvements antérieurs), entrées et sorties par type, solde de clôture. */
  private async buildVaultSection(from?: string, to?: string) {
    const vault = await this.prisma.cashVault.findFirst({ select: { id: true } });
    if (!vault) {
      return null;
    }
    const start = from ? new Date(from) : null;
    const end = to ? new Date(to) : null;

    const [prior, inPeriod] = await Promise.all([
      start
        ? this.prisma.vaultMovement.groupBy({
            by: ["direction"],
            where: { vaultId: vault.id, occurredAt: { lt: start } },
            _sum: { amountUsd: true, amountCdf: true },
          })
        : Promise.resolve([]),
      this.prisma.vaultMovement.groupBy({
        by: ["type", "direction"],
        where: {
          vaultId: vault.id,
          ...(start || end ? { occurredAt: { ...(start ? { gte: start } : {}), ...(end ? { lte: end } : {}) } } : {}),
        },
        _sum: { amountUsd: true, amountCdf: true },
        _count: { _all: true },
      }),
    ]);

    let openingUsd = 0;
    let openingCdf = 0;
    for (const row of prior) {
      const sign = row.direction === MovementDirection.IN ? 1 : -1;
      openingUsd += sign * Number(row._sum.amountUsd ?? 0);
      openingCdf += sign * Number(row._sum.amountCdf ?? 0);
    }

    const toLine = (row: (typeof inPeriod)[number]): TreasuryVaultLine => ({
      type: row.type as VaultMovementType,
      count: row._count._all,
      usd: round2(Number(row._sum.amountUsd ?? 0)),
      cdf: Math.round(Number(row._sum.amountCdf ?? 0)),
    });
    const inflows = inPeriod.filter((row) => row.direction === MovementDirection.IN).map(toLine);
    const outflows = inPeriod.filter((row) => row.direction === MovementDirection.OUT).map(toLine);
    const sum = (lines: TreasuryVaultLine[], key: "usd" | "cdf") => lines.reduce((acc, line) => acc + line[key], 0);

    return {
      openingUsd: round2(openingUsd),
      openingCdf: Math.round(openingCdf),
      inflows,
      outflows,
      closingUsd: round2(openingUsd + sum(inflows, "usd") - sum(outflows, "usd")),
      closingCdf: Math.round(openingCdf + sum(inflows, "cdf") - sum(outflows, "cdf")),
    };
  }
}

type SessionRow = Prisma.CashSessionGetPayload<{
  select: {
    id: true;
    openedAt: true;
    closedAt: true;
    openingFloatUsd: true;
    openingFloatCdf: true;
    expectedUsd: true;
    expectedCdf: true;
    countedUsd: true;
    countedCdf: true;
    varianceUsd: true;
    varianceCdf: true;
    note: true;
    openedBy: { select: { firstName: true; lastName: true } };
    closedBy: { select: { firstName: true; lastName: true } };
    cashRegister: { select: { code: true; name: true; store: { select: { code: true; name: true } } } };
  };
}>;

function sessionRow(row: SessionRow) {
  return {
    id: row.id,
    storeLabel: `${row.cashRegister.store.code} · ${row.cashRegister.store.name}`,
    registerLabel: `${row.cashRegister.code} · ${row.cashRegister.name}`,
    openedAt: row.openedAt.toISOString(),
    closedAt: row.closedAt?.toISOString() ?? null,
    openedByName: `${row.openedBy.firstName} ${row.openedBy.lastName}`.trim(),
    closedByName: row.closedBy ? `${row.closedBy.firstName} ${row.closedBy.lastName}`.trim() : null,
    openingFloatUsd: Number(row.openingFloatUsd),
    openingFloatCdf: Number(row.openingFloatCdf),
    expectedUsd: nullableNumber(row.expectedUsd),
    expectedCdf: nullableNumber(row.expectedCdf),
    countedUsd: nullableNumber(row.countedUsd),
    countedCdf: nullableNumber(row.countedCdf),
    varianceUsd: nullableNumber(row.varianceUsd),
    varianceCdf: nullableNumber(row.varianceCdf),
    note: row.note,
  };
}

function incomeColumn(input: {
  key: string;
  label: string;
  code: string | null;
  salesCount: number;
  revenueUsd: number;
  discountsUsd: number;
  costUsd: number;
  expensesUsd: number;
}): IncomeStatementColumn {
  const grossMarginUsd = round2(input.revenueUsd - input.costUsd);
  return {
    ...input,
    grossSalesUsd: round2(input.revenueUsd + input.discountsUsd),
    grossMarginUsd,
    grossMarginRate: input.revenueUsd > 0 ? round2((grossMarginUsd / input.revenueUsd) * 100) : null,
    netResultUsd: round2(grossMarginUsd - input.expensesUsd),
  };
}

function storeIdFilter(resolution: StoreListScopeResolution): Prisma.StoreWhereInput {
  if (resolution.kind === "global") return {};
  return { id: { in: [...resolution.storeIds] } };
}

function dateFilter(from?: string, to?: string): Prisma.DateTimeFilter | undefined {
  const filter: Prisma.DateTimeFilter = {};
  if (from) filter.gte = new Date(from);
  if (to) filter.lte = new Date(to);
  return Object.keys(filter).length > 0 ? filter : undefined;
}

function toUsd(amount: number, currency: CurrencyCode, decaissementRate: number | null): number {
  if (currency === CurrencyCode.USD) return amount;
  return decaissementRate && decaissementRate > 0 ? amount / decaissementRate : 0;
}

function money(value: Prisma.Decimal | number | null | undefined): number {
  return round2(value === null || value === undefined ? 0 : Number(value));
}

function round2(value: number): number {
  return Number(value.toFixed(2));
}

function nullableNumber(value: Prisma.Decimal | null): number | null {
  return value === null ? null : Number(value);
}
