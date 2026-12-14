import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import { Link, Outlet } from "react-router-dom";
import { StatusBadge } from "../../components/StatusBadge";
import { buttonClassName } from "../../components/ui/button-styles";
import { Alert } from "../../components/ui/Alert";
import { Disclosure } from "../../components/ui/Disclosure";
import { EmptyState } from "../../components/ui/EmptyState";
import { fieldClassName, filterLabelClassName } from "../../components/ui/form-styles";
import { Metric, MetricStrip, Money } from "../../components/ui/Money";
import { TableSkeletonRows } from "../../components/ui/Table";
import { PageHeader } from "../../components/ui/PageHeader";
import { Pagination } from "../../components/ui/Pagination";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { fetchSale, fetchSales, fetchSalesSummary } from "../../lib/api/sales";
import { fetchStores } from "../../lib/api/stores";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../auth/AuthProvider";
import type { SaleListItem } from "../../lib/api/types";
import { formatUsd } from "../catalog/money";
import {
  completedAtRangeFromDateInputs,
  formatSaleDayLabel,
  formatSaleTimeLabel,
  saleLocalDayKey,
  todayDateInputValue,
} from "./sale-date-range";
import { SaleDetailSections } from "./SaleDetailSections";
import { formatSaleCollected, formatSalePaymentLabel } from "./sale-list-display";
import { saleStatusLabel, saleStatusTone } from "./sale-status";

const PAGE_SIZE = 20;

type JournalRow =
  | { kind: "day"; key: string; label: string; count: number; totalUsd: number }
  | { kind: "sale"; sale: SaleListItem };

export function SalesListPage() {
  const { user } = useAuth();
  const canVoid = hasPermission(user, "sales.void");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [storeId, setStoreId] = useState("");
  const [dateFrom, setDateFrom] = useState(todayDateInputValue);
  const [dateTo, setDateTo] = useState(todayDateInputValue);

  const completedRange = useMemo(
    () => completedAtRangeFromDateInputs(dateFrom, dateTo),
    [dateFrom, dateTo],
  );
  const dateRangeError = completedRange.error ?? null;

  const storesQuery = useQuery({
    queryKey: ["stores-sales-filter"],
    queryFn: () => fetchStores({ page: 1, pageSize: 100, status: "ACTIVE" }),
  });

  const summaryQuery = useQuery({
    queryKey: ["sales-summary"],
    queryFn: fetchSalesSummary,
  });

  const listQuery = useQuery({
    queryKey: ["sales", page, status, search, storeId, dateFrom, dateTo],
    queryFn: () =>
      fetchSales({
        page,
        pageSize: PAGE_SIZE,
        storeId: storeId || undefined,
        status: status === "COMPLETED" || status === "VOIDED" ? status : undefined,
        search: search.trim() || undefined,
        completedFrom: completedRange.completedFrom,
        completedTo: completedRange.completedTo,
      }),
    enabled: !dateRangeError,
  });

  const errorMessage = listQuery.isError ? formatApiErrorMessage(listQuery.error, "Chargement impossible.") : null;
  const items = listQuery.data?.items ?? [];
  const summary = summaryQuery.data;
  const storeOptions = storesQuery.data?.items ?? [];

  const journalRows = useMemo(() => buildJournalRows(items), [items]);

  const periodHint =
    dateFrom || dateTo
      ? `Période affichée : ${dateFrom ? formatInputDateLabel(dateFrom) : "…"} → ${dateTo ? formatInputDateLabel(dateTo) : "…"}`
      : null;

  return (
    <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6">
      <Outlet />
      <PageHeader
        title="Historique des ventes"
        description="Toutes les ventes de votre périmètre, regroupées par jour. Filtrez par période, boutique ou statut."
        actions={
          <Link to="/pos" className={buttonClassName({ variant: "signal" })}>
            Ouvrir la caisse POS
          </Link>
        }
      />

      <MetricStrip label="Ventes du jour">
        <div className="min-w-0 px-5 py-4">
          <p className="text-[0.8125rem] font-semibold text-fg-muted">Encaissé aujourd’hui</p>
          <Money usd={summary?.todayTotalUsd ?? 0} size="lg" className="mt-1.5" />
        </div>
        <Metric
          label="Ventes du jour"
          value={summary ? summary.todayCount.toLocaleString("fr-FR") : "—"}
          hint={
            summary && summary.todayCount > 0
              ? `Panier moyen ${formatUsd((summary.todayTotalUsd ?? 0) / summary.todayCount)}`
              : "Aucune vente validée aujourd’hui"
          }
        />
        <Metric
          label="Ventes annulées"
          value={summary ? String(summary.voidedCount) : "—"}
          tone={summary && summary.voidedCount > 0 ? "danger" : "default"}
          hint="Toutes périodes, hors chiffre d’affaires"
        />
      </MetricStrip>

      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}
      {dateRangeError ? <Alert tone="error">{dateRangeError}</Alert> : null}

      <section className="overflow-hidden rounded-panel border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 pt-4">
          <h2 className="text-[1.0625rem] font-[650] text-fg-strong">Journal des ventes</h2>
          {periodHint ? <p className="text-[0.8125rem] text-fg-muted tabular-nums">{periodHint}</p> : null}
        </div>
        <div className="grid gap-3 border-b border-line px-5 py-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(2,minmax(0,0.8fr))_minmax(0,1fr)_minmax(0,0.8fr)]">
          <label className="min-w-0 sm:col-span-2 lg:col-span-1">
            <span className={filterLabelClassName}>N° de vente</span>
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="VE000123…"
              className={`${fieldClassName} mt-1.5 w-full`}
            />
          </label>
          <label className="min-w-0">
            <span className={filterLabelClassName}>Du</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(event) => {
                setDateFrom(event.target.value);
                setPage(1);
              }}
              className={`${fieldClassName} mt-1.5 w-full tabular-nums`}
            />
          </label>
          <label className="min-w-0">
            <span className={filterLabelClassName}>Au</span>
            <input
              type="date"
              value={dateTo}
              onChange={(event) => {
                setDateTo(event.target.value);
                setPage(1);
              }}
              className={`${fieldClassName} mt-1.5 w-full tabular-nums`}
            />
          </label>
          <label className="min-w-0">
            <span className={filterLabelClassName}>Boutique</span>
            <select
              value={storeId}
              onChange={(event) => {
                setStoreId(event.target.value);
                setPage(1);
              }}
              className={`${fieldClassName} mt-1.5 w-full`}
            >
              <option value="">Toutes les boutiques</option>
              {storeOptions.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.code} — {store.name}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-0">
            <span className={filterLabelClassName}>Statut</span>
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              className={`${fieldClassName} mt-1.5 w-full`}
            >
              <option value="">Toutes</option>
              <option value="COMPLETED">Validées</option>
              <option value="VOIDED">Annulées</option>
            </select>
          </label>
        </div>

        {!listQuery.isLoading && journalRows.length === 0 ? (
          <EmptyState
            title="Aucune vente pour ces filtres"
            description="Élargissez la période ou choisissez une autre boutique."
          />
        ) : (
          <div className="@container/journal overflow-x-auto">
            <table className="ey-table min-w-[960px]" aria-busy={listQuery.isLoading || undefined}>
              <thead>
                <tr>
                  <th scope="col">N° de ticket</th>
                  <th scope="col">Heure</th>
                  <th scope="col">Boutique</th>
                  <th scope="col">Caissier</th>
                  <th scope="col">Paiement</th>
                  <th scope="col" className="is-num">
                    Total
                  </th>
                  <th scope="col" className="is-num">
                    Encaissé
                  </th>
                  <th scope="col">Statut</th>
                  <th scope="col">
                    <span className="sr-only">Afficher le détail</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {listQuery.isLoading ? (
                  <TableSkeletonRows columns={9} rows={8} />
                ) : (
                  journalRows.map((row) =>
                    row.kind === "day" ? (
                      <tr key={`day-${row.key}`} className="pointer-events-none">
                        <td colSpan={9} className="!bg-sunken !py-2">
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-[0.8125rem] font-semibold text-fg-strong first-letter:uppercase">{row.label}</span>
                            <span className="text-xs text-fg-muted tabular-nums">
                              {row.count} vente{row.count > 1 ? "s" : ""}, <span className="font-semibold text-fg-strong">{formatUsd(row.totalUsd)}</span>
                            </span>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      <SaleJournalRow
                        key={row.sale.id}
                        sale={row.sale}
                        expanded={expandedId === row.sale.id}
                        canVoid={canVoid}
                        onToggle={() => setExpandedId((current) => (current === row.sale.id ? null : row.sale.id))}
                      />
                    ),
                  )
                )}
              </tbody>
            </table>
          </div>
        )}

        {listQuery.data && listQuery.data.total > 0 ? (
          <div className="border-t border-line px-5 py-3">
            <Pagination
              page={listQuery.data.page}
              totalPages={listQuery.data.totalPages}
              totalItems={listQuery.data.total}
              onPageChange={setPage}
              itemLabel="ventes"
            />
          </div>
        ) : null}
      </section>
    </div>
  );
}

/** Ligne du journal : un clic la déplie pour afficher articles, encaissements et annulation, sans quitter la liste. */
function SaleJournalRow({
  sale,
  expanded,
  canVoid,
  onToggle,
}: {
  sale: SaleListItem;
  expanded: boolean;
  canVoid: boolean;
  onToggle: () => void;
}) {
  const voided = sale.status === "VOIDED";
  const detailId = `sale-detail-${sale.id}`;
  const queryClient = useQueryClient();
  const detailRef = useRef<HTMLDivElement>(null);
  // Une fois ouverte, la ligne de détail reste montée pour que la fermeture soit animée elle aussi.
  const [mounted, setMounted] = useState(expanded);
  if (expanded && !mounted) setMounted(true);

  // Le détail est préchargé au survol : à l'ouverture, il est déjà là et le dépliage ne saute pas.
  const prefetch = () => {
    void queryClient.prefetchQuery({ queryKey: ["sale", sale.id], queryFn: () => fetchSale(sale.id), staleTime: 30_000 });
  };

  return (
    <>
      <tr
        className={`cursor-pointer ${voided ? "text-fg-muted" : ""} ${mounted ? "[&>td]:!border-b-0" : ""}`}
        aria-selected={expanded || undefined}
        onClick={onToggle}
        onPointerEnter={prefetch}
        onFocus={prefetch}
      >
        <td>
          <span className="font-mono text-[0.8125rem] font-semibold text-fg-strong">{sale.number}</span>
        </td>
        <td className="text-fg-muted tabular-nums">{formatSaleTimeLabel(sale.completedAt)}</td>
        <td>
          <span className="mr-2 rounded bg-sunken px-1.5 py-0.5 text-[0.6875rem] font-semibold text-fg ring-1 ring-inset ring-line">
            {sale.store.code}
          </span>
          <span className="text-fg">{sale.store.name}</span>
        </td>
        <td className="text-fg">{sale.cashierName}</td>
        <td className="text-fg-muted">
          {formatSalePaymentLabel(sale)}
          {sale.primaryPayment?.providerReference ? (
            <span className="block font-mono text-[0.6875rem]">{sale.primaryPayment.providerReference}</span>
          ) : null}
        </td>
        <td className={`is-num ${voided ? "line-through" : "text-fg"}`}>{formatUsd(sale.total)}</td>
        <td className={`is-num font-semibold ${voided ? "line-through" : "text-fg-strong"}`}>{formatSaleCollected(sale)}</td>
        <td>
          <StatusBadge compact label={saleStatusLabel(sale.status)} tone={saleStatusTone(sale.status)} />
        </td>
        <td className="text-right">
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={detailId}
            aria-label={`${expanded ? "Masquer" : "Afficher"} le détail de la vente ${sale.number}`}
            onClick={(event) => {
              event.stopPropagation();
              onToggle();
            }}
            className="inline-grid size-8 place-items-center rounded-control text-fg-muted hover:bg-wash hover:text-fg-strong"
          >
            <svg
              className={`size-4 transition-transform duration-150 ${expanded ? "rotate-180" : ""}`}
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden
            >
              <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </td>
      </tr>
      {mounted ? (
        <tr id={detailId} className="hover:!bg-transparent">
          <td colSpan={9} className="!p-0">
            {/* Le détail suit la largeur visible du journal, même quand le tableau défile horizontalement (mobile). */}
            <div ref={detailRef} className="sticky left-0 w-[100cqw]">
              <Disclosure
                open={expanded}
                className="bg-selected"
                onOpened={() => detailRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" })}
              >
                <div className="px-4 pt-1 pb-5 sm:px-5">
                  <SaleExpandedDetail saleId={sale.id} canVoid={canVoid} />
                </div>
              </Disclosure>
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function SaleExpandedDetail({ saleId, canVoid }: { saleId: string; canVoid: boolean }) {
  const detailQuery = useQuery({ queryKey: ["sale", saleId], queryFn: () => fetchSale(saleId), staleTime: 30_000 });
  if (detailQuery.isError) {
    return <Alert tone="error">{formatApiErrorMessage(detailQuery.error, "Détail de la vente indisponible.")}</Alert>;
  }
  if (!detailQuery.data) {
    return (
      <div className="grid gap-4 md:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]" aria-busy="true">
        <div className="ey-skeleton h-56 rounded-panel" />
        <div className="ey-skeleton h-56 rounded-panel" />
      </div>
    );
  }
  return <SaleDetailSections sale={detailQuery.data} canVoid={canVoid} />;
}

function buildJournalRows(items: SaleListItem[]): JournalRow[] {
  const rows: JournalRow[] = [];
  let currentDay: Extract<JournalRow, { kind: "day" }> | null = null;
  for (const sale of items) {
    const dayKey = saleLocalDayKey(sale.completedAt);
    if (!currentDay || currentDay.key !== dayKey) {
      currentDay = { kind: "day", key: dayKey, label: formatSaleDayLabel(sale.completedAt), count: 0, totalUsd: 0 };
      rows.push(currentDay);
    }
    if (sale.status !== "VOIDED") {
      currentDay.count += 1;
      currentDay.totalUsd += sale.total;
    }
    rows.push({ kind: "sale", sale });
  }
  return rows;
}

function formatInputDateLabel(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
}
