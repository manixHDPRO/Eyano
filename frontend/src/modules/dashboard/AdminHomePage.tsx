import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Alert } from "../../components/ui/Alert";
import { buttonClassName } from "../../components/ui/button-styles";
import { EmptyState } from "../../components/ui/EmptyState";
import { Metric, MetricStrip, Money } from "../../components/ui/Money";
import { formatUsdAmount } from "../../lib/money/format-amount";
import { Pagination } from "../../components/ui/Pagination";
import { Panel, panelLinkClassName } from "../../components/ui/Panel";
import { fetchAdminDashboard } from "../../lib/api/dashboard";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { hasPermission } from "../../lib/auth/permissions";
import { formatCdfPerUsd } from "../../lib/money/exchange-rate-defaults";
import { useAuth } from "../auth/AuthProvider";
import { formatUsd } from "../catalog/money";
import { transferStatusLabel } from "../transfers/transfer-status";
import {
  formatRecentSaleAmount,
  formatRecentSalePayment,
  resolveDashboardRates,
} from "./dashboard-display";
import { useClientPagination } from "../../lib/pagination/client-pagination";
import { DashboardTodayExpensesSection } from "./DashboardTodayExpensesSection";
import { useDashboardTheme } from "./DashboardTheme";
import { usePresentation } from "../presentation/PresentationProvider";
import type { DashboardModelId } from "../presentation/presentation";
import type { AdminDashboardPayload } from "../../lib/api/dashboard";

type Rates = ReturnType<typeof resolveDashboardRates>;

export function AdminHomePage() {
  const { themeId, theme } = useDashboardTheme();
  const { dashboard } = usePresentation();
  const { user } = useAuth();
  const canStock = hasPermission(user, "stock.read");
  const canTransfers =
    hasPermission(user, "transfers.create") ||
    hasPermission(user, "transfers.validate") ||
    hasPermission(user, "transfers.prepare_ship");
  const canReports = hasPermission(user, "reports.read");
  const canExpenses = hasPermission(user, "expenses.manage") || hasPermission(user, "reports.read");
  const canManageExpenses = hasPermission(user, "expenses.manage");
  const canPos = hasPermission(user, "sales.create") || hasPermission(user, "cash.session");

  const dashboardQuery = useQuery({
    queryKey: ["admin-dashboard"],
    queryFn: fetchAdminDashboard,
  });

  if (dashboardQuery.isLoading) {
    return (
      <DashboardFrame themeId={themeId} styleId={dashboard}>
        <DashboardSkeleton />
      </DashboardFrame>
    );
  }

  if (dashboardQuery.isError || !dashboardQuery.data) {
    return (
      <DashboardFrame themeId={themeId} styleId={dashboard}>
        <Alert tone="error">
          {formatApiErrorMessage(dashboardQuery.error, "Impossible de charger les données du tableau de bord.")}
        </Alert>
      </DashboardFrame>
    );
  }

  const data = dashboardQuery.data;
  const rates = resolveDashboardRates(data);
  const showWarehouse = data.kpis.warehouseValueUsd !== null;

  return (
    <DashboardFrame themeId={themeId} styleId={dashboard}>
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="font-wide text-[1.75rem] leading-tight font-[650] tracking-[-0.01em] text-fg-strong sm:text-[2rem]">
            Tableau de bord
          </h1>
          <p className="mt-1.5 max-w-3xl text-[0.9375rem] leading-relaxed text-fg-muted">
            {data.kpis.activeStoresCount} boutique{data.kpis.activeStoresCount > 1 ? "s" : ""}
            {showWarehouse ? " et l’entrepôt central" : ""}. Taux du jour : 1 USD ={" "}
            <span className="font-semibold text-fg-strong tabular-nums">{formatCdfPerUsd(rates.encaissementRate)} CDF</span>{" "}
            à l’encaissement,{" "}
            <span className="font-semibold text-fg-strong tabular-nums">{formatCdfPerUsd(rates.decaissementRate)} CDF</span>{" "}
            au décaissement.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {canTransfers ? (
            <Link to="/admin/transfers" className={buttonClassName({ variant: "secondary" })}>
              Nouveau transfert
            </Link>
          ) : null}
          {canPos ? (
            <Link to="/pos" className={buttonClassName({ variant: "signal" })}>
              Ouvrir la caisse POS
            </Link>
          ) : null}
        </div>
      </header>

      <DashboardModel
        model={dashboard}
        data={data}
        rates={rates}
        theme={theme}
        canStock={canStock}
        canTransfers={canTransfers}
        canReports={canReports}
        canExpenses={canExpenses}
        canManageExpenses={canManageExpenses}
      />
    </DashboardFrame>
  );
}

function DashboardModel({
  model,
  data,
  rates,
  theme,
  canStock,
  canTransfers,
  canReports,
  canExpenses,
  canManageExpenses,
}: {
  model: DashboardModelId;
  data: AdminDashboardPayload;
  rates: Rates;
  theme: ReturnType<typeof useDashboardTheme>["theme"];
  canStock: boolean;
  canTransfers: boolean;
  canReports: boolean;
  canExpenses: boolean;
  canManageExpenses: boolean;
}) {
  const { kpis, salesByStore, lowStockAlerts, recentSales, recentTransfers } = data;
  const showWarehouse = kpis.warehouseValueUsd !== null;

  const stockMetric = (
    <Metric
      label={showWarehouse ? "Valorisation entrepôt" : "Stock réseau"}
      value={
        showWarehouse ? (
          <>
            {formatUsdAmount(kpis.warehouseValueUsd ?? 0)} <Unit>USD</Unit>
          </>
        ) : (
          <>
            {formatUnits(networkStockUnits(kpis, salesByStore))} <Unit>u.</Unit>
          </>
        )
      }
      hint={
        showWarehouse
          ? `${formatUnits(kpis.totalWarehouseUnits ?? 0)} unités en stock central`
          : "Unités en boutiques de votre périmètre"
      }
    />
  );
  const storesMetric = (
    <Metric
      label="Boutiques actives"
      value={formatUnits(kpis.activeStoresCount)}
      hint="Établissements de votre périmètre"
    />
  );
  const alertsMetric = (
    <Metric
      label="Alertes de stock"
      value={formatUnits(kpis.lowStockCount)}
      tone={kpis.lowStockCount > 0 ? "warn" : "default"}
      hint={
        kpis.stockoutCount > 0 ? (
          <span className="font-semibold text-danger">Dont {kpis.stockoutCount} en rupture totale</span>
        ) : (
          "Aucune rupture totale"
        )
      }
    />
  );
  const sessionsMetric = (
    <Metric
      label="Sessions de caisse ouvertes"
      value={formatUnits(kpis.openCashSessions)}
      hint="Encore ouvertes dans le périmètre"
    />
  );

  switch (model) {
    case "pilotage":
    case "glace":
      return (
        <>
          <RevenueHero data={data} rates={rates} />
          <MetricStrip label="Indicateurs du réseau">
            {stockMetric}
            {storesMetric}
            {alertsMetric}
            {sessionsMetric}
          </MetricStrip>
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <div className="min-w-0 xl:col-span-7">
              <StorePerformancePanel data={salesByStore} theme={theme} canReports={canReports} />
            </div>
            <div className="min-w-0 xl:col-span-5">
              <AlertsPanel alerts={lowStockAlerts} canStock={canStock} />
            </div>
          </div>
          {canExpenses ? (
            <DashboardTodayExpensesSection todayExpenses={data.todayExpenses} canManage={canManageExpenses} />
          ) : null}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <SalesPanel sales={recentSales} />
            <TransfersPanel transfers={recentTransfers} canTransfers={canTransfers} />
          </div>
        </>
      );
    case "jour":
      return (
        <>
          <RevenueHero data={data} rates={rates} />
          <MetricStrip label="Indicateurs de la journée">
            {sessionsMetric}
            <Metric
              label="Dépenses du jour"
              value={
                <>
                  {formatUsdAmount(data.todayExpenses.summary.amountUsd)} <Unit>USD</Unit>
                </>
              }
              hint={`${data.todayExpenses.summary.count} dépense(s) enregistrée(s) aujourd’hui`}
            />
            <Metric
              label="Ventes"
              value={formatUnits(kpis.salesCount)}
              hint={`Remises accordées : ${formatUsd(kpis.totalDiscountsUsd)}`}
            />
            <Metric
              label="Dépenses cumulées"
              value={
                <>
                  {formatUsdAmount(kpis.totalExpensesUsd)} <Unit>USD</Unit>
                </>
              }
              hint="Total des charges du périmètre"
            />
          </MetricStrip>
          <SalesPanel sales={recentSales} />
          {canExpenses ? (
            <DashboardTodayExpensesSection todayExpenses={data.todayExpenses} canManage={canManageExpenses} />
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Link to="/admin/cash-sessions" className={buttonClassName({ variant: "secondary" })}>
              Sessions de caisse
            </Link>
            <Link to="/admin/payments" className={buttonClassName({ variant: "secondary" })}>
              Encaissements
            </Link>
          </div>
        </>
      );
    case "stock":
      return (
        <>
          <MetricStrip label="Indicateurs de stock">
            <Metric
              label="Ruptures"
              value={formatUnits(kpis.stockoutCount)}
              tone={kpis.stockoutCount > 0 ? "danger" : "default"}
              hint="Produits à stock nul"
            />
            <Metric
              label="Sous le seuil"
              value={formatUnits(kpis.lowStockCount)}
              tone={kpis.lowStockCount > 0 ? "warn" : "default"}
              hint="Alertes de réapprovisionnement"
            />
            <Metric
              label="Transferts en cours"
              value={formatUnits(kpis.pendingTransfersCount)}
              hint="De l’entrepôt vers les boutiques"
            />
            <Metric
              label={showWarehouse ? "Unités en entrepôt" : "Unités en réseau"}
              value={formatUnits(showWarehouse ? (kpis.totalWarehouseUnits ?? 0) : networkStockUnits(kpis, salesByStore))}
              hint={showWarehouse ? "Stock central" : "Unités des boutiques du périmètre"}
            />
          </MetricStrip>
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <AlertsPanel alerts={lowStockAlerts} canStock={canStock} />
            <TransfersPanel transfers={recentTransfers} canTransfers={canTransfers} />
          </div>
          <StorePerformancePanel data={salesByStore} theme={theme} canReports={canReports} />
        </>
      );
    case "atelier":
      return (
        <>
          <RevenueHero data={data} rates={rates} />
          <MetricStrip label="Indicateurs du réseau">
            {storesMetric}
            {alertsMetric}
            {sessionsMetric}
            {stockMetric}
          </MetricStrip>
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <div className="min-w-0 xl:col-span-8">
              <StorePerformancePanel data={salesByStore} theme={theme} canReports={canReports} />
            </div>
            <div className="min-w-0 xl:col-span-4">
              <AlertsPanel alerts={lowStockAlerts} canStock={canStock} />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <SalesPanel sales={recentSales} />
            <TransfersPanel transfers={recentTransfers} canTransfers={canTransfers} />
          </div>
        </>
      );
    default: {
      const unknown: never = model;
      return unknown;
    }
  }
}

function Unit({ children }: { children: ReactNode }) {
  return <span className="font-sans text-sm font-semibold text-fg-muted [font-stretch:100%]">{children}</span>;
}

/**
 * Le chiffre d'affaires en grand, avec son équivalent CDF,
 * et la contribution de chaque boutique.
 */
function RevenueHero({ data, rates }: { data: AdminDashboardPayload; rates: Rates }) {
  const { kpis, salesByStore } = data;
  const ranked = [...salesByStore].sort((a, b) => b.revenueUsd - a.revenueUsd).slice(0, 5);
  const maxRevenue = Math.max(1, ...ranked.map((row) => row.revenueUsd));

  return (
    <section className="ey-panel grid overflow-hidden rounded-panel border border-line bg-surface lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <div className="flex flex-col justify-center gap-1 px-6 py-6 sm:px-8 sm:py-7">
        <h2 className="text-[0.9375rem] font-semibold text-fg-muted">Chiffre d’affaires encaissé</h2>
        <Money
          usd={kpis.totalSalesUsd}
          cdfRate={rates.encaissementRate}
          cdfSuffix="au taux d’encaissement"
          size="hero"
          className="mt-2"
        />
        <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fg-muted">
          <span className="rounded-control bg-sunken px-2 py-0.5 font-semibold text-fg-strong tabular-nums">
            {formatUnits(kpis.salesCount)} vente{kpis.salesCount > 1 ? "s" : ""}
          </span>
          <span className="tabular-nums">Remises accordées : {formatUsd(kpis.totalDiscountsUsd)}</span>
        </p>
      </div>
      <div className="border-t border-line px-6 py-6 sm:px-8 lg:border-t-0 lg:border-l">
        <h3 className="text-[0.8125rem] font-semibold text-fg-muted">Contribution par boutique</h3>
        {ranked.length === 0 ? (
          <p className="mt-6 text-sm text-fg-muted">Aucune boutique active dans votre périmètre.</p>
        ) : (
          <ul className="mt-4 flex flex-col gap-3.5">
            {ranked.map((store, index) => {
              const share = kpis.totalSalesUsd > 0 ? (store.revenueUsd / kpis.totalSalesUsd) * 100 : 0;
              return (
                <li key={store.storeId}>
                  <div className="flex items-baseline justify-between gap-3 text-[0.8125rem]">
                    <span className="truncate font-semibold text-fg-strong">{store.name}</span>
                    <span className="shrink-0 text-fg-muted tabular-nums">
                      <span className="font-semibold text-fg-strong">{formatUsdAmount(store.revenueUsd)}</span> USD
                      <span className="ml-2 inline-block w-10 text-right">{Math.round(share)} %</span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-sunken" aria-hidden>
                    <div
                      className={`h-full rounded-full ${index === 0 ? "bg-signal" : "bg-ink/80"}`}
                      style={{ width: `${Math.max(2, (store.revenueUsd / maxRevenue) * 100)}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

function StorePerformancePanel({
  data,
  theme,
  canReports,
}: {
  data: AdminDashboardPayload["salesByStore"];
  theme: ReturnType<typeof useDashboardTheme>["theme"];
  canReports: boolean;
}) {
  const totals = data.reduce(
    (acc, row) => ({
      sales: acc.sales + row.salesCount,
      revenue: acc.revenue + row.revenueUsd,
      stock: acc.stock + row.stockUnits,
    }),
    { sales: 0, revenue: 0, stock: 0 },
  );

  return (
    <Panel
      title="Performance par boutique"
      description="Ventes encaissées et unités disponibles par établissement"
      padding="flush"
      className="ey-panel"
      actions={
        canReports ? (
          <Link to="/admin/sales" className={panelLinkClassName}>
            Historique des ventes
          </Link>
        ) : null
      }
    >
      {data.length === 0 ? (
        <EmptyState title="Aucune boutique active dans votre périmètre." compact />
      ) : (
        <>
          <div className="h-60 w-full px-3 pt-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 12, left: 0, bottom: 0 }} barGap={4}>
                <CartesianGrid stroke={theme.grid} vertical={false} />
                <XAxis dataKey="code" tick={{ fontSize: 12, fill: theme.tick }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: theme.tick }} axisLine={false} tickLine={false} width={48} />
                <Tooltip
                  cursor={{ fill: theme.grid, opacity: 0.4 }}
                  contentStyle={{
                    borderRadius: "10px",
                    border: `1px solid ${theme.tooltipBorder}`,
                    background: theme.tooltipBg,
                    color: theme.tooltipText,
                    fontSize: "13px",
                    boxShadow: "0 12px 32px rgb(11 27 77 / 0.16)",
                  }}
                />
                <Bar dataKey="revenueUsd" name="Ventes (USD)" fill={theme.chartRevenue} radius={[4, 4, 0, 0]} maxBarSize={36} />
                <Bar dataKey="stockUnits" name="Unités en stock" fill={theme.chartStock} radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap gap-4 px-5 pb-3 text-xs text-fg-muted">
            <LegendDot color={theme.chartRevenue} label="Ventes (USD)" />
            <LegendDot color={theme.chartStock} label="Unités en stock" />
          </div>
          <div className="overflow-x-auto border-t border-line">
            <table className="ey-table min-w-[520px]">
              <thead>
                <tr>
                  <th scope="col">Boutique</th>
                  <th scope="col" className="is-num">
                    Ventes
                  </th>
                  <th scope="col" className="is-num">
                    Encaissé (USD)
                  </th>
                  <th scope="col" className="is-num">
                    Stock disponible
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.map((store) => (
                  <tr key={store.storeId}>
                    <th scope="row" className="font-normal">
                      <span className="block font-semibold text-fg-strong">{store.name}</span>
                      <span className="block font-mono text-[0.6875rem] text-fg-muted">{store.code}</span>
                    </th>
                    <td className="is-num">{formatUnits(store.salesCount)}</td>
                    <td className="is-num font-semibold text-fg-strong">{formatUsdAmount(store.revenueUsd)}</td>
                    <td className="is-num">{formatUnits(store.stockUnits)} u.</td>
                  </tr>
                ))}
              </tbody>
              {data.length > 1 ? (
                <tfoot>
                  <tr>
                    <th scope="row">Total</th>
                    <td className="is-num">{formatUnits(totals.sales)}</td>
                    <td className="is-num">{formatUsdAmount(totals.revenue)}</td>
                    <td className="is-num">{formatUnits(totals.stock)} u.</td>
                  </tr>
                </tfoot>
              ) : null}
            </table>
          </div>
        </>
      )}
    </Panel>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="size-2.5 rounded-sm" style={{ background: color }} aria-hidden />
      {label}
    </span>
  );
}

function AlertsPanel({
  alerts,
  canStock,
}: {
  alerts: AdminDashboardPayload["lowStockAlerts"];
  canStock: boolean;
}) {
  return (
    <Panel
      title="Alertes de réapprovisionnement"
      description="Produits sous le seuil configuré"
      padding="flush"
      className="ey-panel h-full"
      actions={
        canStock ? (
          <Link to="/admin/central-warehouse" className={panelLinkClassName}>
            Entrepôt
          </Link>
        ) : null
      }
    >
      <DashboardLowStockAlertsTable alerts={alerts} canStock={canStock} />
    </Panel>
  );
}

function SalesPanel({ sales }: { sales: AdminDashboardPayload["recentSales"] }) {
  return (
    <Panel title="Dernières ventes" padding="flush" className="ey-panel">
      {sales.length === 0 ? (
        <EmptyState
          title="Aucune vente enregistrée pour le moment."
          description="Ouvrez une session dans la caisse POS pour encaisser."
          compact
        />
      ) : (
        <DashboardRecentSalesTable sales={sales} />
      )}
    </Panel>
  );
}

function TransfersPanel({
  transfers,
  canTransfers,
}: {
  transfers: AdminDashboardPayload["recentTransfers"];
  canTransfers: boolean;
}) {
  return (
    <Panel
      title="Transferts récents"
      padding="flush"
      className="ey-panel"
      actions={
        canTransfers ? (
          <Link to="/admin/transfers" className={panelLinkClassName}>
            Gérer les transferts
          </Link>
        ) : null
      }
    >
      {transfers.length === 0 ? (
        <EmptyState title="Aucun transfert de l’entrepôt vers une boutique." compact />
      ) : (
        <DashboardRecentTransfersTable transfers={transfers} />
      )}
    </Panel>
  );
}

function DashboardFrame({
  themeId,
  styleId,
  children,
}: {
  themeId: ReturnType<typeof useDashboardTheme>["themeId"];
  styleId: DashboardModelId;
  children: ReactNode;
}) {
  return (
    <div
      className="dash -mx-4 -my-6 min-h-[calc(100dvh-3.75rem)] px-4 py-6 sm:-mx-6 sm:px-6 lg:-mx-8 lg:-my-8 lg:px-8 lg:py-8"
      data-theme={themeId}
      data-style={styleId}
    >
      <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6">{children}</div>
    </div>
  );
}

type LowStockAlert = AdminDashboardPayload["lowStockAlerts"][number];
type RecentSale = AdminDashboardPayload["recentSales"][number];
type RecentTransfer = AdminDashboardPayload["recentTransfers"][number];

function PanelPagination(props: { page: number; totalPages: number; totalItems: number; onPageChange: (page: number) => void; itemLabel: string }) {
  return (
    <div className="border-t border-line px-5 py-3">
      <Pagination {...props} />
    </div>
  );
}

function DashboardLowStockAlertsTable({ alerts, canStock }: { alerts: LowStockAlert[]; canStock: boolean }) {
  const { page, setPage, slice, totalPages, totalItems } = useClientPagination(alerts, 10);

  if (alerts.length === 0) {
    return <EmptyState title="Aucune alerte de stock faible actuellement." compact />;
  }

  return (
    <>
      <div className="overflow-x-auto">
        <table className="ey-table">
          <thead>
            <tr>
              <th scope="col">Produit</th>
              <th scope="col" className="hidden sm:table-cell">
                Site
              </th>
              <th scope="col" className="is-num">
                Stock
              </th>
            </tr>
          </thead>
          <tbody>
            {slice.map((alert) => (
              <tr key={`${alert.productId}-${alert.locationName}`}>
                <td>
                  <div className="max-w-[14rem] truncate font-semibold text-fg-strong" title={alert.name}>
                    {alert.name}
                  </div>
                  <div className="font-mono text-[0.6875rem] text-fg-muted">{alert.reference}</div>
                  <div className="text-xs text-fg-muted sm:hidden">{alert.locationName}</div>
                </td>
                <td className="hidden max-w-[9rem] truncate text-fg-muted sm:table-cell" title={alert.locationName}>
                  {alert.locationName}
                </td>
                <td className="is-num whitespace-nowrap">
                  <div className={`font-semibold ${alert.quantity <= 0 ? "text-danger" : "text-warn"}`}>
                    {alert.quantity} u.
                  </div>
                  <div className="text-[0.6875rem] text-fg-muted">
                    {alert.quantity <= 0 ? "Rupture" : `Seuil ${alert.threshold}`}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PanelPagination page={page} totalPages={totalPages} totalItems={totalItems} onPageChange={setPage} itemLabel="alertes" />
      {canStock ? (
        <div className="border-t border-line px-5 py-3">
          <Link to="/admin/stock?alertStatus=LOW" className={panelLinkClassName}>
            Voir toutes les alertes dans Soldes et mouvements
          </Link>
        </div>
      ) : null}
    </>
  );
}

function DashboardRecentSalesTable({ sales }: { sales: RecentSale[] }) {
  const { page, setPage, slice, totalPages, totalItems } = useClientPagination(sales, 10);

  return (
    <>
      <div className="overflow-x-auto">
        <table className="ey-table">
          <thead>
            <tr>
              <th scope="col">N° de vente</th>
              <th scope="col">Paiement</th>
              <th scope="col" className="is-num">
                Montant
              </th>
            </tr>
          </thead>
          <tbody>
            {slice.map((sale) => (
              <tr key={sale.id}>
                <td>
                  <Link to={`/admin/sales/${sale.id}`} className="font-mono font-medium text-fg-strong hover:underline">
                    {sale.saleNumber}
                  </Link>
                </td>
                <td className="text-fg-muted">{formatRecentSalePayment(sale.paymentMethod, sale.currency)}</td>
                <td className="is-num font-semibold text-fg-strong">{formatRecentSaleAmount(sale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PanelPagination page={page} totalPages={totalPages} totalItems={totalItems} onPageChange={setPage} itemLabel="ventes" />
    </>
  );
}

function DashboardRecentTransfersTable({ transfers }: { transfers: RecentTransfer[] }) {
  const { page, setPage, slice, totalPages, totalItems } = useClientPagination(transfers, 10);

  return (
    <>
      <div className="overflow-x-auto">
        <table className="ey-table">
          <thead>
            <tr>
              <th scope="col">N° de transfert</th>
              <th scope="col">Statut</th>
              <th scope="col" className="is-num">
                Date
              </th>
            </tr>
          </thead>
          <tbody>
            {slice.map((transfer) => (
              <tr key={transfer.id}>
                <td>
                  <Link to={`/admin/transfers/${transfer.id}`} className="font-mono font-medium text-fg-strong hover:underline">
                    {transfer.transferNumber}
                  </Link>
                </td>
                <td className="text-fg-muted">{transferStatusLabel(transfer.status)}</td>
                <td className="is-num text-fg-muted">{new Date(transfer.createdAt).toLocaleDateString("fr-FR")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PanelPagination page={page} totalPages={totalPages} totalItems={totalItems} onPageChange={setPage} itemLabel="transferts" />
    </>
  );
}

function formatUnits(value: number): string {
  return value.toLocaleString("fr-FR");
}

function networkStockUnits(
  kpis: { totalWarehouseUnits: number | null },
  salesByStore: { stockUnits: number }[],
): number {
  if (kpis.totalWarehouseUnits !== null) {
    return kpis.totalWarehouseUnits;
  }
  return salesByStore.reduce((acc, row) => acc + row.stockUnits, 0);
}

function DashboardSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Chargement du tableau de bord">
      <div className="ey-skeleton h-16 w-2/3 max-w-xl" />
      <div className="grid gap-px overflow-hidden rounded-panel border border-line bg-line lg:grid-cols-2">
        <div className="flex flex-col gap-3 bg-surface p-8">
          <div className="ey-skeleton h-4 w-40" />
          <div className="ey-skeleton h-14 w-72" />
          <div className="ey-skeleton h-4 w-56" />
        </div>
        <div className="flex flex-col gap-4 bg-surface p-8">
          {[1, 2, 3, 4].map((key) => (
            <div key={key} className="ey-skeleton h-5" />
          ))}
        </div>
      </div>
      <div className="ey-skeleton h-28 rounded-panel" />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="ey-skeleton h-80 rounded-panel xl:col-span-7" />
        <div className="ey-skeleton h-80 rounded-panel xl:col-span-5" />
      </div>
    </div>
  );
}
