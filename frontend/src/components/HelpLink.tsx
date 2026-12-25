import { Link, useLocation } from "react-router-dom";

type HelpLinkProps = {
  space: "admin" | "pos";
  /** « light » : en-tête Admin clair ; « nav » : barre foncée de la caisse. */
  tone?: "light" | "nav";
  /** Libellé « Aide » affiché seulement sur grand écran (barre de caisse chargée). */
  compact?: boolean;
};

/** Bouton « Aide » de l'en-tête : ouvre l'aide de la page en cours. */
export function HelpLink({ space, tone = "light", compact = false }: HelpLinkProps) {
  const location = useLocation();
  const helpPath = space === "admin" ? "/admin/aide" : "/pos/aide";
  const onHelp = location.pathname === helpPath;
  const to = onHelp ? `${helpPath}${location.search}` : `${helpPath}?page=${encodeURIComponent(location.pathname)}`;
  const toneClass =
    tone === "nav"
      ? "border-nav-line text-nav-fg hover:bg-nav-hover hover:text-nav-strong"
      : "border-line text-fg-muted hover:bg-wash hover:text-fg-strong";

  return (
    <Link
      to={to}
      title="Aide sur cette page"
      aria-label="Aide sur cette page"
      className={`ey-press inline-flex h-10 shrink-0 items-center gap-1.5 rounded-control border px-2.5 text-[0.8125rem] font-semibold ${toneClass}`}
    >
      <svg className="size-[18px]" viewBox="0 0 24 24" fill="none" aria-hidden>
        <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.8" />
        <path
          d="M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.1-2.4 3.6"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="12" cy="16.6" r="1" fill="currentColor" />
      </svg>
      <span className={compact ? "hidden xl:inline" : "hidden sm:inline"}>Aide</span>
    </Link>
  );
}
