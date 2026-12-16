import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { renderNavIcon } from "../../components/admin/AdminNavIcons";
import { Pagination } from "../../components/ui/Pagination";
import { StatusBadge } from "../../components/StatusBadge";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { EmptyState } from "../../components/ui/EmptyState";
import { fieldClassName } from "../../components/ui/form-styles";
import { PageHeader } from "../../components/ui/PageHeader";
import { useToast } from "../../components/ui/Toast";
import { formatApiErrorMessage } from "../../lib/api/errors";
import {
  createInventory,
  fetchInventories,
  fetchInventoryLocations,
  startInventory,
} from "../../lib/api/inventories";
import type { InventoryListItem, InventoryLocationOption, InventoryScopeType } from "../../lib/api/types";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../auth/AuthProvider";
import { InventorySessionPanel } from "./InventorySessionPanel";
import { inventorySessionDateLines, inventoryStatusLabel, inventoryStatusTone, locationLabel } from "./inventory-status";

function locationKeyFromOption(option: InventoryLocationOption): string {
  if (option.scopeType === "WAREHOUSE" && option.warehouse) {
    return `w:${option.warehouse.id}`;
  }
  if (option.store) {
    return `s:${option.store.id}`;
  }
  return "";
}

export function InventoriesListPage() {
  const { id: routeSessionId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const { user } = useAuth();
  const canConduct = hasPermission(user, "inventory.conduct");
  const canRead = hasPermission(user, "inventory.conduct") || hasPermission(user, "inventory.validate");

  const [selectedId, setSelectedId] = useState<string | null>(routeSessionId ?? null);
  const [locationKey, setLocationKey] = useState("");
  const [listPage, setListPage] = useState(1);

  useEffect(() => {
    if (routeSessionId) {
      setSelectedId(routeSessionId);
    }
  }, [routeSessionId]);

  const listQuery = useQuery({
    queryKey: ["inventories", "workspace", listPage],
    queryFn: () => fetchInventories({ page: listPage, pageSize: 15 }),
    enabled: canRead,
  });

  const locationsQuery = useQuery({
    queryKey: ["inventory-locations"],
    queryFn: fetchInventoryLocations,
    enabled: canConduct,
  });

  useEffect(() => {
    const items = locationsQuery.data?.items ?? [];
    if (!locationKey && items.length > 0) {
      setLocationKey(locationKeyFromOption(items[0]));
    }
  }, [locationsQuery.data, locationKey]);

  const selectedLocation = useMemo(() => {
    const items = locationsQuery.data?.items ?? [];
    return items.find((row) => locationKeyFromOption(row) === locationKey);
  }, [locationsQuery.data, locationKey]);

  const sessions = listQuery.data?.items ?? [];
  const errorMessage = listQuery.isError ? formatApiErrorMessage(listQuery.error, "Chargement impossible.") : null;

  const openMutation = useMutation({
    mutationFn: async () => {
      if (!selectedLocation) {
        throw new Error("Choisissez un lieu d'inventaire.");
      }
      const payload =
        selectedLocation.scopeType === "WAREHOUSE"
          ? {
              scopeType: "WAREHOUSE" as InventoryScopeType,
              warehouseId: selectedLocation.warehouse!.id,
            }
          : {
              scopeType: "STORE" as InventoryScopeType,
              storeId: selectedLocation.store!.id,
            };
      const created = await createInventory(payload);
      return startInventory(created.id);
    },
    onSuccess: async (started) => {
      await queryClient.invalidateQueries({ queryKey: ["inventories"] });
      await queryClient.invalidateQueries({ queryKey: ["inventories-summary"] });
      setSelectedId(started.id);
      navigate(`/admin/inventories/${started.id}`, { replace: true });
      pushToast({
        tone: "success",
        message: `Session d'inventaire ${started.reference} ouverte.`,
      });
    },
    onError: (error) =>
      pushToast({ tone: "error", message: formatApiErrorMessage(error, "Ouverture impossible.") }),
  });

  function selectSession(session: InventoryListItem) {
    setSelectedId(session.id);
    navigate(`/admin/inventories/${session.id}`, { replace: true });
  }

  return (
    <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6">
      <PageHeader
        title="Inventaires"
        description="Rapprochement du stock théorique et du comptage physique, avec justification obligatoire de chaque écart."
      />

      {canConduct ? (
        <div className="flex flex-col gap-4 rounded-panel border border-line bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-panel bg-sunken text-fg-strong">
              {renderNavIcon("inventories", "inline-flex size-5 items-center justify-center")}
            </span>
            <div>
              <h2 className="text-[0.9375rem] font-semibold text-fg-strong">Ouvrir une session d&apos;inventaire</h2>
              <p className="text-[0.8125rem] text-fg-muted">Choisissez le lieu à compter. Réservé au personnel autorisé.</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={locationKey}
              onChange={(event) => setLocationKey(event.target.value)}
              aria-label="Lieu à inventorier"
              className={`${fieldClassName} min-w-56`}
            >
              {(locationsQuery.data?.items ?? []).map((option) => (
                <option key={locationKeyFromOption(option)} value={locationKeyFromOption(option)}>
                  {option.scopeType === "WAREHOUSE"
                    ? `Entrepôt · ${option.warehouse?.name ?? option.warehouse?.code}`
                    : option.store?.name}
                </option>
              ))}
            </select>
            <Button disabled={!locationKey} loading={openMutation.isPending} onClick={() => openMutation.mutate()}>
              Ouvrir l’inventaire
            </Button>
          </div>
        </div>
      ) : null}

      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-2 self-start rounded-panel border border-line bg-surface p-4 lg:col-span-4">
          <h2 className="mb-1 text-[1.0625rem] font-[650] text-fg-strong">Sessions</h2>
          {listQuery.isLoading ? (
            [1, 2, 3].map((key) => <div key={key} className="ey-skeleton h-16" />)
          ) : sessions.length === 0 ? (
            <EmptyState title="Aucune session d’inventaire." compact />
          ) : (
            sessions.map((session) => {
              const { start: startLabel, end: endLabel } = inventorySessionDateLines(session);
              return (
              <button
                key={session.id}
                type="button"
                onClick={() => selectSession(session)}
                aria-current={selectedId === session.id ? "true" : undefined}
                className={`ey-press w-full rounded-control border p-3 text-left text-[0.8125rem] transition-colors ${
                  selectedId === session.id
                    ? "border-ink bg-selected"
                    : "border-line hover:bg-wash"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-fg-strong">{session.reference}</span>
                  <StatusBadge compact label={inventoryStatusLabel(session.status)} tone={inventoryStatusTone(session.status)} />
                </div>
                <div className="mt-1 text-fg-muted">{locationLabel(session)}</div>
                {startLabel ? (
                  <p className="mt-1 text-[0.6875rem] text-fg-subtle">
                    Début {startLabel}
                    {endLabel ? ` · Fin ${endLabel}` : ""}
                  </p>
                ) : null}
              </button>
            );
            })
          )}
          {listQuery.data ? (
            <div className="border-t border-line pt-3">
              <Pagination
                page={listQuery.data.page}
                totalPages={listQuery.data.totalPages}
                totalItems={listQuery.data.total}
                onPageChange={setListPage}
                itemLabel="sessions"
              />
            </div>
          ) : null}
        </div>

        <div className="rounded-panel border border-line bg-surface p-5 lg:col-span-8">
          {!selectedId ? (
            <EmptyState
              title="Aucune session sélectionnée"
              description="Choisissez une session dans la liste pour saisir le comptage physique."
            />
          ) : (
            <InventorySessionPanel
              sessionId={selectedId}
              onUpdated={() => listQuery.refetch()}
            />
          )}
        </div>
      </div>
    </div>
  );
}