import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { Alert } from "../../components/ui/Alert";
import { inputClassName } from "../../components/ui/FormField";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { fetchPermissionsCatalog } from "../../lib/api/permissions";
import { fetchRoles } from "../../lib/api/roles";
import { permissionModuleLabel, sortRolesForDisplay } from "./user-display";
import { groupPermissionsByModule } from "./role-permissions-shared";
import { RolePermissionsForm } from "./RolePermissionsForm";

export function PermissionsSection() {
  const [searchParams, setSearchParams] = useSearchParams();
  const permissionRoleId = searchParams.get("permissionRoleId") ?? "";

  const rolesQuery = useQuery({
    queryKey: ["roles"],
    queryFn: fetchRoles,
  });

  const catalogQuery = useQuery({
    queryKey: ["permissions-catalog"],
    queryFn: fetchPermissionsCatalog,
  });

  const roles = sortRolesForDisplay(rolesQuery.data?.items ?? []);
  const selectedRole = roles.find((role) => role.id === permissionRoleId) ?? roles[0];

  useEffect(() => {
    if (roles.length === 0 || permissionRoleId) {
      return;
    }
    const next = new URLSearchParams(searchParams);
    next.set("tab", "permissions");
    next.set("permissionRoleId", roles[0].id);
    setSearchParams(next, { replace: true });
  }, [roles, permissionRoleId, searchParams, setSearchParams]);

  const catalogError = catalogQuery.isError
    ? formatApiErrorMessage(catalogQuery.error, "Chargement du catalogue impossible.")
    : null;
  const rolesError = rolesQuery.isError
    ? formatApiErrorMessage(rolesQuery.error, "Chargement des rôles impossible.")
    : null;

  const catalogByModule = useMemo(
    () => groupPermissionsByModule(catalogQuery.data?.items ?? []),
    [catalogQuery.data?.items],
  );

  function selectRole(nextId: string) {
    const next = new URLSearchParams(searchParams);
    next.set("tab", "permissions");
    if (nextId) {
      next.set("permissionRoleId", nextId);
    } else {
      next.delete("permissionRoleId");
    }
    setSearchParams(next, { replace: true });
  }

  return (
    <div className="space-y-4">
      <section className="rounded-panel border border-line bg-surface px-5 py-4">
        <h2 className="text-sm font-semibold text-fg-strong">Catalogue des permissions</h2>
        <p className="mt-1 max-w-2xl text-sm text-fg-muted">
          Référentiel des droits applicatifs, regroupés par domaine. Sélectionnez un rôle pour ajuster les permissions
          accordées aux comptes qui en héritent.
        </p>
        {catalogQuery.data ? (
          <p className="mt-2 text-xs text-fg-muted">
            {catalogQuery.data.items.length} permission{catalogQuery.data.items.length > 1 ? "s" : ""} répartie
            {catalogQuery.data.items.length > 1 ? "s" : ""} sur {catalogByModule.size} module
            {catalogByModule.size > 1 ? "s" : ""}
          </p>
        ) : null}
      </section>

      {catalogError ? <Alert tone="error">{catalogError}</Alert> : null}
      {rolesError ? <Alert tone="error">{rolesError}</Alert> : null}

      {!catalogQuery.isLoading && catalogByModule.size > 0 ? (
        <section className="rounded-panel border border-line bg-surface p-4">
          <h3 className="text-xs font-medium text-fg-muted">Vue d’ensemble</h3>
          <ul className="mt-3 flex flex-wrap gap-2">
            {[...catalogByModule.entries()].map(([module, items]) => (
              <li
                key={module}
                className="rounded-control border border-line bg-sunken px-2.5 py-1.5 text-xs text-fg"
              >
                <span className="font-medium text-fg-strong">{permissionModuleLabel(module)}</span>
                <span className="ml-1 tabular-nums text-fg-muted">({items.length})</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="rounded-panel border border-line bg-surface p-4">
        <label className="block max-w-md">
          <span className="text-xs font-medium text-fg-muted">Rôle à configurer</span>
          <select
            value={selectedRole?.id ?? ""}
            onChange={(event) => selectRole(event.target.value)}
            disabled={rolesQuery.isLoading || roles.length === 0}
            className={inputClassName}
          >
            {roles.length === 0 ? <option value="">Aucun rôle</option> : null}
            {roles.map((role) => (
              <option key={role.id} value={role.id}>
                {role.name} ({role.permissionCount} droits)
              </option>
            ))}
          </select>
        </label>
      </section>

      {rolesQuery.isLoading ? (
        <p className="rounded-panel border border-line bg-surface px-4 py-12 text-center text-sm text-fg-muted">
          Chargement…
        </p>
      ) : selectedRole ? (
        <RolePermissionsForm key={selectedRole.id} role={selectedRole} layout="page" />
      ) : (
        <p className="rounded-panel border border-dashed border-line-strong bg-surface px-6 py-12 text-center text-sm text-fg-muted">
          Aucun rôle disponible.
        </p>
      )}
    </div>
  );
}