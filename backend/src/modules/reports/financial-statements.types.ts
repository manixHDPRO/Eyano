import type { CurrencyCode, ExpenseStatus, VaultMovementType } from "@prisma/client";

/** Une colonne du compte de résultat : une boutique, les charges centrales ou le total. */
export type IncomeStatementColumn = {
  key: string;
  label: string;
  code: string | null;
  salesCount: number;
  /** Ventes avant remises (CA net + remises). */
  grossSalesUsd: number;
  discountsUsd: number;
  /** Chiffre d'affaires net (total des ventes validées). */
  revenueUsd: number;
  /** Coût d'achat des marchandises vendues (prix d'achat figé sur chaque ligne). */
  costUsd: number;
  grossMarginUsd: number;
  /** Taux de marge brute en %, null sans chiffre d'affaires. */
  grossMarginRate: number | null;
  expensesUsd: number;
  netResultUsd: number;
};

export type SessionStatementRow = {
  id: string;
  storeLabel: string;
  registerLabel: string;
  openedAt: string;
  closedAt: string | null;
  openedByName: string;
  closedByName: string | null;
  openingFloatUsd: number;
  openingFloatCdf: number;
  expectedUsd: number | null;
  expectedCdf: number | null;
  countedUsd: number | null;
  countedCdf: number | null;
  varianceUsd: number | null;
  varianceCdf: number | null;
  note: string | null;
};

export type TreasuryVaultLine = {
  type: VaultMovementType;
  count: number;
  usd: number;
  cdf: number;
};

export type FinancialStatementsResponse = {
  generatedAt: string;
  period: { from: string | null; to: string | null };
  storeId: string | null;
  exchangeRates: { encaissementRate: number | null; decaissementRate: number | null };
  income: {
    columns: IncomeStatementColumn[];
    total: IncomeStatementColumn;
    expensesByCategory: Array<{ category: string; amountUsd: number }>;
  };
  expenses: {
    totalUsd: number;
    count: number;
    byCategory: Array<{ category: string; count: number; usd: number; cdf: number; amountUsd: number }>;
    bySite: Array<{ label: string; code: string | null; kind: "store" | "warehouse"; count: number; amountUsd: number }>;
    items: Array<{
      id: string;
      reference: string;
      spentAt: string;
      category: string;
      siteLabel: string;
      description: string | null;
      amount: number;
      currency: CurrencyCode;
      amountUsd: number;
      status: ExpenseStatus;
      fromDrawer: boolean;
    }>;
    /** La liste détaillée est limitée ; les totaux portent toujours sur toutes les dépenses. */
    truncated: boolean;
  };
  treasury: {
    closedSessions: SessionStatementRow[];
    openSessions: SessionStatementRow[];
    /** Coffre central : seulement en vue globale (sans filtre boutique). */
    vault: {
      openingUsd: number;
      openingCdf: number;
      inflows: TreasuryVaultLine[];
      outflows: TreasuryVaultLine[];
      closingUsd: number;
      closingCdf: number;
    } | null;
  };
};
