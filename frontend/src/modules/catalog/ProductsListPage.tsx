import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { StatusBadge } from "../../components/StatusBadge";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { buttonClassName } from "../../components/ui/button-styles";
import { EmptyState } from "../../components/ui/EmptyState";
import { fieldClassName } from "../../components/ui/form-styles";
import { Metric, MetricStrip } from "../../components/ui/Money";
import { PageHeader } from "../../components/ui/PageHeader";
import { Pagination } from "../../components/ui/Pagination";
import { TableSkeletonRows } from "../../components/ui/Table";
import { useToast } from "../../components/ui/Toast";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { printBarcodes } from "../../lib/api/barcodes";
import { fetchCategoryTree } from "../../lib/api/categories";
import { fetchProducts } from "../../lib/api/products";
import type { BarcodeCatalogItem, ProductListItem } from "../../lib/api/types";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../auth/AuthProvider";
import { BarcodePrintSheet } from "../barcodes/BarcodePrintSheet";
import { waitThenPrint } from "../barcodes/print-browser";
import { formatUsd } from "./money";
import { productStatusLabel, productStatusTone } from "./product-status";
import { ProductsCatalogPrint } from "./ProductsCatalogPrint";
import { loadProductsForCatalogPrint, type ProductsCatalogPrintPayload } from "./products-catalog-print-data";

const PAGE_SIZE = 25;

export function ProductsListPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const canManage = hasPermission(user, "products.manage");
  const canBarcodes =
    hasPermission(user, "barcodes.print") || hasPermission(user, "products.manage");
  const canRead = hasPermission(user, "products.read") || canManage;
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [checkedIds, setCheckedIds] = useState<string[]>([]);
  const [catalogPrintPayload, setCatalogPrintPayload] = useState<ProductsCatalogPrintPayload | null>(null);
  const [labelPrintJob, setLabelPrintJob] = useState<{ items: BarcodeCatalogItem[]; copies: number } | null>(null);
  const [listPrintBusy, setListPrintBusy] = useState(false);
  const categoryId = searchParams.get("categoryId") ?? "";

  const productsQuery = useQuery({
    queryKey: ["products", page, PAGE_SIZE, search, categoryId],
    queryFn: () =>
      fetchProducts({
        page,
        pageSize: PAGE_SIZE,
        search: search.trim() || undefined,
        categoryId: categoryId || undefined,
      }),
  });

  const treeQuery = useQuery({
    queryKey: ["categories"],
    queryFn: fetchCategoryTree,
  });

  const categoryOptions = useMemo(() => flattenLeaves(treeQuery.data?.items ?? []), [treeQuery.data?.items]);
  const errorMessage = productsQuery.isError
    ? formatApiErrorMessage(productsQuery.error, "Chargement impossible.")
    : null;
  const items = productsQuery.data?.items ?? [];
  const catalogStats = productsQuery.data?.stats;
  const filteredTotal = productsQuery.data?.total;
  const hasActiveFilters = Boolean(categoryId || search.trim());
  const categoryLabel = categoryOptions.find((row) => row.id === categoryId)?.label ?? null;
  const selectedOnPage = items.filter((row) => checkedIds.includes(row.id));
  const printableSelected = selectedOnPage.filter((row) => row.barcode);
  const allPageChecked = items.length > 0 && items.every((row) => checkedIds.includes(row.id));

  const labelPrintMutation = useMutation({
    mutationFn: () =>
      printBarcodes({
        productIds: printableSelected.map((row) => row.id),
        copies: 1,
      }),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["products"] });
      setLabelPrintJob({ items: result.items, copies: result.copies });
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      await waitThenPrint();
      setLabelPrintJob(null);
      pushToast({
        tone: "success",
        message: `${result.items.length} étiquette(s) envoyée(s) à l’impression.`,
      });
    },
    onError: (error) => pushToast({ tone: "error", message: formatApiErrorMessage(error, "Impression impossible.") }),
  });

  async function printCatalogList() {
    setListPrintBusy(true);
    try {
      const payload = await loadProductsForCatalogPrint({
        search,
        categoryId: categoryId || undefined,
        categoryLabel,
      });
      if (payload.items.length === 0) {
        pushToast({ tone: "info", message: "Aucun produit à imprimer pour ces filtres." });
        return;
      }
      setCatalogPrintPayload(payload);
    } catch (error) {
      pushToast({ tone: "error", message: formatApiErrorMessage(error, "Préparation du catalogue impossible.") });
    } finally {
      setListPrintBusy(false);
    }
  }

  function setCategoryFilter(next: string) {
    const params = new URLSearchParams(searchParams);
    if (next) {
      params.set("categoryId", next);
    } else {
      params.delete("categoryId");
    }
    setSearchParams(params, { replace: true });
    setPage(1);
    setCheckedIds([]);
  }

  function toggleChecked(id: string) {
    setCheckedIds((current) => (current.includes(id) ? current.filter((row) => row !== id) : [...current, id]));
  }

  function toggleAllOnPage() {
    if (allPageChecked) {
      setCheckedIds((current) => current.filter((id) => !items.some((row) => row.id === id)));
    } else {
      const pageIds = items.map((row) => row.id);
      setCheckedIds((current) => [...new Set([...current, ...pageIds])]);
    }
  }

  function clearFilters() {
    setSearch("");
    setCategoryFilter("");
  }

  const columnCount = canBarcodes ? 9 : 8;

  return (
    <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6">
      {catalogPrintPayload ? (
        <ProductsCatalogPrint payload={catalogPrintPayload} onPrinted={() => setCatalogPrintPayload(null)} />
      ) : null}
      <BarcodePrintSheet job={labelPrintJob} />
      <a
        href="#catalogue-produits"
        className="sr-focusable rounded-control bg-surface px-3 py-2 text-sm font-semibold text-fg-strong"
      >
        Aller au tableau du catalogue
      </a>

      <PageHeader
        title="Produits"
        description="Catalogue central : création des articles, affectation aux boutiques et seuils d’alerte."
        actions={
          canRead ? (
            <>
              <Button
                variant="secondary"
                icon={<PrintListIcon />}
                loading={listPrintBusy}
                disabled={productsQuery.isLoading}
                onClick={() => void printCatalogList()}
              >
                {listPrintBusy ? "Préparation…" : "Imprimer la liste"}
              </Button>
              {canBarcodes ? (
                <Link to="/admin/barcodes" className={buttonClassName({ variant: "secondary" })}>
                  <BarcodeIcon />
                  Codes-barres
                </Link>
              ) : null}
              {canManage ? (
                <>
                  <Link to="/admin/categories" className={buttonClassName({ variant: "secondary" })}>
                    <FolderPlusIcon />
                    Catégories
                  </Link>
                  <Link to="/admin/products/new" className={buttonClassName({ variant: "primary" })}>
                    <PlusIcon />
                    Nouveau produit
                  </Link>
                </>
              ) : null}
            </>
          ) : null
        }
      />

      <MetricStrip label="Indicateurs du catalogue">
        <Metric
          label={hasActiveFilters ? "Résultats filtrés" : "Articles au total"}
          value={productsQuery.isLoading ? "…" : formatCount(filteredTotal)}
          hint={hasActiveFilters ? "Selon la recherche ou la catégorie" : "Tous statuts, selon votre périmètre"}
        />
        <Metric
          label="Actifs"
          value={productsQuery.isLoading ? "…" : formatCount(catalogStats?.active)}
          tone="success"
          hint="Références publiées et vendables"
        />
        <Metric
          label="Brouillons"
          value={productsQuery.isLoading ? "…" : formatCount(catalogStats?.draft)}
          hint="Fiches en cours de saisie"
        />
        <Metric
          label="Hors vente"
          value={
            productsQuery.isLoading ? "…" : formatCount((catalogStats?.inactive ?? 0) + (catalogStats?.archived ?? 0))
          }
          hint={
            catalogStats
              ? `${catalogStats.inactive} inactif(s), ${catalogStats.archived} archivé(s)`
              : "Inactifs et archivés"
          }
        />
      </MetricStrip>

      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

      <section className="overflow-hidden rounded-panel border border-line bg-surface">
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3.5 sm:flex-row sm:items-center">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Rechercher un produit</span>
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" />
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
                setCheckedIds([]);
              }}
              placeholder="Référence, code-barres ou désignation"
              className={`${fieldClassName} w-full pl-9`}
              id="catalogue-produits"
            />
          </label>
          <label className="flex items-center gap-2 sm:w-72">
            <span className="shrink-0 text-[0.8125rem] font-semibold text-fg-muted">Catégorie</span>
            <select
              value={categoryId}
              onChange={(event) => setCategoryFilter(event.target.value)}
              className={`${fieldClassName} w-full min-w-0`}
            >
              <option value="">Toutes</option>
              {categoryOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {canBarcodes && selectedOnPage.length > 0 ? (
          <div className="flex flex-wrap items-center gap-3 bg-ink px-4 py-2.5 text-on-ink" role="status">
            <p className="text-sm font-semibold">
              {selectedOnPage.length} produit{selectedOnPage.length > 1 ? "s" : ""} sélectionné
              {selectedOnPage.length > 1 ? "s" : ""}
              {printableSelected.length < selectedOnPage.length ? (
                <span className="ml-2 font-normal opacity-80">
                  ({printableSelected.length} avec code-barres)
                </span>
              ) : null}
            </p>
            <span className="flex-1" />
            {printableSelected.length > 0 ? (
              <button
                type="button"
                disabled={labelPrintMutation.isPending}
                onClick={() => void labelPrintMutation.mutateAsync()}
                className="ey-press inline-flex h-8 items-center gap-2 rounded-control border border-current/35 px-3 text-[0.8125rem] font-semibold hover:bg-white/10 disabled:opacity-60"
              >
                <PrintListIcon />
                {labelPrintMutation.isPending
                  ? "Impression…"
                  : `Imprimer ${printableSelected.length} étiquette${printableSelected.length > 1 ? "s" : ""}`}
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setCheckedIds([])}
              className="h-8 rounded-control px-2 text-[0.8125rem] font-semibold opacity-80 hover:opacity-100"
            >
              Tout désélectionner
            </button>
          </div>
        ) : canBarcodes && items.length > 0 ? (
          <p className="border-b border-line bg-sunken px-4 py-2 text-xs text-fg-muted">
            Cochez des lignes pour imprimer leurs étiquettes code-barres. La liste A4 reprend tous les filtres.
          </p>
        ) : null}

        {!productsQuery.isLoading && items.length === 0 ? (
          <EmptyState
            title={hasActiveFilters ? "Aucun article ne correspond à ces filtres" : "Aucun article dans le catalogue"}
            description={hasActiveFilters ? "Modifiez la recherche ou choisissez une autre catégorie." : undefined}
            action={
              <>
                {hasActiveFilters ? (
                  <Button variant="secondary" onClick={clearFilters}>
                    Effacer les filtres
                  </Button>
                ) : null}
                {canManage ? (
                  <Link to="/admin/products/new" className={buttonClassName({ variant: "primary" })}>
                    <PlusIcon />
                    Nouveau produit
                  </Link>
                ) : null}
              </>
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="ey-table min-w-[1040px]" aria-busy={productsQuery.isLoading || undefined}>
              <thead>
                <tr>
                  {canBarcodes ? (
                    <th scope="col" className="w-10">
                      <input
                        type="checkbox"
                        checked={allPageChecked}
                        onChange={toggleAllOnPage}
                        aria-label="Sélectionner tous les produits de la page"
                        className="size-4 accent-ink"
                      />
                    </th>
                  ) : null}
                  <th scope="col">Produit</th>
                  <th scope="col">Catégorie et provenance</th>
                  <th scope="col" className="is-num">
                    Prix d’achat
                  </th>
                  <th scope="col" className="is-num">
                    Remise
                  </th>
                  <th scope="col" className="is-num">
                    Entrepôt
                  </th>
                  <th scope="col">Boutiques autorisées</th>
                  <th scope="col" className="is-num">
                    Seuil d’alerte
                  </th>
                  <th scope="col">Statut</th>
                </tr>
              </thead>
              <tbody>
                {productsQuery.isLoading ? (
                  <TableSkeletonRows columns={columnCount} rows={8} />
                ) : (
                  items.map((product) => (
                    <ProductRow
                      key={product.id}
                      product={product}
                      checked={checkedIds.includes(product.id)}
                      showCheckbox={canBarcodes}
                      onToggleCheck={() => toggleChecked(product.id)}
                      onOpen={() => navigate(`/admin/products/${product.id}`)}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {productsQuery.data && items.length > 0 ? (
          <div className="border-t border-line px-4 py-3">
            <Pagination
              page={productsQuery.data.page}
              totalPages={productsQuery.data.totalPages}
              totalItems={productsQuery.data.total}
              onPageChange={setPage}
              itemLabel="articles"
            />
          </div>
        ) : null}
      </section>
    </div>
  );
}

function ProductRow({
  product,
  onOpen,
  checked,
  showCheckbox,
  onToggleCheck,
}: {
  product: ProductListItem;
  onOpen: () => void;
  checked: boolean;
  showCheckbox: boolean;
  onToggleCheck: () => void;
}) {
  const categoryLine = product.category.parentName
    ? `${product.category.parentName} / ${product.category.name}`
    : product.category.name;
  const originLine = [product.brand, product.originCountry].filter(Boolean).join(", ");
  const belowThreshold = product.warehouseStock <= product.alertThresholdDisplay;
  const stockTone =
    product.warehouseStock <= 0 ? "text-danger" : belowThreshold ? "text-warn" : "text-fg-strong";

  return (
    <tr className="cursor-pointer" aria-selected={checked || undefined} onClick={onOpen}>
      {showCheckbox ? (
        <td onClick={(event) => event.stopPropagation()}>
          <input
            type="checkbox"
            checked={checked}
            onChange={onToggleCheck}
            disabled={!product.barcode}
            title={product.barcode ? "Sélectionner pour étiquette" : "Aucun code-barres"}
            aria-label={`Sélectionner ${product.reference}`}
            className="size-4 accent-ink disabled:opacity-40"
          />
        </td>
      ) : null}
      <td>
        <div className="flex items-center gap-3">
          <div className="grid size-10 shrink-0 place-items-center overflow-hidden rounded-control bg-sunken text-fg-subtle">
            {product.photoUrl ? (
              <img src={product.photoUrl} alt="" className="size-full object-cover" loading="lazy" />
            ) : (
              <PackageIcon />
            )}
          </div>
          <div className="min-w-0">
            <Link
              to={`/admin/products/${product.id}`}
              onClick={(event) => event.stopPropagation()}
              className="block max-w-[18rem] truncate font-semibold text-fg-strong hover:underline"
            >
              {product.name}
            </Link>
            <div className="font-mono text-[0.6875rem] text-fg-muted">
              {product.reference}
              {product.barcode ? <span className="ml-2">{product.barcode.code}</span> : null}
            </div>
          </div>
        </div>
      </td>
      <td className="text-fg">
        <div>{categoryLine}</div>
        {originLine ? <div className="text-xs text-fg-muted">{originLine}</div> : null}
      </td>
      <td className="is-num font-semibold text-fg-strong">{formatUsd(product.purchasePrice)}</td>
      <td className="is-num text-fg-muted">{formatPercent(product.discountPercent)}</td>
      <td className={`is-num font-semibold ${stockTone}`}>{product.warehouseStock} u.</td>
      <td className="max-w-[16rem]">
        {product.authorizedStores.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {product.authorizedStores.map((store) => (
              <span
                key={store.code}
                className="inline-flex items-center gap-1 rounded-full bg-sunken px-2 py-0.5 text-[0.6875rem] font-semibold text-fg ring-1 ring-inset ring-line tabular-nums"
                title={`${store.code} : ${store.stock} en stock`}
              >
                {store.code}
                <span className="font-normal text-fg-muted">{store.stock}</span>
              </span>
            ))}
          </div>
        ) : (
          <span className="text-fg-muted">Aucune</span>
        )}
      </td>
      <td className="is-num text-fg-muted">{product.alertThresholdDisplay} u.</td>
      <td>
        <StatusBadge label={productStatusLabel(product.status)} tone={productStatusTone(product.status)} compact />
      </td>
    </tr>
  );
}

function formatCount(value: number | undefined): string {
  return typeof value === "number" ? value.toLocaleString("fr-FR") : "—";
}

function formatPercent(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(rounded)}%`;
}

function flattenLeaves(nodes: Array<{ id: string; name: string; children: Array<{ id: string; name: string; children: unknown[] }> }>) {
  const options: Array<{ id: string; label: string }> = [];
  for (const root of nodes) {
    if (root.children.length === 0) {
      options.push({ id: root.id, label: root.name });
      continue;
    }
    for (const child of root.children) {
      options.push({ id: child.id, label: `${root.name} · ${child.name}` });
    }
  }
  return options;
}

function PlusIcon() {
  return (
    <svg className="size-3.5 shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 5v14M5 12h14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function BarcodeIcon() {
  return (
    <svg className="size-3.5 shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M4 7v10M8 5v14M11 8v8M14 5v14M17 8v8M20 7v10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function FolderPlusIcon() {
  return (
    <svg className="size-3.5 shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M4 8h5l1 2h10v9H4V8z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M12 11v4M10 13h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function SearchIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="11" cy="11" r="6.5" stroke="currentColor" strokeWidth="1.6" />
      <path d="M16 16l5 5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function PrintListIcon() {
  return (
    <svg className="size-3.5 shrink-0" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M7 4h10v4H7V4zM6 8h12v10H6V8zM9 12h6M9 15h4"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PackageIcon() {
  return (
    <svg className="size-4" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M12 3 4 7v10l8 4 8-4V7l-8-4z"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path d="M12 11v10M4 7l8 4 8-4" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}