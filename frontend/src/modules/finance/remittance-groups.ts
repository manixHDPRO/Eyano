import type { RemittanceDetail } from "../../lib/api/cash-vault";

export type RemittanceLine = RemittanceDetail["lines"][number];

export type RemittanceStoreGroup = { store: RemittanceLine["store"]; lines: RemittanceLine[] };

/** Regroupe les caisses remisées d'un bordereau par boutique, dans l'ordre de la tournée. */
export function groupRemittanceByStore(remittance: RemittanceDetail): RemittanceStoreGroup[] {
  const groups = new Map<string, RemittanceStoreGroup>();
  for (const line of remittance.lines) {
    const group = groups.get(line.store.id) ?? { store: line.store, lines: [] };
    group.lines.push(line);
    groups.set(line.store.id, group);
  }
  return [...groups.values()];
}
