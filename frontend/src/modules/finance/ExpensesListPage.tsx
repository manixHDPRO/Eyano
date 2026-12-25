import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Metric, MetricStrip } from "../../components/ui/Money";
import { Link } from "react-router-dom";
import { StatusBadge } from "../../components/StatusBadge";
import { ghostLinkClassName, linkButtonClassName } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { filterInputClassName, filterLabelClassName } from "../../components/ui/form-styles";
import { PageHeader } from "../../components/ui/PageHeader";
import { Pagination } from "../../components/ui/Pagination";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { apiDownload } from "../../lib/api/download";
import { expenseSiteLabel, fetchExpenses, fetchExpensesSummary } from "../../lib/api/expenses";
import { useScopeStores } from "../../lib/stores/useScopeStores";
import type { ExpenseCategoryCode, ExpenseListItem, ExpenseScopeType } from "../../lib/api/types";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../auth/AuthProvider";
import { formatCdf, formatUsd } from "../catalog/money";
import { ExpenseCreateModal } from "./ExpenseCreateModal";
import { ExpenseDeleteModal, ExpenseEditModal } from "./ExpenseModifyModals";
import { EXPENSE_CATEGORY_OPTIONS, expenseCategoryLabel } from "./expense-labels";
import { expenseStatusLabel, expenseStatusTone } from "./expense-status";

type PeriodPreset = "today" | "7d" | "30d" | "all";

export function ExpensesListPage() {
  const { user } = useAuth();
  const canManage = hasPermission(user, "expenses.manage");
  const canModify = canManage && user?.role.code !== "CASHIER";
  const [editing, setEditing] = useState<ExpenseListItem | null>(null);
  const [deleting, setDeleting] = useState<ExpenseListItem | null>(null);
  const [page, setPage] = useState(1);
  const [storeId, setStoreId] = useState("");
  const [scopeType, setScopeType] = useState<ExpenseScopeType | "">("");
  const [currency, setCurrency] = useState<"USD" | "CDF" | "">("");
  const [category, setCategory] = useState<ExpenseCategoryCode | "">("");
  const [drawerFilter, setDrawerFilter] = useState<"" | "drawer" | "off">("");
  const [search, setSearch] = useState("");
  const [period, setPeriod] = useState<PeriodPreset>("30d");
  const [showCreate, setShowCreate] = useState(false);

  const spentRange = useMemo(() => computeSpentRange(period), [period]);

  const storesQuery = useScopeStores();

  const summaryQuery = useQuery({
    queryKey: ["expenses-summary", storeId],
    queryFn: () => fetchExpensesSummary(storeId || undefined),
  });

  const listQuery = useQuery({
    queryKey: [
      "expenses",
      page,
      storeId,
      scopeType,
      currency,
      category,
      drawerFilter,
      search,
      spentRange.from,
      spentRange.to,
    ],
    queryFn: () =>
      fetchExpenses({
        page,
        pageSize: 20,
        storeId: storeId || undefined,
        scopeType: scopeType || undefined,
        currency: currency || undefined,
        category: category || undefined,
        search: search.trim() || undefined,
        spentFrom: spentRange.from,
        spentTo: spentRange.to,
        fromCashDrawer: drawerFilter === "drawer" ? true : drawerFilter === "off" ? false : undefined,
      }),
  });

  const errorMessage = listQuery.isError ? formatApiErrorMessage(listQuery.error, "Chargement impossible.") : null;
  const items = listQuery.data?.items ?? [];
  const summary = summaryQuery.data;

  return (
    <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6">
      <PageHeader
        title="Dépenses"
        description="Journal des charges par site (boutique ou entrepôt), en USD ou CDF. Les dépenses prélevées sur le tiroir réduisent le solde théorique de la session ouverte."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/admin/exchange-rates" className={ghostLinkClassName}>
              Taux de change
            </Link>
            <Link to="/admin/payments" className={ghostLinkClassName}>
              Encaissements
            </Link>
            {canManage ? (
              <button type="button" onClick={() => setShowCreate(true)} className={linkButtonClassName}>
                Nouvelle dépense
              </button>
            ) : null}
          </div>
        }
      />

      <MetricStrip>
        <Kpi label="Dépenses aujourd’hui" value={String(summary?.todayCount ?? "-")} hint="Pièces enregistrées" />
        <Kpi
          label="Montant du jour (USD eq.)"
          value={summary ? formatUsd(summary.todayAmountUsd) : "-"}
          hint="Taux décaissement"
          emphasize
        />
        <Kpi
          label="Prélevées tiroir (jour)"
          value={summary ? formatUsd(summary.drawerTodayUsd) : "-"}
          hint="Liées à une session ouverte"
        />
        <Kpi
          label="Cumul mois (USD eq.)"
          value={summary ? formatUsd(summary.monthAmountUsd) : "-"}
          hint={
            summary?.decaissementRate
              ? `Taux décaissement ${Math.round(summary.decaissementRate)} CDF/USD`
              : "Taux décaissement"
          }
        />
      </MetricStrip>

      {summary && summary.pendingCashierToday > 0 ? (
        <Alert tone="info">
          {summary.pendingCashierToday} dépense(s) tiroir en attente de confirmation caissière aujourd’hui : le solde
          théorique n’est impacté qu’après confirmation sur la caisse.
        </Alert>
      ) : null}

      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

      <section className="overflow-hidden rounded-panel border border-line bg-surface">
        <div className="border-b border-line bg-sunken px-4 py-4">
          <div className="grid gap-3 lg:grid-cols-12 lg:items-end">
            <label className="lg:col-span-3">
              <span className={filterLabelClassName}>Recherche</span>
              <input
                type="search"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="Référence, description, site…"
                className={filterInputClassName}
              />
            </label>
            <label className="lg:col-span-2">
              <span className={filterLabelClassName}>Période</span>
              <select
                value={period}
                onChange={(event) => {
                  setPeriod(event.target.value as PeriodPreset);
                  setPage(1);
                }}
                className={filterInputClassName}
              >
                <option value="today">Aujourd’hui</option>
                <option value="7d">7 derniers jours</option>
                <option value="30d">30 derniers jours</option>
                <option value="all">Tout</option>
              </select>
            </label>
            <label className="lg:col-span-2">
              <span className={filterLabelClassName}>Boutique</span>
              <select
                value={storeId}
                onChange={(event) => {
                  setStoreId(event.target.value);
                  setPage(1);
                }}
                className={filterInputClassName}
              >
                <option value="">Toutes (périmètre)</option>
                {(storesQuery.data?.items ?? []).map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="lg:col-span-2">
              <span className={filterLabelClassName}>Site</span>
              <select
                value={scopeType}
                onChange={(event) => {
                  setScopeType(event.target.value as ExpenseScopeType | "");
                  setPage(1);
                }}
                className={filterInputClassName}
              >
                <option value="">Tous</option>
                <option value="STORE">Boutiques</option>
                <option value="WAREHOUSE">Entrepôt</option>
              </select>
            </label>
            <label className="lg:col-span-1">
              <span className={filterLabelClassName}>Devise</span>
              <select
                value={currency}
                onChange={(event) => {
                  setCurrency(event.target.value as "USD" | "CDF" | "");
                  setPage(1);
                }}
                className={filterInputClassName}
              >
                <option value="">-</option>
                <option value="USD">USD</option>
                <option value="CDF">CDF</option>
              </select>
            </label>
            <label className="lg:col-span-2">
              <span className={filterLabelClassName}>Catégorie</span>
              <select
                value={category}
                onChange={(event) => {
                  setCategory(event.target.value as ExpenseCategoryCode | "");
                  setPage(1);
                }}
                className={filterInputClassName}
              >
                <option value="">Toutes</option>
                {EXPENSE_CATEGORY_OPTIONS.map((row) => (
                  <option key={row.value} value={row.value}>
                    {row.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {(
              [
                ["", "Toutes"],
                ["drawer", "Tiroir caisse"],
                ["off", "Hors tiroir"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value || "all"}
                type="button"
                onClick={() => {
                  setDrawerFilter(value);
                  setPage(1);
                }}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  drawerFilter === value
                    ? "bg-ink text-on-ink"
                    : "border border-line bg-surface text-fg-muted hover:border-fg-subtle"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className={`ey-table ${canModify ? "min-w-[960px]" : "min-w-[880px]"}`}>
            <thead>
              <tr className="border-b border-line bg-surface text-fg-muted">
                <th className="px-4 py-3 font-medium">Référence</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Site</th>
                <th className="px-4 py-3 font-medium">Catégorie</th>
                <th className="px-4 py-3 text-right font-medium">Montant</th>
                <th className="px-4 py-3 text-right font-medium">USD eq.</th>
                <th className="px-4 py-3 font-medium">Statut</th>
                <th className="px-4 py-3 font-medium">Tiroir</th>
                <th className="px-4 py-3 font-medium">Saisi par</th>
                <th className="px-4 py-3 font-medium">Justificatif</th>
                {canModify ? (
                  <th className="px-4 py-3 text-right font-medium">
                    <span className="sr-only">Actions</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {listQuery.isLoading ? (
                <tr>
                  <td colSpan={canModify ? 11 : 10} className="px-4 py-10 text-center text-fg-muted">
                    Chargement du journal…
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={canModify ? 11 : 10} className="px-4 py-10 text-center text-fg-muted">
                    Aucune dépense pour ces filtres.
                  </td>
                </tr>
              ) : (
                items.map((row) => (
                  <ExpenseRow
                    key={row.id}
                    row={row}
                    actions={canModify ? { onEdit: () => setEditing(row), onDelete: () => setDeleting(row) } : null}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>

        {listQuery.data ? (
          <div className="border-t border-line px-4 py-3">
            <Pagination
              page={listQuery.data.page}
              totalPages={listQuery.data.totalPages}
              totalItems={listQuery.data.total}
              onPageChange={setPage}
              itemLabel="dépenses"
            />
          </div>
        ) : null}
      </section>

      {canManage ? <ExpenseCreateModal open={showCreate} onClose={() => setShowCreate(false)} /> : null}
      {editing ? <ExpenseEditModal expense={editing} onClose={() => setEditing(null)} /> : null}
      {deleting ? <ExpenseDeleteModal expense={deleting} onClose={() => setDeleting(null)} /> : null}
    </div>
  );
}

type ExpenseRowActions = { onEdit: () => void; onDelete: () => void };

function ExpenseRow({ row, actions }: { row: ExpenseListItem; actions: ExpenseRowActions | null }) {
  return (
    <tr className="hover:bg-wash">
      <td className="px-4 py-3 font-mono font-semibold text-fg-strong">{row.reference}</td>
      <td className="px-4 py-3 whitespace-nowrap text-fg-muted">
        {new Date(row.spentAt).toLocaleString("fr-FR", {
          day: "2-digit",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
        })}
      </td>
      <td className="max-w-[12rem] truncate px-4 py-3 text-fg" title={expenseSiteLabel(row)}>
        {expenseSiteLabel(row)}
      </td>
      <td className="px-4 py-3 text-fg">{expenseCategoryLabel(row.category)}</td>
      <td className="px-4 py-3 text-right tabular-nums text-fg-strong">
        {row.currency === "CDF" ? formatCdf(row.amount) : formatUsd(row.amount)}
      </td>
      <td className="px-4 py-3 text-right tabular-nums text-fg-muted">{formatUsd(row.amountUsdEquivalent)}</td>
      <td className="px-4 py-3">
        <StatusBadge label={expenseStatusLabel(row.status)} tone={expenseStatusTone(row.status)} compact />
      </td>
      <td className="px-4 py-3">
        {row.fromCashDrawer ? (
          <span className="text-fg">
            {row.cashRegister ? `${row.cashRegister.code}` : "Tiroir"}
            {row.status === "PENDING_CASHIER_CONFIRMATION" ? (
              <span className="text-warn"> · attente</span>
            ) : null}
          </span>
        ) : (
          <StatusBadge label="Hors caisse" tone="neutral" compact />
        )}
      </td>
      <td className="px-4 py-3 whitespace-nowrap text-fg-muted">{row.createdByName}</td>
      <td className="px-4 py-3">
        {row.receiptUrl ? <ExpenseReceiptViewButton expenseId={row.id} /> : <span className="text-fg-subtle">-</span>}
      </td>
      {actions ? (
        <td className="px-4 py-2 text-right whitespace-nowrap">
          {row.editable ? (
            <span className="inline-flex gap-0.5">
              <button
                type="button"
                onClick={actions.onEdit}
                title="Modifier"
                aria-label={`Modifier la dépense ${row.reference}`}
                className="ey-press grid size-8 place-items-center rounded-control text-fg-muted hover:bg-wash hover:text-fg-strong"
              >
                <svg className="size-4" viewBox="0 0 16 16" fill="none" aria-hidden>
                  <path
                    d="M10.5 3.5l2 2M3 13l.6-2.6L10.8 3.2a1.4 1.4 0 0 1 2 2L5.6 12.4 3 13z"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
              <button
                type="button"
                onClick={actions.onDelete}
                title="Supprimer"
                aria-label={`Supprimer la dépense ${row.reference}`}
                className="ey-press grid size-8 place-items-center rounded-control text-danger hover:bg-danger-soft"
              >
                <svg className="size-4" viewBox="0 0 16 16" fill="none" aria-hidden>
                  <path
                    d="M2.5 4.5h11M6.5 4.5V3h3v1.5M4 4.5l.6 8.4a1 1 0 0 0 1 .9h4.8a1 1 0 0 0 1-.9l.6-8.4M6.8 7v4.2M9.2 7v4.2"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </span>
          ) : (
            <span
              className="inline-grid size-8 place-items-center text-fg-subtle"
              aria-label="Verrouillée : modification impossible"
              title="Une dépense ne se modifie et ne se supprime que le jour de son enregistrement, tant que la session de caisse est ouverte."
            >
              <svg className="size-3.5" viewBox="0 0 16 16" fill="none" aria-hidden>
                <rect x="3.5" y="7" width="9" height="6.5" rx="1.5" stroke="currentColor" strokeWidth="1.4" />
                <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" stroke="currentColor" strokeWidth="1.4" />
              </svg>
            </span>
          )}
        </td>
      ) : null}
    </tr>
  );
}

function ExpenseReceiptViewButton({ expenseId }: { expenseId: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function openReceipt(): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      const { blob } = await apiDownload(`/expenses/${expenseId}/receipt`);
      const url = URL.createObjectURL(blob);
      window.open(url, "_blank", "noopener,noreferrer");
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (cause) {
      setError(formatApiErrorMessage(cause, "Impossible d’ouvrir le justificatif."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <button
        type="button"
        disabled={busy}
        onClick={() => void openReceipt()}
        className="font-medium text-fg-strong underline underline-offset-2 disabled:opacity-50"
      >
        {busy ? "Ouverture…" : "Voir"}
      </button>
      {error ? <span className="text-[0.6875rem] text-danger">{error}</span> : null}
    </span>
  );
}

function Kpi({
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
  return <Metric label={label} value={value ?? "-"} hint={hint} tone={metricTone} />;
}
function computeSpentRange(period: PeriodPreset): { from?: string; to?: string } {
  if (period === "all") {
    return {};
  }
  const now = new Date();
  const to = now.toISOString();
  const from = new Date(now);
  if (period === "today") {
    from.setHours(0, 0, 0, 0);
  } else if (period === "7d") {
    from.setDate(from.getDate() - 7);
  } else {
    from.setDate(from.getDate() - 30);
  }
  return { from: from.toISOString(), to };
}