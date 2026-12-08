import { Navigate, Outlet } from "react-router-dom";
import { canAccessAdmin } from "../../lib/navigation/admin-access";
import { useAuth } from "./AuthProvider";

export function RequireAdminAccess() {
  const { user, ready } = useAuth();

  if (!ready) {
    return (
      <div className="grid min-h-dvh place-items-center bg-slate-50 text-sm text-slate-400">
        Restauration de la session…
      </div>
    );
  }

  if (!user || !canAccessAdmin(user)) {
    // Ne pas propager `from=/admin` : sinon une reconnexion admin peut rester piégée sur /pos.
    return <Navigate to="/pos" replace />;
  }

  return <Outlet />;
}
