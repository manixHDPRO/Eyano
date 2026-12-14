/**
 * Traduction des valeurs brutes du journal d'audit (JSON) en informations lisibles :
 * libellés métier, montants, dates, statuts, et comparaison « avant / après ».
 */
import { formatCdf, formatUsd } from "../catalog/money";
import { settingKeyLabel } from "../administration/app-settings-display";
import { PERMISSION_LABELS } from "./permission-labels";

export type AuditChangeRow = {
  key: string;
  label: string;
  before: string | null;
  after: string | null;
  changed: boolean;
  /** Ligne « retirés » d'une liste : la colonne « Après » affiche cette mention. */
  removed?: boolean;
};

export type AuditChanges =
  | { mode: "diff"; rows: AuditChangeRow[]; unchangedCount: number }
  | { mode: "created" | "removed"; rows: AuditChangeRow[] }
  | { mode: "none" };

const FIELD_LABELS: Record<string, string> = {
  status: "Statut",
  name: "Nom",
  reference: "Référence",
  number: "Numéro",
  code: "Code",
  email: "Adresse e-mail",
  firstName: "Prénom",
  lastName: "Nom de famille",
  phone: "Téléphone",
  address: "Adresse",
  city: "Ville",
  role: "Rôle",
  permissions: "Permissions",
  stores: "Boutiques",
  storeIds: "Boutiques",
  productIds: "Articles",
  store: "Boutique",
  isPrimary: "Boutique principale",
  isDefault: "Par défaut",
  category: "Catégorie",
  purchasePrice: "Prix d’achat",
  officialPrice: "Prix de vente",
  finalPrice: "Prix après remise",
  discountPercent: "Remise",
  photoPath: "Photo",
  receiptPath: "Justificatif",
  receiptHeader: "En-tête du ticket",
  receiptFooter: "Pied du ticket",
  sortOrder: "Ordre d’affichage",
  symbology: "Format du code-barres",
  copies: "Exemplaires",
  codes: "Codes",
  reason: "Motif",
  cancelReason: "Motif d’annulation",
  reviewNote: "Commentaire de validation",
  note: "Note",
  key: "Paramètre",
  value: "Valeur",
  rate: "Taux",
  rateType: "Type de taux",
  currency: "Devise",
  amount: "Montant",
  amountUsd: "Montant (USD)",
  amountCdf: "Montant (CDF)",
  total: "Total",
  quantity: "Quantité",
  quantityOnHand: "Quantité en stock",
  theoreticalQty: "Quantité théorique",
  lineCount: "Nombre de lignes",
  linePatches: "Lignes modifiées",
  itemCount: "Nombre d’articles",
  paymentCount: "Nombre de paiements",
  shipped: "Quantité expédiée",
  received: "Quantité reçue",
  reserved: "Quantité réservée",
  checked: "Lignes contrôlées",
  discrepancies: "Écarts",
  discrepancyCount: "Nombre d’écarts",
  hasVariance: "Écart constaté",
  varianceLines: "Lignes en écart",
  varianceUnits: "Unités en écart",
  openingFloatUsd: "Fonds de caisse (USD)",
  openingFloatCdf: "Fonds de caisse (CDF)",
  expectedUsd: "Attendu (USD)",
  expectedCdf: "Attendu (CDF)",
  countedUsd: "Compté (USD)",
  countedCdf: "Compté (CDF)",
  varianceUsd: "Écart (USD)",
  varianceCdf: "Écart (CDF)",
  depositedUsd: "Déposé (USD)",
  depositedCdf: "Déposé (CDF)",
  fromCashDrawer: "Payée depuis le tiroir",
  direction: "Sens",
  type: "Type",
  reasonCode: "Motif",
  storeConfirmed: "Confirmée par la boutique",
  autoApproved: "Approbation automatique",
  passwordChanged: "Mot de passe modifié",
  confirmedWithPassword: "Confirmation",
  scopeType: "Périmètre",
  fileName: "Fichier",
  lastSuccessAt: "Dernière réussite",
  register: "Caisse",
  defaultCashRegister: "Caisse par défaut",
  cashRegisters: "Caisses",
  timing: "Durée",
};

/** Champs techniques sans intérêt pour un lecteur (identifiants internes, traces système). */
const HIDDEN_KEYS = new Set(["id", "audit", "tx", "where", "OR", "ip", "userAgent", "context", "filters", "slug", "createdAt", "updatedAt"]);

const STATUS_LABELS: Record<string, string> = {
  ACTIVE: "Actif",
  INACTIVE: "Inactif",
  LOCKED: "Verrouillé",
  SUSPENDED: "Suspendu",
  ARCHIVED: "Archivé",
  DRAFT: "Brouillon",
  PENDING: "En attente",
  PENDING_VALIDATION: "En attente de validation",
  SUBMITTED: "Soumis",
  VALIDATED: "Validé",
  APPROVED: "Approuvé",
  REJECTED: "Rejeté",
  PREPARING: "En préparation",
  SHIPPED: "Expédié",
  PARTIALLY_RECEIVED: "Réception partielle",
  RECEIVED: "Réceptionné",
  IN_PROGRESS: "En cours",
  COMPLETED: "Terminée",
  VOIDED: "Annulée",
  CANCELLED: "Annulé",
  OPEN: "Ouverte",
  CLOSED: "Clôturée",
  IN_TRANSIT: "En transit",
  DEPOSITED: "Déposé",
  ENCAISSEMENT: "Encaissement",
  DECAISSEMENT: "Décaissement",
  IN: "Entrée",
  OUT: "Sortie",
  CASH: "Espèces",
  MPESA: "M-Pesa",
  ORANGE_MONEY: "Orange Money",
  AIRTEL_MONEY: "Airtel Money",
  GLOBAL: "Tout le réseau",
  STORE: "Boutique",
  WAREHOUSE: "Entrepôt",
};

const USD_KEYS = new Set(["purchasePrice", "officialPrice", "finalPrice", "amountUsd", "total"]);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

function fieldLabel(key: string): string {
  if (FIELD_LABELS[key]) return FIELD_LABELS[key];
  // Repli : « openingFloatUsd » → « Opening float usd ».
  const words = key
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_.]/g, " ")
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Identifiants internes (storeId, productId…) : masqués ; les listes d'identifiants (storeIds) restent, comptées. */
function isTechnicalKey(key: string): boolean {
  return HIDDEN_KEYS.has(key) || /Id$/.test(key);
}

const ID_LIST_NOUNS: Record<string, [string, string]> = {
  storeIds: ["boutique", "boutiques"],
  productIds: ["article", "articles"],
};

/** Nom affichable d'un objet imbriqué (boutique, rôle, catégorie…). */
function objectName(value: Record<string, unknown>): string | null {
  const name = typeof value.name === "string" ? value.name : null;
  const code = typeof value.code === "string" ? value.code : null;
  if (name && code) return `${name} (${code})`;
  if (name) return name;
  if (typeof value.productName === "string") return value.productName;
  if (typeof value.reference === "string") return value.reference;
  if (code) return code;
  return null;
}

function formatScalar(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "vide";
  if (typeof value === "boolean") {
    if (key === "confirmedWithPassword") return value ? "Confirmée par mot de passe" : "Sans confirmation";
    if (key === "photoPath" || key === "receiptPath") return value ? "Ajoutée" : "Retirée";
    return value ? "Oui" : "Non";
  }
  if (key === "photoPath") return "Photo enregistrée";
  if (key === "receiptPath") return "Justificatif joint";
  if (key === "key" && typeof value === "string") return settingKeyLabel(value) ?? value;
  if (key === "permissions" && typeof value === "string") return PERMISSION_LABELS[value] ?? value;
  if (key === "rate" && typeof value === "number") return `1 USD = ${value.toLocaleString("fr-FR")} CDF`;
  if (key === "discountPercent") return `${Number(value).toLocaleString("fr-FR")} %`;
  const numeric = typeof value === "number" ? value : typeof value === "string" && /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : null;
  if (numeric !== null) {
    if (USD_KEYS.has(key) || /Usd$/.test(key)) return formatUsd(numeric);
    if (/Cdf$/.test(key)) return formatCdf(numeric);
    return numeric.toLocaleString("fr-FR");
  }
  if (typeof value === "string") {
    if (STATUS_LABELS[value]) return STATUS_LABELS[value];
    if (ISO_DATE.test(value)) {
      const date = new Date(value);
      if (!Number.isNaN(date.getTime())) {
        return date.toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });
      }
    }
    return value;
  }
  return String(value);
}

function formatValue(key: string, value: unknown): string {
  if (Array.isArray(value)) {
    if (value.length === 0) return "aucun";
    const parts = value.map((item) => (isPlainObject(item) ? objectName(item) : formatScalar(key, item))).filter(Boolean) as string[];
    if (/Ids$/.test(key)) {
      const [one, many] = ID_LIST_NOUNS[key] ?? ["élément", "éléments"];
      return `${value.length} ${value.length > 1 ? many : one}`;
    }
    if (parts.length === 0) return `${value.length} élément${value.length > 1 ? "s" : ""}`;
    const shown = parts.slice(0, 6).join(", ");
    return parts.length > 6 ? `${shown} et ${parts.length - 6} autre${parts.length - 6 > 1 ? "s" : ""}` : shown;
  }
  if (isPlainObject(value)) {
    return objectName(value) ?? `${Object.keys(value).length} information${Object.keys(value).length > 1 ? "s" : ""}`;
  }
  return formatScalar(key, value);
}

function visibleKeys(value: Record<string, unknown>): string[] {
  return Object.keys(value).filter((key) => !isTechnicalKey(key));
}

/**
 * Compare l'ancienne et la nouvelle valeur d'une entrée : champs modifiés en premier, libellés et valeurs lisibles.
 * Pour un paramètre ({ key, value }), la ligne prend le nom du paramètre.
 */
export function describeAuditChanges(oldValue: unknown, newValue: unknown, action = ""): AuditChanges {
  const before = isPlainObject(oldValue) ? oldValue : null;
  const rawAfter = isPlainObject(newValue) ? newValue : null;
  // Statut implicite : « Vente annulée » n'enregistre que l'ancien statut ; le nouveau découle de l'action.
  const impliedStatus = impliedStatusFromAction(action);
  const after =
    rawAfter && before && "status" in before && !("status" in rawAfter) && impliedStatus
      ? { ...rawAfter, status: impliedStatus }
      : rawAfter;

  // Paramètre applicatif : une seule ligne « nom du paramètre : avant → après ».
  const settingKey = (typeof after?.key === "string" && after.key) || (typeof before?.key === "string" && before.key) || null;
  if (settingKey && ("value" in (after ?? {}) || "value" in (before ?? {}))) {
    const label = settingKeyLabel(settingKey) ?? settingKey;
    const row = {
      key: "value",
      label,
      before: before ? formatValue("value", before.value) : null,
      after: after ? formatValue("value", after.value) : null,
      changed: true,
    };
    return before && after ? { mode: "diff", rows: [row], unchangedCount: 0 } : { mode: after ? "created" : "removed", rows: [row] };
  }

  if (before && after) {
    const keys = Array.from(new Set([...visibleKeys(before), ...visibleKeys(after)])).filter((key) => {
      // Valeur vide enregistrée d'un seul côté : rien à dire au lecteur.
      const onlyOneSide = !(key in before) || !(key in after);
      const value = key in after ? after[key] : before[key];
      return !(onlyOneSide && isEmpty(value));
    });
    const rows = keys.map((key) => {
      const both = key in before && key in after;
      // Un champ noté d'un seul côté n'a pas été « vidé » : identité (nom, numéro) ou information ajoutée.
      const isIdentity = ["name", "reference", "number", "code"].includes(key);
      const changed = both ? JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null) : !isIdentity;
      return {
        key,
        label: fieldLabel(key),
        before: key in before ? formatValue(key, before[key]) : null,
        after: key in after ? formatValue(key, after[key]) : null,
        changed,
      };
    });
    // Listes simples modifiées (permissions, codes…) : on montre ce qui a été ajouté et retiré plutôt que deux listes complètes.
    const expanded: AuditChangeRow[] = rows.flatMap((row): AuditChangeRow[] => {
      const previous = before[row.key];
      const next = after[row.key];
      if (!row.changed || !isPrimitiveList(previous) || !isPrimitiveList(next) || /Ids$/.test(row.key)) return [row];
      const added = next.filter((item) => !previous.includes(item));
      const removedItems = previous.filter((item) => !next.includes(item));
      const parts: AuditChangeRow[] = [];
      if (added.length) {
        parts.push({ key: `${row.key}+`, label: `${row.label} ajoutées`, before: null, after: formatValue(row.key, added), changed: true });
      }
      if (removedItems.length) {
        parts.push({
          key: `${row.key}-`,
          label: `${row.label} retirées`,
          before: formatValue(row.key, removedItems),
          after: null,
          changed: true,
          removed: true,
        });
      }
      return parts.length ? parts : [row];
    });
    rows.splice(0, rows.length, ...expanded);
    const changedRows = rows.filter((row) => row.changed);
    // Les champs inchangés ne servent qu'à identifier l'élément : on garde nom / référence, on compte le reste.
    const identity = rows.filter((row) => !row.changed && ["name", "reference", "number", "code"].includes(row.key));
    if (changedRows.length === 0) return { mode: "diff", rows: identity, unchangedCount: rows.length - identity.length };
    return { mode: "diff", rows: [...changedRows, ...identity], unchangedCount: rows.length - changedRows.length - identity.length };
  }

  const single = after ?? before;
  if (single) {
    const rows = visibleKeys(single).map((key) => ({
      key,
      label: fieldLabel(key),
      before: after ? null : formatValue(key, single[key]),
      after: after ? formatValue(key, single[key]) : null,
      changed: true,
    }));
    if (rows.length === 0) return { mode: "none" };
    return { mode: after ? "created" : "removed", rows };
  }

  // Valeur simple (texte, nombre) hors objet.
  if (newValue !== null && newValue !== undefined) {
    return { mode: "created", rows: [{ key: "value", label: "Valeur", before: null, after: formatValue("value", newValue), changed: true }] };
  }
  return { mode: "none" };
}

function isPrimitiveList(value: unknown): value is Array<string | number> {
  return Array.isArray(value) && value.every((item) => typeof item === "string" || typeof item === "number");
}

function isEmpty(value: unknown): boolean {
  return value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
}

const ACTION_RESULT_STATUS: Array<[RegExp, string]> = [
  [/_VOIDED$/, "VOIDED"],
  [/_CANCELLED$/, "CANCELLED"],
  [/_SHIPPED$/, "SHIPPED"],
  [/_RECEIVED$/, "RECEIVED"],
  [/_VALIDATED$/, "VALIDATED"],
  [/_APPROVED$/, "APPROVED"],
  [/_REJECTED$/, "REJECTED"],
  [/_CLOSED$/, "CLOSED"],
  [/_DEACTIVATED$/, "INACTIVE"],
];

function impliedStatusFromAction(action: string): string | null {
  for (const [pattern, status] of ACTION_RESULT_STATUS) if (pattern.test(action)) return status;
  return null;
}

/** Résumé du serveur rendu lisible : les clés de paramètres (« security.lock_minutes ») deviennent leur libellé. */
export function readableAuditSummary(summary: string): string {
  return summary.replace(/\b[a-z]+\.[a-z_A-Z]+\b/g, (key) => {
    const label = settingKeyLabel(key);
    return label ? `« ${label} »` : key;
  });
}

/** Appareil lisible à partir de l'agent utilisateur : « Chrome sur Windows », « Application mobile », etc. */
export function describeDevice(userAgent: string | null): string | null {
  if (!userAgent) return null;
  const ua = userAgent;
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : /okhttp|Dart|Expo|ReactNative/i.test(ua)
              ? "Application mobile"
              : /curl|node|axios|PostmanRuntime|jest/i.test(ua)
                ? "Script ou outil technique"
                : null;
  const os = /Windows/.test(ua)
    ? "Windows"
    : /Android/.test(ua)
      ? "Android"
      : /iPhone|iPad|iOS/.test(ua)
        ? "iPhone / iPad"
        : /Mac OS X|Macintosh/.test(ua)
          ? "Mac"
          : /Linux/.test(ua)
            ? "Linux"
            : null;
  if (browser && os) return `${browser} sur ${os}`;
  return browser ?? os ?? "Appareil non identifié";
}

/** Nom lisible de l'élément concerné (référence, numéro, nom) à la place de l'identifiant technique. */
export function auditEntityName(oldValue: unknown, newValue: unknown): string | null {
  for (const source of [newValue, oldValue]) {
    if (!isPlainObject(source)) continue;
    for (const key of ["reference", "number", "name", "code", "email"]) {
      const value = source[key];
      if (typeof value === "string" && value.trim()) return value;
    }
    if (typeof source.key === "string") return settingKeyLabel(source.key) ?? source.key;
    if (source.rateType === "ENCAISSEMENT") return "Taux d’encaissement";
    if (source.rateType === "DECAISSEMENT") return "Taux de décaissement";
  }
  return null;
}
