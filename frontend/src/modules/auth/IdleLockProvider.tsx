import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { EyanoLogo } from "../../components/EyanoLogo";
import { ApiError } from "../../lib/api/errors";
import { useBranding } from "../branding/BrandingProvider";
import { ThemePicker } from "../theme/ThemeProvider";
import { useAuth } from "./AuthProvider";
import { TwoFactorCodeForm } from "./TwoFactorCodeForm";

const ACTIVITY_EVENTS: Array<keyof WindowEventMap> = [
  "mousedown",
  "mousemove",
  "keydown",
  "touchstart",
  "scroll",
  "wheel",
  "pointerdown",
];

type IdleLockProviderProps = {
  children: ReactNode;
};

export function IdleLockProvider({ children }: IdleLockProviderProps) {
  const { user, login, completeTwoFactor } = useAuth();
  const { branding } = useBranding();
  const [locked, setLocked] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const lastActivityRef = useRef(Date.now());

  const idleMinutes = branding.idleLockMinutes;
  const enabled = Boolean(user) && idleMinutes > 0;

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const armTimer = useCallback(() => {
    clearTimer();
    if (!enabled || locked) {
      return;
    }
    const delayMs = idleMinutes * 60_000;
    timerRef.current = window.setTimeout(() => {
      setLocked(true);
      setPassword("");
      setError(null);
      setChallengeToken(null);
    }, delayMs);
  }, [clearTimer, enabled, idleMinutes, locked]);

  const noteActivity = useCallback(() => {
    if (!enabled || locked) {
      return;
    }
    const now = Date.now();
    if (now - lastActivityRef.current < 1000) {
      return;
    }
    lastActivityRef.current = now;
    armTimer();
  }, [armTimer, enabled, locked]);

  useEffect(() => {
    if (!enabled) {
      clearTimer();
      setLocked(false);
      return;
    }
    armTimer();
    for (const eventName of ACTIVITY_EVENTS) {
      window.addEventListener(eventName, noteActivity, { passive: true });
    }
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        noteActivity();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimer();
      for (const eventName of ACTIVITY_EVENTS) {
        window.removeEventListener(eventName, noteActivity);
      }
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [armTimer, clearTimer, enabled, noteActivity]);

  useEffect(() => {
    if (!user) {
      setLocked(false);
      setPassword("");
      setError(null);
    }
  }, [user]);

  async function onUnlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) {
      return;
    }
    setError(null);
    setPending(true);
    try {
      const result = await login(user.email, password);
      setPassword("");
      if (result.status === "two-factor") {
        setChallengeToken(result.challengeToken);
        return;
      }
      unlock();
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(caught.message);
      } else {
        setError("Impossible de déverrouiller la session.");
      }
    } finally {
      setPending(false);
    }
  }

  function unlock() {
    setChallengeToken(null);
    setLocked(false);
    lastActivityRef.current = Date.now();
    armTimer();
  }

  async function onVerifyCode(code: string) {
    if (!challengeToken) {
      return;
    }
    setError(null);
    setPending(true);
    try {
      await completeTwoFactor(challengeToken, code);
      unlock();
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === "TWO_FACTOR_CHALLENGE_INVALID") {
        setChallengeToken(null);
      }
      setError(caught instanceof ApiError ? caught.message : "Impossible de déverrouiller la session.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      {children}
      {locked && user ? (
        <div className="fixed inset-0 z-[300] flex flex-col items-center justify-center bg-[var(--eyano-page)] p-6">
          <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
            <ThemePicker />
          </div>

          <div className="relative z-10 w-full max-w-md space-y-5 rounded-panel border border-[var(--eyano-line)] bg-[var(--eyano-card)] p-8 shadow-float">
            <div className="flex flex-col items-center gap-3 text-center">
              <EyanoLogo className="max-w-[10rem]" />
              <div className="space-y-1">
                <h1 className="font-wide text-[1.75rem] leading-tight font-[650] tracking-[-0.01em] text-fg-strong sm:text-[2rem]">Session verrouillée</h1>
                <p className="text-sm text-[var(--eyano-muted)]">
                  {user.firstName} {user.lastName} —{" "}
                  {challengeToken
                    ? "saisissez le code de votre application d’authentification."
                    : "saisissez votre mot de passe pour continuer."}
                </p>
              </div>
            </div>

            {challengeToken ? (
              <TwoFactorCodeForm
                onSubmit={(code) => void onVerifyCode(code)}
                pending={pending}
                error={error}
                submitLabel="Déverrouiller"
                onCancel={() => {
                  setChallengeToken(null);
                  setError(null);
                }}
                cancelLabel="Retour au mot de passe"
              />
            ) : null}

            {error && !challengeToken ? (
              <div className="rounded-control border border-danger/25 bg-danger-soft p-3 text-xs text-danger" role="alert">
                {error}
              </div>
            ) : null}

            <form className={challengeToken ? "hidden" : "space-y-4"} onSubmit={onUnlock}>
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[var(--eyano-muted)]">Mot de passe</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  autoFocus
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="w-full rounded-panel border border-[var(--eyano-line)] bg-[var(--eyano-soft)] px-3.5 py-2.5 text-sm text-[var(--eyano-text)] outline-none transition placeholder:text-[var(--eyano-faint)] focus:border-ink focus:bg-[var(--eyano-card)] focus:ring-4 focus:ring-focus/20"
                />
              </label>
              <button
                type="submit"
                disabled={pending}
                className="flex w-full items-center justify-center rounded-panel bg-ink px-4 py-3 text-sm font-semibold text-on-ink transition-colors hover:bg-ink-hover disabled:cursor-wait disabled:opacity-70"
              >
                {pending ? "Déverrouillage…" : "Déverrouiller"}
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
