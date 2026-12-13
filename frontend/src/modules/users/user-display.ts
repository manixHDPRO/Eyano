import type { RoleSummary, UserListItem } from "../../lib/api/types";

export function userFullName(user: Pick<UserListItem, "firstName" | "lastName">): string {
  return `${user.firstName} ${user.lastName}`.trim();
}

export function userInitials(user: Pick<UserListItem, "firstName" | "lastName">): string {
  const first = user.firstName.trim().charAt(0);
  const last = user.lastName.trim().charAt(0);
  const merged = `${first}${last}`.toUpperCase();
  return merged || "?";
}

export function userStatusLabel(status: string): string {
  switch (status) {
    case "ACTIVE":
      return "Actif";
    case "INACTIVE":
      return "Désactivé";
    case "LOCKED":
      return "Verrouillé";
    default:
      return status;
  }
}

export function userStatusTone(status: string): "success" | "warning" | "neutral" {
  if (status === "ACTIVE") {
    return "success";
  }
  if (status === "LOCKED") {
    return "warning";
  }
  return "neutral";
}

const ROLE_ACCENT: Record<string, string> = {
  SUPER_ADMIN: "border-violet-200 bg-violet-50 text-violet-900",
  CENTRAL_ADMIN: "border-info/25 bg-info-soft text-info",
  ADMIN_STAFF: "border-line bg-sunken text-fg-strong",
  WAREHOUSE_MANAGER: "border-warn/25 bg-warn-soft text-warn",
  STORE_MANAGER: "border-success/25 bg-success-soft text-success",
  CASHIER: "border-line bg-surface text-fg",
};

export function roleChipClassName(code: string): string {
  return ROLE_ACCENT[code] ?? "border-line bg-sunken text-fg";
}

export function permissionModuleLabel(module: string): string {
  const labels: Record<string, string> = {
    users: "Utilisateurs",
    roles: "Rôles & droits",
    stores: "Boutiques",
    products: "Catalogue",
    pricing: "Tarification",
    discounts: "Remises",
    barcodes: "Codes-barres",
    suppliers: "Fournisseurs",
    stock: "Stock",
    transfers: "Transferts",
    inventory: "Inventaires",
    "internal-issues": "Sorties internes",
    sales: "Ventes",
    cash: "Caisse",
    expenses: "Dépenses",
    finance: "Finance",
    reports: "Rapports",
    settings: "Paramètres",
    audit: "Audit",
  };
  return labels[module] ?? module;
}

export function sortRolesForDisplay(roles: RoleSummary[]): RoleSummary[] {
  return [...roles].sort((a, b) => a.name.localeCompare(b.name, "fr"));
}