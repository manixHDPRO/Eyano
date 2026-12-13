import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Link, useLocation } from "react-router-dom";
import { fetchCurrentExchangeRates } from "../../lib/api/exchange-rates";
import { ADMIN_NAV_GROUPS, findNavItemByPath, listAdministrationNavItems } from "../../lib/navigation/admin-nav";
import { DEFAULT_ENCAISSEMENT_CDF_PER_USD, formatCdfPerUsd } from "../../lib/money/exchange-rate-defaults";
import { LIVE_SYNC_STALE_TIME_MS } from "../../lib/query/live-sync";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../../modules/auth/AuthProvider";
import { usePresentation } from "../../modules/presentation/PresentationProvider";
import { AdminLiveSyncIndicator } from "./AdminLiveSyncIndicator";
import { AdminStockAlertsBell } from "./AdminStockAlertsBell";
import { EyanoLogo } from "../EyanoLogo";
import { SessionActions } from "../SessionActions";
import { buttonClassName } from "../ui/button-styles";
import { useAdminNav } from "../../lib/navigation/useAdminNav";
import { CommandPalette } from "./CommandPalette";

type AdminShellHeaderProps = {
  onOpenMenu: () => void;
};

/** Rubrique parente d'une page, pour le fil d'Ariane. */
function findSectionLabel(itemId: string): string | null {
  const group = ADMIN_NAV_GROUPS.find((row) => row.items.some((item) => item.id === itemId));
  if (group) {
    return group.label;
  }
  return listAdministrationNavItems().some((item) => item.id === itemId) ? "Administration" : null;
}

export function AdminShellHeader({ onOpenMenu }: AdminShellHeaderProps) {
  const { user } = useAuth();
  const { menu } = usePresentation();
  const navGroups = useAdminNav(user);
  const location = useLocation();
  const current = useMemo(() => findNavItemByPath(location.pathname), [location.pathname]);
  const section = current ? findSectionLabel(current.id) : null;
  const canPos = hasPermission(user, "sales.create") || hasPermission(user, "cash.session");
  // Le bouton caisse vit dans la barre latérale ; l'en-tête le reprend pour les menus sans colonne.
  const showHeaderPos = canPos && location.pathname !== "/pos" && (menu === "top" || menu === "rail" || menu === "atelier");

  const ratesQuery = useQuery({
    queryKey: ["exchange-rates", "current"],
    queryFn: fetchCurrentExchangeRates,
    staleTime: LIVE_SYNC_STALE_TIME_MS,
  });

  const encRate = ratesQuery.data?.encaissement?.rate ?? DEFAULT_ENCAISSEMENT_CDF_PER_USD;
  const pageLabel = current?.label ?? "Administration";

  return (
    <header className="sticky top-0 z-30 shrink-0 border-b border-line bg-surface">
      <div className="flex h-15 items-center justify-between gap-3 px-3 sm:px-4 lg:px-8">
        <div className="flex min-w-0 flex-1 items-center gap-2 lg:gap-6">
          <button
            type="button"
            className="grid size-10 place-items-center rounded-control text-fg-strong hover:bg-wash lg:hidden"
            onClick={onOpenMenu}
            aria-label="Ouvrir le menu"
          >
            <MenuIcon />
          </button>
          <Link to="/admin" className={`w-28 shrink-0 ${menu === "top" ? "" : "lg:hidden"}`} aria-label="Accueil Eyano">
            <EyanoLogo compact />
          </Link>
          {menu === "top" ? <span className="mx-2 hidden h-6 w-px bg-line lg:block" aria-hidden /> : null}
          <nav aria-label="Fil d’Ariane" className="hidden min-w-0 items-center gap-2 text-sm lg:flex">
            {section && section !== pageLabel ? (
              <>
                <span className="truncate text-fg-muted">{section}</span>
                <span className="text-fg-subtle" aria-hidden>
                  /
                </span>
              </>
            ) : null}
            <span className="truncate font-semibold text-fg-strong" aria-current="page">
              {pageLabel}
            </span>
          </nav>
          <div className="ml-auto flex min-w-0 flex-1 justify-end md:ml-0 md:justify-start lg:max-w-sm">
            <CommandPalette groups={navGroups} />
          </div>
        </div>
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          <p
            className="hidden rounded-control border border-line px-2.5 py-1.5 text-[0.8125rem] text-fg-muted tabular-nums md:block"
            title="Taux d’encaissement en vigueur"
          >
            1 USD = <strong className="font-semibold text-fg-strong">{formatCdfPerUsd(encRate)}</strong> CDF
          </p>
          {showHeaderPos ? (
            <Link to="/pos" className={buttonClassName({ variant: "signal", size: "sm", className: "hidden sm:inline-flex" })}>
              Caisse POS
            </Link>
          ) : null}
          <AdminLiveSyncIndicator />
          <AdminStockAlertsBell />
          <SessionActions variant="cluster" onLight />
        </div>
      </div>
    </header>
  );
}

function MenuIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M4 7h16M4 12h16M4 17h10" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
