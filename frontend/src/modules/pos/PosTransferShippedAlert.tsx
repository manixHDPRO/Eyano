import { useQuery } from "@tanstack/react-query";
import { PosAlertBanner } from "./PosAlertBanner";
import { fetchNotifications } from "../../lib/api/notifications";
import { resolvePosRefetchInterval } from "../../lib/query/live-sync";

type PosTransferShippedAlertProps = {
  storeId: string | null;
  fallbackStoreId?: string | null;
  /** Peut lire l’API notifications (ex. stock.read côté caissière). */
  pollEnabled: boolean;
};

export function PosTransferShippedAlert({
  storeId,
  fallbackStoreId,
  pollEnabled,
}: PosTransferShippedAlertProps) {
  const alertStoreId = storeId ?? fallbackStoreId ?? null;

  const alertsQuery = useQuery({
    queryKey: ["notifications", "TRANSFER_SHIPPED", alertStoreId],
    queryFn: () =>
      fetchNotifications({
        storeId: alertStoreId!,
        type: "TRANSFER_SHIPPED",
        unreadOnly: true,
        pageSize: 5,
      }),
    enabled: pollEnabled && Boolean(alertStoreId),
    refetchInterval: () => resolvePosRefetchInterval(),
    refetchOnWindowFocus: true,
  });

  const items = alertsQuery.data?.items ?? [];
  if (!pollEnabled || items.length === 0) {
    return null;
  }

  return (
    <PosAlertBanner
      icon={<svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="1" y="6" width="13" height="11" rx="1" /><path d="M14 9h4l3 3v5h-7" /><circle cx="6" cy="18" r="2" /><circle cx="17" cy="18" r="2" /></svg>}
      title={items.length === 1 ? "1 transfert expédié attend votre réception" : `${items.length} transferts expédiés attendent votre réception`}
      items={items}
      actionTo="/pos/receive-transfers?status=SHIPPED"
      actionLabel="Réceptionner"
    />
  );
}