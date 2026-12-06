import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ghostLinkClassName } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { filterInputClassName, filterLabelClassName } from "../../components/ui/form-styles";
import { PageHeader } from "../../components/ui/PageHeader";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { fetchBiweeklyVaultReport } from "../../lib/api/cash-vault";
import { formatCdf, formatUsd } from "../catalog/money";
import { vaultMovementTypeLabel } from "./vault-labels";

export function VaultBiweeklyReportPage() {
  const defaults = useMemo(() => defaultBiweeklyRange(), []);
  const [from, setFrom] = useState(defaults.from);
  const [to, setTo] = useState(defaults.to);

  const reportQuery = useQuery({
    queryKey: ["vault-biweekly", from, to],
    queryFn: () =>
      fetchBiweeklyVaultReport({
        from: new Date(from).toISOString(),
        to: new Date(`${to}T23:59:59.999`).toISOString(),
      }),
  });

  const errorMessage = reportQuery.isError
    ? formatApiErrorMessage(reportQuery.error, "Chargement impossible.")
    : null;
  const report = reportQuery.data;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Finance"
        title="Rapport quinzaine"
        description="Consolidation bihebdomadaire pour le comptable : caisses remisées, dépenses agent et journal du coffre."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/admin/cash-vault" className={ghostLinkClassName}>
              Coffre-fort
            </Link>
            <Link to="/admin/cash-remittances" className={ghostLinkClassName}>
              Recouvrements
            </Link>
          </div>
        }
      />

      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

      <div className="flex flex-wrap gap-3">
        <label className="block">
          <span className={filterLabelClassName}>Du</span>
          <input
            type="date"
            className={filterInputClassName}
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="block">
          <span className={filterLabelClassName}>Au</span>
          <input type="date" className={filterInputClassName} value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>

      {report ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Metric label="Solde début USD" value={formatUsd(report.vault.openingBalanceUsd)} />
            <Metric label="Solde début CDF" value={formatCdf(report.vault.openingBalanceCdf)} />
            <Metric label="Solde fin USD" value={formatUsd(report.vault.closingBalanceUsd)} />
            <Metric label="Solde fin CDF" value={formatCdf(report.vault.closingBalanceCdf)} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Metric
              label="Brut collecté"
              value={`${formatUsd(report.totals.collectedUsd)} / ${formatCdf(report.totals.collectedCdf)}`}
            />
            <Metric
              label="Dépenses avant"
              value={`${formatUsd(report.totals.expensesBeforeUsd)} / ${formatCdf(report.totals.expensesBeforeCdf)}`}
            />
            <Metric
              label="Net déposé"
              value={`${formatUsd(report.totals.depositedUsd)} / ${formatCdf(report.totals.depositedCdf)}`}
            />
            <Metric
              label="Dépenses après"
              value={`${formatUsd(report.totals.expensesAfterUsd)} / ${formatCdf(report.totals.expensesAfterCdf)}`}
            />
          </div>

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <header className="border-b border-slate-200 px-4 py-3 text-sm font-semibold">
              Bordereaux déposés ({report.remittances.length})
            </header>
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2">N°</th>
                  <th className="px-4 py-2">Agent</th>
                  <th className="px-4 py-2">Brut</th>
                  <th className="px-4 py-2">Avant</th>
                  <th className="px-4 py-2">Net</th>
                  <th className="px-4 py-2">Après</th>
                </tr>
              </thead>
              <tbody>
                {report.remittances.map((row) => (
                  <tr key={row.id} className="border-t border-slate-100">
                    <td className="px-4 py-2">
                      <Link to={`/admin/cash-remittances/${row.id}`} className="underline">
                        {row.number}
                      </Link>
                    </td>
                    <td className="px-4 py-2">{row.agentName}</td>
                    <td className="px-4 py-2 font-mono text-xs">
                      {formatUsd(row.collectedUsd)} / {formatCdf(row.collectedCdf)}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs">
                      {formatUsd(row.expensesBeforeUsd)} / {formatCdf(row.expensesBeforeCdf)}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs">
                      {formatUsd(row.depositedUsd)} / {formatCdf(row.depositedCdf)}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs">
                      {formatUsd(row.expensesAfterUsd)} / {formatCdf(row.expensesAfterCdf)}
                    </td>
                  </tr>
                ))}
                {report.remittances.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                      Aucun dépôt sur la période.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </section>

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            <header className="border-b border-slate-200 px-4 py-3 text-sm font-semibold">
              Journal coffre ({report.movements.length})
            </header>
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2">Date</th>
                  <th className="px-4 py-2">Type</th>
                  <th className="px-4 py-2">USD</th>
                  <th className="px-4 py-2">CDF</th>
                  <th className="px-4 py-2">Détail</th>
                </tr>
              </thead>
              <tbody>
                {report.movements.map((row) => (
                  <tr key={row.id} className="border-t border-slate-100">
                    <td className="px-4 py-2 whitespace-nowrap">
                      {new Date(row.occurredAt).toLocaleString("fr-FR")}
                    </td>
                    <td className="px-4 py-2">{vaultMovementTypeLabel(row.type)}</td>
                    <td className="px-4 py-2 font-mono text-xs">
                      {row.direction === "OUT" ? "−" : "+"}
                      {formatUsd(row.amountUsd)}
                    </td>
                    <td className="px-4 py-2 font-mono text-xs">
                      {row.direction === "OUT" ? "−" : "+"}
                      {formatCdf(row.amountCdf)}
                    </td>
                    <td className="px-4 py-2 text-slate-600">
                      {[row.remittance?.number, row.store?.code, row.note].filter(Boolean).join(" · ") || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      ) : null}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-2 font-mono text-sm text-slate-900">{value}</p>
    </div>
  );
}

function defaultBiweeklyRange(): { from: string; to: string } {
  const to = new Date();
  const from = new Date(to.getTime() - 14 * 24 * 60 * 60 * 1000);
  return {
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
  };
}
