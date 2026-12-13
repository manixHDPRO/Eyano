import type { ReactNode } from "react";

type EmptyStateProps = {
  title: string;
  description?: ReactNode;
  /** Action qui permet de sortir de l'état vide (créer, réinitialiser les filtres…). */
  action?: ReactNode;
  icon?: ReactNode;
  /** Version resserrée, pour l'intérieur d'un tableau ou d'un panneau. */
  compact?: boolean;
};

export function EmptyState({ title, description, action, icon, compact = false }: EmptyStateProps) {
  return (
    <div className={`flex flex-col items-center text-center ${compact ? "px-4 py-10" : "px-6 py-14"}`}>
      {icon ? <div className="mb-3 grid size-10 place-items-center rounded-panel bg-sunken text-fg-muted">{icon}</div> : null}
      <p className={`font-semibold text-fg-strong ${compact ? "text-sm" : "text-base"}`}>{title}</p>
      {description ? <div className="mt-1 max-w-md text-sm text-fg-muted">{description}</div> : null}
      {action ? <div className="mt-4 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}
