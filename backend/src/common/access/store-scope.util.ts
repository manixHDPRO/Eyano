import { HttpStatus } from "@nestjs/common";
import { ACCESS_ERROR, GLOBAL_SCOPE_ROLE_CODES } from "./access.constants";
import type { AccessContext } from "../types/access-context";
import type { AuthUser } from "../types/auth-user";
import type { StoreScopeMeta, StoreScopeMode } from "../decorators/store-scoped.decorator";
import type { AuthenticatedRequest } from "../types/authenticated-request";
import { ApiException } from "../exceptions/api.exception";

/** Nombre minimal de caractères pour un UUID (version pratique Eyano). */
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Résolution du périmètre boutique pour listes / agrégats.
 * - `global` : aucune restriction boutique (CENTRAL_ADMIN / SUPER_ADMIN).
 * - `filtered` : requêtes limitées aux `storeIds` (union assignée ou filtre explicite).
 */
export type StoreListScopeResolution =
  | { kind: "global" }
  | { kind: "filtered"; storeIds: readonly string[] };

export type ResolveStoreIdsOptions = {
  /** Si true, un `storeId` fourni mais malformé lève STORE_SCOPE_INVALID (phase 2 → 400). */
  rejectMalformed?: boolean;
};

/**
 * Normalise un paramètre `storeId` HTTP : trim, chaîne vide → undefined.
 * `null` et types non texte → undefined.
 */
export function normalizeStoreIdParameter(raw: unknown): string | undefined {
  if (typeof raw !== "string") {
    return undefined;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function isWellFormedStoreUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export type ParsedStoreIdParameter =
  | { status: "absent" }
  | { status: "ok"; storeId: string }
  | { status: "malformed" };

/**
 * Interprète la valeur brute d'un paramètre `storeId` (query, param, body).
 * Absent : undefined, null, chaîne vide/espaces, tableau vide.
 * Malformé : toute valeur explicitement fournie qui n'est pas un UUID valide.
 */
export function parseExplicitStoreIdParameter(raw: unknown): ParsedStoreIdParameter {
  if (raw === undefined || raw === null) {
    return { status: "absent" };
  }
  if (Array.isArray(raw)) {
    if (raw.length === 0) {
      return { status: "absent" };
    }
    return { status: "malformed" };
  }
  if (typeof raw === "object") {
    return { status: "malformed" };
  }
  if (typeof raw === "number" || typeof raw === "boolean") {
    return { status: "malformed" };
  }
  if (typeof raw !== "string") {
    return { status: "malformed" };
  }
  const normalized = normalizeStoreIdParameter(raw);
  if (!normalized) {
    return { status: "absent" };
  }
  if (!isWellFormedStoreUuid(normalized)) {
    return { status: "malformed" };
  }
  return { status: "ok", storeId: normalized };
}

export function parseStoreIdFromRequest(
  request: AuthenticatedRequest,
  meta: StoreScopeMeta,
): ParsedStoreIdParameter {
  return parseExplicitStoreIdParameter(readRawStoreId(request, meta));
}

/**
 * Applique la politique MOA phase 2 pour PermissionsGuard (paramètres explicites uniquement).
 */
export function assertStoreScopeAllowed(
  mode: StoreScopeMode,
  parsed: ParsedStoreIdParameter,
  canAccessStore: (storeId: string) => boolean,
): void {
  switch (mode) {
    case "require-explicit": {
      if (parsed.status === "absent") {
        throw storeScopeRequired();
      }
      if (parsed.status === "malformed") {
        throw storeScopeInvalid();
      }
      if (!canAccessStore(parsed.storeId)) {
        throw storeScopeDenied(parsed.storeId);
      }
      break;
    }
    case "cross-store-only":
    case "optional": {
      if (parsed.status === "malformed") {
        throw storeScopeInvalid();
      }
      if (parsed.status === "ok" && !canAccessStore(parsed.storeId)) {
        throw storeScopeDenied(parsed.storeId);
      }
      break;
    }
    default: {
      const unexpected: never = mode;
      throw unexpected;
    }
  }
}

/**
 * Lit `storeId` normalisé lorsqu'il est valide ; sinon undefined.
 */
export function readStoreIdFromRequest(request: AuthenticatedRequest, meta: StoreScopeMeta): string | undefined {
  const parsed = parseStoreIdFromRequest(request, meta);
  return parsed.status === "ok" ? parsed.storeId : undefined;
}

function readRawStoreId(request: AuthenticatedRequest, meta: StoreScopeMeta): unknown {
  switch (meta.source) {
    case "query": {
      return request.query[meta.key];
    }
    case "param": {
      return request.params[meta.key];
    }
    case "body": {
      const body = request.body as Record<string, unknown> | undefined;
      return body?.[meta.key];
    }
    default: {
      const unexpected: never = meta.source;
      return unexpected;
    }
  }
}

export function accessContextFromActor(actor: AuthUser): AccessContext {
  const storeIds = actor.stores.map((store) => store.id);
  return {
    roleCode: actor.role.code,
    permissions: actor.permissions,
    storeIds,
    stores: actor.stores,
    isGlobalScope: isGlobalScopeRole(actor.role.code),
  };
}

export function isGlobalScopeRole(roleCode: string): boolean {
  return (GLOBAL_SCOPE_ROLE_CODES as readonly string[]).includes(roleCode);
}

/**
 * Détermine le périmètre effectif pour une liste ou un agrégat multi-boutiques.
 *
 * Règles MOA (LOT 4.2) :
 * - GLOBAL : sans `storeId` → tout ; avec `storeId` valide → filtre sur cette boutique.
 * - Non global (y compris WAREHOUSE_MANAGER) : union des boutiques assignées ; jamais de portée globale implicite.
 * - `storeId` explicite hors périmètre → 403 STORE_SCOPE_DENIED.
 */
export function resolveStoreIdsForList(
  context: AccessContext,
  requestedStoreId?: string,
  options: ResolveStoreIdsOptions = {},
): StoreListScopeResolution {
  const normalized = normalizeStoreIdParameter(requestedStoreId);

  if (normalized && options.rejectMalformed && !isWellFormedStoreUuid(normalized)) {
    throw storeScopeInvalid();
  }

  if (context.isGlobalScope) {
    if (normalized) {
      return { kind: "filtered", storeIds: [normalized] };
    }
    return { kind: "global" };
  }

  const assigned = context.storeIds;

  if (normalized) {
    if (!assigned.includes(normalized)) {
      throw storeScopeDenied(normalized);
    }
    return { kind: "filtered", storeIds: [normalized] };
  }

  if (assigned.length === 0) {
    return { kind: "filtered", storeIds: [] };
  }

  return { kind: "filtered", storeIds: assigned };
}

/**
 * Prisma helper : clause `storeId` pour listes (hors périmètre global sans filtre).
 */
export function toStoreIdWhere(resolution: StoreListScopeResolution): { storeId?: string | { in: string[] } } {
  if (resolution.kind === "global") {
    return {};
  }
  if (resolution.storeIds.length === 0) {
    return { storeId: { in: [] } };
  }
  if (resolution.storeIds.length === 1) {
    return { storeId: resolution.storeIds[0] };
  }
  return { storeId: { in: [...resolution.storeIds] } };
}

export function storeScopeDenied(storeId: string): ApiException {
  return new ApiException(
    ACCESS_ERROR.STORE_SCOPE_DENIED,
    "Cette boutique ne fait pas partie de votre périmètre.",
    HttpStatus.FORBIDDEN,
    { storeId },
  );
}

export function storeScopeInvalid(): ApiException {
  return new ApiException(
    ACCESS_ERROR.STORE_SCOPE_INVALID,
    "Identifiant de boutique invalide.",
    HttpStatus.BAD_REQUEST,
  );
}

export function storeScopeRequired(): ApiException {
  return new ApiException(
    ACCESS_ERROR.STORE_SCOPE_REQUIRED,
    "Le paramètre storeId est obligatoire.",
    HttpStatus.BAD_REQUEST,
  );
}