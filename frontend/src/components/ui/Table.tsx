import type { HTMLAttributes, ReactNode, TdHTMLAttributes, ThHTMLAttributes } from "react";

/**
 * Primitives de tableau : de simples enveloppes des éléments natifs
 * qui appliquent la classe `.ey-table` (index.css). La logique des pages
 * (tri, sélection, clics de ligne) reste inchangée.
 */

type TableProps = HTMLAttributes<HTMLTableElement> & {
  /** Largeur minimale avant défilement horizontal (ex. "720px"). */
  minWidth?: string;
  children: ReactNode;
};

export function Table({ minWidth, className = "", style, children, ...props }: TableProps) {
  return (
    <div className="overflow-x-auto">
      <table className={`ey-table ${className}`} style={minWidth ? { minWidth, ...style } : style} {...props}>
        {children}
      </table>
    </div>
  );
}

type CellAlign = "left" | "right" | "center";

function alignClass(align: CellAlign | undefined, numeric: boolean | undefined) {
  if (numeric || align === "right") {
    return "is-num";
  }
  return align === "center" ? "text-center" : "";
}

type ThProps = ThHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean; align?: CellAlign };

export function Th({ numeric, align, className = "", scope = "col", ...props }: ThProps) {
  return <th scope={scope} className={`${alignClass(align, numeric)} ${className}`} {...props} />;
}

type TdProps = TdHTMLAttributes<HTMLTableCellElement> & { numeric?: boolean; align?: CellAlign };

export function Td({ numeric, align, className = "", ...props }: TdProps) {
  return <td className={`${alignClass(align, numeric)} ${className}`} {...props} />;
}

/** Panneau qui encadre un tableau avec, au besoin, un en-tête et un pied. */
export function TablePanel({
  title,
  description,
  actions,
  toolbar,
  footer,
  children,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  toolbar?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-panel border border-line bg-surface">
      {title || actions ? (
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
          <div className="min-w-0">
            {title ? <h2 className="text-[1.0625rem] font-[650] text-fg-strong">{title}</h2> : null}
            {description ? <p className="mt-0.5 text-[0.8125rem] text-fg-muted">{description}</p> : null}
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {toolbar ? <div className="border-y border-line px-4 py-3 first:border-t-0">{toolbar}</div> : null}
      <div className={title || actions ? "border-t border-line" : ""}>{children}</div>
      {footer ? <div className="border-t border-line px-5 py-3">{footer}</div> : null}
    </section>
  );
}

/** Lignes fantômes pendant le chargement d'un tableau. */
export function TableSkeletonRows({ columns, rows = 6 }: { columns: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, row) => (
        <tr key={row} aria-hidden>
          {Array.from({ length: columns }, (_, col) => (
            <td key={col}>
              <div className="ey-skeleton h-4" style={{ width: `${col === 0 ? 70 : 45 + ((row * 7 + col * 13) % 40)}%` }} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}
