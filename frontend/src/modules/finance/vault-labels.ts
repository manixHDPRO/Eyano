import type { CashRemittanceStatus, VaultMovementType } from "../../lib/api/cash-vault";

export function vaultMovementTypeLabel(type: VaultMovementType): string {
  switch (type) {
    case "REMITTANCE_DEPOSIT":
      return "Dépôt recouvrement";
    case "AGENT_EXPENSE":
      return "Dépense agent";
    case "FLOAT_OUT":
      return "Remise de fond";
    case "PURCHASE_PAYMENT":
      return "Paiement achat";
    case "BANK_DEPOSIT":
      return "Versement banque";
    case "PAYMENT":
      return "Paiement";
    case "ADJUSTMENT_IN":
      return "Ajustement (+)";
    case "ADJUSTMENT_OUT":
      return "Ajustement (−)";
    default: {
      const _exhaustive: never = type;
      return _exhaustive;
    }
  }
}

export function remittanceStatusLabel(status: CashRemittanceStatus): string {
  switch (status) {
    case "DRAFT":
      return "Brouillon";
    case "IN_TRANSIT":
      return "En transit";
    case "DEPOSITED":
      return "Déposé";
    case "CANCELLED":
      return "Annulé";
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}

export function remittanceStatusTone(status: CashRemittanceStatus): "neutral" | "info" | "success" | "danger" {
  switch (status) {
    case "DRAFT":
      return "neutral";
    case "IN_TRANSIT":
      return "info";
    case "DEPOSITED":
      return "success";
    case "CANCELLED":
      return "danger";
    default: {
      const _exhaustive: never = status;
      return _exhaustive;
    }
  }
}
