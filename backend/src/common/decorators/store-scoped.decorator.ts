import { SetMetadata } from "@nestjs/common";

export const STORE_SCOPE_KEY = "eyano:store_scope";

export type StoreScopeSource = "query" | "param" | "body";

/**
 * Comportement du garde (PermissionsGuard, phases 2+) selon le mode :
 *
 * | Mode | storeId absent/vide | storeId interdit | storeId autorisé |
 * |------|---------------------|------------------|------------------|
 * | cross-store-only (défaut) | Passe : filtre implicite côté service | 403 STORE_SCOPE_DENIED | Passe |
 * | optional | Idem cross-store-only (sémantique « liste multi-boutiques ») | 403 | Passe |
 * | require-explicit | 400 STORE_SCOPE_REQUIRED (phase 2) | 403 | Passe |
 *
 * Le décorateur ne filtre pas les données : il contrôle uniquement les paramètres explicites.
 * Les services appliquent `resolveStoreIdsForList` pour le périmètre implicite.
 */
export type StoreScopeMode = "cross-store-only" | "optional" | "require-explicit";

export type StoreScopeMeta = {
  source: StoreScopeSource;
  key: string;
  mode: StoreScopeMode;
};

/** Vérifie que `storeId` appartient au périmètre de l'utilisateur (sauf rôles globaux). */
export const StoreScoped = (
  source: StoreScopeSource,
  key = "storeId",
  mode: StoreScopeMode = "cross-store-only",
) => SetMetadata(STORE_SCOPE_KEY, { source, key, mode } satisfies StoreScopeMeta);