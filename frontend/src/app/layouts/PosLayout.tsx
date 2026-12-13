import { useQuery } from "@tanstack/react-query";
import { Link, Outlet } from "react-router-dom";
import { EyanoLogo } from "../../components/EyanoLogo";
import { SessionActions } from "../../components/SessionActions";
import { fetchCurrentExchangeRates } from "../../lib/api/exchange-rates";
import { fetchNotificationUnreadCount } from "../../lib/api/notifications";
import { fetchPosWorkspace } from "../../lib/api/pos";
import { DEFAULT_ENCAISSEMENT_CDF_PER_USD, formatCdfPerUsd } from "../../lib/money/exchange-rate-defaults";
import { LIVE_SYNC_STALE_TIME_MS, resolvePosRefetchInterval } from "../../lib/query/live-sync";
import { canReadAppNotifications } from "../../lib/auth/notification-access";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../../modules/auth/AuthProvider";
import { ThemePicker } from "../../modules/theme/ThemeProvider";

export function PosLayout() {
  const { user } = useAuth();
  const canReceiveTransfers = hasPermission(user, "transfers.receive");
  const canReadNotifications = canReadAppNotifications(user);

  const ratesQuery = useQuery({
    queryKey: ["exchange-rates-current"],
    queryFn: fetchCurrentExchangeRates,
    staleTime: LIVE_SYNC_STALE_TIME_MS,
  });
  const enc = ratesQuery.data?.encaissement?.rate ?? DEFAULT_ENCAISSEMENT_CDF_PER_USD;

  const workspaceQuery = useQuery({
    queryKey: ["pos-workspace"],
    queryFn: fetchPosWorkspace,
    enabled: canReadNotifications || canReceiveTransfers,
    staleTime: LIVE_SYNC_STALE_TIME_MS,
  });

  const alertStoreId =
    workspaceQuery.data?.primaryStoreId ?? user?.stores[0]?.id ?? null;

  const shippedAlertsQuery = useQuery({
    queryKey: ["notification-unread", "TRANSFER_SHIPPED", alertStoreId],
    queryFn: () =>
      fetchNotificationUnreadCount({
        storeId: alertStoreId!,
        type: "TRANSFER_SHIPPED",
      }),
    enabled: canReadNotifications && Boolean(alertStoreId),
    refetchInterval: () => resolvePosRefetchInterval(),
    refetchOnWindowFocus: true,
  });

  const internalIssueAlertsQuery = useQuery({
    queryKey: ["notification-unread", "INTERNAL_ISSUE_PENDING", alertStoreId],
    queryFn: () =>
      fetchNotificationUnreadCount({
        storeId: alertStoreId!,
        type: "INTERNAL_ISSUE_PENDING",
      }),
    enabled: canReadNotifications && Boolean(alertStoreId),
    refetchInterval: () => resolvePosRefetchInterval(),
    refetchOnWindowFocus: true,
  });

  const expenseAlertsQuery = useQuery({
    queryKey: ["notification-unread", "EXPENSE_DRAWER_PENDING", alertStoreId],
    queryFn: () =>
      fetchNotificationUnreadCount({
        storeId: alertStoreId!,
        type: "EXPENSE_DRAWER_PENDING",
      }),
    enabled: canReadNotifications && Boolean(alertStoreId),
    refetchInterval: () => resolvePosRefetchInterval(),
    refetchOnWindowFocus: true,
  });

  const transferAlertCount = shippedAlertsQuery.data?.count ?? 0;
  const internalIssueAlertCount = internalIssueAlertsQuery.data?.count ?? 0;
  const expenseAlertCount = expenseAlertsQuery.data?.count ?? 0;
  const bellCount = transferAlertCount + internalIssueAlertCount + expenseAlertCount;
  const bellHref =
    transferAlertCount > 0
      ? "/pos/receive-transfers?status=SHIPPED"
      : expenseAlertCount > 0
        ? "/pos/confirm-expenses"
        : internalIssueAlertCount > 0
          ? "/pos/confirm-internal-issues"
          : canReceiveTransfers
            ? "/pos/receive-transfers?status=SHIPPED"
            : "/pos";
  const bellTitle =
    transferAlertCount > 0
      ? "Transferts expédiés à réceptionner"
      : expenseAlertCount > 0
        ? "Dépenses tiroir à confirmer"
        : internalIssueAlertCount > 0
          ? "Sorties internes à confirmer"
          : canReceiveTransfers
            ? "Transferts expédiés à réceptionner"
            : "Notifications";

  return (
    <div className="flex min-h-dvh flex-col bg-page text-fg">
      <header className="sticky top-0 z-30 shrink-0 border-b border-line bg-surface">
        <div className="flex h-15 items-center justify-between gap-3 px-3 sm:px-4 md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Link to="/pos" className="w-28 shrink-0" aria-label="Accueil caisse">
              <EyanoLogo compact />
            </Link>
            <span className="hidden h-6 w-px bg-line sm:block" aria-hidden />
            <p className="hidden truncate font-wide text-base font-[650] text-fg-strong sm:block">Caisse et ventes</p>
          </div>
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <div className="hidden items-center gap-3 xl:flex">
              <ThemePicker compact />
              <span className="h-5 w-px bg-line" aria-hidden />
            </div>
            <p
              className="hidden rounded-control border border-line px-2.5 py-1.5 text-[0.8125rem] text-fg-muted tabular-nums md:block"
              title="Taux d’encaissement en vigueur"
            >
              1 USD = <strong className="font-semibold text-fg-strong">{formatCdfPerUsd(enc)}</strong> CDF
            </p>
            <Link
              to={bellHref}
              className="ey-press relative grid size-10 place-items-center rounded-control border border-line bg-surface text-fg-muted hover:bg-wash hover:text-fg-strong"
              aria-label={bellCount > 0 ? `${bellTitle} : ${bellCount}` : bellTitle}
              title={bellTitle}
            >
              <BellIcon />
              {bellCount > 0 ? (
                <span
                  className={`absolute -top-1.5 -right-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[0.6875rem] font-bold text-white tabular-nums ring-2 ring-surface ${
                    internalIssueAlertCount > 0 && transferAlertCount === 0 ? "bg-[#a86a12]" : "bg-[#1e6b44]"
                  }`}
                >
                  {bellCount > 9 ? "9+" : bellCount}
                </span>
              ) : null}
            </Link>
            <SessionActions variant="cluster" onLight />
          </div>
        </div>
      </header>
      <Outlet />
    </div>
  );
}

function BellIcon() {
  return (
    <svg className="size-[18px]" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M6 10a6 6 0 1112 0c0 5 2 5 2 5H4s2 0 2-5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M10 19a2 2 0 004 0" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}