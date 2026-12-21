import { useQuery } from "@tanstack/react-query";
import { fetchScopeStores } from "../api/stores";

/**
 * Boutiques visibles par le compte connecté, pour les filtres « Boutique ».
 * Remplace la liste de gestion des boutiques (réservée à stores.manage), vide pour les autres rôles.
 */
export function useScopeStores() {
  return useQuery({
    queryKey: ["scope-stores"],
    queryFn: fetchScopeStores,
    staleTime: 5 * 60_000,
  });
}
