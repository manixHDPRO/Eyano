import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { StatusBadge } from "../../components/StatusBadge";
import { linkButtonClassName } from "../../components/ui/Button";
import { EmptyState } from "../../components/ui/EmptyState";
import { TableSkeletonRows } from "../../components/ui/Table";
import { Alert } from "../../components/ui/Alert";
import { fieldClassName } from "../../components/ui/form-styles";
import { PageHeader } from "../../components/ui/PageHeader";
import { Pagination } from "../../components/ui/Pagination";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { fetchGoodsReceipts } from "../../lib/api/goods-receipts";
import { goodsReceiptStatusLabel, goodsReceiptStatusTone } from "./goods-receipt-status";

export function GoodsReceiptsListPage() {
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");

  const query = useQuery({
    queryKey: ["goods-receipts", page, status, search],
    queryFn: () =>
      fetchGoodsReceipts({
        page,
        pageSize: 15,
        status: status || undefined,
        search: search.trim() || undefined,
      }),
  });

  const errorMessage = query.isError ? formatApiErrorMessage(query.error, "Chargement impossible.") : null;
  const items = query.data?.items ?? [];

  return (
    <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6">
      <PageHeader
        title="Réceptions fournisseur"
        description="Brouillon → validation transactionnelle : un mouvement GOODS_RECEIPT et un seul incrément d’entrepôt par ligne. Le prix d’achat catalogue n’est jamais mis à jour automatiquement."
        actions={
          <Link to="/admin/goods-receipts/new" className={linkButtonClassName}>
            Nouvelle réception
          </Link>
        }
      />

      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

      <section className="overflow-hidden rounded-panel border border-line bg-surface">
        <div className="flex flex-col gap-3 border-b border-line px-4 py-3.5 md:flex-row md:items-center">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Rechercher une réception</span>
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Référence RC000123…"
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
              <option value="DRAFT">Brouillon</option>
              <option value="VALIDATED">Validée</option>
              <option value="CANCELLED">Annulée</option>
            </select>
          </label>
        </div>

        {items.length === 0 && !query.isLoading ? (
          <EmptyState title="Aucune réception pour ces filtres." compact />
        ) : (
          <div className="overflow-x-auto">
            <table className="ey-table min-w-[680px]" aria-busy={query.isLoading || undefined}>
              <thead>
                <tr>
                  <th scope="col">Référence</th>
                  <th scope="col">Fournisseur</th>
                  <th scope="col">Entrepôt</th>
                  <th scope="col" className="is-num">
                    Lignes
                  </th>
                  <th scope="col" className="is-num">
                    Quantité
                  </th>
                  <th scope="col">Statut</th>
                </tr>
              </thead>
              <tbody>
                {query.isLoading ? (
                  <TableSkeletonRows columns={6} rows={5} />
                ) : (
                  items.map((receipt) => (
                    <tr key={receipt.id}>
                      <td>
                        <Link
                          to={`/admin/goods-receipts/${receipt.id}`}
                          className="font-mono font-semibold text-fg-strong hover:underline"
                        >
                          {receipt.reference}
                        </Link>
                      </td>
                      <td>{receipt.supplier.name}</td>
                      <td className="text-fg-muted">{receipt.warehouse.code}</td>
                      <td className="is-num">{receipt.lineCount}</td>
                      <td className="is-num font-semibold text-fg-strong">{receipt.totalQuantity} u.</td>
                      <td>
                        <StatusBadge
                          compact
                          label={goodsReceiptStatusLabel(receipt.status)}
                          tone={goodsReceiptStatusTone(receipt.status)}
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
              itemLabel="réceptions"
            />
          </div>
        ) : null}
      </section>
    </div>
  );
}