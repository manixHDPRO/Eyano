import { useQuery } from "@tanstack/react-query";
import { PosAlertBanner } from "./PosAlertBanner";
import { fetchNotifications } from "../../lib/api/notifications";
import { resolvePosRefetchInterval } from "../../lib/query/live-sync";

type PosInternalIssueAlertProps = {
  storeId: string | null;
  fallbackStoreId?: string | null;
  pollEnabled: boolean;
};

export function PosInternalIssueAlert({
  storeId,
  fallbackStoreId,
  pollEnabled,
}: PosInternalIssueAlertProps) {
  const alertStoreId = storeId ?? fallbackStoreId ?? null;

  const alertsQuery = useQuery({
    queryKey: ["notifications", "INTERNAL_ISSUE_PENDING", alertStoreId],
    queryFn: () =>
      fetchNotifications({
        storeId: alertStoreId!,
        type: "INTERNAL_ISSUE_PENDING",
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
      icon={<svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 8l-9-5-9 5 9 5 9-5z" /><path d="M3 8v8l9 5 9-5V8" /></svg>}
      title={items.length === 1 ? "1 sortie interne attend votre confirmation" : `${items.length} sorties internes attendent votre confirmation`}
      items={items}
      actionTo="/pos/confirm-internal-issues"
      actionLabel="Confirmer"
    />
  );
}