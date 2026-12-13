import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Metric, MetricStrip } from "../../components/ui/Money";
import { Link } from "react-router-dom";
import { StatusBadge } from "../../components/StatusBadge";
import { Button, ghostLinkClassName, linkButtonClassName } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { filterInputClassName, filterLabelClassName } from "../../components/ui/form-styles";
import { PageHeader } from "../../components/ui/PageHeader";
import { Pagination } from "../../components/ui/Pagination";
import { useToast } from "../../components/ui/Toast";
import { ApiError } from "../../lib/api/errors";
import { fetchCashRegisters, updateCashRegister } from "../../lib/api/cash-registers";
import { fetchStores } from "../../lib/api/stores";
import type { CashRegisterDetail } from "../../lib/api/types";
import { referentialStatusLabel, referentialStatusTone } from "./referential-status";

export function CashRegistersPage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [page, setPage] = useState(1);
  const [storeId, setStoreId] = useState("");
  const [status, setStatus] = useState("");

  const storesQuery = useQuery({
    queryKey: ["stores", "cash-register-filter"],
    queryFn: () => fetchStores({ page: 1, pageSize: 100 }),
  });

  const registersQuery = useQuery({
    queryKey: ["cash-registers", page, storeId, status],
    queryFn: () =>
      fetchCashRegisters({
        page,
        pageSize: 20,
        storeId: storeId || undefined,
        status: status || undefined,
      }),
  });

  const items = registersQuery.data?.items ?? [];
  const stats = useMemo(() => {
    const active = items.filter((row) => row.status === "ACTIVE").length;
    const defaults = items.filter((row) => row.isDefault).length;
    const stores = new Set(items.map((row) => row.storeId)).size;
    return { active, defaults, stores, total: items.length };
  }, [items]);

  const grouped = useMemo(() => groupByStore(items), [items]);

  const setDefaultMutation = useMutation({
    mutationFn: (registerId: string) => updateCashRegister(registerId, { isDefault: true }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["cash-registers"] });
      await queryClient.invalidateQueries({ queryKey: ["stores"] });
      pushToast({ tone: "success", message: "Caisse par défaut mise à jour." });
    },
    onError: (caught) => {
      pushToast({
        tone: "error",
        message: caught instanceof ApiError ? caught.message : "Action refusée.",
      });
    },
  });

  const errorMessage =
    registersQuery.error instanceof ApiError
      ? registersQuery.error.message
      : registersQuery.isError
        ? "Chargement impossible."
        : null;

  return (
    <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6">
      <PageHeader
        title="Caisses"
        description="Terminaux POS par boutique : code, statut et caisse par défaut pour l’ouverture de session."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/admin/cash-sessions" className={ghostLinkClassName}>
              Sessions de caisse
            </Link>
            <Link to="/pos" className={linkButtonClassName}>
              Ouvrir le POS
            </Link>
          </div>
        }
      />

      <MetricStrip>
        <Kpi label="Caisses" value={registersQuery.isLoading ? "…" : String(stats.total)} hint="Selon filtres" />
        <Kpi label="Actives" value={registersQuery.isLoading ? "…" : String(stats.active)} hint="Statut ACTIVE" emphasize />
        <Kpi label="Boutiques" value={registersQuery.isLoading ? "…" : String(stats.stores)} hint="Sites couverts" />
        <Kpi label="Par défaut" value={registersQuery.isLoading ? "…" : String(stats.defaults)} hint="Une par boutique" />
      </MetricStrip>

      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

      <section className="overflow-hidden rounded-panel border border-line bg-surface">
        <div className="border-b border-line bg-sunken px-4 py-4">
          <h2 className="text-sm font-semibold text-fg-strong">Filtres</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:max-w-xl">
            <label>
              <span className={filterLabelClassName}>Boutique</span>
              <select
                value={storeId}
                onChange={(event) => {
                  setStoreId(event.target.value);
                  setPage(1);
                }}
                className={filterInputClassName}
              >
                <option value="">Toutes les boutiques</option>
                {storesQuery.data?.items.map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.code} — {store.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className={filterLabelClassName}>Statut</span>
              <select
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value);
                  setPage(1);
                }}
                className={filterInputClassName}
              >
                <option value="">Toutes</option>
                <option value="ACTIVE">Actives</option>
                <option value="INACTIVE">Inactives</option>
              </select>
            </label>
          </div>
        </div>

        {registersQuery.isLoading ? (
          <p className="px-4 py-16 text-center text-sm text-fg-muted">Chargement des caisses…</p>
        ) : grouped.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <p className="text-base font-semibold text-fg-strong">Aucune caisse</p>
            <p className="mt-2 text-sm text-fg-muted">Créez une boutique : la caisse principale est créée automatiquement.</p>
            <Link to="/admin/stores" state={{ openNewStore: true }} className={`${linkButtonClassName} mt-6 inline-flex`}>
              Nouvelle boutique
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-line">
            {grouped.map((group) => (
              <section key={group.storeId}>
                <div className="flex flex-wrap items-center justify-between gap-3 bg-sunken px-4 py-3">
                  <div>
                    <p className="font-mono text-xs font-semibold uppercase tracking-wider text-fg-muted">
                      {group.storeCode}
                    </p>
                    <h3 className="text-sm font-semibold text-fg-strong">{group.storeName}</h3>
                  </div>
                  <Link to={`/admin/stores/${group.storeId}`} className="text-xs font-semibold text-fg-muted hover:text-fg-strong">
                    Fiche boutique
                  </Link>
                </div>
                <div className="overflow-x-auto">
                  <table className="ey-table">
                    <thead className="border-b border-line text-xs font-semibold text-fg-muted">
                      <tr>
                        <th className="px-4 py-2 font-semibold">Code</th>
                        <th className="px-4 py-2 font-semibold">Libellé</th>
                        <th className="px-4 py-2 font-semibold">Statut</th>
                        <th className="px-4 py-2 font-semibold">Rôle</th>
                        <th className="px-4 py-2 text-right font-semibold" aria-hidden />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {group.registers.map((register) => (
                        <tr key={register.id} className="transition hover:bg-wash">
                          <td className="px-4 py-3 font-mono text-xs font-semibold text-fg-strong">{register.code}</td>
                          <td className="px-4 py-3 text-fg-strong">{register.name}</td>
                          <td className="px-4 py-3">
                            <StatusBadge
                              label={referentialStatusLabel(register.status)}
                              tone={referentialStatusTone(register.status)}
                            />
                          </td>
                          <td className="px-4 py-3">
                            {register.isDefault ? (
                              <span className="rounded-full border border-success/25 bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">
                                Par défaut
                              </span>
                            ) : (
                              <span className="text-xs text-fg-subtle">Secondaire</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {!register.isDefault && register.status === "ACTIVE" ? (
                              <Button
                                type="button"
                                variant="ghost"
                                className="px-2 py-1 text-xs"
                                disabled={setDefaultMutation.isPending}
                                onClick={() => setDefaultMutation.mutate(register.id)}
                              >
                                Définir par défaut
                              </Button>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            ))}
          </div>
        )}

        {registersQuery.data && grouped.length > 0 ? (
          <div className="border-t border-line px-4 py-3">
            <Pagination
              page={registersQuery.data.page}
              totalPages={registersQuery.data.totalPages}
              totalItems={registersQuery.data.total}
              onPageChange={setPage}
              itemLabel="caisses"
            />
          </div>
        ) : null}
      </section>
    </div>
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
  return <Metric label={label} value={value ?? "—"} hint={hint} tone={metricTone} />;
}
function groupByStore(items: CashRegisterDetail[]) {
  const groups = new Map<
    string,
    { storeId: string; storeCode: string; storeName: string; registers: CashRegisterDetail[] }
  >();
  for (const item of items) {
    const current = groups.get(item.storeId);
    if (current) {
      current.registers.push(item);
    } else {
      groups.set(item.storeId, {
        storeId: item.storeId,
        storeCode: item.store.code,
        storeName: item.store.name,
        registers: [item],
      });
    }
  }
  return [...groups.values()];
}