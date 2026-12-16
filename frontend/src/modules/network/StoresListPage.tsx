import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Metric, MetricStrip } from "../../components/ui/Money";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { StatusBadge } from "../../components/StatusBadge";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { filterInputClassName, filterLabelClassName } from "../../components/ui/form-styles";
import { Pagination } from "../../components/ui/Pagination";
import { useToast } from "../../components/ui/Toast";
import { formatApiErrorMessage } from "../../lib/api/errors";
import type { ReferentialStatus, StoreListItem } from "../../lib/api/types";
import { fetchStores, updateStore } from "../../lib/api/stores";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../auth/AuthProvider";
import { referentialStatusLabel, referentialStatusTone } from "./referential-status";
import { NewStoreModal } from "./NewStoreModal";

type StatusFilter = "" | ReferentialStatus;

type StoresListLocationState = {
  openNewStore?: boolean;
};

export function StoresListPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<StatusFilter>("");
  const [showStoreModal, setShowStoreModal] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canManage = hasPermission(user, "stores.manage");
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const trimmedSearch = search.trim();

  const storesQuery = useQuery({
    queryKey: ["stores", page, trimmedSearch, status],
    queryFn: () =>
      fetchStores({
        page,
        pageSize: 12,
        search: trimmedSearch || undefined,
        status: status || undefined,
      }),
  });

  const errorMessage = storesQuery.isError ? formatApiErrorMessage(storesQuery.error, "Chargement impossible.") : null;
  const items = storesQuery.data?.items ?? [];
  const stats = storesQuery.data?.stats;

  useEffect(() => {
    const state = location.state as StoresListLocationState | null;
    if (!state?.openNewStore) {
      return;
    }
    setShowStoreModal(true);
    navigate(location.pathname, { replace: true, state: null });
  }, [location.pathname, location.state, navigate]);

  const toggleMutation = useMutation({
    mutationFn: (store: StoreListItem) =>
      updateStore(store.id, {
        status: store.status === "ACTIVE" ? "INACTIVE" : "ACTIVE",
      }),
    onSuccess: async (_data, store) => {
      await queryClient.invalidateQueries({ queryKey: ["stores"] });
      pushToast({
        tone: "success",
        message:
          store.status === "ACTIVE"
            ? `Boutique ${store.code} désactivée.`
            : `Boutique ${store.code} réactivée.`,
      });
    },
    onError: (caught) => {
      pushToast({ tone: "error", message: formatApiErrorMessage(caught, "Mise à jour impossible.") });
    },
  });

  const emptyHint = useMemo(() => {
    if (trimmedSearch || status) {
      return "Aucune boutique ne correspond à ces filtres.";
    }
    return "Créez le premier point de vente du réseau.";
  }, [status, trimmedSearch]);

  return (
    <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-fg-strong">Boutiques</h2>
          <p className="mt-0.5 max-w-2xl text-sm leading-relaxed text-fg-muted">
            Points de vente du réseau : fiche, ticket et caisses de chaque magasin.
          </p>
        </div>
        {canManage ? (
          <Button type="button" onClick={() => setShowStoreModal(true)}>
            <PlusIcon />
            Nouvelle boutique
          </Button>
        ) : null}
      </div>

      <MetricStrip>
        <Kpi label="Actives" value={stats?.active} hint="En service" />
        <Kpi label="Inactives" value={stats?.inactive} hint="Hors service" />
        <Kpi label="Caisses" value={stats?.cashRegisters} hint="Terminaux POS" />
      </MetricStrip>

      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

      <section className="overflow-hidden rounded-panel border border-line bg-surface">
        <div className="border-b border-line bg-sunken px-4 py-4">
          <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
            <label className="sm:col-span-7">
              <span className={filterLabelClassName}>Recherche</span>
              <input
                type="search"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="Code, nom, ville…"
                className={filterInputClassName}
              />
            </label>
            <label className="sm:col-span-5">
              <span className={filterLabelClassName}>Statut</span>
              <select
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value as StatusFilter);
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

        {storesQuery.isLoading ? (
          <p className="px-4 py-14 text-center text-sm text-fg-muted">Chargement des boutiques…</p>
        ) : items.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <div className="mx-auto grid size-12 place-items-center rounded-panel border border-line bg-sunken text-fg-muted">
              <StoreGlyph />
            </div>
            <p className="mt-4 text-base font-medium text-fg-strong">Aucune boutique</p>
            <p className="mt-1 text-sm text-fg-muted">{emptyHint}</p>
            {canManage && !trimmedSearch && !status ? (
              <Button type="button" className="mt-5" onClick={() => setShowStoreModal(true)}>
                <PlusIcon />
                Nouvelle boutique
              </Button>
            ) : null}
          </div>
        ) : (
          <ul className="divide-y divide-line">
            {items.map((store) => (
              <StoreRow
                key={store.id}
                store={store}
                canManage={canManage}
                toggling={toggleMutation.isPending}
                onToggle={() => toggleMutation.mutate(store)}
              />
            ))}
          </ul>
        )}

        {storesQuery.data && storesQuery.data.totalPages > 1 ? (
          <div className="border-t border-line px-4 py-3">
            <Pagination
              page={storesQuery.data.page}
              totalPages={storesQuery.data.totalPages}
              totalItems={storesQuery.data.total}
              onPageChange={setPage}
              itemLabel="boutiques"
            />
          </div>
        ) : null}
      </section>

      <NewStoreModal open={showStoreModal} onClose={() => setShowStoreModal(false)} />
    </div>
  );
}

function StoreRow({
  store,
  canManage,
  toggling,
  onToggle,
}: {
  store: StoreListItem;
  canManage: boolean;
  toggling: boolean;
  onToggle: () => void;
}) {
  const inactive = store.status === "INACTIVE";
  const meta = [store.city?.trim(), store.address?.trim(), store.phone?.trim()].filter(Boolean).join(" · ");
  const counts = [
    `${store.cashRegisterCount} caisse${store.cashRegisterCount > 1 ? "s" : ""}`,
    `${store.staffCount} agent${store.staffCount > 1 ? "s" : ""}`,
  ].join(" · ");

  const body = (
    <>
      <StoreMonogram code={store.code} inactive={inactive} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-mono text-xs tracking-wide text-fg-muted">{store.code}</span>
          <StatusBadge
            label={referentialStatusLabel(store.status)}
            tone={referentialStatusTone(store.status)}
            compact
          />
        </div>
        <p className={`mt-1 truncate text-sm font-semibold tracking-tight ${inactive ? "text-fg-muted" : "text-fg-strong"}`}>
          {store.name}
        </p>
        <p className="mt-0.5 truncate text-xs text-fg-muted">{meta || "Adresse et téléphone à renseigner"}</p>
        <p className="mt-1 text-xs text-fg-subtle">{counts}</p>
      </div>
    </>
  );

  return (
    <li
      className={`group flex flex-col gap-3 px-4 py-3.5 transition sm:flex-row sm:items-center sm:justify-between ${
        inactive ? "bg-sunken" : "hover:bg-wash"
      }`}
    >
      {canManage ? (
        <Link to={`/admin/stores/${store.id}`} className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">
          {body}
        </Link>
      ) : (
        <div className="flex min-w-0 flex-1 items-start gap-3 sm:items-center">{body}</div>
      )}

      <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
        {canManage ? (
          <>
            <button
              type="button"
              disabled={toggling}
              onClick={onToggle}
              className="rounded-control px-2.5 py-1.5 text-xs font-medium text-fg-muted opacity-100 transition hover:bg-wash hover:text-fg-strong disabled:cursor-wait disabled:opacity-60 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100"
            >
              {store.status === "ACTIVE" ? "Désactiver" : "Réactiver"}
            </button>
            <Link
              to={`/admin/stores/${store.id}`}
              className="inline-flex items-center gap-1 rounded-control border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-fg transition hover:border-line-strong hover:bg-wash"
            >
              Ouvrir
              <ChevronIcon />
            </Link>
          </>
        ) : null}
      </div>
    </li>
  );
}

function StoreMonogram({ code, inactive }: { code: string; inactive: boolean }) {
  return (
    <span
      className={`grid size-11 shrink-0 place-items-center rounded-panel font-mono text-xs font-semibold tracking-wide ${
        inactive
          ? "border border-line bg-sunken text-fg-muted"
          : "border border-line bg-ink text-on-ink"
      }`}
      aria-hidden
    >
      {storeMonogram(code)}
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
function storeMonogram(code: string): string {
  const cleaned = code.replace(/^BTQ[-_]?/i, "").replace(/[^A-Za-z0-9]/g, "");
  if (cleaned.length <= 3) {
    return cleaned.toUpperCase() || code.slice(0, 3).toUpperCase();
  }
  return cleaned.slice(0, 3).toUpperCase();
}

function PlusIcon() {
  return (
    <svg className="mr-1.5 size-3.5 shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg className="size-3.5 shrink-0" viewBox="0 0 16 16" fill="none" aria-hidden>
      <path d="M6 4.5 10.5 8 6 11.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function StoreGlyph() {
  return (
    <svg className="size-5" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-9.5z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}
