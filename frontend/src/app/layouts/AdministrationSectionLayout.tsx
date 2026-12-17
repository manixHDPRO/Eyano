import { Outlet, useLocation } from "react-router-dom";
import { isAdministrationSectionPath } from "../../lib/navigation/admin-nav";
import { AdministrationSubtabs } from "../../modules/administration/AdministrationSubtabs";

export function AdministrationSectionLayout() {
  const { pathname } = useLocation();
  const showHub = isAdministrationSectionPath(pathname);

  if (!showHub) {
    return <Outlet />;
  }

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div>
          <h1 className="font-wide text-[1.75rem] leading-tight font-[650] tracking-[-0.01em] text-fg-strong sm:text-[2rem]">Administration & Paramètres</h1>
          <p className="mt-0.5 text-sm text-fg-muted">
            Boutiques, entrepôt, rôles et permissions, paramétrage central et traçabilité complète.
          </p>
        </div>
        <AdministrationSubtabs />
      </div>
      <Outlet />
    </div>
  );
}