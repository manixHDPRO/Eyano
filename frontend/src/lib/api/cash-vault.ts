import { apiRequest } from "./client";

export type CashVault = {
  id: string;
  code: string;
  name: string;
  status: string;
  balanceUsd: number;
  balanceCdf: number;
  updatedAt: string;
};

export type VaultMovementType =
  | "REMITTANCE_DEPOSIT"
  | "AGENT_EXPENSE"
  | "FLOAT_OUT"
  | "PURCHASE_PAYMENT"
  | "BANK_DEPOSIT"
  | "PAYMENT"
  | "ADJUSTMENT_IN"
  | "ADJUSTMENT_OUT";

export type VaultMovementItem = {
  id: string;
  type: VaultMovementType;
  direction: "IN" | "OUT";
  amountUsd: number;
  amountCdf: number;
  occurredAt: string;
  note: string | null;
  reference: string | null;
  createdByName: string;
  store: { id: string; code: string; name: string } | null;
  supplier: { id: string; name: string } | null;
  remittance: { id: string; number: string } | null;
  consumedBySessionId: string | null;
};

export type CashRemittanceStatus = "DRAFT" | "IN_TRANSIT" | "DEPOSITED" | "CANCELLED";
export type RemittanceExpenseTiming = "BEFORE_DEPOSIT" | "AFTER_DEPOSIT";

export type RemittanceListItem = {
  id: string;
  number: string;
  status: CashRemittanceStatus;
  collectedAt: string | null;
  depositedAt: string | null;
  collectedUsd: number;
  collectedCdf: number;
  expensesBeforeUsd: number;
  expensesBeforeCdf: number;
  depositedUsd: number;
  depositedCdf: number;
  agentName: string;
  linesCount: number;
  expensesCount: number;
  createdAt: string;
};

export type RemittanceDetail = {
  id: string;
  number: string;
  status: CashRemittanceStatus;
  note: string | null;
  collectedAt: string | null;
  depositedAt: string | null;
  collectedUsd: number;
  collectedCdf: number;
  expensesBeforeUsd: number;
  expensesBeforeCdf: number;
  depositedUsd: number;
  depositedCdf: number;
  createdAt: string;
  agentName: string;
  agent: { id: string; firstName: string; lastName: string; email: string };
  depositedBy: { id: string; firstName: string; lastName: string } | null;
  lines: Array<{
    id: string;
    store: { id: string; code: string; name: string; city: string | null };
    cashRegister: { id: string; code: string; name: string };
    cashSession: {
      id: string;
      openedAt: string;
      closedAt: string | null;
      openingFloatUsd: number;
      openingFloatCdf: number;
      expectedUsd: number | null;
      expectedCdf: number | null;
      varianceUsd: number | null;
      varianceCdf: number | null;
      openedByName: string;
      /** Caissière qui a clôturé la session (à défaut, celle qui l'a ouverte). */
      cashierName: string;
    };
    countedUsd: number;
    countedCdf: number;
    amountUsd: number;
    amountCdf: number;
    varianceNote: string | null;
  }>;
  expenses: Array<{
    id: string;
    timing: RemittanceExpenseTiming;
    category: string;
    amount: number;
    currency: "USD" | "CDF";
    spentAt: string;
    description: string | null;
    createdByName: string;
    movementId: string | null;
  }>;
};

export type EligibleSession = {
  id: string;
  closedAt: string | null;
  countedUsd: number;
  countedCdf: number;
  openingFloatUsd: number;
  openingFloatCdf: number;
  store: { id: string; code: string; name: string };
  cashRegister: { id: string; code: string; name: string };
};

export type AvailableFloat = {
  id: string;
  amountUsd: number;
  amountCdf: number;
  occurredAt: string;
  note: string | null;
  store: { id: string; code: string; name: string } | null;
  createdByName: string;
};

export type BiweeklyReport = {
  period: { from: string; to: string };
  vault: {
    openingBalanceUsd: number;
    openingBalanceCdf: number;
    closingBalanceUsd: number;
    closingBalanceCdf: number;
  };
  totals: {
    collectedUsd: number;
    collectedCdf: number;
    expensesBeforeUsd: number;
    expensesBeforeCdf: number;
    depositedUsd: number;
    depositedCdf: number;
    expensesAfterUsd: number;
    expensesAfterCdf: number;
  };
  remittances: Array<{
    id: string;
    number: string;
    depositedAt: string | null;
    agentName: string;
    collectedUsd: number;
    collectedCdf: number;
    expensesBeforeUsd: number;
    expensesBeforeCdf: number;
    depositedUsd: number;
    depositedCdf: number;
    expensesAfterUsd: number;
    expensesAfterCdf: number;
    lines: Array<{
      store: { id: string; code: string; name: string };
      cashRegister: { id: string; code: string; name: string };
      amountUsd: number;
      amountCdf: number;
      countedUsd: number;
      countedCdf: number;
      varianceNote: string | null;
    }>;
    expenses: Array<{
      id: string;
      timing: RemittanceExpenseTiming;
      category: string;
      amount: number;
      currency: "USD" | "CDF";
      spentAt: string;
      description: string | null;
    }>;
  }>;
  movements: Array<{
    id: string;
    type: VaultMovementType;
    direction: "IN" | "OUT";
    amountUsd: number;
    amountCdf: number;
    occurredAt: string;
    note: string | null;
    reference: string | null;
    store: { id: string; code: string; name: string } | null;
    remittance: { id: string; number: string } | null;
    createdByName: string;
  }>;
};

export function fetchCashVault(): Promise<CashVault> {
  return apiRequest("/cash-vault");
}

export function fetchVaultMovements(params: {
  page?: number;
  pageSize?: number;
  type?: VaultMovementType;
  storeId?: string;
  from?: string;
  to?: string;
} = {}): Promise<{
  items: VaultMovementItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}> {
  const query = new URLSearchParams();
  if (params.page) query.set("page", String(params.page));
  if (params.pageSize) query.set("pageSize", String(params.pageSize));
  if (params.type) query.set("type", params.type);
  if (params.storeId) query.set("storeId", params.storeId);
  if (params.from) query.set("from", params.from);
  if (params.to) query.set("to", params.to);
  const suffix = query.toString();
  return apiRequest(`/cash-vault/movements${suffix ? `?${suffix}` : ""}`);
}

export function createVaultMovement(payload: {
  type: Exclude<VaultMovementType, "REMITTANCE_DEPOSIT" | "AGENT_EXPENSE">;
  amountUsd: number;
  amountCdf: number;
  storeId?: string;
  supplierId?: string;
  reference?: string;
  note?: string;
  occurredAt?: string;
}): Promise<VaultMovementItem> {
  return apiRequest("/cash-vault/movements", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function fetchAvailableFloats(storeId?: string): Promise<{ items: AvailableFloat[] }> {
  const query = new URLSearchParams();
  if (storeId) query.set("storeId", storeId);
  const suffix = query.toString();
  return apiRequest(`/cash-vault/available-floats${suffix ? `?${suffix}` : ""}`);
}

export function fetchEligibleSessions(storeId?: string): Promise<{ items: EligibleSession[] }> {
  const query = new URLSearchParams();
  if (storeId) query.set("storeId", storeId);
  const suffix = query.toString();
  return apiRequest(`/cash-vault/eligible-sessions${suffix ? `?${suffix}` : ""}`);
}

export function fetchRemittances(params: {
  page?: number;
  pageSize?: number;
  status?: CashRemittanceStatus;
  from?: string;
  to?: string;
} = {}): Promise<{
  items: RemittanceListItem[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}> {
  const query = new URLSearchParams();
  if (params.page) query.set("page", String(params.page));
  if (params.pageSize) query.set("pageSize", String(params.pageSize));
  if (params.status) query.set("status", params.status);
  if (params.from) query.set("from", params.from);
  if (params.to) query.set("to", params.to);
  const suffix = query.toString();
  return apiRequest(`/cash-remittances${suffix ? `?${suffix}` : ""}`);
}

export function fetchRemittance(id: string): Promise<RemittanceDetail> {
  return apiRequest(`/cash-remittances/${id}`);
}

export function createRemittance(payload: {
  agentId?: string;
  note?: string;
  lines: Array<{
    cashSessionId: string;
    amountUsd: number;
    amountCdf: number;
    varianceNote?: string;
  }>;
}): Promise<RemittanceDetail> {
  return apiRequest("/cash-remittances", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function dispatchRemittance(id: string): Promise<RemittanceDetail> {
  return apiRequest(`/cash-remittances/${id}/dispatch`, { method: "POST" });
}

export function depositRemittance(id: string): Promise<RemittanceDetail> {
  return apiRequest(`/cash-remittances/${id}/deposit`, { method: "POST" });
}

export function cancelRemittance(id: string): Promise<RemittanceDetail> {
  return apiRequest(`/cash-remittances/${id}/cancel`, { method: "POST" });
}

export function addRemittanceExpense(
  id: string,
  payload: {
    timing: RemittanceExpenseTiming;
    category: string;
    amount: number;
    currency: "USD" | "CDF";
    spentAt?: string;
    description?: string;
  },
): Promise<{
  id: string;
  remittanceId: string;
  timing: RemittanceExpenseTiming;
  category: string;
  amount: number;
  currency: "USD" | "CDF";
  spentAt: string;
  description: string | null;
}> {
  return apiRequest(`/cash-remittances/${id}/expenses`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function fetchRemittanceExpenseCategories(): Promise<{
  items: Array<{ code: string; label: string }>;
}> {
  return apiRequest("/cash-vault/expense-categories");
}

export function fetchBiweeklyVaultReport(params: {
  from?: string;
  to?: string;
} = {}): Promise<BiweeklyReport> {
  const query = new URLSearchParams();
  if (params.from) query.set("from", params.from);
  if (params.to) query.set("to", params.to);
  const suffix = query.toString();
  return apiRequest(`/cash-vault/reports/biweekly${suffix ? `?${suffix}` : ""}`);
}

/** Caisse POS : bordereau de recouvrement vu depuis une boutique (montants de cette boutique seulement). */
export type PosRemittanceItem = {
  id: string;
  number: string;
  status: CashRemittanceStatus;
  collectedAt: string | null;
  createdAt: string;
  agentName: string;
  sessionsCount: number;
  amountUsd: number;
  amountCdf: number;
};

export function fetchPosRemittances(storeId: string): Promise<{ items: PosRemittanceItem[] }> {
  return apiRequest(`/pos/remittances?storeId=${encodeURIComponent(storeId)}`);
}

/** Bordereau réduit aux caisses de la boutique, pour imprimer son PV de recouvrement. */
export function fetchPosRemittance(id: string, storeId: string): Promise<RemittanceDetail> {
  return apiRequest(`/pos/remittances/${encodeURIComponent(id)}?storeId=${encodeURIComponent(storeId)}`);
}
