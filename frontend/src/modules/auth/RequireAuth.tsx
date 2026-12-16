import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "./AuthProvider";
import { TWO_FACTOR_PATH } from "./two-factor-paths";

export function RequireAuth() {
  const { user, ready } = useAuth();
  const location = useLocation();

  if (!ready) {
    return (
      <div className="grid min-h-dvh place-items-center bg-sunken text-sm text-fg-subtle">
        Restauration de la session…
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  // Rôle soumis à la double authentification, pas encore activée : seule la page d'activation est ouverte.
  if (user.twoFactor.required && !user.twoFactor.enabled && location.pathname !== TWO_FACTOR_PATH) {
    return <Navigate to={TWO_FACTOR_PATH} replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
}
