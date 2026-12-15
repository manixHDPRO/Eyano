import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Alert } from "../../components/ui/Alert";
import { Button, ghostLinkClassName, linkButtonClassName } from "../../components/ui/Button";
import { filterInputClassName, filterLabelClassName } from "../../components/ui/form-styles";
import { PageHeader } from "../../components/ui/PageHeader";
import { Pagination } from "../../components/ui/Pagination";
import { useToast } from "../../components/ui/Toast";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { createGoodsReceipt } from "../../lib/api/goods-receipts";
import {
  fetchReportsPurchaseOrderFromSales,
  type PurchaseOrderBasis,
  type ReportsPurchaseOrderResult,
} from "../../lib/api/reports";
import { fetchSupplierOptions } from "../../lib/api/suppliers";
import { fetchStores } from "../../lib/api/stores";
import { hasPermission } from "../../lib/auth/permissions";
import { useClientPagination } from "../../lib/pagination/client-pagination";
import { useAuth } from "../auth/AuthProvider";
import { formatUsd } from "../catalog/money";
import {
  REPORTS_PERIOD_OPTIONS,
  computeReportsRange,
  formatReportGeneratedAt,
  formatReportsPeriodLabel,
  type ReportsPeriodPreset,
} from "./reports-display";
import { PurchaseOrderFromSalesPrint } from "./PurchaseOrderFromSalesPrint";
import {
  buildPurchaseOrderPrintPayload,
  type PurchaseOrderPrintLine,
} from "./purchase-order-print-data";

function orderLineTotal(orderQty: number, purchasePriceUsd: number): number {
  return Number((orderQty * purchasePriceUsd).toFixed(2));
}

function linesFromReport(report: ReportsPurchaseOrderResult): PurchaseOrderPrintLine[] {
  return report.items.map((row) => ({
    productId: row.productId,
    reference: row.reference,
    name: row.name,
    qtySold: row.qtySold,
    warehouseQty: row.warehouseQty,
    orderQty: row.orderQty,
    purchasePriceUsd: row.purchasePriceUsd,
    lineTotalUsd: row.lineTotalUsd,
  }));
}

export function PurchaseOrderFromSalesPage() {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const canStores = hasPermission(user, "stores.manage");
  const canSupplierManage = hasPermission(user, "suppliers.manage");

  const [period, setPeriod] = useState<ReportsPeriodPreset>("30d");
  const [storeId, setStoreId] = useState("");
  const [basis, setBasis] = useState<PurchaseOrderBasis>("sold");
  const [supplierId, setSupplierId] = useState("");
  const [draftLines, setDraftLines] = useState<PurchaseOrderPrintLine[] | null>(null);
  const [printPayload, setPrintPayload] = useState<ReturnType<typeof buildPurchaseOrderPrintPayload> | null>(null);

  const range = useMemo(() => computeReportsRange(period), [period]);
  const periodLabel = formatReportsPeriodLabel(period);

  const storesQuery = useQuery({
    queryKey: ["stores-purchase-order-filter"],
    queryFn: () => fetchStores({ page: 1, pageSize: 100 }),
    enabled: canStores,
  });

  const suppliersQuery = useQuery({
    queryKey: ["supplier-options"],
    queryFn: fetchSupplierOptions,
    enabled: canSupplierManage,
  });

  const storeOptions = useMemo(() => {
    if (canStores) {
      return storesQuery.data?.items ?? [];
    }
    return user?.stores ?? [];
  }, [canStores, storesQuery.data?.items, user?.stores]);

  const suppliers = suppliersQuery.data?.items ?? [];

  useEffect(() => {
    if (suppliers[0] && !supplierId) {
      setSupplierId(suppliers[0]!.id);
    }
  }, [suppliers, supplierId]);

  const reportQuery = useQuery({
    queryKey: ["reports-purchase-order", storeId, range.from, range.to, basis],
    queryFn: () =>
      fetchReportsPurchaseOrderFromSales({
        storeId: storeId || undefined,
        from: range.from,
        to: range.to,
        basis,
        limit: 200,
      }),
  });

  useEffect(() => {
    if (reportQuery.data) {
      setDraftLines(linesFromReport(reportQuery.data));
    }
  }, [reportQuery.data]);

  const lines = draftLines ?? [];
  const { page, setPage, slice, totalPages, totalItems } = useClientPagination(lines, 20);

  const supplierName = useMemo(() => {
    const match = suppliers.find((row) => row.id === supplierId);
    return match?.name ?? null;
  }, [suppliers, supplierId]);

  const totalOrderQty = useMemo(() => lines.reduce((acc, row) => acc + row.orderQty, 0), [lines]);
  const totalOrderUsd = useMemo(
    () => Number(lines.reduce((acc, row) => acc + row.lineTotalUsd, 0).toFixed(2)),
    [lines],
  );

  const errorMessage = reportQuery.isError
    ? formatApiErrorMessage(reportQuery.error, "Impossible de calculer le bon de commande.")
    : null;

  const createReceiptMutation = useMutation({
    mutationFn: async () => {
      const report = reportQuery.data;
      if (!report || !supplierId) {
        throw new Error("MISSING_CONTEXT");
      }
      const items = lines
        .filter((row) => row.orderQty > 0)
        .map((row) => ({
          productId: row.productId,
          quantity: row.orderQty,
          unitCost: row.purchasePriceUsd,
        }));
      return createGoodsReceipt({
        supplierId,
        warehouseId: report.warehouse.id,
        note: `Généré depuis ventes · ${periodLabel} · ${report.scopeLabel}`,
        items,
      });
    },
    onSuccess: async (receipt) => {
      await queryClient.invalidateQueries({ queryKey: ["goods-receipts"] });
      await queryClient.invalidateQueries({ queryKey: ["central-warehouse"] });
      pushToast({
        tone: "success",
        message: `Réception brouillon ${receipt.reference} créée (${lines.filter((l) => l.orderQty > 0).length} ligne(s)).`,
      });
    },
    onError: (error) => {
      pushToast({
        tone: "error",
        message: formatApiErrorMessage(error, "Création de la réception impossible."),
      });
    },
  });

  function updateLineQty(productId: string, raw: string) {
    const parsed = Number.parseInt(raw, 10);
    const orderQty = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    setDraftLines((prev) => {
      const base = prev ?? [];
      return base.map((row) => {
        if (row.productId !== productId) {
          return row;
        }
        return {
          ...row,
          orderQty,
          lineTotalUsd: orderLineTotal(orderQty, row.purchasePriceUsd),
        };
      });
    });
  }

  function handlePrint() {
    if (!reportQuery.data || lines.length === 0) {
      return;
    }
    setPrintPayload(buildPurchaseOrderPrintPayload(reportQuery.data, lines, periodLabel, supplierName));
  }

  return (
    <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6">
      {printPayload ? (
        <PurchaseOrderFromSalesPrint payload={printPayload} onPrinted={() => setPrintPayload(null)} />
      ) : null}

      <PageHeader
        title="Bon de commande (ventes)"
        description="Propose les quantités à commander à partir des ventes enregistrées, avec stock entrepôt en référence."
        actions={
          <Link to="/admin/reports" className={ghostLinkClassName}>
            Synthèse rapports
          </Link>
        }
      />

      <div className="flex flex-wrap items-end gap-4 rounded-panel border border-line bg-surface p-4">
        <div>
          <label className={filterLabelClassName} htmlFor="po-period">
            Période
          </label>
          <select
            id="po-period"
            className={filterInputClassName}
            value={period}
            onChange={(event) => setPeriod(event.target.value as ReportsPeriodPreset)}
          >
            {REPORTS_PERIOD_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={filterLabelClassName} htmlFor="po-store">
            Boutique
          </label>
          <select
            id="po-store"
            className={filterInputClassName}
            value={storeId}
            onChange={(event) => setStoreId(event.target.value)}
          >
            <option value="">Toutes (périmètre)</option>
            {storeOptions.map((store) => (
              <option key={store.id} value={store.id}>
                {store.code} — {store.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={filterLabelClassName} htmlFor="po-basis">
            Calcul des quantités
          </label>
          <select
            id="po-basis"
            className={filterInputClassName}
            value={basis}
            onChange={(event) => setBasis(event.target.value as PurchaseOrderBasis)}
          >
            <option value="sold">Identique aux ventes</option>
            <option value="replenish">Ventes − stock entrepôt</option>
          </select>
        </div>
        {canSupplierManage ? (
          <div>
            <label className={filterLabelClassName} htmlFor="po-supplier">
              Fournisseur (impression / réception)
            </label>
            <select
              id="po-supplier"
              className={filterInputClassName}
              value={supplierId}
              onChange={(event) => setSupplierId(event.target.value)}
            >
              <option value="">— Sélectionner —</option>
              {suppliers.map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <button
          type="button"
          className={linkButtonClassName}
          disabled={lines.length === 0}
          onClick={handlePrint}
        >
          Imprimer le bon de commande
        </button>
        {canSupplierManage ? (
          <Button
            type="button"
            variant="ghost"
            disabled={!supplierId || lines.every((row) => row.orderQty === 0) || createReceiptMutation.isPending}
            onClick={() => createReceiptMutation.mutate()}
          >
            Créer réception brouillon
          </Button>
        ) : null}
        {reportQuery.data ? (
          <p className="ml-auto text-xs text-fg-muted">
            {periodLabel} · {reportQuery.data.scopeLabel} · Généré le{" "}
            {formatReportGeneratedAt(reportQuery.data.generatedAt)}
          </p>
        ) : null}
      </div>

      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

      {reportQuery.isLoading ? (
        <div className="h-48 animate-pulse rounded-panel border border-line bg-surface" />
      ) : null}

      {reportQuery.data ? (
        <article className="rounded-panel border border-line bg-surface">
          <div className="border-b border-line px-5 py-3.5">
            <h2 className="text-base font-semibold text-fg-strong">{reportQuery.data.scopeLabel}</h2>
            <p className="mt-0.5 text-xs text-fg-muted">
              {lines.length.toLocaleString("fr-FR")} ligne{lines.length > 1 ? "s" : ""} ·{" "}
              {totalOrderQty.toLocaleString("fr-FR")} unités à commander · {formatUsd(totalOrderUsd)} estimés
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="ey-table min-w-[720px]">
              <thead>
                <tr className="border-b border-line bg-sunken text-fg-muted">
                  <th className="px-4 py-2.5 font-medium">Référence</th>
                  <th className="px-4 py-2.5 font-medium">Produit</th>
                  <th className="px-4 py-2.5 font-medium text-right">Vendu</th>
                  <th className="px-4 py-2.5 font-medium text-right">Stock entrepôt</th>
                  <th className="px-4 py-2.5 font-medium text-right">Qté BC</th>
                  <th className="px-4 py-2.5 font-medium text-right">P.U. USD</th>
                  <th className="px-4 py-2.5 font-medium text-right">Total USD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {lines.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-10 text-center text-fg-muted">
                      Aucune vente sur cette période, ou aucune quantité à commander avec le calcul choisi.
                    </td>
                  </tr>
                ) : (
                  slice.map((row) => (
                    <tr key={row.productId}>
                      <td className="px-4 py-2.5 font-mono text-fg-muted">{row.reference}</td>
                      <td className="px-4 py-2.5 font-medium text-fg-strong">{row.name}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{row.qtySold.toLocaleString("fr-FR")}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums text-fg-muted">
                        {row.warehouseQty.toLocaleString("fr-FR")}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <input
                          type="number"
                          min={0}
                          step={1}
                          value={row.orderQty}
                          onChange={(event) => updateLineQty(row.productId, event.target.value)}
                          className="w-20 rounded-control border border-line-strong px-2 py-1 text-right text-sm tabular-nums"
                        />
                      </td>
                      <td className="px-4 py-2.5 text-right tabular-nums">{formatUsd(row.purchasePriceUsd)}</td>
                      <td className="px-4 py-2.5 text-right tabular-nums font-semibold text-fg-strong">
                        {formatUsd(row.lineTotalUsd)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {lines.length > 0 ? (
            <div className="border-t border-line px-5 py-3">
              <Pagination
                page={page}
                totalPages={totalPages}
                totalItems={totalItems}
                onPageChange={setPage}
                itemLabel="lignes"
              />
            </div>
          ) : null}
        </article>
      ) : null}
    </div>
  );
}