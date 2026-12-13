import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { StatusBadge } from "../StatusBadge";
import { fetchNotifications, markNotificationRead } from "../../lib/api/notifications";
import { fetchStockLevels, fetchStockSummary } from "../../lib/api/stock";
import type { StockLevelItem } from "../../lib/api/types";
import { canReadAppNotifications } from "../../lib/auth/notification-access";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../../modules/auth/AuthProvider";
import { LIVE_SYNC_INTERVAL_MS } from "../../lib/query/live-sync";
import { locationLabel, stockAlertLabel, stockAlertTone } from "../../modules/stock/stock-display";

export function AdminStockAlertsBell() {
  const { user } = useAuth();
  const canStock = hasPermission(user, "stock.read");
  const canNotifs = canReadAppNotifications(user);
  const enabled = canStock || canNotifs;

  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  const summaryQuery = useQuery({
    queryKey: ["stock-summary"],
    queryFn: fetchStockSummary,
    enabled: canStock && enabled,
    refetchInterval: LIVE_SYNC_INTERVAL_MS,
  });

  const stockoutQuery = useQuery({
    queryKey: ["stock-levels", "bell", "STOCKOUT"],
    queryFn: () => fetchStockLevels({ alertStatus: "STOCKOUT", page: 1, pageSize: 12 }),
    enabled: canStock && enabled,
    refetchInterval: LIVE_SYNC_INTERVAL_MS,
  });

  const lowQuery = useQuery({
    queryKey: ["stock-levels", "bell", "LOW"],
    queryFn: () => fetchStockLevels({ alertStatus: "LOW", page: 1, pageSize: 12 }),
    enabled: canStock && enabled,
    refetchInterval: LIVE_SYNC_INTERVAL_MS,
  });

  const notifQuery = useQuery({
    queryKey: ["notifications", "stock-bell"],
    queryFn: () => fetchNotifications({ unreadOnly: true, pageSize: 30 }),
    enabled: canNotifs && enabled,
    refetchInterval: LIVE_SYNC_INTERVAL_MS,
  });

  const unreadNotifs = notifQuery.data?.items ?? [];

  const alertItems = useMemo(() => {
    const stockout = stockoutQuery.data?.items ?? [];
    const low = lowQuery.data?.items ?? [];
    return [...stockout, ...low].slice(0, 14);
  }, [lowQuery.data?.items, stockoutQuery.data?.items]);

  const badgeCount = useMemo(() => {
    if (canStock && summaryQuery.data) {
      return summaryQuery.data.low + summaryQuery.data.stockout;
    }
    if (notifQuery.data?.unreadCount) {
      return notifQuery.data.unreadCount;
    }
    return alertItems.length;
  }, [alertItems.length, canNotifs, canStock, notifQuery.data?.unreadCount, summaryQuery.data]);

  const hasStockout = (summaryQuery.data?.stockout ?? 0) > 0;

  useEffect(() => {
    if (!open) {
      return;
    }
    function onPointerDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!enabled) {
    return null;
  }

  async function onMarkNotifRead(id: string) {
    await markNotificationRead(id);
    await queryClient.invalidateQueries({ queryKey: ["notifications"] });
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="ey-press relative grid size-10 place-items-center rounded-control border border-line bg-surface text-fg-muted hover:bg-wash hover:text-fg-strong"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={panelId}
        aria-label={badgeCount > 0 ? `Alertes stock : ${badgeCount} à traiter` : "Alertes stock"}
        title="Alertes stock"
      >
        <BellIcon />
        {badgeCount > 0 ? (
          <span
            className={`absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[0.6875rem] font-bold text-white ring-2 ring-surface tabular-nums ${
              hasStockout ? "bg-[#b4322a]" : "bg-[#a86a12]"
            }`}
          >
            {badgeCount > 99 ? "99+" : badgeCount}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-label="Alertes de stock"
          className="eyano-dialog-panel absolute right-0 z-50 mt-2 w-[min(100vw-2rem,24rem)] overflow-hidden rounded-panel border border-line bg-surface shadow-float"
        >
          <div className="border-b border-line px-4 py-3">
            <p className="text-[0.9375rem] font-semibold text-fg-strong">Alertes stock</p>
            <p className="mt-0.5 text-[0.8125rem] text-fg-muted">Ruptures et produits sous le seuil configuré</p>
          </div>

          <div className="max-h-[min(24rem,60vh)] overflow-y-auto overscroll-contain">
            {unreadNotifs.length > 0 ? (
              <div className="border-b border-line px-3 py-2">
                <p className="px-1 pb-2 text-xs font-semibold text-fg-muted">
                  Notifications non lues
                </p>
                <ul className="space-y-1">
                  {unreadNotifs.slice(0, 6).map((row) => (
                    <li key={row.id}>
                      <button
                        type="button"
                        onClick={() => void onMarkNotifRead(row.id)}
                        className="w-full rounded-control px-2 py-2 text-left text-[0.8125rem] hover:bg-wash"
                      >
                        <p className="font-semibold text-fg-strong">{row.title}</p>
                        <p className="mt-0.5 line-clamp-2 text-fg-muted">{row.body}</p>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {canStock ? (
              alertItems.length === 0 ? (
                <p className="px-4 py-8 text-center text-[0.8125rem] text-fg-muted">
                  Aucune rupture ni alerte de seuil sur votre périmètre.
                </p>
              ) : (
                <ul className="divide-y divide-line">
                  {alertItems.map((level) => (
                    <StockAlertRow key={level.id} level={level} />
                  ))}
                </ul>
              )
            ) : (
              <p className="px-4 py-6 text-[0.8125rem] text-fg-muted">Consultez les notifications ci-dessus pour le détail stock.</p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line bg-sunken px-4 py-2.5">
            <Link
              to="/admin/notifications"
              onClick={() => setOpen(false)}
              className="text-[0.8125rem] font-semibold text-fg-strong underline-offset-4 hover:underline"
            >
              Centre de notifications
            </Link>
            {canStock ? (
              <Link
                to="/admin/stock"
                onClick={() => setOpen(false)}
                className="text-[0.8125rem] font-medium text-fg-muted hover:text-fg-strong"
              >
                Soldes stock
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function StockAlertRow({ level }: { level: StockLevelItem }) {
  return (
    <li className="flex items-start gap-2 px-4 py-2.5">
      <AlertDot status={level.alertStatus} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[0.8125rem] font-semibold text-fg-strong">{level.product.name}</p>
        <p className="font-mono text-[0.6875rem] text-fg-muted">{level.product.reference}</p>
        <p className="mt-0.5 text-xs text-fg-muted">{locationLabel(level)}</p>
      </div>
      <div className="shrink-0 text-right">
        <StatusBadge label={stockAlertLabel(level.alertStatus)} tone={stockAlertTone(level.alertStatus)} compact />
        <p className="mt-1 text-[0.8125rem] font-semibold tabular-nums text-fg-strong">{level.quantityOnHand} u.</p>
        {level.alertStatus === "LOW" ? (
          <p className="text-[0.6875rem] text-fg-muted">seuil {level.effectiveThreshold}</p>
        ) : null}
      </div>
    </li>
  );
}

function AlertDot({ status }: { status: StockLevelItem["alertStatus"] }) {
  return (
    <span
      className={`mt-1 size-2 shrink-0 rounded-full ${status === "STOCKOUT" ? "bg-danger" : "bg-warn"}`}
      aria-hidden
    />
  );
}

function BellIcon() {
  return (
    <svg className="size-4" viewBox="0 0 24 24" fill="none" aria-hidden>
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