import type { TransferListItem, TransferStatus } from "../../lib/api/types";
import { hasPermission } from "../../lib/auth/permissions";
import type { AuthUser } from "../../lib/api/types";

const AWAITING_RECEPTION: TransferStatus[] = ["SHIPPED", "PARTIALLY_RECEIVED"];

export function transferAwaitingReception(status: TransferStatus | string): boolean {
  return AWAITING_RECEPTION.includes(status as TransferStatus);
}

/** Réception réservée aux utilisateurs affectés à la boutique destinataire (ou périmètre global). */
export function canReceiveTransfer(
  user: AuthUser | null | undefined,
  transfer: Pick<TransferListItem, "status" | "store">,
): boolean {
  if (!user || !hasPermission(user, "transfers.receive")) {
    return false;
  }
  if (!transferAwaitingReception(transfer.status)) {
    return false;
  }
  if (user.stores.length === 0) {
    return true;
  }
  return user.stores.some((store) => store.id === transfer.store.id);
}