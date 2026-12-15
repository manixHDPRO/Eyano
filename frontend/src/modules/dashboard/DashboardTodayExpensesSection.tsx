import { Link } from "react-router-dom";
import { StatusBadge } from "../../components/StatusBadge";
import { Pagination } from "../../components/ui/Pagination";
import { buttonClassName } from "../../components/ui/button-styles";
import { EmptyState } from "../../components/ui/EmptyState";
import { Panel, panelLinkClassName } from "../../components/ui/Panel";
import type { AdminDashboardPayload } from "../../lib/api/dashboard";
import { useClientPagination } from "../../lib/pagination/client-pagination";
import { formatCdf, formatUsd } from "../catalog/money";
import { expenseCategoryLabel } from "../finance/expense-labels";
import { expenseStatusLabel, expenseStatusTone } from "../finance/expense-status";

type Props = {
  todayExpenses: AdminDashboardPayload["todayExpenses"];
  canManage: boolean;
};

export function DashboardTodayExpensesSection({ todayExpenses, canManage }: Props) {
  const { items } = todayExpenses;
  const { page, setPage, slice, totalPages, totalItems } = useClientPagination(items, 10);

  return (
    <Panel
      title="Dépenses du jour"
      description="Charges enregistrées aujourd’hui"
      padding="flush"
      className="ey-panel"
      actions={
        <>
          <Link to="/admin/expenses" className={panelLinkClassName}>
            Journal complet
          </Link>
          {canManage ? (
            <Link to="/admin/expenses" className={buttonClassName({ variant: "secondary", size: "sm" })}>
              Nouvelle dépense
            </Link>
          ) : null}
        </>
      }
    >
      {items.length === 0 ? (
        <EmptyState title="Aucune dépense enregistrée aujourd’hui." compact />
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="ey-table min-w-[720px]">
              <thead>
                <tr>
                  <th scope="col">Référence</th>
                  <th scope="col">Heure</th>
                  <th scope="col">Site</th>
                  <th scope="col">Catégorie</th>
                  <th scope="col" className="is-num">
                    Montant
                  </th>
                  <th scope="col" className="is-num">
                    Équivalent USD
                  </th>
                  <th scope="col">Statut</th>
                  <th scope="col">Saisie par</th>
                </tr>
              </thead>
              <tbody>
                {slice.map((row) => (
                  <tr key={row.id}>
                    <td className="font-mono font-medium text-fg-strong">{row.reference}</td>
                    <td className="text-fg-muted tabular-nums">
                      {new Date(row.spentAt).toLocaleString("fr-FR", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </td>
                    <td className="max-w-[10rem] truncate text-fg-muted" title={row.locationName}>
                      {row.locationName}
                    </td>
                    <td className="text-fg-muted">{expenseCategoryLabel(row.category)}</td>
                    <td className="is-num font-semibold text-fg-strong">
                      {row.currency === "CDF" ? formatCdf(row.amount) : formatUsd(row.amount)}
                    </td>
                    <td className="is-num text-fg-muted">{formatUsd(row.amountUsdEquivalent)}</td>
                    <td>
                      <StatusBadge label={expenseStatusLabel(row.status)} tone={expenseStatusTone(row.status)} compact />
                    </td>
                    <td className="text-fg-muted">{row.createdByName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-line px-5 py-3">
            <Pagination page={page} totalPages={totalPages} totalItems={totalItems} onPageChange={setPage} itemLabel="dépenses" />
          </div>
        </>
      )}
    </Panel>
  );
}
