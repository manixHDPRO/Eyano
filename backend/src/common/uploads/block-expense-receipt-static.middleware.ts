import type { NextFunction, Request, Response } from "express";
import { posix as pathPosix } from "node:path";

const EXPENSES_PUBLIC_PREFIX = "/uploads/expenses";

/**
 * Bloque l'accès HTTP direct aux justificatifs de dépenses servis sous `uploads/expenses/`.
 * À placer avant `useStaticAssets`. Répond 404 sans corps pour ne pas divulguer l'existence d'un fichier.
 */
export function blockExpenseReceiptStaticAccess(req: Request, res: Response, next: NextFunction): void {
  if (!isExpenseReceiptStaticRequest(req)) {
    next();
    return;
  }
  res.status(404).end();
}

export function isExpenseReceiptStaticRequest(req: Request): boolean {
  const candidate = extractRequestPath(req);
  if (!candidate) {
    return false;
  }
  return isBlockedExpenseUploadUrlPath(candidate);
}

const MAX_URI_DECODE_ROUNDS = 6;

function extractRequestPath(req: Request): string | null {
  const raw = req.originalUrl || req.url || req.path;
  if (!raw || typeof raw !== "string") {
    return null;
  }
  const withoutQuery = raw.split("?")[0] ?? "";
  const decoded = decodeExpensePathForInspection(withoutQuery);
  return decoded.replace(/\/+/g, "/");
}

/**
 * Décodage URI répété pour neutraliser le double (ou triple) encodage (%2565 → e, etc.).
 */
export function decodeExpensePathForInspection(rawPath: string): string {
  let current = rawPath;
  for (let round = 0; round < MAX_URI_DECODE_ROUNDS; round++) {
    try {
      const next = decodeURIComponent(current);
      if (next === current) {
        break;
      }
      current = next;
    } catch {
      return current;
    }
  }
  return current;
}

/**
 * Détermine si une URL (chemin HTTP) cible le répertoire public des justificatifs dépenses.
 * Couvre variantes de slash, casse, encodage et chemins normalisés (sans servir le fichier).
 */
export function isBlockedExpenseUploadUrlPath(rawPath: string): boolean {
  if (!rawPath.startsWith("/")) {
    return false;
  }

  if (isSuspiciousUploadsExpenseEncoding(rawPath)) {
    return true;
  }

  let candidate = rawPath;
  for (let round = 0; round <= MAX_URI_DECODE_ROUNDS; round++) {
    if (pathTargetsBlockedExpenses(candidate)) {
      return true;
    }
    try {
      const next = decodeURIComponent(candidate);
      if (next === candidate) {
        break;
      }
      candidate = next;
    } catch {
      return isSuspiciousUploadsExpenseEncoding(rawPath);
    }
  }

  return pathTargetsBlockedExpenses(decodeExpensePathForInspection(rawPath));
}

function pathTargetsBlockedExpenses(path: string): boolean {
  const slashPath = path.replace(/\\/g, "/");
  const normalized = pathPosix.normalize(slashPath);
  if (normalized.includes("..")) {
    return true;
  }
  return matchesExpensesPrefix(normalized) || matchesExpensesPrefix(slashPath);
}

/** Encodages ou séquences % malformées ciblant expenses sans pouvoir être décodées proprement. */
function isSuspiciousUploadsExpenseEncoding(path: string): boolean {
  const lower = path.toLowerCase();
  if (!lower.startsWith("/uploads/")) {
    return false;
  }
  if (lower.includes("%65xp") || lower.includes("%2565") || lower.includes("%252fexpense")) {
    return true;
  }
  if (lower.includes("expenses%252f") || lower.includes("%252e%252e")) {
    return true;
  }
  if (matchesExpensesPrefix(lower.split("?")[0] ?? lower)) {
    return true;
  }
  return false;
}

function matchesExpensesPrefix(path: string): boolean {
  const lower = path.replace(/\\/g, "/").toLowerCase();
  return lower === EXPENSES_PUBLIC_PREFIX || lower.startsWith(`${EXPENSES_PUBLIC_PREFIX}/`);
}