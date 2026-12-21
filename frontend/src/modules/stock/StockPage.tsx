import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { StatusBadge } from "../../components/StatusBadge";
import { Alert } from "../../components/ui/Alert";
import { Button, ghostLinkClassName } from "../../components/ui/Button";
import { EmptyState } from "../../components/ui/EmptyState";
import { Metric, MetricStrip } from "../../components/ui/Money";
import { FormField, inputClassName, textareaClassName } from "../../components/ui/FormField";
import { filterInputClassName, filterLabelClassName } from "../../components/ui/form-styles";
import { PageHeader } from "../../components/ui/PageHeader";
import { Pagination } from "../../components/ui/Pagination";
import { InfoTip } from "../../components/ui/InfoTip";
import { useToast } from "../../components/ui/Toast";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { fetchProducts } from "../../lib/api/products";
import { fetchStockLevels, fetchStockMovements, fetchStockSummary, postManualStockAdjustment, reconcileStock } from "../../lib/api/stock";
import { useScopeStores } from "../../lib/stores/useScopeStores";
import { fetchWarehouses } from "../../lib/api/warehouses";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../auth/AuthProvider";
import { locationLabel, movementTypeLabel, stockAlertLabel, stockAlertTone } from "./stock-display";

type WorkspaceTab = "levels" | "movements";

export function StockPage() {
  const { user } = useAuth();
  const canAdjust = hasPermission(user, "stock.adjust");
  const isSuperAdmin = user?.role.code === "SUPER_ADMIN";
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [tab, setTab] = useState<WorkspaceTab>("levels");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [locationKind, setLocationKind] = useState<"ALL" | "WAREHOUSE" | "STORE">("ALL");
  const [alertStatus, setAlertStatus] = useState("");
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const [storeFilter, setStoreFilter] = useState("");
  const [movementTypeFilter, setMovementTypeFilter] = useState("");

  const summaryQuery = useQuery({
    queryKey: ["stock-summary"],
    queryFn: fetchStockSummary,
  });

  const warehousesQuery = useQuery({ queryKey: ["warehouses"], queryFn: fetchWarehouses });
  const storesQuery = useScopeStores();

  const levelsQuery = useQuery({
    queryKey: ["stock-levels", page, search, locationKind, alertStatus, warehouseFilter, storeFilter],
    queryFn: () =>
      fetchStockLevels({
        page,
        pageSize: 20,
        search: search.trim() || undefined,
        locationKind: locationKind === "ALL" ? undefined : locationKind,
        alertStatus: (alertStatus || undefined) as "OK" | "LOW" | "STOCKOUT" | undefined,
        warehouseId: warehouseFilter || undefined,
        storeId: storeFilter || undefined,
      }),
    enabled: tab === "levels",
  });

  const movementsQuery = useQuery({
    queryKey: ["stock-movements", page, search, warehouseFilter, storeFilter, movementTypeFilter],
    queryFn: () =>
      fetchStockMovements({
        page,
        pageSize: 20,
        search: search.trim() || undefined,
        warehouseId: warehouseFilter || undefined,
        storeId: storeFilter || undefined,
        movementType: movementTypeFilter || undefined,
      }),
    enabled: tab === "movements",
  });

  const activeQuery = tab === "levels" ? levelsQuery : movementsQuery;
  const errorMessage = activeQuery.isError ? formatApiErrorMessage(activeQuery.error, "Chargement impossible.") : null;

  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustProductId, setAdjustProductId] = useState("");
  const [adjustWarehouseId, setAdjustWarehouseId] = useState("");
  const [adjustStoreId, setAdjustStoreId] = useState("");
  const [adjustDirection, setAdjustDirection] = useState<"IN" | "OUT">("IN");
  const [adjustQty, setAdjustQty] = useState(1);
  const [adjustNote, setAdjustNote] = useState("");
  const [adjustProductSearch, setAdjustProductSearch] = useState("");
  const [adjustProductLabel, setAdjustProductLabel] = useState("");

  const adjustProductsQuery = useQuery({
    queryKey: ["stock-adjust-products", adjustProductSearch],
    queryFn: () =>
      fetchProducts({ page: 1, pageSize: 8, search: adjustProductSearch.trim() || undefined, status: "ACTIVE" }),
    enabled: adjustOpen && adjustProductSearch.trim().length >= 2,
  });

  const adjustMutation = useMutation({
    mutationFn: postManualStockAdjustment,
    onSuccess: async () => {
      pushToast({ tone: "success", message: "Mouvement enregistré." });
      setAdjustOpen(false);
      setAdjustNote("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["stock-levels"] }),
        queryClient.invalidateQueries({ queryKey: ["stock-movements"] }),
        queryClient.invalidateQueries({ queryKey: ["stock-summary"] }),
      ]);
    },
    onError: (error) => {
      pushToast({ tone: "error", message: formatApiErrorMessage(error, "Échec du mouvement.") });
    },
  });

  const reconcileMutation = useMutation({
    mutationFn: () => reconcileStock(),
    onSuccess: (data) => {
      pushToast({
        tone: data.discrepancyCount === 0 ? "success" : "info",
        message:
          data.discrepancyCount === 0
            ? `Réconciliation réussie : ${data.checked} lignes vérifiées.`
            : `${data.discrepancyCount} écart(s) journalisé(s) sur ${data.checked} lignes.`,
      });
    },
    onError: (error) => {
      pushToast({ tone: "error", message: formatApiErrorMessage(error, "Réconciliation impossible.") });
    },
  });

  const summary = summaryQuery.data;
  const kpiCards = useMemo(
    () => [
      { label: "Lignes de solde", value: summary?.totalLevels ?? "-", tone: "default" as const, hint: "Articles suivis par lieu" },
      { label: "Confortables", value: summary?.ok ?? "-", tone: "success" as const, hint: "Au-dessus du seuil d’alerte" },
      { label: "Sous le seuil", value: summary?.low ?? "-", tone: "warn" as const, hint: "À réapprovisionner" },
      { label: "Ruptures", value: summary?.stockout ?? "-", tone: "danger" as const, hint: "Stock disponible nul" },
    ],
    [summary],
  );

  return (
    <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6">
      <PageHeader
        title="Soldes et mouvements"
        description="Consultez les soldes par lieu et l’historique des mouvements (grand livre). Alertes seuil et rupture."
        actions={
          <div className="flex flex-wrap gap-2">
            {canAdjust ? (
              <Button type="button" variant={adjustOpen ? "secondary" : "primary"} onClick={() => setAdjustOpen((open) => !open)}>
                {adjustOpen ? "Fermer l’ajustement" : "Ajustement manuel"}
              </Button>
            ) : null}
            {isSuperAdmin ? (
              <Button
                type="button"
                variant="ghost"
                disabled={reconcileMutation.isPending}
                onClick={() => reconcileMutation.mutate()}
              >
                Réconciliation
              </Button>
            ) : null}
            <Link to="/admin/central-warehouse" className={ghostLinkClassName}>
              Entrepôt central
            </Link>
          </div>
        }
      />

      <MetricStrip label="Synthèse des soldes">
        {kpiCards.map((kpi) => (
          <Metric
            key={kpi.label}
            label={kpi.label}
            value={typeof kpi.value === "number" ? kpi.value.toLocaleString("fr-FR") : kpi.value}
            tone={kpi.value === 0 ? "default" : kpi.tone}
            hint={kpi.hint}
          />
        ))}
      </MetricStrip>

      {adjustOpen && canAdjust ? (
        <section className="rounded-panel border border-line bg-surface p-5">
          <div className="flex items-center gap-1.5">
            <h2 className="text-[1.0625rem] font-[650] text-fg-strong">Ajustement manuel</h2>
            <InfoTip label="À quoi sert l’ajustement manuel ?">
              Corrigez la quantité d’un article dans un entrepôt ou une boutique, par exemple après un comptage
              physique ou une erreur de saisie. Indiquez s’il s’agit d’une entrée ou d’une sortie, la quantité et la
              raison : la correction apparaît dans l’historique des mouvements et dans le journal d’audit, à votre nom.
            </InfoTip>
          </div>
          <form
            className="mt-4 grid gap-4 md:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!adjustProductId.trim()) {
                pushToast({ tone: "error", message: "Sélectionnez un produit dans le catalogue." });
                return;
              }
              if (!adjustWarehouseId && !adjustStoreId) {
                pushToast({ tone: "error", message: "Choisissez un entrepôt ou une boutique." });
                return;
              }
              adjustMutation.mutate({
                productId: adjustProductId.trim(),
                warehouseId: adjustWarehouseId || undefined,
                storeId: adjustStoreId || undefined,
                direction: adjustDirection,
                quantity: adjustQty,
                note: adjustNote.trim(),
              });
            }}
          >
            <div className="md:col-span-2 space-y-2">
              <FormField
                label="Produit"
                htmlFor="adj-product-search"
                hint="Référence ou nom (min. 2 caractères)"
              >
                <input
                  id="adj-product-search"
                  value={adjustProductSearch}
                  onChange={(e) => setAdjustProductSearch(e.target.value)}
                  className={inputClassName}
                  placeholder="Rechercher…"
                />
              </FormField>
              {adjustProductLabel ? (
                <p className="text-sm text-success">
                  Sélectionné : <span className="font-mono">{adjustProductLabel}</span>
                </p>
              ) : null}
              {adjustProductsQuery.data?.items.length ? (
                <ul className="rounded-control border border-line bg-surface text-sm">
                  {adjustProductsQuery.data.items.map((product) => (
                    <li key={product.id}>
                      <button
                        type="button"
                        className="flex w-full justify-between gap-2 px-3 py-2 text-left hover:bg-wash"
                        onClick={() => {
                          setAdjustProductId(product.id);
                          setAdjustProductLabel(`${product.reference} · ${product.name}`);
                          setAdjustProductSearch("");
                        }}
                      >
                        <span>
                          <span className="font-mono text-fg-subtle">{product.reference}</span> · {product.name}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
            <FormField label="Sens" htmlFor="adj-direction">
              <select
                id="adj-direction"
                value={adjustDirection}
                onChange={(e) => setAdjustDirection(e.target.value as "IN" | "OUT")}
                className={inputClassName}
              >
                <option value="IN">Entrée en stock</option>
                <option value="OUT">Sortie du stock</option>
              </select>
            </FormField>
            <FormField label="Entrepôt" htmlFor="adj-wh">
              <select
                id="adj-wh"
                value={adjustWarehouseId}
                onChange={(e) => {
                  setAdjustWarehouseId(e.target.value);
                  if (e.target.value) setAdjustStoreId("");
                }}
                className={inputClassName}
              >
                <option value="">-</option>
                {(warehousesQuery.data?.items ?? []).map((wh) => (
                  <option key={wh.id} value={wh.id}>
                    {wh.code} · {wh.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Boutique" htmlFor="adj-store">
              <select
                id="adj-store"
                value={adjustStoreId}
                onChange={(e) => {
                  setAdjustStoreId(e.target.value);
                  if (e.target.value) setAdjustWarehouseId("");
                }}
                className={inputClassName}
              >
                <option value="">-</option>
                {(storesQuery.data?.items ?? []).map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.code} · {store.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Quantité" htmlFor="adj-qty">
              <input
                id="adj-qty"
                type="number"
                min={1}
                value={adjustQty}
                onChange={(e) => setAdjustQty(Number(e.target.value))}
                className={inputClassName}
              />
            </FormField>
            <FormField label="Justification" htmlFor="adj-note" className="md:col-span-2">
              <textarea
                id="adj-note"
                value={adjustNote}
                onChange={(e) => setAdjustNote(e.target.value)}
                className={textareaClassName}
                rows={2}
                required
                placeholder="Ex. : écart constaté lors de l’inventaire du 20 décembre"
              />
            </FormField>
            <div className="md:col-span-2 flex justify-end gap-2">
              <Button type="submit" disabled={adjustMutation.isPending}>
                Valider le mouvement
              </Button>
            </div>
          </form>
        </section>
      ) : null}

      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

      <section className="overflow-hidden rounded-panel border border-line bg-surface">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-[1.0625rem] font-[650] text-fg-strong">
              {tab === "levels" ? "Soldes par lieu" : "Historique des mouvements"}
            </h2>
            <p className="mt-0.5 text-xs text-fg-muted">
              {tab === "levels"
                ? "Quantités disponibles, réservées et alertes par entrepôt ou boutique."
                : "Grand livre des entrées et sorties, filtrable par lieu, type et article."}
            </p>
          </div>
          <div className="eyano-segmented" role="tablist" aria-label="Vue stocks">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "levels"}
              className="eyano-segmented__tab"
              onClick={() => {
                setTab("levels");
                setPage(1);
              }}
            >
              Soldes par lieu
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "movements"}
              className="eyano-segmented__tab"
              onClick={() => {
                setTab("movements");
                setPage(1);
              }}
            >
              Historique des mouvements
            </button>
          </div>
        </header>

        <div className="p-4">
        <div
          className={
            tab === "levels"
              ? "grid gap-x-3 gap-y-2 sm:grid-cols-2 lg:grid-cols-4"
              : "grid grid-cols-2 gap-x-3 gap-y-2 min-[1100px]:flex min-[1100px]:items-end min-[1100px]:gap-3"
          }
        >
          <label
            className={`min-w-0 ${tab === "levels" ? "sm:col-span-2 lg:col-span-2" : "col-span-2 min-[1100px]:flex-1 min-[1100px]:col-span-1"}`}
          >
            <span className={filterLabelClassName}>Recherche article</span>
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Référence ou libellé…"
              className={filterInputClassName}
            />
          </label>
          {tab === "levels" ? (
            <>
              <label className="min-w-0">
                <span className={filterLabelClassName}>Type de lieu</span>
                <select
                  value={locationKind}
                  onChange={(e) => {
                    setLocationKind(e.target.value as typeof locationKind);
                    setPage(1);
                  }}
                  className={filterInputClassName}
                >
                  <option value="ALL">Tous</option>
                  <option value="WAREHOUSE">Entrepôts</option>
                  <option value="STORE">Boutiques</option>
                </select>
              </label>
              <label className="min-w-0">
                <span className={filterLabelClassName}>Alerte</span>
                <select
                  value={alertStatus}
                  onChange={(e) => {
                    setAlertStatus(e.target.value);
                    setPage(1);
                  }}
                  className={filterInputClassName}
                >
                  <option value="">Toutes</option>
                  <option value="OK">Confortable</option>
                  <option value="LOW">Sous seuil</option>
                  <option value="STOCKOUT">Rupture</option>
                </select>
              </label>
            </>
          ) : (
            <>
              <label className="min-w-0 min-[1100px]:flex-1">
                <span className={filterLabelClassName}>Entrepôt</span>
                <select
                  value={warehouseFilter}
                  onChange={(e) => {
                    setWarehouseFilter(e.target.value);
                    setStoreFilter("");
                    setPage(1);
                  }}
                  className={filterInputClassName}
                >
                  <option value="">Tous</option>
                  {(warehousesQuery.data?.items ?? []).map((wh) => (
                    <option key={wh.id} value={wh.id}>
                      {wh.code}
                    </option>
                  ))}
                </select>
              </label>
              <label className="min-w-0 min-[1100px]:flex-1">
                <span className={filterLabelClassName}>Boutique</span>
                <select
                  value={storeFilter}
                  onChange={(e) => {
                    setStoreFilter(e.target.value);
                    setWarehouseFilter("");
                    setPage(1);
                  }}
                  className={filterInputClassName}
                >
                  <option value="">Toutes</option>
                  {(storesQuery.data?.items ?? []).map((store) => (
                    <option key={store.id} value={store.id}>
                      {store.code}
                    </option>
                  ))}
                </select>
              </label>
              <label className="min-w-0 col-span-2 min-[1100px]:flex-1 min-[1100px]:col-span-1">
                <span className={filterLabelClassName}>Type de mouvement</span>
                <select
                  value={movementTypeFilter}
                  onChange={(e) => {
                    setMovementTypeFilter(e.target.value);
                    setPage(1);
                  }}
                  className={filterInputClassName}
                >
                  <option value="">Tous</option>
                  <option value="GOODS_RECEIPT">Réception fournisseur</option>
                  <option value="MANUAL_ADJUSTMENT">Ajustement manuel</option>
                  <option value="TRANSFER_IN">Transfert entrant</option>
                  <option value="TRANSFER_OUT">Transfert sortant</option>
                  <option value="SALE">Vente</option>
                  <option value="SALE_REVERSAL">Annulation vente</option>
                  <option value="INTERNAL_ISSUE">Sortie interne</option>
                  <option value="INVENTORY_ADJUSTMENT">Inventaire</option>
                </select>
              </label>
            </>
          )}
        </div>

        {tab === "levels" ? (
          <div className="-mx-4 mt-4 overflow-x-auto border-t border-line">
            {(levelsQuery.data?.items.length ?? 0) === 0 && !levelsQuery.isLoading ? (
              <EmptyState title="Aucun solde pour ce filtre." description="Élargissez la recherche ou changez de lieu." compact />
            ) : (
              <table className="ey-table min-w-[760px]">
                <thead>
                  <tr>
                    <th scope="col">Article</th>
                    <th scope="col">Lieu</th>
                    <th scope="col" className="is-num">
                      Disponible
                    </th>
                    <th scope="col" className="is-num">
                      En main
                    </th>
                    <th scope="col" className="is-num">
                      Réservé
                    </th>
                    <th scope="col" className="is-num">
                      Seuil
                    </th>
                    <th scope="col">État</th>
                  </tr>
                </thead>
                <tbody>
                  {(levelsQuery.data?.items ?? []).map((row) => (
                    <tr key={row.id}>
                      <td>
                        <Link
                          to={`/admin/products/${row.product.id}`}
                          className="block max-w-[20rem] truncate font-semibold text-fg-strong hover:underline"
                        >
                          {row.product.name}
                        </Link>
                        <span className="font-mono text-[0.6875rem] text-fg-muted">{row.product.reference}</span>
                      </td>
                      <td className="text-fg-muted">{locationLabel(row)}</td>
                      <td
                        className={`is-num font-semibold ${
                          row.alertStatus === "STOCKOUT"
                            ? "text-danger"
                            : row.alertStatus === "LOW"
                              ? "text-warn"
                              : "text-fg-strong"
                        }`}
                      >
                        {row.quantityAvailable}
                      </td>
                      <td className="is-num">{row.quantityOnHand}</td>
                      <td className="is-num text-fg-muted">{row.quantityReserved}</td>
                      <td className="is-num text-fg-muted">{row.effectiveThreshold}</td>
                      <td>
                        <StatusBadge
                          compact
                          label={stockAlertLabel(row.alertStatus)}
                          tone={stockAlertTone(row.alertStatus)}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ) : (
          <div className="-mx-4 mt-4 overflow-x-auto border-t border-line">
            <table className="ey-table min-w-[820px]">
              <thead>
                <tr className="border-b border-line bg-sunken text-fg-muted">
                  <th className="px-3 py-2.5 font-medium">Date</th>
                  <th className="px-3 py-2.5 font-medium">Produit</th>
                  <th className="px-3 py-2.5 font-medium">Lieu</th>
                  <th className="px-3 py-2.5 font-medium">Type</th>
                  <th className="px-3 py-2.5 text-right font-medium">Variation</th>
                  <th className="px-3 py-2.5 font-medium">Auteur / note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {(movementsQuery.data?.items ?? []).map((row) => {
                  const signed = row.direction === "IN" ? row.quantity : -row.quantity;
                  return (
                    <tr key={row.id} className="text-fg">
                      <td className="whitespace-nowrap px-3 py-2.5 text-fg-muted tabular-nums">
                        {new Date(row.occurredAt).toLocaleString("fr-FR")}
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="font-mono text-fg-muted">{row.product.reference}</span>
                        <span className="ml-1 font-medium text-fg-strong">{row.product.name}</span>
                      </td>
                      <td className="px-3 py-2.5 text-fg-muted">{locationLabel(row)}</td>
                      <td className="px-3 py-2.5 text-fg-muted">{movementTypeLabel(row.movementType)}</td>
                      <td
                        className={`px-3 py-2.5 text-right font-mono font-semibold tabular-nums ${
                          signed >= 0 ? "text-success" : "text-danger"
                        }`}
                      >
                        {signed > 0 ? `+${signed}` : signed}
                      </td>
                      <td className="max-w-xs px-3 py-2.5 text-fg-muted">
                        {row.createdBy.firstName} {row.createdBy.lastName}
                        {row.note ? ` · ${row.note}` : ""}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {(movementsQuery.data?.items.length ?? 0) === 0 && !movementsQuery.isLoading ? (
              <EmptyState title="Aucun mouvement pour ce filtre." compact />
            ) : null}
          </div>
        )}

        {activeQuery.data ? (
          <div className="-mx-4 -mb-4 mt-0 border-t border-line px-4 py-3">
            <Pagination
              page={activeQuery.data.page}
              totalPages={activeQuery.data.totalPages}
              totalItems={activeQuery.data.total}
              onPageChange={setPage}
            />
          </div>
        ) : null}
        </div>
      </section>
    </div>
  );
}