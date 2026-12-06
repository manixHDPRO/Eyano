import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { StatusBadge } from "../../components/StatusBadge";
import { ghostLinkClassName, linkButtonClassName } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { filterInputClassName, filterLabelClassName } from "../../components/ui/form-styles";
import { PageHeader } from "../../components/ui/PageHeader";
import { Pagination } from "../../components/ui/Pagination";
import { formatApiErrorMessage } from "../../lib/api/errors";
import {
  createRemittance,
  fetchEligibleSessions,
  fetchRemittances,
  type CashRemittanceStatus,
  type EligibleSession,
} from "../../lib/api/cash-vault";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../auth/AuthProvider";
import { formatCdf, formatUsd } from "../catalog/money";
import { remittanceStatusLabel, remittanceStatusTone } from "./vault-labels";

export function CashRemittancesPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const canRemit = hasPermission(user, "vault.remit");
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<CashRemittanceStatus | "">("");
  const [showCreate, setShowCreate] = useState(false);
  const [selected, setSelected] = useState<Record<string, { usd: string; cdf: string }>>({});
  const [note, setNote] = useState("");

  const listQuery = useQuery({
    queryKey: ["cash-remittances", page, status],
    queryFn: () => fetchRemittances({ page, pageSize: 20, status: status || undefined }),
  });

  const eligibleQuery = useQuery({
    queryKey: ["eligible-sessions"],
    queryFn: () => fetchEligibleSessions(),
    enabled: showCreate,
  });

  const createMutation = useMutation({
    mutationFn: createRemittance,
    onSuccess: async (created) => {
      setShowCreate(false);
      setSelected({});
      setNote("");
      await queryClient.invalidateQueries({ queryKey: ["cash-remittances"] });
      await queryClient.invalidateQueries({ queryKey: ["eligible-sessions"] });
      navigate(`/admin/cash-remittances/${created.id}`);
    },
  });

  const selectedLines = useMemo(() => {
    return Object.entries(selected).map(([cashSessionId, amounts]) => ({
      cashSessionId,
      amountUsd: Number(amounts.usd) || 0,
      amountCdf: Number(amounts.cdf) || 0,
    }));
  }, [selected]);

  const errorMessage = listQuery.isError
    ? formatApiErrorMessage(listQuery.error, "Chargement impossible.")
    : createMutation.isError
      ? formatApiErrorMessage(createMutation.error, "Création impossible.")
      : null;

  function toggleSession(session: EligibleSession) {
    setSelected((prev) => {
      if (prev[session.id]) {
        const next = { ...prev };
        delete next[session.id];
        return next;
      }
      return {
        ...prev,
        [session.id]: {
          usd: String(session.countedUsd),
          cdf: String(session.countedCdf),
        },
      };
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Finance"
        title="Recouvrements"
        description="Tournées de l’agent : caisses remisées, dépenses avant/après dépôt, dépôt net au coffre."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/admin/cash-vault" className={ghostLinkClassName}>
              Coffre-fort
            </Link>
            <Link to="/admin/vault-report" className={ghostLinkClassName}>
              Rapport quinzaine
            </Link>
            {canRemit ? (
              <button type="button" className={linkButtonClassName} onClick={() => setShowCreate((v) => !v)}>
                {showCreate ? "Fermer" : "Nouveau bordereau"}
              </button>
            ) : null}
          </div>
        }
      />

      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

      {showCreate ? (
        <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">Sessions éligibles</h2>
          <div className="overflow-hidden rounded-lg border border-slate-200">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2"> </th>
                  <th className="px-3 py-2">Boutique</th>
                  <th className="px-3 py-2">Caisse</th>
                  <th className="px-3 py-2">Compté</th>
                  <th className="px-3 py-2">Remisé USD</th>
                  <th className="px-3 py-2">Remisé CDF</th>
                </tr>
              </thead>
              <tbody>
                {(eligibleQuery.data?.items ?? []).map((session) => {
                  const checked = Boolean(selected[session.id]);
                  return (
                    <tr key={session.id} className="border-t border-slate-100">
                      <td className="px-3 py-2">
                        <input type="checkbox" checked={checked} onChange={() => toggleSession(session)} />
                      </td>
                      <td className="px-3 py-2">
                        {session.store.code} — {session.store.name}
                      </td>
                      <td className="px-3 py-2">{session.cashRegister.code}</td>
                      <td className="px-3 py-2 font-mono text-xs">
                        {formatUsd(session.countedUsd)} / {formatCdf(session.countedCdf)}
                      </td>
                      <td className="px-3 py-2">
                        <input
                          className={filterInputClassName}
                          disabled={!checked}
                          type="number"
                          min={0}
                          step={0.01}
                          value={selected[session.id]?.usd ?? ""}
                          onChange={(e) =>
                            setSelected((prev) => ({
                              ...prev,
                              [session.id]: {
                                usd: e.target.value,
                                cdf: prev[session.id]?.cdf ?? "0",
                              },
                            }))
                          }
                        />
                      </td>
                      <td className="px-3 py-2">
                        <input
                          className={filterInputClassName}
                          disabled={!checked}
                          type="number"
                          min={0}
                          step={1}
                          value={selected[session.id]?.cdf ?? ""}
                          onChange={(e) =>
                            setSelected((prev) => ({
                              ...prev,
                              [session.id]: {
                                usd: prev[session.id]?.usd ?? "0",
                                cdf: e.target.value,
                              },
                            }))
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
                {!eligibleQuery.isLoading && (eligibleQuery.data?.items.length ?? 0) === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-slate-500">
                      Aucune session close non remisée.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          <label className="block max-w-xl">
            <span className={filterLabelClassName}>Note</span>
            <input className={filterInputClassName} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <button
            type="button"
            className={linkButtonClassName}
            disabled={createMutation.isPending || selectedLines.length === 0}
            onClick={() =>
              createMutation.mutate({
                note: note.trim() || undefined,
                lines: selectedLines,
              })
            }
          >
            {createMutation.isPending ? "Création…" : `Créer le bordereau (${selectedLines.length})`}
          </button>
        </section>
      ) : null}

      <label className="inline-block">
        <span className={filterLabelClassName}>Statut</span>
        <select
          className={filterInputClassName}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as CashRemittanceStatus | "");
            setPage(1);
          }}
        >
          <option value="">Tous</option>
          <option value="DRAFT">Brouillon</option>
          <option value="IN_TRANSIT">En transit</option>
          <option value="DEPOSITED">Déposé</option>
          <option value="CANCELLED">Annulé</option>
        </select>
      </label>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">N°</th>
              <th className="px-4 py-3 font-medium">Statut</th>
              <th className="px-4 py-3 font-medium">Agent</th>
              <th className="px-4 py-3 font-medium">Brut</th>
              <th className="px-4 py-3 font-medium">Net déposé</th>
              <th className="px-4 py-3 font-medium"> </th>
            </tr>
          </thead>
          <tbody>
            {(listQuery.data?.items ?? []).map((row) => (
              <tr key={row.id} className="border-b border-slate-100 last:border-0">
                <td className="px-4 py-3 font-medium text-slate-900">{row.number}</td>
                <td className="px-4 py-3">
                  <StatusBadge
                    label={remittanceStatusLabel(row.status)}
                    tone={remittanceStatusTone(row.status)}
                    compact
                  />
                </td>
                <td className="px-4 py-3 text-slate-600">{row.agentName}</td>
                <td className="px-4 py-3 font-mono text-xs">
                  {formatUsd(row.collectedUsd)} / {formatCdf(row.collectedCdf)}
                </td>
                <td className="px-4 py-3 font-mono text-xs">
                  {formatUsd(row.depositedUsd)} / {formatCdf(row.depositedCdf)}
                </td>
                <td className="px-4 py-3 text-right">
                  <Link to={`/admin/cash-remittances/${row.id}`} className="text-sm font-medium text-slate-900 underline">
                    Ouvrir
                  </Link>
                </td>
              </tr>
            ))}
            {!listQuery.isLoading && (listQuery.data?.items.length ?? 0) === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  Aucun bordereau.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {listQuery.data ? (
        <Pagination
          page={listQuery.data.page}
          totalPages={listQuery.data.totalPages}
          totalItems={listQuery.data.total}
          onPageChange={setPage}
          itemLabel="bordereaux"
        />
      ) : null}
    </div>
  );
}
