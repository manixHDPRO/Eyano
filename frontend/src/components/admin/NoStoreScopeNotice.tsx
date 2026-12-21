import { Link } from "react-router-dom";
import { hasPermission } from "../../lib/auth/permissions";
import { useScopeStores } from "../../lib/stores/useScopeStores";
import { useAuth } from "../../modules/auth/AuthProvider";

/**
 * Compte limité à ses boutiques affectées, mais sans aucune boutique : ventes, caisses, stocks
 * et rapports restent vides. On l'explique au lieu d'afficher des zéros sans raison.
 */
export function NoStoreScopeNotice() {
  const { user } = useAuth();
  const scope = useScopeStores();
  if (!scope.data || scope.data.allStores || scope.data.items.length > 0) {
    return null;
  }
  const canFix = hasPermission(user, "users.manage");

  return (
    <div className="mb-6 rounded-panel border border-warn/30 bg-warn-soft px-5 py-4 text-[0.875rem] leading-relaxed text-fg" role="status">
      <p className="font-semibold text-fg-strong">Votre compte n’est rattaché à aucune boutique.</p>
      <p className="mt-1">
        Les ventes, caisses, stocks et rapports restent vides : ce rôle ne voit que les boutiques qui lui sont
        affectées.{" "}
        {canFix ? (
          <>
            Affectez des boutiques dans{" "}
            <Link to={`/admin/users/${user?.id}`} className="font-semibold text-fg-strong underline underline-offset-4">
              votre fiche utilisateur
            </Link>
            .
          </>
        ) : (
          "Demandez à un administrateur de vous affecter une ou plusieurs boutiques (Utilisateurs & Rôles)."
        )}
      </p>
    </div>
  );
}
