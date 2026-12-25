import { HelpLink } from "../../components/HelpLink";
import { useQuery } from "@tanstack/react-query";
import { POS_BAR_SLOT_ID } from "../../modules/pos/pos-bar";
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
        ? "/pos/confirm-expenses?onglet=a-confirmer"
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
      <header className="ey-nav-ink ey-ink-scope sticky top-0 z-30 shrink-0 bg-nav text-nav-fg">
        {/* Téléphone et petite tablette : deux lignes (logo et compte, puis boutique et actions de caisse). */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2 sm:px-4 md:h-15 md:flex-nowrap md:py-0 lg:gap-4 lg:px-5">
          <Link to="/pos" className="w-24 shrink-0 sm:w-28" aria-label="Accueil caisse">
            <EyanoLogo compact tone="onDark" />
          </Link>
          <span className="hidden h-7 w-px bg-nav-line md:block" aria-hidden />
          {/* Emplacement rempli par l'écran de caisse (boutique, terminal, actions de session). */}
          <div
            id={POS_BAR_SLOT_ID}
            className="peer order-last flex min-w-0 flex-1 basis-full items-center gap-3 empty:hidden md:order-none md:basis-auto"
          />
          <span className="flex-1 md:hidden" aria-hidden />
          <p className="hidden min-w-0 flex-1 truncate font-wide text-base font-[650] text-nav-strong peer-empty:sm:block">
            Caisse et ventes
          </p>
          <p
            className="hidden shrink-0 rounded-full bg-nav-hover px-3 py-1.5 text-[0.8125rem] text-nav-fg tabular-nums xl:block"
            title="Taux d’encaissement en vigueur"
          >
            1 USD = <strong className="font-semibold text-nav-strong">{formatCdfPerUsd(enc)}</strong> CDF
          </p>
          <HelpLink space="pos" tone="nav" compact />
          <Link
            to={bellHref}
            className="ey-press relative grid size-10 shrink-0 place-items-center rounded-control border border-nav-line text-nav-fg hover:bg-nav-hover hover:text-nav-strong"
            aria-label={bellCount > 0 ? `${bellTitle} : ${bellCount}` : bellTitle}
            title={bellTitle}
          >
            <BellIcon />
            {bellCount > 0 ? (
              <span
                className={`absolute -top-1.5 -right-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[0.6875rem] font-bold text-white tabular-nums ring-2 ring-nav ${
                  internalIssueAlertCount > 0 && transferAlertCount === 0 ? "bg-[#a86a12]" : "bg-[#1e6b44]"
                }`}
              >
                {bellCount > 9 ? "9+" : bellCount}
              </span>
            ) : null}
          </Link>
          <span className="hidden h-7 w-px bg-nav-line md:block" aria-hidden />
          <SessionActions variant="cluster" onLight compact />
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