import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Metric, MetricStrip } from "../../components/ui/Money";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { StatusBadge } from "../../components/StatusBadge";
import { Button, ghostLinkClassName } from "../../components/ui/Button";
import { Menu } from "../../components/ui/Menu";
import { useTheme } from "../theme/ThemeProvider";
import { Alert } from "../../components/ui/Alert";
import { fieldClassName, filterInputClassName, filterLabelClassName } from "../../components/ui/form-styles";
import { PrintBrandMark } from "../../components/PrintBrandMark";
import { PrintWatermark } from "../../components/PrintWatermark";
import { PageHeader } from "../../components/ui/PageHeader";
import { formatApiErrorMessage } from "../../lib/api/errors";
import {
  downloadReportsOverviewPdf,
  downloadReportsSalesExcel,
  downloadReportsStocksExcel,
  fetchReportsOverview,
  type ReportsOverview,
  type ReportsOverviewParams,
} from "../../lib/api/reports";
import { fetchStores } from "../../lib/api/stores";
import type { PaymentMethod } from "../../lib/api/types";
import { hasPermission } from "../../lib/auth/permissions";
import { LIVE_SYNC_STALE_TIME_MS } from "../../lib/query/live-sync";
import { formatCdfPerUsd } from "../../lib/money/exchange-rate-defaults";
import { downloadCsv } from "../../lib/export/download-csv";
import { useToast } from "../../components/ui/Toast";
import { useAuth } from "../auth/AuthProvider";
import { transferStatusLabel } from "../transfers/transfer-status";
import type { TransferStatus } from "../../lib/api/types";
import { formatCdf, formatUsd } from "../catalog/money";
import { PAYMENT_METHOD_LABELS } from "../pos/pos-payments";
import { Pagination } from "../../components/ui/Pagination";
import { useClientPagination } from "../../lib/pagination/client-pagination";
import { ReportsCatalogSection } from "./ReportsCatalogSection";
import {
  REPORTS_PERIOD_OPTIONS,
  computeReportsRange,
  formatReportGeneratedAt,
  formatReportsPeriodLabel,
  type ReportsPeriodPreset,
} from "./reports-display";

export function ReportsPage() {
  const { theme: chartTheme } = useTheme();
  const { user } = useAuth();
  const { pushToast } = useToast();
  const [period, setPeriod] = useState<ReportsPeriodPreset>("30d");
  const [storeId, setStoreId] = useState("");
  const [stockSearch, setStockSearch] = useState("");
  const [exportPending, setExportPending] = useState<"sales" | "stocks" | "pdf" | null>(null);

  const canStores = hasPermission(user, "stores.manage");
  const range = useMemo(() => computeReportsRange(period), [period]);

  const storesQuery = useQuery({
    queryKey: ["stores-reports-filter"],
    queryFn: () => fetchStores({ page: 1, pageSize: 100 }),
    enabled: canStores,
  });

  const overviewQuery = useQuery({
    queryKey: ["reports-overview", storeId, range.from, range.to],
    queryFn: () =>
      fetchReportsOverview({
        storeId: storeId || undefined,
        from: range.from,
        to: range.to,
      }),
    staleTime: LIVE_SYNC_STALE_TIME_MS,
  });

  const storeOptions = useMemo(() => {
    if (canStores) {
      return storesQuery.data?.items ?? [];
    }
    return user?.stores ?? [];
  }, [canStores, storesQuery.data?.items, user?.stores]);

  const exportParams: ReportsOverviewParams = {
    storeId: storeId || undefined,
    from: range.from,
    to: range.to,
  };

  async function runExport(kind: "sales" | "stocks" | "pdf", action: () => Promise<void>) {
    setExportPending(kind);
    try {
      await action();
    } catch (caught) {
      pushToast({
        tone: "error",
        message: formatApiErrorMessage(caught, "Export impossible."),
      });
    } finally {
      setExportPending(null);
    }
  }

  const data = overviewQuery.data;
  const errorMessage = overviewQuery.isError
    ? formatApiErrorMessage(overviewQuery.error, "Impossible de charger les rapports.")
    : null;

  const filteredStock = useMemo(() => {
    if (!data?.stock) {
      return [];
    }
    const q = stockSearch.trim().toLowerCase();
    if (!q) {
      return data.stock.rows;
    }
    return data.stock.rows.filter(
      (row) => row.reference.toLowerCase().includes(q) || row.name.toLowerCase().includes(q),
    );
  }, [data?.stock, stockSearch]);

  const {
    page: stockPage,
    setPage: setStockPage,
    slice: pagedStockRows,
    totalPages: stockTotalPages,
    totalItems: stockTotalItems,
  } = useClientPagination(filteredStock, 20);

  useEffect(() => {
    setStockPage(1);
  }, [stockSearch, setStockPage]);

  const topProducts = data?.topProducts ?? [];
  const {
    page: topProductsPage,
    setPage: setTopProductsPage,
    slice: pagedTopProducts,
    totalPages: topProductsTotalPages,
    totalItems: topProductsTotalItems,
  } = useClientPagination(topProducts, 15);

  const cashVariances = data?.cashVariances ?? [];
  const {
    page: cashVariancePage,
    setPage: setCashVariancePage,
    slice: pagedCashVariances,
    totalPages: cashVarianceTotalPages,
    totalItems: cashVarianceTotalItems,
  } = useClientPagination(cashVariances, 15);

  return (
    <div className="reports-print-root mx-auto w-full max-w-[1440px] space-y-8">
      <div className="print:hidden">
        <PageHeader
          title="Rapport & Exports"
          description="Synthèses commerciales, valorisation des stocks et écarts de caisse. Les chiffres respectent votre périmètre boutique et la période sélectionnée."
          actions={
            <div className="flex flex-wrap gap-2">
              <Button variant="quiet" onClick={() => void overviewQuery.refetch()} loading={overviewQuery.isFetching}>
                {overviewQuery.isFetching ? "Actualisation…" : "Actualiser"}
              </Button>
              <Menu
                label="Exporter"
                sections={[
                  {
                    title: "Ventes",
                    items: [
                      {
                        label: "Excel des ventes",
                        hint: ".xlsx",
                        disabled: !data || exportPending !== null,
                        busy: exportPending === "sales",
                        onSelect: () => void runExport("sales", () => downloadReportsSalesExcel(exportParams)),
                      },
                      { label: "CSV des ventes", hint: ".csv", disabled: !data, onSelect: () => data && exportSalesCsv(data) },
                    ],
                  },
                  {
                    title: "Stocks",
                    items: [
                      {
                        label: "Excel des stocks",
                        hint: ".xlsx",
                        disabled: !data?.stock || exportPending !== null,
                        busy: exportPending === "stocks",
                        onSelect: () => void runExport("stocks", () => downloadReportsStocksExcel(exportParams)),
                      },
                      {
                        label: "CSV des stocks",
                        hint: ".csv",
                        disabled: !data?.stock,
                        onSelect: () => data?.stock && exportStockCsv(data),
                      },
                    ],
                  },
                  {
                    title: "Synthèse",
                    items: [
                      {
                        label: "PDF de synthèse",
                        hint: ".pdf",
                        disabled: !data || exportPending !== null,
                        busy: exportPending === "pdf",
                        onSelect: () => void runExport("pdf", () => downloadReportsOverviewPdf(exportParams)),
                      },
                    ],
                  },
                ]}
              />
              <Button disabled={!data} onClick={() => window.print()}>
                Imprimer
              </Button>
            </div>
          }
        />

        <div className="mt-6 flex flex-wrap items-end gap-4 rounded-panel border border-line bg-surface px-5 py-4">
          <div>
            <label className={`${filterLabelClassName} block`} htmlFor="reports-period">
              Période
            </label>
            <select
              id="reports-period"
              className={`${fieldClassName} mt-1.5 min-w-48`}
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
          {storeOptions.length > 0 ? (
            <div>
              <label className={`${filterLabelClassName} block`} htmlFor="reports-store">
                Boutique
              </label>
              <select
                id="reports-store"
                className={`${fieldClassName} mt-1.5 min-w-56`}
                value={storeId}
                onChange={(event) => setStoreId(event.target.value)}
              >
                <option value="">{canStores ? "Toutes les boutiques" : "Ma boutique"}</option>
                {storeOptions.map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.code} — {store.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          {data ? (
            <div className="ml-auto text-right text-[0.8125rem] text-fg-muted">
              <p>
                Période : <span className="font-medium text-fg">{formatReportsPeriodLabel(period)}</span>
              </p>
              <p className="mt-0.5">Généré le {formatReportGeneratedAt(data.generatedAt)}</p>
            </div>
          ) : null}
        </div>
      </div>

      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

      {overviewQuery.isLoading ? <ReportsSkeleton /> : null}

      {data ? (
        <>
          {/* Impression : en-tête avec logo et filigrane, comme les autres documents imprimés. */}
          <PrintWatermark className="hidden print:flex" />
          {/* div et non header : l'impression masque les <header> de l'interface d'administration. */}
          <div className="hidden items-end justify-between gap-6 border-b border-line pb-3 print:flex">
            <PrintBrandMark className="h-12 w-auto max-w-[45mm] object-contain object-left-bottom" />
            <div className="text-right">
              <p className="font-wide text-lg font-[750] text-fg-strong">Rapport &amp; Exports</p>
              <p className="text-sm text-fg">{formatReportsPeriodLabel(period)}</p>
              <p className="text-xs text-fg-muted">{formatReportGeneratedAt(data.generatedAt)}</p>
            </div>
          </div>

          <MetricStrip>
            <KpiCard
              label="Chiffre d’affaires net"
              value={formatUsd(data.financialSummary.revenueUsd)}
              hint={`${data.financialSummary.salesCount} vente(s) · Remises ${formatUsd(data.financialSummary.discountsUsd)}`}
            />
            <KpiCard
              label="Marge brute"
              value={formatUsd(data.financialSummary.grossMarginUsd)}
              hint={`Coût d’achat vendu ${formatUsd(data.financialSummary.costUsd)}`}
              emphasize
            />
            <KpiCard
              label="Résultat net"
              value={formatUsd(data.financialSummary.netResultUsd)}
              hint={`Dépenses ${formatUsd(data.financialSummary.expensesUsd)}`}
            />
            <KpiCard
              label="Encaissements"
              value={formatUsd(data.financialSummary.collectionsByCurrency.usd)}
              hint={`CDF collectés ${formatCdf(data.financialSummary.collectionsByCurrency.cdf)}`}
            />
          </MetricStrip>

          {data.exchangeRates.encaissementRate || data.exchangeRates.decaissementRate ? (
            <p className="text-xs text-fg-muted">
              Taux actifs — encaissement{" "}
              <span className="font-mono font-medium text-fg">
                {data.exchangeRates.encaissementRate ? `${formatCdfPerUsd(data.exchangeRates.encaissementRate)} CDF` : "—"}
              </span>
              {" · "}
              décaissement{" "}
              <span className="font-mono font-medium text-fg">
                {data.exchangeRates.decaissementRate ? `${formatCdfPerUsd(data.exchangeRates.decaissementRate)} CDF` : "—"}
              </span>
              . Les dépenses CDF sont converties au taux décaissement.
            </p>
          ) : null}

          {data.activeTransfers ? (
            <article className="rounded-panel border border-line bg-surface p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-fg-strong">Transferts en cours</h2>
                <Link to="/admin/transfers" className={ghostLinkClassName}>
                  Voir tous les transferts
                </Link>
              </div>
              <p className="mt-1 text-xs text-fg-muted">
                {data.activeTransfers.activeCount} dossier(s) hors états reçus ou annulés.
              </p>
              {data.activeTransfers.recent.length === 0 ? (
                <p className="mt-4 text-sm text-fg-muted">Aucun transfert actif sur votre périmètre.</p>
              ) : (
                <div className="mt-4 overflow-x-auto">
                  <table className="ey-table min-w-[480px]">
                    <thead>
                      <tr className="border-b border-line text-fg-muted">
                        <th className="py-2 pr-3 font-medium">Référence</th>
                        <th className="py-2 pr-3 font-medium">Boutique</th>
                        <th className="py-2 pr-3 font-medium">Statut</th>
                        <th className="py-2 font-medium">Créé le</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.activeTransfers.recent.map((transfer) => (
                        <tr key={transfer.id} className="border-b border-line text-fg">
                          <td className="py-2.5 pr-3 font-mono font-medium text-fg-strong">
                            <Link to={`/admin/transfers/${transfer.id}`} className="hover:underline">
                              {transfer.reference}
                            </Link>
                          </td>
                          <td className="py-2.5 pr-3">{transfer.storeName}</td>
                          <td className="py-2.5 pr-3">
                            <StatusBadge
                              label={transferStatusLabel(transfer.status as TransferStatus)}
                              tone="neutral"
                            />
                          </td>
                          <td className="py-2.5 tabular-nums text-fg-muted">
                            {formatReportGeneratedAt(transfer.createdAt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-12">
            <article className="lg:col-span-7 rounded-panel border border-line bg-surface p-5">
              <h2 className="text-base font-semibold text-fg-strong">Ventes et dépenses par boutique (USD)</h2>
              <div className="mt-4 h-72">
                {data.byStore.length === 0 ? (
                  <EmptyChart message="Aucune donnée sur la période." />
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.byStore} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid stroke={chartTheme.grid} vertical={false} />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} width={48} />
                      <Tooltip
                        formatter={(value) => formatUsd(Number(value ?? 0))}
                        contentStyle={{ borderRadius: 10, border: `1px solid ${chartTheme.tooltipBorder}`, background: chartTheme.tooltipBg, color: chartTheme.tooltipText, fontSize: 13 }}
                      />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="revenueUsd" name="CA USD" fill={chartTheme.chartRevenue} radius={[4, 4, 0, 0]} maxBarSize={40} />
                      <Bar dataKey="expensesUsd" name="Dépenses USD" fill={chartTheme.chartStock} radius={[4, 4, 0, 0]} maxBarSize={40} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </div>
            </article>

            <article className="lg:col-span-5 rounded-panel border border-line bg-surface p-5">
              <h2 className="text-base font-semibold text-fg-strong">Encaissements par moyen</h2>
              <ul className="mt-4 divide-y divide-line">
                {paymentMethodRows(data).length === 0 ? (
                  <li className="py-8 text-center text-sm text-fg-muted">Aucun paiement sur la période.</li>
                ) : (
                  paymentMethodRows(data).map((row) => (
                    <li key={row.method} className="flex items-center justify-between gap-3 py-3 text-sm">
                      <div>
                        <p className="font-semibold text-fg-strong">{row.label}</p>
                        <p className="text-xs text-fg-muted">{row.count} ligne(s)</p>
                      </div>
                      <p className="font-semibold tabular-nums text-fg-strong">{formatUsd(row.totalUsd)}</p>
                    </li>
                  ))
                )}
              </ul>
            </article>
          </div>

          <article className="rounded-panel border border-line bg-surface">
            <div className="flex flex-col gap-2 border-b border-line px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-base font-semibold text-fg-strong">Top produits (CA)</h2>
              <div className="flex flex-wrap items-center gap-3 text-xs font-medium">
                <Link to="/admin/reports/top-selling" className="text-fg-muted hover:text-fg-strong">
                  Top ventes par quantité (boutique) →
                </Link>
                <Link to="/admin/reports/purchase-order" className="text-fg-muted hover:text-fg-strong">
                  Bon de commande (ventes) →
                </Link>
                <Link to="/admin/sales" className="text-fg-muted hover:text-fg-strong">
                  Voir toutes les ventes →
                </Link>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="ey-table min-w-[640px]">
                <thead>
                  <tr className="border-b border-line bg-sunken text-fg-muted">
                    <th className="px-4 py-2.5 font-medium">Référence</th>
                    <th className="px-4 py-2.5 font-medium">Produit</th>
                    <th className="px-4 py-2.5 font-medium text-right">Qté</th>
                    <th className="px-4 py-2.5 font-medium text-right">CA USD</th>
                    <th className="px-4 py-2.5 font-medium text-right">Marge USD</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {topProducts.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-fg-muted">
                        Aucune vente produit sur la période.
                      </td>
                    </tr>
                  ) : (
                    pagedTopProducts.map((row) => (
                      <tr key={row.productId}>
                        <td className="px-4 py-2.5 font-mono text-fg-muted">{row.reference}</td>
                        <td className="px-4 py-2.5 font-medium text-fg-strong">{row.name}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{row.qtySold}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums">{formatUsd(row.revenueUsd)}</td>
                        <td className="px-4 py-2.5 text-right tabular-nums text-success">
                          {formatUsd(row.marginUsd)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            {topProducts.length > 0 ? (
              <div className="border-t border-line px-5 py-3 print:hidden">
                <Pagination
                  page={topProductsPage}
                  totalPages={topProductsTotalPages}
                  totalItems={topProductsTotalItems}
                  onPageChange={setTopProductsPage}
                  itemLabel="produits"
                />
              </div>
            ) : null}
          </article>

          {data.stock ? (
            <article className="rounded-panel border border-line bg-surface">
              <div className="flex flex-col gap-3 border-b border-line px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-semibold text-fg-strong">Valorisation des stocks</h2>
                  <p className="mt-0.5 text-xs text-fg-muted">
                    {formatUsd(data.stock.totalValuationUsd)} · {data.stock.totalUnits.toLocaleString("fr-FR")} unités
                    {data.stock.truncated ? " · export limité aux 300 premiers articles" : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 print:hidden">
                  <input
                    type="search"
                    placeholder="Rechercher…"
                    value={stockSearch}
                    onChange={(event) => setStockSearch(event.target.value)}
                    className={filterInputClassName}
                  />
                  <Link to="/admin/stock" className={ghostLinkClassName}>
                    Détail stock
                  </Link>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="ey-table min-w-[720px]">
                  <thead>
                    <tr className="border-b border-line bg-sunken text-fg-muted">
                      <th className="px-4 py-2.5 font-medium">Référence</th>
                      <th className="px-4 py-2.5 font-medium">Produit</th>
                      {data.stock.showWarehouse ? (
                        <th className="px-4 py-2.5 font-medium text-right">Entrepôt</th>
                      ) : null}
                      <th className="px-4 py-2.5 font-medium text-right">Boutiques</th>
                      <th className="px-4 py-2.5 font-medium text-right">Total</th>
                      <th className="px-4 py-2.5 font-medium text-right">Valorisation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {filteredStock.length === 0 ? (
                      <tr>
                        <td colSpan={data.stock.showWarehouse ? 6 : 5} className="px-4 py-10 text-center text-fg-muted">
                          Aucun article à afficher.
                        </td>
                      </tr>
                    ) : (
                      pagedStockRows.map((row) => (
                        <tr key={row.productId}>
                          <td className="px-4 py-2.5 font-mono text-fg-muted">{row.reference}</td>
                          <td className="px-4 py-2.5 font-medium text-fg-strong">{row.name}</td>
                          {data.stock!.showWarehouse ? (
                            <td className="px-4 py-2.5 text-right tabular-nums">{row.warehouseQty}</td>
                          ) : null}
                          <td className="px-4 py-2.5 text-right tabular-nums">{row.storesQty}</td>
                          <td className="px-4 py-2.5 text-right font-semibold tabular-nums">{row.totalQty}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums">{formatUsd(row.valuationUsd)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {filteredStock.length > 0 ? (
                <div className="border-t border-line px-5 py-3 print:hidden">
                  <Pagination
                    page={stockPage}
                    totalPages={stockTotalPages}
                    totalItems={stockTotalItems}
                    onPageChange={setStockPage}
                    itemLabel="articles"
                  />
                </div>
              ) : null}
            </article>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-2">
            <article className="rounded-panel border border-line bg-surface">
              <div className="border-b border-line px-5 py-3.5">
                <h2 className="text-base font-semibold text-fg-strong">Écarts de clôture caisse</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="ey-table">
                  <thead>
                    <tr className="border-b border-line bg-sunken text-fg-muted">
                      <th className="px-4 py-2.5 font-medium">Boutique</th>
                      <th className="px-4 py-2.5 font-medium">Caisse</th>
                      <th className="px-4 py-2.5 font-medium">Clôture</th>
                      <th className="px-4 py-2.5 font-medium text-right">Écart</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {cashVariances.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-4 py-10 text-center text-fg-muted">
                          Aucune session clôturée sur la période.
                        </td>
                      </tr>
                    ) : (
                      pagedCashVariances.map((row) => (
                        <tr key={row.sessionId}>
                          <td className="px-4 py-2.5 text-fg-strong">{row.storeName}</td>
                          <td className="px-4 py-2.5 text-fg-muted">{row.registerLabel}</td>
                          <td className="px-4 py-2.5 text-fg-muted">
                            {new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" }).format(
                              new Date(row.closedAt),
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums">
                            <VarianceBadge usd={row.varianceUsd} cdf={row.varianceCdf} />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {cashVariances.length > 0 ? (
                <div className="border-t border-line px-5 py-3 print:hidden">
                  <Pagination
                    page={cashVariancePage}
                    totalPages={cashVarianceTotalPages}
                    totalItems={cashVarianceTotalItems}
                    onPageChange={setCashVariancePage}
                    itemLabel="écarts"
                  />
                </div>
              ) : null}
              <div className="border-t border-line px-5 py-2.5">
                <Link to="/admin/cash-sessions" className="text-xs font-medium text-fg-muted hover:text-fg-strong">
                  Sessions de caisse →
                </Link>
              </div>
            </article>

            <article className="rounded-panel border border-line bg-surface">
              <div className="border-b border-line px-5 py-3.5">
                <h2 className="text-base font-semibold text-fg-strong">Dernières ventes (période)</h2>
              </div>
              <ul className="divide-y divide-line">
                {data.recentSales.length === 0 ? (
                  <li className="px-5 py-10 text-center text-sm text-fg-muted">Aucune vente récente.</li>
                ) : (
                  data.recentSales.map((row) => (
                    <li key={row.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                      <div className="min-w-0">
                        <Link
                          to={`/admin/sales/${row.id}`}
                          className="font-mono font-semibold text-fg-strong hover:underline"
                        >
                          {row.saleNumber}
                        </Link>
                        <p className="truncate text-xs text-fg-muted">{row.storeName}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-semibold tabular-nums text-fg-strong">{formatUsd(row.totalUsd)}</p>
                        <p className="text-xs text-fg-muted">
                          {new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short" }).format(
                            new Date(row.completedAt),
                          )}
                        </p>
                      </div>
                    </li>
                  ))
                )}
              </ul>
            </article>
          </div>

          {user ? <ReportsCatalogSection user={user} /> : null}
        </>
      ) : null}
    </div>
  );
}

function paymentMethodRows(data: ReportsOverview) {
  const entries = Object.entries(data.financialSummary.collectionsByMethod) as Array<
    [PaymentMethod, { count: number; totalUsd: number }]
  >;
  return entries
    .map(([method, stats]) => ({
      method,
      label: PAYMENT_METHOD_LABELS[method] ?? method,
      count: stats.count,
      totalUsd: stats.totalUsd,
    }))
    .sort((a, b) => b.totalUsd - a.totalUsd);
}

function exportSalesCsv(data: ReportsOverview) {
  const date = new Date().toISOString().slice(0, 10);
  downloadCsv(
    `eyano-ventes-${date}.csv`,
    ["Code boutique", "Boutique", "Nombre ventes", "CA USD", "Dépenses USD"],
    data.byStore.map((row) => [row.code, row.name, row.salesCount, row.revenueUsd, row.expensesUsd]),
  );
}

function exportStockCsv(data: ReportsOverview) {
  if (!data.stock) {
    return;
  }
  const date = new Date().toISOString().slice(0, 10);
  const headers = data.stock.showWarehouse
    ? ["Référence", "Désignation", "Entrepôt", "Boutiques", "Total", "Valorisation USD"]
    : ["Référence", "Désignation", "Boutiques", "Total", "Valorisation USD"];
  const rows = data.stock.rows.map((row) =>
    data.stock!.showWarehouse
      ? [row.reference, row.name, row.warehouseQty, row.storesQty, row.totalQty, row.valuationUsd]
      : [row.reference, row.name, row.storesQty, row.totalQty, row.valuationUsd],
  );
  downloadCsv(`eyano-stocks-${date}.csv`, headers, rows);
}

function KpiCard({
  label,
  value,
  hint,
  emphasize = false,
  accent = false,
  tone,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  emphasize?: boolean;
  accent?: boolean;
  tone?: string;
}) {
  // Indicateur du design system : une cellule de MetricStrip.
  const metricTone =
    tone === "danger" ? "danger" : tone === "warning" || tone === "warn" ? "warn" : emphasize || accent || tone === "success" ? "success" : "default";
  return <Metric label={label} value={value ?? "—"} hint={hint} tone={metricTone} />;
}
function VarianceBadge({ usd, cdf }: { usd: number; cdf: number }) {
  const hasGap = Math.abs(usd) > 0.01 || Math.abs(cdf) > 0;
  if (!hasGap) {
    return <StatusBadge label="Conforme" tone="success" compact />;
  }
  const tone = usd < 0 || cdf < 0 ? "danger" : "warning";
  return (
    <span className="inline-flex flex-col items-end gap-0.5">
      <StatusBadge label={formatUsd(usd)} tone={tone} compact />
      <span className="text-xs font-mono text-fg-muted">{formatCdf(cdf)}</span>
    </span>
  );
}

function EmptyChart({ message }: { message: string }) {
  return (
    <div className="flex h-full items-center justify-center rounded-control border border-dashed border-line bg-sunken text-sm text-fg-muted">
      {message}
    </div>
  );
}

function ReportsSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {Array.from({ length: 4 }).map((_, index) => (
        <div key={index} className="h-28 animate-pulse rounded-panel border border-line bg-surface" />
      ))}
    </div>
  );
}