import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { StatusBadge } from "../../components/StatusBadge";
import { Alert } from "../../components/ui/Alert";
import { InfoTip } from "../../components/ui/InfoTip";
import { useToast } from "../../components/ui/Toast";
import { fetchPosRemittance, fetchPosRemittances } from "../../lib/api/cash-vault";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { fetchPosWorkspace } from "../../lib/api/pos";
import { useAuth } from "../auth/AuthProvider";
import { formatCdf, formatUsd } from "../catalog/money";
import { CashRemittancePvPrint, type RemittancePvPayload } from "../finance/CashRemittancePvPrint";
import { remittanceStatusLabel, remittanceStatusTone } from "../finance/vault-labels";

/** Caisse POS : PV de recouvrement de la boutique, à imprimer au passage du recouvreur. */
export function PosRemittancesPage() {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [payload, setPayload] = useState<RemittancePvPayload | null>(null);

  const workspaceQuery = useQuery({ queryKey: ["pos-workspace"], queryFn: fetchPosWorkspace });
  const storeId = workspaceQuery.data?.primaryStoreId ?? user?.stores[0]?.id ?? null;

  const listQuery = useQuery({
    queryKey: ["pos-remittances", storeId],
    queryFn: () => fetchPosRemittances(storeId!),
    enabled: Boolean(storeId),
  });
  const items = listQuery.data?.items ?? [];

  async function printPv(id: string) {
    if (!storeId) return;
    setBusyId(id);
    try {
      // Le serveur ne renvoie que les caisses de la boutique : on imprime ce qu'il a renvoyé.
      const remittance = await fetchPosRemittance(id, storeId);
      const storeIds = [...new Set(remittance.lines.map((line) => line.store.id))];
      setPayload({ remittance, storeIds, generatedAt: new Date().toISOString() });
    } catch (error) {
      pushToast({ tone: "error", message: formatApiErrorMessage(error, "Impression du PV impossible.") });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 space-y-6 p-4 md:p-6">
      {payload ? <CashRemittancePvPrint payload={payload} onPrinted={() => setPayload(null)} /> : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5">
            <h1 className="font-wide text-[1.75rem] leading-tight font-[650] tracking-[-0.01em] text-fg-strong sm:text-[2rem]">
              PV de recouvrement
            </h1>
            <InfoTip label="À quoi sert le PV de recouvrement ?">
              Quand le recouvreur ramasse l’argent de vos caisses clôturées, imprimez le procès-verbal de la remise. Il
              reprend chaque caisse (attendu, compté, écart, montant remis) et la somme en toutes lettres. Signez-le avec
              le recouvreur ; le comptable le signe ensuite.
            </InfoTip>
          </div>
          <p className="mt-1 text-sm text-fg-muted">
            Recouvrements d’aujourd’hui, {new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" })}.
          </p>
        </div>
        <Link to="/pos" className="rounded-control border border-line-strong px-3 py-2 text-xs font-medium text-fg hover:bg-wash">
          ← Retour caisse
        </Link>
      </div>

      {listQuery.isError ? <Alert tone="error">{formatApiErrorMessage(listQuery.error, "Chargement impossible.")}</Alert> : null}

      <div className="overflow-hidden rounded-panel border border-line bg-surface">
        <table className="ey-table">
          <thead>
            <tr className="border-b border-line bg-sunken text-fg-muted">
              <th className="px-4 py-3 font-medium">Bordereau</th>
              <th className="px-4 py-3 font-medium">Date</th>
              <th className="px-4 py-3 font-medium">Recouvreur</th>
              <th className="px-4 py-3 text-right font-medium">Montant remis</th>
              <th className="px-4 py-3 font-medium">Statut</th>
              <th className="px-4 py-3 text-right font-medium">PV</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {listQuery.isLoading || workspaceQuery.isLoading ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-fg-muted">
                  Chargement…
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-fg-muted">
                  Aucun recouvrement aujourd’hui pour cette boutique. Le PV apparaît ici dès que le recouvreur a créé son
                  bordereau.
                </td>
              </tr>
            ) : (
              items.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3 font-mono font-semibold text-fg-strong">{item.number}</td>
                  <td className="px-4 py-3 text-fg">
                    {new Date(item.collectedAt ?? item.createdAt).toLocaleString("fr-FR", {
                      day: "2-digit",
                      month: "2-digit",
                      year: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                    <span className="block text-xs text-fg-muted">
                      {item.sessionsCount} session{item.sessionsCount > 1 ? "s" : ""} de caisse
                    </span>
                  </td>
                  <td className="px-4 py-3 text-fg">{item.agentName}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    <span className="font-semibold text-fg-strong">{formatUsd(item.amountUsd)}</span>
                    <span className="block text-xs text-fg-muted">{formatCdf(item.amountCdf)}</span>
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge label={remittanceStatusLabel(item.status)} tone={remittanceStatusTone(item.status)} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      disabled={busyId !== null}
                      onClick={() => void printPv(item.id)}
                      className="rounded-control bg-ink px-3 py-1.5 text-xs font-semibold text-on-ink hover:bg-ink-hover disabled:opacity-50"
                    >
                      {busyId === item.id ? "Préparation…" : "Imprimer le PV"}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </main>
  );
}
