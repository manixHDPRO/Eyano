import type { ReactNode } from "react";
import { EmptyState } from "./EmptyState";
import { TableSkeletonRows } from "./Table";

export type DataTableColumn<T> = {
  id: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  headerClassName?: string;
  cellClassName?: string;
  /** Aligne la colonne à droite (montants, quantités). */
  numeric?: boolean;
};

type DataTableProps<T> = {
  columns: DataTableColumn<T>[];
  rows: T[] | undefined;
  getRowKey: (row: T) => string;
  loading?: boolean;
  loadingLabel?: string;
  emptyMessage?: string;
  /** Action proposée quand la liste est vide. */
  emptyAction?: ReactNode;
  minWidth?: string;
};

export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  loading = false,
  loadingLabel = "Chargement…",
  emptyMessage = "Aucun élément à afficher.",
  emptyAction,
  minWidth,
}: DataTableProps<T>) {
  return (
    <div className="overflow-x-auto rounded-panel border border-line bg-surface">
      <table className="ey-table" style={minWidth ? { minWidth } : undefined} aria-busy={loading || undefined}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.id}
                scope="col"
                className={`${column.numeric ? "is-num" : ""} ${column.headerClassName ?? ""}`}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <>
              <tr className="sr-only">
                <td colSpan={columns.length}>{loadingLabel}</td>
              </tr>
              <TableSkeletonRows columns={columns.length} />
            </>
          ) : !rows || rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length}>
                <EmptyState title={emptyMessage} action={emptyAction} compact />
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={getRowKey(row)}>
                {columns.map((column) => (
                  <td key={column.id} className={`${column.numeric ? "is-num" : ""} ${column.cellClassName ?? ""}`}>
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
