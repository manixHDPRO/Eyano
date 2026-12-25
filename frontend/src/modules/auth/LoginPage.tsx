import { useState } from "react";
import type { FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { EyanoLogo } from "../../components/EyanoLogo";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { FormField } from "../../components/ui/FormField";
import { fieldClassName, inputClassName } from "../../components/ui/form-styles";
import { EYANO_AUTH_PANEL_SRC } from "../../lib/brand";
import { ApiError } from "../../lib/api/errors";
import { resolvePostLoginPath } from "../../lib/api/auth";
import { useBranding } from "../branding/BrandingProvider";
import { ThemePicker } from "../theme/ThemeProvider";
import { useAuth } from "./AuthProvider";
import { TwoFactorCodeForm } from "./TwoFactorCodeForm";

export function LoginPage() {
  const { user, ready, login, completeTwoFactor, logout } = useAuth();
  const { branding, documentImageSrc } = useBranding();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [switchingUser, setSwitchingUser] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  /**
   * Champs en lecture seule tant que la personne n'a pas cliqué dedans : le navigateur
   * ne peut pas y remettre les identifiants enregistrés du dernier caissier (poste partagé).
   */
  const [fieldsUnlocked, setFieldsUnlocked] = useState(false);
  const unlockFields = () => setFieldsUnlocked(true);
  /** Mot de passe accepté, code de vérification attendu. */
  const [challengeToken, setChallengeToken] = useState<string | null>(null);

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
      const result = await login(email, password);
      if (result.status === "two-factor") {
        setChallengeToken(result.challengeToken);
        return;
      }
      setSwitchingUser(false);
      navigate(resolvePostLoginPath(result.user, from), { replace: true });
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

  async function onVerifyCode(code: string) {
    if (!challengeToken) {
      return;
    }
    setError(null);
    setPending(true);
    try {
      const connected = await completeTwoFactor(challengeToken, code);
      setChallengeToken(null);
      setSwitchingUser(false);
      navigate(resolvePostLoginPath(connected, from), { replace: true });
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "TWO_FACTOR_CHALLENGE_INVALID") {
        // Délai de 5 minutes dépassé : retour au mot de passe.
        setChallengeToken(null);
        setPassword("");
      }
      setError(caught instanceof ApiError ? caught.message : "Vérification impossible pour le moment.");
    } finally {
      setPending(false);
    }
  }

  function onCancelCode() {
    setChallengeToken(null);
    setPassword("");
    setError(null);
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
      <div className="flex min-h-dvh items-center justify-center bg-page text-sm text-fg-muted" role="status">
        Restauration de la session…
      </div>
    );
  }

  return (
    <div className="grid min-h-dvh bg-page lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="ey-nav-ink relative flex flex-col overflow-hidden bg-nav px-6 py-6 text-nav-fg sm:px-10 lg:min-h-dvh lg:px-12 lg:py-10">
        <div className="relative flex items-center justify-between gap-4">
          <span className="block w-32 sm:w-36">
            <EyanoLogo tone="onDark" />
          </span>
          <span className="hidden text-xs font-medium text-nav-muted sm:block">Gestion commerciale et logistique</span>
        </div>

        <div className="relative my-8 flex flex-1 items-center justify-center lg:my-10">
          <figure className="eyano-auth-card w-full max-w-[17rem] sm:max-w-xs lg:max-w-sm">
            <div className="overflow-hidden rounded-dialog bg-surface shadow-float ring-1 ring-white/10">
              <img
                src={panelSrc}
                alt={brandName}
                className="aspect-square size-full object-cover"
                decoding="async"
                fetchPriority="high"
              />
            </div>
            <figcaption className="mt-4 text-center text-sm text-nav-muted">
              Espace de gestion <span className="font-semibold text-nav-strong">{brandName}</span>
            </figcaption>
          </figure>
        </div>

        <svg
          className="relative -mx-6 mb-6 hidden h-14 w-[calc(100%+3rem)] text-signal sm:-mx-10 sm:w-[calc(100%+5rem)] lg:-mx-12 lg:block lg:w-[calc(100%+6rem)]"
          viewBox="0 0 600 56"
          preserveAspectRatio="none"
          fill="none"
          aria-hidden
        >
          <path d="M0 52C170 14 390 4 600 10" stroke="currentColor" strokeWidth="5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        </svg>

        <ul className="relative hidden gap-x-6 gap-y-2 text-[0.8125rem] text-nav-fg lg:grid lg:grid-cols-2">
          <li className="flex items-center gap-2">
            <Dot /> Stocks séparés par boutique
          </li>
          <li className="flex items-center gap-2">
            <Dot /> Caisse en USD et en CDF
          </li>
          <li className="flex items-center gap-2">
            <Dot /> Transferts depuis l’entrepôt central
          </li>
          <li className="flex items-center gap-2">
            <Dot /> Prix, remises et taux contrôlés
          </li>
        </ul>
      </aside>

      <section className="relative flex flex-col px-6 py-8 sm:px-10 lg:px-16 xl:px-24">
        <div className="flex justify-end">
          <ThemePicker />
        </div>

        <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10 eyano-auth-card">
          <h1 className="font-wide text-[2rem] leading-tight font-[650] tracking-[-0.01em] text-fg-strong">
            {challengeToken ? "Vérification" : showSessionChooser ? "Bon retour" : "Connexion"}
          </h1>
          <p className="mt-2 text-[0.9375rem] leading-relaxed text-fg-muted">
            {challengeToken
              ? `Ouvrez votre application d’authentification et saisissez le code affiché pour ${brandName}.`
              : showSessionChooser
                ? "Une session est déjà ouverte sur ce navigateur."
                : `Accédez à votre espace ${brandName} avec vos identifiants.`}
          </p>

          <div className="mt-8 flex flex-col gap-4">
            {challengeToken ? (
              <>
                <p className="flex items-center gap-2 rounded-control bg-sunken px-3 py-2 text-[0.8125rem] text-fg-muted">
                  <ShieldIcon />
                  <span className="min-w-0 truncate">
                    Mot de passe accepté pour <span className="font-medium text-fg">{email}</span>
                  </span>
                </p>
                <TwoFactorCodeForm onSubmit={(code) => void onVerifyCode(code)} pending={pending} error={error} onCancel={onCancelCode} />
              </>
            ) : showSessionChooser && user ? (
              <>
                <div className="flex items-center gap-3 rounded-panel border border-line bg-surface p-4">
                  <span className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-sm font-bold text-on-ink">
                    {`${user.firstName.charAt(0)}${user.lastName.charAt(0)}`.toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-fg-strong">
                      {user.firstName} {user.lastName}
                    </p>
                    <p className="truncate text-[0.8125rem] text-fg-muted">{user.role.name}</p>
                  </div>
                </div>
                <p className="text-xs text-fg-muted">Un seul compte peut être connecté à la fois sur ce navigateur.</p>
                {error ? <Alert tone="error">{error}</Alert> : null}
                <Button
                  size="lg"
                  disabled={pending}
                  onClick={() => navigate(resolvePostLoginPath(user, from), { replace: true })}
                  className="w-full"
                >
                  Continuer avec ce compte
                </Button>
                <Button size="lg" variant="secondary" loading={pending} onClick={() => void onSwitchUser()} className="w-full">
                  {pending ? "Déconnexion…" : "Changer d’utilisateur"}
                </Button>
              </>
            ) : (
              <>
                {switchingUser ? <Alert tone="warning">Session précédente fermée. Connectez le nouvel utilisateur.</Alert> : null}
                {error ? <Alert tone="error">{error}</Alert> : null}

                <form className="flex flex-col gap-4" onSubmit={onSubmit} autoComplete="off">
                  <FormField label="Adresse e-mail" htmlFor="login-email">
                    <input
                      id="login-email"
                      type="email"
                      name="eyano-login-id"
                      autoComplete="off"
                      readOnly={!fieldsUnlocked}
                      onFocus={unlockFields}
                      onPointerDown={unlockFields}
                      required
                      placeholder="nom@entreprise.com"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      className={`${inputClassName} h-11`}
                    />
                  </FormField>
                  <FormField label="Mot de passe" htmlFor="login-password">
                    <span className="relative mt-1.5 block">
                      <input
                        id="login-password"
                        type={showPassword ? "text" : "password"}
                        name="eyano-login-secret"
                        autoComplete="new-password"
                        readOnly={!fieldsUnlocked}
                        onFocus={unlockFields}
                        onPointerDown={unlockFields}
                        required
                        placeholder="Votre mot de passe"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        className={`${fieldClassName} w-full pr-12`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((value) => !value)}
                        aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                        aria-pressed={showPassword}
                        className="absolute top-1/2 right-1 grid size-9 -translate-y-1/2 place-items-center rounded-control text-fg-muted hover:bg-wash hover:text-fg-strong"
                      >
                        <EyeIcon off={showPassword} />
                      </button>
                    </span>
                  </FormField>
                  <Button type="submit" size="lg" loading={pending} className="mt-2 w-full">
                    {pending ? "Connexion…" : "Se connecter"}
                  </Button>
                </form>
              </>
            )}
          </div>
        </div>

        <p className="text-center text-xs text-fg-subtle lg:text-left">Eyano, gestion commerciale, stocks et caisse.</p>
      </section>
    </div>
  );
}

function ShieldIcon() {
  return (
    <svg className="size-4 shrink-0 text-success" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6l7-3z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M8.8 12.2l2.2 2.2 4.2-4.4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Dot() {
  return <span className="size-1.5 shrink-0 rounded-full bg-signal" aria-hidden />;
}

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg className="size-[18px]" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.7" />
      {off ? <path d="M4 4l16 16" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /> : null}
    </svg>
  );
}
