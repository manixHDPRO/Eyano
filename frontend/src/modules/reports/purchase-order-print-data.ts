import type { ReportsPurchaseOrderResult } from "../../lib/api/reports";

export type PurchaseOrderPrintLine = {
  productId: string;
  reference: string;
  name: string;
  qtySold: number;
  warehouseQty: number;
  orderQty: number;
  purchasePriceUsd: number;
  lineTotalUsd: number;
};

export type PurchaseOrderPrintPayload = {
  generatedAt: string;
  periodLabel: string;
  scopeLabel: string;
  basis: "sold" | "replenish";
  supplierName: string | null;
  warehouseLabel: string;
  lines: PurchaseOrderPrintLine[];
  totalOrderQty: number;
  totalOrderUsd: number;
};

export function buildPurchaseOrderPrintPayload(
  report: ReportsPurchaseOrderResult,
  lines: PurchaseOrderPrintLine[],
  periodLabel: string,
  supplierName: string | null,
): PurchaseOrderPrintPayload {
  const totalOrderQty = lines.reduce((acc, row) => acc + row.orderQty, 0);
  const totalOrderUsd = Number(lines.reduce((acc, row) => acc + row.lineTotalUsd, 0).toFixed(2));
  return {
    generatedAt: new Date().toISOString(),
    periodLabel,
    scopeLabel: report.scopeLabel,
    basis: report.basis,
    supplierName,
    warehouseLabel: `${report.warehouse.code} — ${report.warehouse.name}`,
    lines,
    totalOrderQty,
    totalOrderUsd,
  };
}