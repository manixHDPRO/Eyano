import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { StatusBadge } from "../../components/StatusBadge";
import { ghostLinkClassName, linkButtonClassName } from "../../components/ui/Button";
import { EmptyState } from "../../components/ui/EmptyState";
import { TableSkeletonRows } from "../../components/ui/Table";
import { Alert } from "../../components/ui/Alert";
import { fieldClassName } from "../../components/ui/form-styles";
import { PageHeader } from "../../components/ui/PageHeader";
import { Pagination } from "../../components/ui/Pagination";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { fetchSuppliers } from "../../lib/api/suppliers";
import { referentialStatusLabel, referentialStatusTone } from "../network/referential-status";

export function SuppliersListPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");

  const query = useQuery({
    queryKey: ["suppliers", page, search, status],
    queryFn: () =>
      fetchSuppliers({
        page,
        pageSize: 12,
        search: search.trim() || undefined,
        status: status || undefined,
      }),
  });

  const errorMessage = query.isError ? formatApiErrorMessage(query.error, "Chargement impossible.") : null;
  const items = query.data?.items ?? [];

  return (
    <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6">
      <PageHeader
        title="Fournisseurs"
        description="Référentiel des partenaires d’approvisionnement. Les réceptions en brouillon sont saisies séparément avant validation et mouvement de stock."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/admin/central-warehouse" className={ghostLinkClassName}>
              Entrepôt central
            </Link>
            <Link to="/admin/suppliers/new" className={linkButtonClassName}>
              Nouveau fournisseur
            </Link>
          </div>
        }
      />

      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

      <section className="overflow-hidden rounded-panel border border-line bg-surface">
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3.5 md:flex-row md:items-center">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Rechercher un fournisseur</span>
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Nom, e-mail, téléphone…"
              className={`${fieldClassName} w-full`}
            />
          </label>
          <label className="flex items-center gap-2 md:w-64">
            <span className="shrink-0 text-[0.8125rem] font-semibold text-fg-muted">Statut</span>
            <select
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setPage(1);
              }}
              className={`${fieldClassName} w-full`}
            >
              <option value="">Tous</option>
              <option value="ACTIVE">En service</option>
              <option value="INACTIVE">Hors service</option>
            </select>
          </label>
          <p className="text-[0.8125rem] text-fg-muted tabular-nums md:ml-auto">
            <span className="font-semibold text-fg-strong">{query.data?.stats.active ?? "-"}</span> en service,{" "}
            <span className="font-semibold text-fg-strong">{query.data?.stats.inactive ?? "-"}</span> hors service
          </p>
        </div>

        {items.length === 0 && !query.isLoading ? (
          <EmptyState title="Aucun fournisseur pour ces filtres." compact />
        ) : (
          <div className="overflow-x-auto">
            <table className="ey-table min-w-[640px]" aria-busy={query.isLoading || undefined}>
              <thead>
                <tr>
                  <th scope="col">Fournisseur</th>
                  <th scope="col">Contact</th>
                  <th scope="col" className="is-num">
                    Réceptions
                  </th>
                  <th scope="col">Statut</th>
                </tr>
              </thead>
              <tbody>
                {query.isLoading ? (
                  <TableSkeletonRows columns={4} rows={5} />
                ) : (
                  items.map((supplier) => (
                    <tr key={supplier.id}>
                      <td>
                        <Link to={`/admin/suppliers/${supplier.id}`} className="font-semibold text-fg-strong hover:underline">
                          {supplier.name}
                        </Link>
                      </td>
                      <td className="text-fg-muted">
                        <span className="block">{supplier.phone ?? "-"}</span>
                        <span className="block text-xs">{supplier.email ?? "-"}</span>
                      </td>
                      <td className="is-num">{supplier.receiptCount}</td>
                      <td>
                        <StatusBadge
                          compact
                          label={referentialStatusLabel(supplier.status)}
                          tone={referentialStatusTone(supplier.status)}
                        />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {query.data ? (
          <div className="border-t border-line px-4 py-3">
            <Pagination
              page={query.data.page}
              totalPages={query.data.totalPages}
              totalItems={query.data.total}
              onPageChange={setPage}
              itemLabel="fournisseurs"
            />
          </div>
        ) : null}
      </section>
    </div>
  );
}
