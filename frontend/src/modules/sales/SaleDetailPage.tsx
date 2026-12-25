import { useQuery } from "@tanstack/react-query";
import { useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { StatusBadge } from "../../components/StatusBadge";
import { Alert } from "../../components/ui/Alert";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { fetchSale } from "../../lib/api/sales";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../auth/AuthProvider";
import { SaleDetailSections } from "./SaleDetailSections";
import { saleStatusLabel, saleStatusTone } from "./sale-status";

export function SaleDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canVoid = hasPermission(user, "sales.void");

  const close = () => navigate("/admin/sales");

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        navigate("/admin/sales");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigate]);

  const detailQuery = useQuery({
    queryKey: ["sale", id],
    queryFn: () => fetchSale(id!),
    enabled: Boolean(id),
  });

  const sale = detailQuery.data;
  const loadError = detailQuery.isError ? formatApiErrorMessage(detailQuery.error, "Chargement impossible.") : null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-scrim/50 p-0 sm:items-center sm:p-4">
      <button type="button" className="absolute inset-0 cursor-default" aria-label="Fermer la fiche vente" onClick={close} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sale-detail-title"
        className="relative flex max-h-[min(92vh,820px)] w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl border border-line bg-surface shadow-float sm:rounded-panel"
      >
        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-fg-muted">
              {sale?.store.name ?? "Vente"}
            </p>
            <h2 id="sale-detail-title" className="mt-0.5 truncate text-xl font-bold tracking-tight text-fg-strong">
              {sale?.number ?? "Fiche vente"}
            </h2>
            {sale ? (
              <p className="mt-1 text-xs text-fg-muted">
                {sale.cashier.firstName} {sale.cashier.lastName} · {new Date(sale.completedAt).toLocaleString("fr-FR")}
                {sale.customer ? (
                  <span className="block">
                    Client : {sale.customer.name ?? "sans nom"}
                    {sale.customer.phone ? `, ${sale.customer.phone}` : ""}
                  </span>
                ) : null}
              </p>
            ) : (
              <p className="mt-1 text-xs text-fg-muted">Chargement…</p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {sale ? <StatusBadge label={saleStatusLabel(sale.status)} tone={saleStatusTone(sale.status)} /> : null}
            <button
              type="button"
              onClick={close}
              className="rounded-control border border-line px-2.5 py-1 text-sm text-fg-muted hover:bg-wash hover:text-fg-strong"
              aria-label="Fermer"
            >
              ×
            </button>
          </div>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {loadError ? <Alert tone="error">{loadError}</Alert> : null}

          {sale ? <SaleDetailSections sale={sale} canVoid={canVoid} /> : null}
        </div>
      </div>
    </div>
  );
}
