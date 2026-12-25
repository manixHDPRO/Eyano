import { useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../modules/auth/AuthProvider";
import { ThemePicker } from "../modules/theme/ThemeProvider";

type SessionActionsProps = {
  /** Conservé pour compatibilité : l'apparence suit désormais le thème actif. */
  onLight?: boolean;
  variant?: "inline" | "cluster";
  /** Nom et rôle affichés seulement sur grand écran (barre de caisse chargée). */
  compact?: boolean;
};

export function SessionActions({ variant = "inline", compact = false }: SessionActionsProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointer = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!user) {
    return null;
  }

  const initials = `${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase();
  const fullName = `${user.firstName} ${user.lastName}`;

  async function onLogout() {
    setPending(true);
    try {
      await logout();
      navigate("/login", { replace: true });
    } finally {
      setPending(false);
    }
  }

  const avatar = (
    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-ink text-xs font-bold text-on-ink">
      {initials}
    </span>
  );

  if (variant === "cluster") {
    return (
      <div ref={rootRef} className="relative">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-controls={menuId}
          className="ey-press flex h-10 items-center gap-2 rounded-control pr-2 pl-1 hover:bg-wash"
        >
          {avatar}
          <span className={`hidden min-w-0 text-left ${compact ? "xl:block" : "md:block"}`}>
            <span className="block max-w-[10rem] truncate text-[0.8125rem] leading-tight font-semibold text-fg-strong">
              {fullName}
            </span>
            <span className="block max-w-[10rem] truncate text-xs leading-tight text-fg-muted">{user.role.name}</span>
          </span>
          <svg className="hidden size-3.5 text-fg-subtle md:block" viewBox="0 0 24 24" fill="none" aria-hidden>
            <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="sr-only">Menu du compte</span>
        </button>
        {open ? (
          <div
            id={menuId}
            role="menu"
            className="eyano-dialog-panel absolute right-0 z-50 mt-2 w-60 overflow-hidden rounded-panel border border-line bg-surface p-1.5 shadow-float"
          >
            <div className="px-2.5 pt-1.5 pb-2.5 md:hidden">
              <p className="truncate text-sm font-semibold text-fg-strong">{fullName}</p>
              <p className="truncate text-xs text-fg-muted">{user.role.name}</p>
            </div>
            <div className="mb-1 flex items-center justify-between gap-3 border-b border-line px-2.5 pt-1 pb-2.5">
              <span className="text-[0.8125rem] font-medium text-fg-muted">Thème</span>
              <ThemePicker compact />
            </div>
            <Link
              role="menuitem"
              to="/account/password"
              onClick={() => setOpen(false)}
              className="flex h-9 items-center rounded-control px-2.5 text-sm font-medium text-fg hover:bg-wash"
            >
              Changer le mot de passe
            </Link>
            <Link
              role="menuitem"
              to="/account/two-factor"
              onClick={() => setOpen(false)}
              className="flex h-9 items-center justify-between gap-2 rounded-control px-2.5 text-sm font-medium text-fg hover:bg-wash"
            >
              Double authentification
              <span className={`text-xs font-semibold ${user.twoFactor.enabled ? "text-success" : "text-fg-subtle"}`}>
                {user.twoFactor.enabled ? "Activée" : "Désactivée"}
              </span>
            </Link>
            <button
              role="menuitem"
              type="button"
              onClick={() => void onLogout()}
              disabled={pending}
              className="flex h-9 w-full items-center rounded-control px-2.5 text-left text-sm font-medium text-danger hover:bg-danger-soft disabled:opacity-60"
            >
              {pending ? "Déconnexion…" : "Se déconnecter"}
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <div className="hidden items-center gap-2 sm:flex">
        {avatar}
        <div className="text-right">
          <p className="text-sm font-semibold text-fg-strong">{fullName}</p>
          <p className="text-xs text-fg-muted">{user.role.name}</p>
        </div>
      </div>
      <Link
        to="/account/password"
        className="hidden h-9 items-center rounded-control border border-line-strong px-3 text-[0.8125rem] font-semibold text-fg-strong hover:bg-wash sm:inline-flex"
      >
        Mot de passe
      </Link>
      <Link
        to="/account/two-factor"
        className="hidden h-9 items-center rounded-control border border-line-strong px-3 text-[0.8125rem] font-semibold text-fg-strong hover:bg-wash sm:inline-flex"
      >
        Double authentification
      </Link>
      <button
        type="button"
        onClick={() => void onLogout()}
        disabled={pending}
        className="h-9 rounded-control border border-line-strong px-3 text-[0.8125rem] font-semibold text-fg-strong hover:bg-wash disabled:opacity-60"
      >
        {pending ? "Déconnexion…" : "Déconnexion"}
      </button>
    </div>
  );
}
