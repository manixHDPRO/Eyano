import type { PosCatalogItem } from "../../lib/api/types";

export type PosFamily = { id: string; name: string; count: number };

export const ALL_FAMILIES = "__all__";
export const PROMO_FAMILY = "__promo__";

/** Familles présentes dans le catalogue de la boutique, triées par nom. */
export function buildFamilies(items: PosCatalogItem[]): PosFamily[] {
  const byId = new Map<string, PosFamily>();
  for (const item of items) {
    if (!item.category) {
      continue;
    }
    const current = byId.get(item.category.familyId);
    if (current) {
      current.count += 1;
    } else {
      byId.set(item.category.familyId, { id: item.category.familyId, name: item.category.familyName, count: 1 });
    }
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

/** Sous-catégories (feuilles) d'une famille, pour les filtres rapides. */
export function buildLeaves(items: PosCatalogItem[], familyId: string): Array<{ id: string; name: string }> {
  const byId = new Map<string, string>();
  for (const item of items) {
    if (item.category && item.category.familyId === familyId && item.category.id !== familyId) {
      byId.set(item.category.id, item.category.name);
    }
  }
  return [...byId.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name, "fr"));
}

export function matchesFamily(item: PosCatalogItem, family: string): boolean {
  if (family === ALL_FAMILIES) {
    return true;
  }
  if (family === PROMO_FAMILY) {
    return item.discountPercent > 0;
  }
  return item.category?.familyId === family;
}
