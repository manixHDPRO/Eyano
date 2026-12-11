import { useState } from "react";
import type { FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { EyanoLogo } from "../../components/EyanoLogo";
import { EYANO_AUTH_PANEL_SRC } from "../../lib/brand";
import { ApiError } from "../../lib/api/errors";
import { resolvePostLoginPath } from "../../lib/api/auth";
import { useBranding } from "../branding/BrandingProvider";
import { ThemePicker } from "../theme/ThemeProvider";
import { useAuth } from "./AuthProvider";

export function LoginPage() {
  const { user, ready, login, logout } = useAuth();
  const { branding, documentImageSrc } = useBranding();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [switchingUser, setSwitchingUser] = useState(false);

  const from = (location.state as { from?: string } | null)?.from;
  const showSessionChooser = Boolean(user) && !switchingUser;
  const panelSrc = documentImageSrc ?? EYANO_AUTH_PANEL_SRC;
  const brandName = branding.legalName || "Eyano";

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    try {
      if (user) {
        await logout();
      }
      const connected = await login(email, password);
      setSwitchingUser(false);
      navigate(resolvePostLoginPath(connected, from), { replace: true });
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(caught.message);
      } else {
        setError("Impossible de se connecter pour le moment.");
      }
    } finally {
      setPending(false);
    }
  }

  async function onSwitchUser() {
    setError(null);
    setPending(true);
    try {
      await logout();
      setSwitchingUser(true);
      setEmail("");
      setPassword("");
    } catch {
      setError("Déconnexion impossible. Réessayez.");
    } finally {
      setPending(false);
    }
  }

  if (!ready) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--eyano-page)] text-sm text-[var(--eyano-muted)]">
        Restauration de la session…
      </div>
    );
  }

  return (
    <div className="relative grid min-h-dvh bg-[var(--eyano-page)] lg:grid-cols-2">
      <aside className="relative min-h-[42vh] overflow-hidden bg-white lg:min-h-dvh">
        <img
          src={panelSrc}
          alt={brandName}
          className="absolute inset-0 size-full object-cover object-center [animation:eyano-auth-rise_700ms_ease-out]"
          decoding="async"
          fetchPriority="high"
        />
      </aside>

      <section className="relative flex flex-col justify-center px-6 py-10 sm:px-10 lg:px-14 xl:px-20">
        <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
          <ThemePicker />
        </div>

        <div className="mx-auto w-full max-w-md space-y-7 animate-[eyano-auth-rise_650ms_ease-out]">
          <div className="space-y-3">
            <EyanoLogo className="max-w-[11rem]" />
            <h1 className="sr-only">{brandName}</h1>
            <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-[var(--eyano-muted)]">
              Gestion commerciale &amp; logistique
            </p>
          </div>

          {showSessionChooser && user ? (
            <div className="space-y-3">
              <p className="rounded-xl border border-[var(--eyano-line)] bg-[var(--eyano-soft)] px-3.5 py-2.5 text-xs text-[var(--eyano-muted)]">
                Session active :{" "}
                <span className="font-medium text-[var(--eyano-text)]">
                  {user.firstName} {user.lastName}
                </span>{" "}
                ({user.role.name}). Un seul compte à la fois sur ce navigateur.
              </p>
              {error ? (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700" role="alert">
                  {error}
                </div>
              ) : null}
              <button
                type="button"
                disabled={pending}
                onClick={() => navigate(resolvePostLoginPath(user, from), { replace: true })}
                className="flex w-full items-center justify-center rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-wait disabled:opacity-70"
              >
                Continuer cette session
              </button>
              <button
                type="button"
                disabled={pending}
                onClick={() => void onSwitchUser()}
                className="flex w-full items-center justify-center rounded-xl border border-[var(--eyano-line)] bg-[var(--eyano-card)] px-4 py-3 text-sm font-semibold text-[var(--eyano-text)] transition-colors hover:bg-[var(--eyano-soft)] disabled:cursor-wait disabled:opacity-70"
              >
                {pending ? "Déconnexion…" : "Changer d’utilisateur"}
              </button>
            </div>
          ) : (
            <>
              {switchingUser ? (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                  Session précédente fermée. Connectez le nouvel utilisateur.
                </p>
              ) : null}

              {error ? (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700" role="alert">
                  {error}
                </div>
              ) : null}

              <form className="space-y-4" onSubmit={onSubmit}>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--eyano-muted)]">E-mail</span>
                  <input
                    type="email"
                    autoComplete="username"
                    required
                    placeholder="Entrez votre e-mail"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    className="w-full rounded-xl border border-[var(--eyano-line)] bg-[var(--eyano-soft)] px-3.5 py-2.5 text-sm text-[var(--eyano-text)] outline-none transition placeholder:text-[var(--eyano-faint)] focus:border-slate-400 focus:bg-[var(--eyano-card)] focus:ring-4 focus:ring-slate-900/10"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-[var(--eyano-muted)]">Mot de passe</span>
                  <input
                    type="password"
                    autoComplete="current-password"
                    required
                    placeholder="Entrez votre mot de passe"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="w-full rounded-xl border border-[var(--eyano-line)] bg-[var(--eyano-soft)] px-3.5 py-2.5 text-sm text-[var(--eyano-text)] outline-none transition placeholder:text-[var(--eyano-faint)] focus:border-slate-400 focus:bg-[var(--eyano-card)] focus:ring-4 focus:ring-slate-900/10"
                  />
                </label>
                <button
                  type="submit"
                  disabled={pending}
                  className="flex w-full items-center justify-center rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-wait disabled:opacity-70"
                >
                  {pending ? "Connexion…" : "Se connecter"}
                </button>
              </form>
            </>
          )}

          <div className="space-y-1 border-t border-[var(--eyano-line)] pt-4 text-xs text-[var(--eyano-muted)]">
            <div>Séparation stricte des stocks par boutique</div>
            <div>Contrôle des prix, remises et taux de change USD/CDF</div>
          </div>
        </div>
      </section>
    </div>
  );
}
