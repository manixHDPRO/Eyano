import { apiRequest } from "./client";
import type {
  ExpenseDetail,
  PosCashierExpenseCategory,
  PosCatalog,
  PosCustomerOption,
  PosDailySalesReport,
  PosSessionExpenses,
  PosWorkspace,
} from "./types";

export function fetchPosWorkspace(): Promise<PosWorkspace> {
  return apiRequest("/pos/workspace");
}

export function fetchPosCatalog(storeId: string, search?: string): Promise<PosCatalog> {
  const query = new URLSearchParams({ storeId });
  if (search?.trim()) {
    query.set("search", search.trim());
  }
  return apiRequest(`/pos/catalog?${query.toString()}`);
}

export function fetchPosDailySalesReport(params: {
  storeId: string;
  cashRegisterId: string;
  date?: string;
}): Promise<PosDailySalesReport> {
  const query = new URLSearchParams({
    storeId: params.storeId,
    cashRegisterId: params.cashRegisterId,
  });
  if (params.date?.trim()) {
    query.set("date", params.date.trim());
  }
  return apiRequest(`/pos/daily-sales-report?${query.toString()}`);
}

/** Clients connus : début du numéro ou partie du nom (2 caractères minimum). */
export function searchPosCustomers(search: string): Promise<{ items: PosCustomerOption[] }> {
  return apiRequest(`/pos/customers?${new URLSearchParams({ search: search.trim() }).toString()}`);
}

export function fetchPosSessionExpenses(cashSessionId: string): Promise<PosSessionExpenses> {
  return apiRequest(`/pos/expenses?${new URLSearchParams({ cashSessionId }).toString()}`);
}

export function createPosExpense(payload: {
  cashSessionId: string;
  category: PosCashierExpenseCategory;
  amount: number;
  currency: "USD" | "CDF";
  description?: string;
}): Promise<ExpenseDetail> {
  return apiRequest("/pos/expenses", { method: "POST", body: JSON.stringify(payload) });
}
