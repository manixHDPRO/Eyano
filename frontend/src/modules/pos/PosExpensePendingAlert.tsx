import { useQuery } from "@tanstack/react-query";
import { PosAlertBanner } from "./PosAlertBanner";
import { fetchNotifications } from "../../lib/api/notifications";
import { resolvePosRefetchInterval } from "../../lib/query/live-sync";

type PosExpensePendingAlertProps = {
  storeId: string | null;
  fallbackStoreId?: string | null;
  pollEnabled: boolean;
};

export function PosExpensePendingAlert({
  storeId,
  fallbackStoreId,
  pollEnabled,
}: PosExpensePendingAlertProps) {
  const alertStoreId = storeId ?? fallbackStoreId ?? null;

  const alertsQuery = useQuery({
    queryKey: ["notifications", "EXPENSE_DRAWER_PENDING", alertStoreId],
    queryFn: () =>
      fetchNotifications({
        storeId: alertStoreId!,
        type: "EXPENSE_DRAWER_PENDING",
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
      icon={<svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="6" width="18" height="14" rx="2" /><path d="M3 10h18M16 15h2" /></svg>}
      title={items.length === 1 ? "1 dépense tiroir attend votre confirmation" : `${items.length} dépenses tiroir attendent votre confirmation`}
      items={items}
      actionTo="/pos/confirm-expenses?onglet=a-confirmer"
      actionLabel="Confirmer"
    />
  );
}