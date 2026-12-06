import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { StatusBadge } from "../../components/StatusBadge";
import { ghostLinkClassName, linkButtonClassName } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { filterInputClassName, filterLabelClassName } from "../../components/ui/form-styles";
import { PageHeader } from "../../components/ui/PageHeader";
import { formatApiErrorMessage } from "../../lib/api/errors";
import {
  addRemittanceExpense,
  cancelRemittance,
  depositRemittance,
  dispatchRemittance,
  fetchCashVault,
  fetchRemittance,
  fetchRemittanceExpenseCategories,
  type RemittanceExpenseTiming,
} from "../../lib/api/cash-vault";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../auth/AuthProvider";
import { formatCdf, formatUsd } from "../catalog/money";
import { remittanceStatusLabel, remittanceStatusTone } from "./vault-labels";

export function CashRemittanceDetailPage() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canRemit = hasPermission(user, "vault.remit");
  const canDeposit = hasPermission(user, "vault.deposit");

  const [timing, setTiming] = useState<RemittanceExpenseTiming>("BEFORE_DEPOSIT");
  const [category, setCategory] = useState("TRANSPORT");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState<"USD" | "CDF">("USD");
  const [description, setDescription] = useState("");

  const detailQuery = useQuery({
    queryKey: ["cash-remittance", id],
    queryFn: () => fetchRemittance(id),
    enabled: Boolean(id),
  });

  const categoriesQuery = useQuery({
    queryKey: ["remittance-expense-categories"],
    queryFn: fetchRemittanceExpenseCategories,
    enabled: canRemit,
  });

  const vaultQuery = useQuery({
    queryKey: ["cash-vault"],
    queryFn: fetchCashVault,
    enabled: canRemit,
  });

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["cash-remittance", id] });
    await queryClient.invalidateQueries({ queryKey: ["cash-remittances"] });
    await queryClient.invalidateQueries({ queryKey: ["cash-vault"] });
    await queryClient.invalidateQueries({ queryKey: ["vault-movements"] });
  };

  const dispatchMutation = useMutation({
    mutationFn: () => dispatchRemittance(id),
    onSuccess: invalidate,
  });
  const depositMutation = useMutation({
    mutationFn: () => depositRemittance(id),
    onSuccess: invalidate,
  });
  const cancelMutation = useMutation({
    mutationFn: () => cancelRemittance(id),
    onSuccess: invalidate,
  });
  const expenseMutation = useMutation({
    mutationFn: () =>
      addRemittanceExpense(id, {
        timing,
        category,
        amount: Number(amount),
        currency,
        description: description.trim() || undefined,
      }),
    onSuccess: async () => {
      setAmount("");
      setDescription("");
      await invalidate();
    },
  });

  const remittance = detailQuery.data;

  useEffect(() => {
    if (!remittance) return;
    setTiming(remittance.status === "DEPOSITED" ? "AFTER_DEPOSIT" : "BEFORE_DEPOSIT");
  }, [remittance?.status]);

  const actionError =
    dispatchMutation.error ||
    depositMutation.error ||
    cancelMutation.error ||
    expenseMutation.error ||
    detailQuery.error;
  const errorMessage = actionError
    ? formatApiErrorMessage(actionError, "Action impossible.")
    : null;

  const netPreviewUsd =
    remittance != null
      ? remittance.collectedUsd -
        remittance.expenses
          .filter((e) => e.timing === "BEFORE_DEPOSIT" && e.currency === "USD")
          .reduce((s, e) => s + e.amount, 0)
      : 0;
  const netPreviewCdf =
    remittance != null
      ? remittance.collectedCdf -
        remittance.expenses
          .filter((e) => e.timing === "BEFORE_DEPOSIT" && e.currency === "CDF")
          .reduce((s, e) => s + e.amount, 0)
      : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Finance"
        title={remittance ? `Bordereau ${remittance.number}` : "Bordereau"}
        description="Détail des caisses remisées et des dépenses de l’agent de recouvrement."
        actions={
          <Link to="/admin/cash-remittances" className={ghostLinkClassName}>
            Retour à la liste
          </Link>
        }
      />

      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

      {remittance ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <StatusBadge
              label={remittanceStatusLabel(remittance.status)}
              tone={remittanceStatusTone(remittance.status)}
            />
            <span className="text-sm text-slate-600">Agent : {remittance.agentName}</span>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <Metric label="Brut collecté" usd={remittance.collectedUsd} cdf={remittance.collectedCdf} />
            <Metric
              label="Dépenses avant"
              usd={remittance.expensesBeforeUsd}
              cdf={remittance.expensesBeforeCdf}
            />
            <Metric
              label={remittance.status === "DEPOSITED" ? "Net déposé" : "Net prévu"}
              usd={remittance.status === "DEPOSITED" ? remittance.depositedUsd : netPreviewUsd}
              cdf={remittance.status === "DEPOSITED" ? remittance.depositedCdf : netPreviewCdf}
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {canRemit && remittance.status === "DRAFT" ? (
              <button
                type="button"
                className={linkButtonClassName}
                disabled={dispatchMutation.isPending}
                onClick={() => dispatchMutation.mutate()}
              >
                Mettre en transit
              </button>
            ) : null}
            {canDeposit && (remittance.status === "DRAFT" || remittance.status === "IN_TRANSIT") ? (
              <button
                type="button"
                className={linkButtonClassName}
                disabled={depositMutation.isPending}
                onClick={() => depositMutation.mutate()}
              >
                Déposer au coffre
              </button>
            ) : null}
            {canRemit && (remittance.status === "DRAFT" || remittance.status === "IN_TRANSIT") ? (
              <button
                type="button"
                className={ghostLinkClassName}
                disabled={cancelMutation.isPending}
                onClick={() => cancelMutation.mutate()}
              >
                Annuler
              </button>
            ) : null}
          </div>

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <header className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
              Caisses remisées
            </header>
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2">Boutique</th>
                  <th className="px-4 py-2">Caisse</th>
                  <th className="px-4 py-2">Compté</th>
                  <th className="px-4 py-2">Remisé</th>
                </tr>
              </thead>
              <tbody>
                {remittance.lines.map((line) => (
                  <tr key={line.id} className="border-t border-slate-100">
                    <td className="px-4 py-2">
                      {line.store.code} — {line.store.name}
                    </td>
                    <td className="px-4 py-2">{line.cashRegister.code}</td>
                    <td className="px-4 py-2 font-mono text-xs">
                      {formatUsd(line.countedUsd)} / {formatCdf(line.countedCdf)}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs">
                      {formatUsd(line.amountUsd)} / {formatCdf(line.amountCdf)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <header className="border-b border-slate-200 px-4 py-3 text-sm font-semibold text-slate-900">
              Dépenses agent
            </header>
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2">Moment</th>
                  <th className="px-4 py-2">Catégorie</th>
                  <th className="px-4 py-2">Montant</th>
                  <th className="px-4 py-2">Description</th>
                </tr>
              </thead>
              <tbody>
                {remittance.expenses.map((expense) => (
                  <tr key={expense.id} className="border-t border-slate-100">
                    <td className="px-4 py-2">
                      {expense.timing === "BEFORE_DEPOSIT"
                        ? "Avant dépôt (sur collecté)"
                        : "Après dépôt (sur coffre)"}
                    </td>
                    <td className="px-4 py-2">{expense.category}</td>
                    <td className="px-4 py-2 font-mono text-xs">
                      {expense.currency === "USD" ? formatUsd(expense.amount) : formatCdf(expense.amount)}
                    </td>
                    <td className="px-4 py-2 text-slate-600">{expense.description || "—"}</td>
                  </tr>
                ))}
                {remittance.expenses.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                      Aucune dépense agent.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </section>

          {canRemit && remittance.status !== "CANCELLED" ? (
            <form
              className="space-y-3 rounded-xl border border-slate-200 bg-white p-5"
              onSubmit={(event) => {
                event.preventDefault();
                expenseMutation.mutate();
              }}
            >
              <h2 className="text-base font-semibold text-slate-900">Ajouter une dépense agent</h2>
              {timing === "BEFORE_DEPOSIT" ? (
                <p className="text-sm text-slate-600">
                  Prélevée sur l’espèce collectée de la tournée (avant dépôt). Elle réduit le montant net logé au
                  coffre. Elle ne touche aucune session de caisse.
                </p>
              ) : (
                <p className="text-sm text-slate-600">
                  Solde du coffre-fort :{" "}
                  <span className="font-mono font-medium text-slate-900">
                    {vaultQuery.data
                      ? `${formatUsd(vaultQuery.data.balanceUsd)} / ${formatCdf(vaultQuery.data.balanceCdf)}`
                      : "—"}
                  </span>
                </p>
              )}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block">
                  <span className={filterLabelClassName}>Moment</span>
                  <select
                    className={filterInputClassName}
                    value={timing}
                    onChange={(e) => setTiming(e.target.value as RemittanceExpenseTiming)}
                  >
                    {remittance.status !== "DEPOSITED" ? (
                      <option value="BEFORE_DEPOSIT">Avant dépôt (sur collecté)</option>
                    ) : null}
                    {remittance.status === "DEPOSITED" ? (
                      <option value="AFTER_DEPOSIT">Après dépôt (sur coffre)</option>
                    ) : null}
                  </select>
                </label>
                <label className="block">
                  <span className={filterLabelClassName}>Catégorie</span>
                  <select
                    className={filterInputClassName}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  >
                    {(categoriesQuery.data?.items ?? [{ code: "OTHER", label: "Autre" }]).map((item) => (
                      <option key={item.code} value={item.code}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className={filterLabelClassName}>Montant</span>
                  <input
                    className={filterInputClassName}
                    type="number"
                    min={0.01}
                    step={currency === "USD" ? 0.01 : 1}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    required
                  />
                </label>
                <label className="block">
                  <span className={filterLabelClassName}>Devise</span>
                  <select
                    className={filterInputClassName}
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as "USD" | "CDF")}
                  >
                    <option value="USD">USD</option>
                    <option value="CDF">CDF</option>
                  </select>
                </label>
              </div>
              <label className="block max-w-xl">
                <span className={filterLabelClassName}>Description</span>
                <input
                  className={filterInputClassName}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </label>
              <button type="submit" className={linkButtonClassName} disabled={expenseMutation.isPending}>
                {expenseMutation.isPending ? "Ajout…" : "Ajouter la dépense"}
              </button>
            </form>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function Metric({ label, usd, cdf }: { label: string; usd: number; cdf: number }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-2 font-mono text-sm text-slate-900">
        {formatUsd(usd)} / {formatCdf(cdf)}
      </p>
    </div>
  );
}
