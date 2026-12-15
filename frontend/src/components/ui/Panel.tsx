import type { ReactNode } from "react";

type PanelProps = {
  title?: ReactNode;
  description?: ReactNode;
  /** Actions ou lien placés à droite du titre. */
  actions?: ReactNode;
  children: ReactNode;
  /** `flush` : le contenu touche les bords (tableaux, listes). */
  padding?: "default" | "flush";
  className?: string;
  as?: "section" | "article" | "div";
};

/** Panneau de contenu : bordure, sans ombre (l'ombre est réservée à ce qui flotte). */
export function Panel({
  title,
  description,
  actions,
  children,
  padding = "default",
  className = "",
  as: Tag = "section",
}: PanelProps) {
  const hasHeader = Boolean(title || actions);
  return (
    <Tag className={`min-w-0 overflow-hidden rounded-panel border border-line bg-surface ${className}`}>
      {hasHeader ? (
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-3">
          <div className="min-w-0">
            {title ? <h2 className="text-[1.0625rem] font-[650] text-fg-strong">{title}</h2> : null}
            {description ? <p className="mt-0.5 text-[0.8125rem] text-fg-muted">{description}</p> : null}
          </div>
          {actions ? <div className="flex shrink-0 flex-wrap items-center gap-3">{actions}</div> : null}
        </div>
      ) : null}
      <div className={padding === "flush" ? (hasHeader ? "border-t border-line" : "") : `px-5 pb-5 ${hasHeader ? "" : "pt-5"}`}>
        {children}
      </div>
    </Tag>
  );
}

/** Lien d'action discret, aligné sur l'encre de la marque. */
export const panelLinkClassName =
  "text-[0.8125rem] font-semibold text-fg-strong underline-offset-4 hover:underline whitespace-nowrap";
