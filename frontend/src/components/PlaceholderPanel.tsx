import type { ReactNode } from "react";

type PlaceholderPanelProps = {
  title: string;
  description: string;
  badge?: string;
  children?: ReactNode;
};

export function PlaceholderPanel({ title, description, badge, children }: PlaceholderPanelProps) {
  return (
    <section className="rounded-panel border border-line bg-surface p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-fg-strong font-display">{title}</h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-fg-muted">{description}</p>
        </div>
        {badge ? (
          <span className="rounded-control border border-line bg-sunken px-3 py-1 text-xs font-medium text-fg-muted">
            {badge}
          </span>
        ) : null}
      </div>
      {children ? <div className="mt-5">{children}</div> : null}
    </section>
  );
}