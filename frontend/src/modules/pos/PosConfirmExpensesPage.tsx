import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { Alert } from "../../components/ui/Alert";
import { useToast } from "../../components/ui/Toast";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { confirmCashierExpense, fetchPendingCashierExpenses } from "../../lib/api/expenses";
import { fetchPosSessionExpenses, fetchPosWorkspace } from "../../lib/api/pos";
import { canReadAppNotifications } from "../../lib/auth/notification-access";
import { useAuth } from "../auth/AuthProvider";
import { formatCdf, formatUsd } from "../catalog/money";
import { Pagination } from "../../components/ui/Pagination";
import { useClientPagination } from "../../lib/pagination/client-pagination";
import { resolvePosRefetchInterval } from "../../lib/query/live-sync";
import { expenseCategoryLabel } from "../finance/expense-labels";
import { PosCashierExpenseForm } from "./PosCashierExpenseForm";

type PosExpensesTab = "session" | "a-confirmer";

function parseTab(value: string | null): PosExpensesTab | null {
  return value === "session" || value === "a-confirmer" ? value : null;
}

export function PosConfirmExpensesPage() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const canReadNotifications = canReadAppNotifications(user);

  const workspaceQuery = useQuery({
    queryKey: ["pos-workspace"],
    queryFn: fetchPosWorkspace,
    enabled: canReadNotifications,
  });

  const storeId = workspaceQuery.data?.primaryStoreId ?? user?.stores[0]?.id ?? null;
  const defaultRegister =
    workspaceQuery.data?.registers.find((row) => row.openSession) ??
    workspaceQuery.data?.registers.find((row) => row.isDefault) ??
    workspaceQuery.data?.registers[0];

  const openSessionId = defaultRegister?.openSession?.id ?? null;
  const cashierExpensesEnabled = defaultRegister?.store.cashierExpensesEnabled ?? false;

  const sessionExpensesQuery = useQuery({
    queryKey: ["pos-session-expenses", openSessionId],
    queryFn: () => fetchPosSessionExpenses(openSessionId!),
    enabled: Boolean(openSessionId),
  });

  const listQuery = useQuery({
    queryKey: ["expenses-pending-cashier", storeId, defaultRegister?.id],
    queryFn: () =>
      fetchPendingCashierExpenses({
        storeId: storeId!,
        cashRegisterId: defaultRegister?.id,
      }),
    enabled: Boolean(storeId),
    refetchInterval: () => resolvePosRefetchInterval(),
  });

  const confirmMutation = useMutation({
    mutationFn: (id: string) => confirmCashierExpense(id),
    onSuccess: async (detail) => {
      await queryClient.invalidateQueries({
        queryKey: ["expenses-pending-cashier"],
      });
      await queryClient.invalidateQueries({ queryKey: ["expenses"] });
      await queryClient.invalidateQueries({ queryKey: ["expenses-summary"] });
      await queryClient.invalidateQueries({ queryKey: ["cash-session"] });
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
      pushToast({
        tone: "success",
        message: `Sortie confirmée : dépense ${detail.reference} imputée au tiroir.`,
      });
    },
    onError: (error) =>
      pushToast({
        tone: "error",
        message: formatApiErrorMessage(error, "Confirmation impossible."),
      }),
  });

  const items = listQuery.data?.items ?? [];
  const { page, setPage, slice, totalPages, totalItems } = useClientPagination(items, 15);
  const pendingCount = items.length;
  const sessionItems = sessionExpensesQuery.data?.items ?? [];

  const tab: PosExpensesTab =
    parseTab(searchParams.get("onglet")) ?? (cashierExpensesEnabled ? "session" : "a-confirmer");
  const selectTab = (next: PosExpensesTab) => {
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        params.set("onglet", next);
        return params;
      },
      { replace: true },
    );
  };

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-wide text-[1.75rem] leading-tight font-[650] tracking-[-0.01em] text-fg-strong sm:text-[2rem]">
            Dépenses tiroir
          </h1>
          <p className="mt-1 text-sm text-fg-muted">
            {cashierExpensesEnabled
              ? "Enregistrez les dépenses payées avec l’argent du tiroir, et confirmez celles saisies par l’administration."
              : "Confirmez les sorties d’espèces saisies par l’administration ou la comptabilité. Elles sont alors retirées du solde théorique."}
          </p>
        </div>
        <Link
          to="/pos"
          className="rounded-control border border-line-strong px-3 py-2 text-xs font-medium text-fg hover:bg-wash"
        >
          ← Retour caisse
        </Link>
      </div>

      <div className="eyano-segmented w-fit" role="tablist" aria-label="Dépenses tiroir">
        <button
          type="button"
          role="tab"
          id="pos-expenses-tab-session"
          aria-controls="pos-expenses-panel-session"
          aria-selected={tab === "session"}
          className="eyano-segmented__tab"
          onClick={() => selectTab("session")}
        >
          Dépenses de la session
          {sessionItems.length > 0 ? (
            <span className="ml-1.5 text-fg-subtle tabular-nums">{sessionItems.length}</span>
          ) : null}
        </button>
        <button
          type="button"
          role="tab"
          id="pos-expenses-tab-confirm"
          aria-controls="pos-expenses-panel-confirm"
          aria-selected={tab === "a-confirmer"}
          className="eyano-segmented__tab inline-flex items-center"
          onClick={() => selectTab("a-confirmer")}
        >
          À confirmer
          {pendingCount > 0 ? (
            <span className="ml-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-warn-soft px-1.5 text-[0.6875rem] font-bold text-warn tabular-nums">
              {pendingCount > 99 ? "99+" : pendingCount}
            </span>
          ) : null}
        </button>
      </div>

      {tab === "session" ? (
        <div
          role="tabpanel"
          id="pos-expenses-panel-session"
          aria-labelledby="pos-expenses-tab-session"
          className="space-y-6"
        >
          {cashierExpensesEnabled && openSessionId && sessionExpensesQuery.data?.sessionOpen ? (
            <PosCashierExpenseForm cashSessionId={openSessionId} data={sessionExpensesQuery.data} />
          ) : null}
          {cashierExpensesEnabled && !openSessionId && workspaceQuery.data ? (
            <Alert tone="info">Ouvrez la session de caisse pour enregistrer une dépense.</Alert>
          ) : null}
          {sessionExpensesQuery.isError ? (
            <Alert tone="error">
              {formatApiErrorMessage(sessionExpensesQuery.error, "Dépenses de la session indisponibles.")}
            </Alert>
          ) : null}

          {sessionExpensesQuery.data && sessionItems.length > 0 ? (
            <section className="overflow-hidden rounded-panel border border-line bg-surface">
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-4 py-3">
                <h2 className="text-sm font-semibold text-fg-strong">Dépenses de la session</h2>
                <p className="text-xs text-fg-muted tabular-nums">
                  Total : {formatUsd(sessionExpensesQuery.data.drawer.expensesUsd)} et{" "}
                  {formatCdf(sessionExpensesQuery.data.drawer.expensesCdf)}
                </p>
              </div>
              <table className="ey-table">
                <thead>
                  <tr className="border-b border-line bg-sunken text-fg-muted">
                    <th className="px-4 py-3 font-medium">Heure</th>
                    <th className="px-4 py-3 font-medium">Dépense</th>
                    <th className="px-4 py-3 text-right font-medium">Montant</th>
                    <th className="px-4 py-3 font-medium">Saisie par</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {sessionExpensesQuery.data.items.map((expense) => (
                    <tr key={expense.id}>
                      <td className="px-4 py-3 text-fg-muted tabular-nums">
                        {new Date(expense.spentAt).toLocaleTimeString("fr-FR", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="px-4 py-3 text-fg">
                        <span className="font-medium text-fg-strong">{expenseCategoryLabel(expense.category)}</span>
                        {expense.description ? (
                          <span className="block text-xs text-fg-muted">{expense.description}</span>
                        ) : null}
                        <span className="block font-mono text-[0.6875rem] text-fg-subtle">{expense.reference}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-fg-strong">
                        {expense.currency === "CDF" ? formatCdf(expense.amount) : formatUsd(expense.amount)}
                      </td>
                      <td className="px-4 py-3 text-fg-muted">{expense.createdByName}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : null}
          {sessionExpensesQuery.data && sessionItems.length === 0 ? (
            <p className="rounded-panel border border-dashed border-line px-4 py-8 text-center text-sm text-fg-muted">
              Aucune dépense imputée au tiroir pendant cette session.
            </p>
          ) : null}
          {!cashierExpensesEnabled && !openSessionId && workspaceQuery.data ? (
            <Alert tone="info">Aucune session de caisse ouverte.</Alert>
          ) : null}
        </div>
      ) : null}

      {tab === "a-confirmer" ? (
        <div
          role="tabpanel"
          id="pos-expenses-panel-confirm"
          aria-labelledby="pos-expenses-tab-confirm"
          className="space-y-4"
        >
          <p className="text-sm text-fg-muted">
            Dépenses saisies par l’administration ou la comptabilité. Confirmez la sortie une fois l’argent remis : elle
            est alors retirée du solde théorique.
          </p>

          {listQuery.isError ? (
            <Alert tone="error">{formatApiErrorMessage(listQuery.error, "Chargement impossible.")}</Alert>
          ) : null}

          <div className="overflow-hidden rounded-panel border border-line bg-surface">
            <table className="ey-table">
              <thead>
                <tr className="border-b border-line bg-sunken text-fg-muted">
                  <th className="px-4 py-3 font-medium">Référence</th>
                  <th className="px-4 py-3 font-medium">Caisse</th>
                  <th className="px-4 py-3 font-medium">Catégorie</th>
                  <th className="px-4 py-3 text-right font-medium">Montant</th>
                  <th className="px-4 py-3 font-medium">Saisie par</th>
                  <th className="px-4 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {listQuery.isLoading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-fg-muted">
                      Chargement…
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-fg-muted">
                      Aucune dépense en attente de confirmation.
                    </td>
                  </tr>
                ) : (
                  slice.map((expense) => (
                    <tr key={expense.id}>
                      <td className="px-4 py-3 font-mono font-semibold text-fg-strong">{expense.reference}</td>
                      <td className="px-4 py-3 text-fg">{expense.cashRegister ? expense.cashRegister.name : "-"}</td>
                      <td className="px-4 py-3 text-fg">{expenseCategoryLabel(expense.category)}</td>
                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-fg-strong">
                        {expense.currency === "CDF" ? formatCdf(expense.amount) : formatUsd(expense.amount)}
                      </td>
                      <td className="px-4 py-3 text-fg-muted">{expense.createdByName}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={confirmMutation.isPending}
                          onClick={() => confirmMutation.mutate(expense.id)}
                          className="rounded-control bg-ink px-3 py-1.5 text-xs font-semibold text-on-ink hover:bg-ink-hover disabled:opacity-50"
                        >
                          Confirmer la sortie
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            {items.length > 0 ? (
              <div className="border-t border-line px-4 py-3">
                <Pagination
                  page={page}
                  totalPages={totalPages}
                  totalItems={totalItems}
                  onPageChange={setPage}
                  itemLabel="dépenses"
                />
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </main>
  );
}
