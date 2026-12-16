import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  fetchCurrentUser,
  login as loginRequest,
  logout as logoutRequest,
  verifyLoginCode,
} from "../../lib/api/auth";
import { restoreSession } from "../../lib/api/client";
import { onAccessTokenCleared } from "../../lib/auth/session-store";
import type { AuthUser } from "../../lib/api/types";

/** Mot de passe accepté : session ouverte, ou code de vérification attendu (double authentification). */
export type LoginResult =
  | { status: "signed-in"; user: AuthUser }
  | { status: "two-factor"; challengeToken: string; expiresIn: number };

type AuthContextValue = {
  user: AuthUser | null;
  ready: boolean;
  login: (email: string, password: string) => Promise<LoginResult>;
  /** Deuxième étape de connexion : code de l'application ou code de secours. */
  completeTwoFactor: (challengeToken: string, code: string) => Promise<AuthUser>;
  /** Relit le compte connecté (après activation ou désactivation de la double authentification). */
  reloadUser: () => Promise<AuthUser | null>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

type AuthProviderProps = {
  children: ReactNode;
};

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const unsubscribe = onAccessTokenCleared(() => setUser(null));
    let cancelled = false;

    void (async () => {
      try {
        const token = await restoreSession();
        if (!token) {
          return;
        }
        const me = await fetchCurrentUser();
        if (!cancelled) {
          setUser(me);
        }
      } catch {
        if (!cancelled) {
          setUser(null);
        }
      } finally {
        if (!cancelled) {
          setReady(true);
        }
      }
    })();

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<LoginResult> => {
    const result = await loginRequest(email, password);
    if ("twoFactorRequired" in result) {
      return { status: "two-factor", challengeToken: result.challengeToken, expiresIn: result.expiresIn };
    }
    setUser(result.user);
    return { status: "signed-in", user: result.user };
  }, []);

  const completeTwoFactor = useCallback(async (challengeToken: string, code: string) => {
    const session = await verifyLoginCode(challengeToken, code);
    setUser(session.user);
    return session.user;
  }, []);

  const reloadUser = useCallback(async () => {
    try {
      const me = await fetchCurrentUser();
      setUser(me);
      return me;
    } catch {
      return null;
    }
  }, []);

  const logout = useCallback(async () => {
    await logoutRequest();
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      ready,
      login,
      completeTwoFactor,
      reloadUser,
      logout,
    }),
    [user, ready, login, completeTwoFactor, reloadUser, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth doit être utilisé dans AuthProvider.");
  }
  return context;
}
