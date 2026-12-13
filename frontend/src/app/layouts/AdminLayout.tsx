import { useEffect, useState } from "react";
import { Link, Outlet, useLocation } from "react-router-dom";
import { AdminAtelierNav, AdminRailNav, AdminTopNav } from "../../components/admin/AdminMenuVariants";
import { AdminShellHeader } from "../../components/admin/AdminShellHeader";
import { AdminSidebarNav } from "../../components/admin/AdminSidebarNav";
import { EyanoLogo } from "../../components/EyanoLogo";
import { buttonClassName } from "../../components/ui/button-styles";
import { hasPermission } from "../../lib/auth/permissions";
import { useAdminNav } from "../../lib/navigation/useAdminNav";
import { useAuth } from "../../modules/auth/AuthProvider";
import { usePresentation } from "../../modules/presentation/PresentationProvider";
import type { MenuModelId } from "../../modules/presentation/presentation";

export function AdminLayout() {
  const { user } = useAuth();
  const { menu } = usePresentation();
  const navGroups = useAdminNav(user);
  const canPos = hasPermission(user, "sales.create") || hasPermission(user, "cash.session");
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const closeMobile = () => setMobileOpen(false);

  return (
    <div
      data-menu={menu}
      className={`admin-shell min-h-dvh bg-page text-fg ${
        menu === "top" ? "" : "lg:grid lg:grid-cols-[auto_minmax(0,1fr)]"
      }`}
    >
      <DesktopMenu menu={menu} groups={navGroups} canPos={canPos} />

      <div
        className={`fixed inset-0 z-40 bg-slate-950/45 transition-opacity duration-200 motion-reduce:transition-none lg:hidden ${
          mobileOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
        aria-hidden
        onClick={closeMobile}
      />

      <aside
        aria-label="Menu"
        inert={!mobileOpen}
        className={`fixed inset-y-0 left-0 z-50 flex w-[min(18rem,86vw)] flex-col border-r border-line bg-surface shadow-float transition-transform duration-250 ease-out motion-reduce:transition-none lg:hidden ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <SidebarChrome groups={navGroups} canPos={canPos} onNavigate={closeMobile} onClose={closeMobile} />
      </aside>

      <div className="flex min-h-dvh min-w-0 flex-col">
        <AdminShellHeader onOpenMenu={() => setMobileOpen(true)} />
        {menu === "top" ? (
          <div className="hidden lg:block">
            <AdminTopNav groups={navGroups} />
          </div>
        ) : null}
        <main id="contenu" className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

function DesktopMenu({
  menu,
  groups,
  canPos,
}: {
  menu: MenuModelId;
  groups: ReturnType<typeof useAdminNav>;
  canPos: boolean;
}) {
  switch (menu) {
    case "top":
      return null;
    case "rail":
      return (
        <aside className="sticky top-0 hidden h-dvh border-r border-line bg-surface lg:flex">
          <AdminRailNav groups={groups} />
        </aside>
      );
    case "glace":
      return (
        <aside className="sticky top-0 hidden h-dvh p-3 lg:block">
          <div className="eyano-glass-panel flex h-full w-64 flex-col overflow-hidden rounded-[1.75rem]">
            <SidebarChrome groups={groups} canPos={canPos} />
          </div>
        </aside>
      );
    case "atelier":
      return (
        <aside className="sticky top-0 hidden h-dvh w-72 lg:flex">
          <AdminAtelierNav groups={groups} />
        </aside>
      );
    case "accordion":
      return (
        <aside className="sticky top-0 hidden h-dvh border-r border-line bg-surface lg:flex">
          <div className="w-64">
            <SidebarChrome groups={groups} canPos={canPos} />
          </div>
        </aside>
      );
    default: {
      const unknown: never = menu;
      return unknown;
    }
  }
}

function SidebarChrome({
  groups,
  canPos,
  onNavigate,
  onClose,
}: {
  groups: ReturnType<typeof useAdminNav>;
  canPos: boolean;
  onNavigate?: () => void;
  onClose?: () => void;
}) {
  const { pathname } = useLocation();
  return (
    <div className="flex h-full min-h-0 w-full flex-col px-3 pt-4 pb-3">
      <div className="flex shrink-0 items-center justify-between gap-2 px-1.5 pb-4">
        <Link to="/admin" onClick={onNavigate} className="block w-36 rounded-control" aria-label="Accueil Eyano">
          <EyanoLogo />
        </Link>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le menu"
            className="grid size-10 place-items-center rounded-control text-fg-muted hover:bg-wash hover:text-fg-strong"
          >
            <svg className="size-5" viewBox="0 0 24 24" fill="none" aria-hidden>
              <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain pr-0.5">
        <AdminSidebarNav groups={groups} onNavigate={onNavigate} />
      </div>
      {canPos && pathname !== "/pos" ? (
        <div className="shrink-0 border-t border-line pt-3">
          <Link to="/pos" onClick={onNavigate} className={buttonClassName({ variant: "signal", size: "lg", className: "w-full" })}>
            <svg className="size-[18px]" viewBox="0 0 24 24" fill="none" aria-hidden>
              <rect x="3" y="4" width="18" height="12" rx="2" stroke="currentColor" strokeWidth="2" />
              <path d="M7 20h10M12 16v4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            Ouvrir la caisse POS
          </Link>
        </div>
      ) : null}
    </div>
  );
}
