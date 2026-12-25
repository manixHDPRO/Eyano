import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

type AlertItem = { id: string; title: string; body: string };

/**
 * Bandeau d'alerte de caisse (transfert à réceptionner, sortie interne, dépense tiroir).
 * Se masque le temps de la session d'écran ; il réapparaît si de nouvelles alertes arrivent.
 */
export function PosAlertBanner({
  icon,
  title,
  items,
  actionTo,
  actionLabel,
}: {
  icon: ReactNode;
  title: string;
  items: AlertItem[];
  actionTo: string;
  actionLabel: string;
}) {
  const signature = items.map((item) => item.id).join("|");
  const [dismissed, setDismissed] = useState<string | null>(null);
  if (items.length === 0 || dismissed === signature) {
    return null;
  }
  const first = items[0]!;
  return (
    <section
      role="status"
      className="eyano-dialog-panel flex flex-wrap items-start gap-x-3 gap-y-2 rounded-panel border border-warn/25 bg-warn-soft py-2.5 pr-2 pl-3 sm:flex-nowrap sm:items-center"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-control bg-surface text-warn" aria-hidden>
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        {/* Sur téléphone, le texte passe à la ligne au lieu d'être coupé. */}
        <p className="text-sm text-fg sm:truncate">
          <span className="font-semibold text-warn">{title}</span>
        </p>
        <p className="text-[0.8125rem] text-fg-muted sm:truncate">
          {first.title} : {first.body}
          {items.length > 1 ? ` (et ${items.length - 1} autre${items.length > 2 ? "s" : ""})` : ""}
        </p>
      </div>
      <Link
        to={actionTo}
        className="ey-press order-last inline-flex h-10 w-full shrink-0 items-center justify-center gap-1.5 rounded-control bg-ink px-4 text-[0.8125rem] font-semibold text-on-ink hover:bg-ink-hover sm:order-none sm:w-auto"
      >
        {actionLabel}
        <svg className="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
          <path d="M9 6l6 6-6 6" />
        </svg>
      </Link>
      <button
        type="button"
        onClick={() => setDismissed(signature)}
        aria-label="Masquer cette alerte"
        className="grid size-9 shrink-0 place-items-center rounded-control text-fg-muted hover:bg-surface hover:text-fg-strong"
      >
        <svg className="size-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
          <path d="M4 4l8 8M12 4l-8 8" />
        </svg>
      </button>
    </section>
  );
}
