import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Alert } from "../../components/ui/Alert";
import { Menu, type MenuSection } from "../../components/ui/Menu";
import { Modal } from "../../components/ui/Modal";
import { useToast } from "../../components/ui/Toast";
import { Pagination } from "../../components/ui/Pagination";
import { closeCashSession, fetchCurrentCashSession, openCashSession } from "../../lib/api/cash-sessions";
import { lookupBarcode } from "../../lib/api/barcodes";
import { fetchCurrentExchangeRates } from "../../lib/api/exchange-rates";
import { DEFAULT_DECAISSEMENT_CDF_PER_USD, DEFAULT_ENCAISSEMENT_CDF_PER_USD } from "../../lib/money/exchange-rate-defaults";
import { LIVE_SYNC_STALE_TIME_MS } from "../../lib/query/live-sync";
import { fetchPosCatalog, fetchPosDailySalesReport, fetchPosWorkspace } from "../../lib/api/pos";
import { createSale, fetchSale, fetchSales } from "../../lib/api/sales";
import { formatApiErrorMessage } from "../../lib/api/errors";
import type { PosCatalogItem, PosDailySalesReport, PosWorkspaceRegister, SaleDetail, SaleListItem } from "../../lib/api/types";
import { canReadAppNotifications } from "../../lib/auth/notification-access";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../auth/AuthProvider";
import { formatCdf, formatUsd } from "../catalog/money";
import { formatSaleCollected, formatSalePaymentLabel } from "../sales/sale-list-display";
import { PosDailySalesReportPrint } from "./PosDailySalesReportPrint";
import { PosReceiptModal } from "./PosReceiptModal";
import { PosInternalIssueAlert } from "./PosInternalIssueAlert";
import { PosExpensePendingAlert } from "./PosExpensePendingAlert";
import { PosTransferShippedAlert } from "./PosTransferShippedAlert";
import { CashSessionLedgerSummary } from "../sales/CashSessionLedgerSummary";
import { cartDiscountTotal, cartSubtotal, cartTotal, mergeCartLine, type PosCartLine } from "./pos-cart";
import { encaissementCdfTotal, type PosPaymentDraft } from "./pos-payments";
import { PosCloseSessionModal } from "./PosCloseSessionModal";
import { PosOpenSessionPanel } from "./PosOpenSessionPanel";
import { PosSessionBar } from "./PosSessionBar";
import { PosInlinePayment } from "./PosInlinePayment";
import { PosCustomerFields } from "./PosCustomerFields";
import { EMPTY_POS_CUSTOMER, type PosCustomerDraft } from "./pos-customer";
import { PosCategoryRail, PosProductListRow, PosProductTile } from "./PosCatalogParts";
import { ALL_FAMILIES, PROMO_FAMILY, buildFamilies, buildLeaves, matchesFamily } from "./pos-catalog-filters";
import { posBarButtonClassName } from "./pos-shell-styles";
import { fetchNotificationUnreadCount } from "../../lib/api/notifications";
import { resolvePosRefetchInterval } from "../../lib/query/live-sync";
const POS_DISPLAY_KEY = "eyano.pos.display";
const POS_DISPLAY_MODES = ["cartes", "liste"] as const;
type PosDisplayMode = (typeof POS_DISPLAY_MODES)[number];

function readPosDisplayMode(): PosDisplayMode {
  try {
    const value = localStorage.getItem(POS_DISPLAY_KEY);
    return value === "liste" ? "liste" : "cartes";
  } catch {
    return "cartes";
  }
}

function writePosDisplayMode(mode: PosDisplayMode) {
  try {
    localStorage.setItem(POS_DISPLAY_KEY, mode);
  } catch {
    /* le choix reste actif pour la session */
  }
}

function pickDefaultRegister(registers: PosWorkspaceRegister[], primaryStoreId: string | null): PosWorkspaceRegister | null {
  if (registers.length === 0) {
    return null;
  }
  const inPrimary = primaryStoreId ? registers.filter((row) => row.store.id === primaryStoreId) : registers;
  const withSession = inPrimary.find((row) => row.openSession) ?? registers.find((row) => row.openSession);
  return withSession ?? inPrimary.find((row) => row.isDefault) ?? inPrimary[0] ?? null;
}

function cashierDisplayName(firstName: string, lastName: string): string {
  return `${firstName} ${lastName}`.trim();
}

export function PosHomePage() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();
  const scanRef = useRef<HTMLInputElement>(null);
  const [registerId, setRegisterId] = useState("");
  const [query, setQuery] = useState("");
  const [family, setFamily] = useState<string>(ALL_FAMILIES);
  const [leaf, setLeaf] = useState<string | null>(null);
  const [paymentState, setPaymentState] = useState<{ signature: string; drafts: PosPaymentDraft[] }>({
    signature: "",
    drafts: [],
  });
  const [showSessionSummary, setShowSessionSummary] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [cart, setCart] = useState<PosCartLine[]>([]);
  const [customer, setCustomer] = useState<PosCustomerDraft>(EMPTY_POS_CUSTOMER);
  const [lastSale, setLastSale] = useState<SaleDetail | null>(null);
  const [receiptSale, setReceiptSale] = useState<SaleDetail | null>(null);
  const [showCloseSession, setShowCloseSession] = useState(false);
  const [showSalesModal, setShowSalesModal] = useState(false);
  const [displayMode, setDisplayMode] = useState<PosDisplayMode>(readPosDisplayMode);
  const [sessionHistoryPage, setSessionHistoryPage] = useState(1);
  const [dailyReportPrint, setDailyReportPrint] = useState<PosDailySalesReport | null>(null);
  const [dailyReportBusy, setDailyReportBusy] = useState(false);
  const checkoutKeyRef = useRef<string | null>(null);
  const checkoutSignatureRef = useRef<string>("");

  const workspaceQuery = useQuery({
    queryKey: ["pos-workspace"],
    queryFn: fetchPosWorkspace,
  });

  const registers = workspaceQuery.data?.registers ?? [];
  const activeRegister = registers.find((row) => row.id === registerId) ?? null;
  const storeLocked =
    user?.role.code === "CASHIER" && (user.stores.length === 1 || registers.length <= 1);

  useEffect(() => {
    if (!workspaceQuery.data || registerId) {
      return;
    }
    const picked = pickDefaultRegister(workspaceQuery.data.registers, workspaceQuery.data.primaryStoreId);
    if (picked) {
      setRegisterId(picked.id);
    }
  }, [registerId, workspaceQuery.data]);

  const sessionQuery = useQuery({
    queryKey: ["cash-session", registerId],
    queryFn: () => fetchCurrentCashSession(registerId),
    enabled: Boolean(registerId),
  });

  const storeId = sessionQuery.data?.store.id ?? activeRegister?.store.id ?? null;
  const storeLabel = sessionQuery.data?.store ?? activeRegister?.store;
  const canReceiveTransfers = hasPermission(user, "transfers.receive");
  const canReadNotifications = canReadAppNotifications(user);

  const ratesQuery = useQuery({
    queryKey: ["exchange-rates-current"],
    queryFn: fetchCurrentExchangeRates,
    enabled: Boolean(sessionQuery.data),
    staleTime: LIVE_SYNC_STALE_TIME_MS,
  });

  const encaissementRate = ratesQuery.data?.encaissement?.rate ?? DEFAULT_ENCAISSEMENT_CDF_PER_USD;
  const decaissementRate = ratesQuery.data?.decaissement?.rate ?? DEFAULT_DECAISSEMENT_CDF_PER_USD;

  const catalogQuery = useQuery({
    queryKey: ["pos-catalog", storeId],
    queryFn: () => fetchPosCatalog(storeId!),
    enabled: Boolean(storeId && sessionQuery.data),
  });

  const cashSessionId = sessionQuery.data?.id;

  const recentSalesQuery = useQuery({
    queryKey: ["pos-recent-sales", storeId, cashSessionId],
    queryFn: () =>
      fetchSales({
        storeId: storeId!,
        cashSessionId: cashSessionId!,
        pageSize: 30,
        status: "COMPLETED",
      }),
    enabled: Boolean(storeId && cashSessionId),
  });

  const storeHistoryQuery = useQuery({
    queryKey: ["pos-store-history", storeId, cashSessionId, sessionHistoryPage],
    queryFn: () =>
      fetchSales({
        storeId: storeId!,
        cashSessionId: cashSessionId!,
        page: sessionHistoryPage,
        pageSize: 15,
        status: "COMPLETED",
      }),
    enabled: Boolean(storeId && cashSessionId),
  });

  useEffect(() => {
    setSessionHistoryPage(1);
  }, [cashSessionId, storeId]);

  const mySales = useMemo(() => {
    if (!user || !recentSalesQuery.data) {
      return [];
    }
    const label = cashierDisplayName(user.firstName, user.lastName);
    return recentSalesQuery.data.items.filter((sale) => sale.cashierName === label).slice(0, 5);
  }, [recentSalesQuery.data, user]);

  const catalogItems = useMemo(() => catalogQuery.data?.items ?? [], [catalogQuery.data?.items]);
  const families = useMemo(() => buildFamilies(catalogItems), [catalogItems]);
  const promoCount = useMemo(() => catalogItems.filter((item) => item.discountPercent > 0).length, [catalogItems]);
  const leaves = useMemo(
    () => (family === ALL_FAMILIES || family === PROMO_FAMILY ? [] : buildLeaves(catalogItems, family)),
    [catalogItems, family],
  );

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalogItems.filter((item) => {
      if (!matchesFamily(item, family)) {
        return false;
      }
      if (leaf && item.category?.id !== leaf) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        item.name.toLowerCase().includes(q) ||
        item.reference.toLowerCase().includes(q) ||
        (item.barcode?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [catalogItems, family, leaf, query]);

  const expensePendingQuery = useQuery({
    queryKey: ["notification-unread", "EXPENSE_DRAWER_PENDING", storeId],
    queryFn: () => fetchNotificationUnreadCount({ storeId: storeId!, type: "EXPENSE_DRAWER_PENDING" }),
    enabled: canReadNotifications && Boolean(storeId),
    refetchInterval: () => resolvePosRefetchInterval(),
  });
  const expensePendingCount = expensePendingQuery.data?.count ?? 0;

  // Les paiements saisis ne valent que pour le panier sur lequel ils ont été saisis.
  const cartSignature = useMemo(() => cart.map((line) => `${line.productId}:${line.quantity}`).join("|"), [cart]);
  const paymentDrafts = paymentState.signature === cartSignature ? paymentState.drafts : [];
  const setPaymentDrafts = useCallback(
    (drafts: PosPaymentDraft[]) => setPaymentState({ signature: cartSignature, drafts }),
    [cartSignature],
  );

  const openSessionMutation = useMutation({
    mutationFn: (payload: {
      cashRegisterId: string;
      openingFloatUsd: number;
      openingFloatCdf: number;
      floatMovementId?: string;
    }) => openCashSession(payload),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["pos-workspace"] });
      await queryClient.invalidateQueries({ queryKey: ["cash-session", registerId] });
      await queryClient.invalidateQueries({ queryKey: ["pos-recent-sales", storeId] });
      await queryClient.invalidateQueries({ queryKey: ["pos-store-history", storeId] });
      await queryClient.invalidateQueries({ queryKey: ["available-floats"] });
      pushToast({ tone: "success", message: "Session de caisse ouverte." });
    },
    onError: (error) => pushToast({ tone: "error", message: formatApiErrorMessage(error, "Ouverture impossible.") }),
  });

  const closeSessionMutation = useMutation({
    mutationFn: (payload: { countedUsd: number; countedCdf: number; note?: string }) => {
      if (!sessionQuery.data?.id) {
        throw new Error("Session requise");
      }
      return closeCashSession(sessionQuery.data.id, payload);
    },
    onSuccess: async (closed) => {
      setShowCloseSession(false);
      setCart([]);
      const vUsd = closed.varianceUsd ?? 0;
      const vCdf = closed.varianceCdf ?? 0;
      pushToast({
        tone: Math.abs(vUsd) > 0.01 || Math.abs(vCdf) > 100 ? "info" : "success",
        message: `Caisse clôturée. Écart : ${formatUsd(vUsd)} / ${formatCdf(vCdf)}. Déconnexion…`,
      });
      try {
        await logout();
      } finally {
        navigate("/login", { replace: true });
      }
    },
    onError: (error) => pushToast({ tone: "error", message: formatApiErrorMessage(error, "Clôture refusée.") }),
  });

  const saleMutation = useMutation({
    mutationFn: async (payments: PosPaymentDraft[]) => {
      if (!sessionQuery.data?.id) {
        throw new Error("Session requise");
      }
      if (cart.length === 0) {
        throw new Error("Panier vide");
      }
      // Nouvelle clé d'idempotence dès que le panier ou les paiements diffèrent de la dernière tentative ;
      // une relance identique (après une coupure réseau) réutilise la même clé et ne crée pas de doublon.
      const customerName = customer.name.trim();
      const customerPhone = customer.phone.trim();
      const attemptSignature = `${cartSignature}#${payments
        .map((row) => `${row.method}:${row.currency}:${row.amount}:${row.providerReference ?? ""}`)
        .join("|")}#${customerPhone}:${customerName}`;
      if (!checkoutKeyRef.current || checkoutSignatureRef.current !== attemptSignature) {
        checkoutKeyRef.current = crypto.randomUUID();
        checkoutSignatureRef.current = attemptSignature;
      }
      return createSale(checkoutKeyRef.current, {
        cashSessionId: sessionQuery.data.id,
        items: cart.map((line) => ({ productId: line.productId, quantity: line.quantity })),
        payments: payments.map((row) => ({
          method: row.method,
          currency: row.currency,
          amount: row.amount,
          providerReference: row.providerReference,
        })),
        customerName: customerName || undefined,
        customerPhone: customerPhone || undefined,
      });
    },
    onSuccess: async (sale) => {
      checkoutKeyRef.current = null;
      setCart([]);
      setCustomer(EMPTY_POS_CUSTOMER);
      setPaymentDrafts([]);
      setLastSale(sale);
      setReceiptSale(sale);
      await queryClient.invalidateQueries({ queryKey: ["pos-catalog", storeId] });
      await queryClient.invalidateQueries({ queryKey: ["pos-recent-sales", storeId] });
      await queryClient.invalidateQueries({ queryKey: ["pos-store-history", storeId] });
      await queryClient.invalidateQueries({ queryKey: ["cash-session", registerId] });
      pushToast({
        tone: sale.idempotentReplay ? "info" : "success",
        message: sale.idempotentReplay
          ? `Vente ${sale.number} déjà enregistrée.`
          : `Vente ${sale.number} validée et stock déduit.`,
      });
    },
    onError: (error) => pushToast({ tone: "error", message: formatApiErrorMessage(error, "Vente refusée.") }),
  });

  const totals = useMemo(
    () => ({
      subtotal: cartSubtotal(cart),
      discount: cartDiscountTotal(cart),
      total: cartTotal(cart),
    }),
    [cart],
  );

  const totalDisplayCdf = useMemo(
    () => encaissementCdfTotal(totals.total, encaissementRate),
    [encaissementRate, totals.total],
  );

  const refocusScan = useCallback(() => {
    window.setTimeout(() => scanRef.current?.focus(), 0);
  }, []);

  useEffect(() => {
    refocusScan();
  }, [cart.length, sessionQuery.data?.id, refocusScan]);


  // F2 : retour au champ scan / recherche, depuis n'importe où dans la caisse.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "F2") {
        event.preventDefault();
        scanRef.current?.focus();
        scanRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const addCatalogProduct = (product: PosCatalogItem) => {
    if (!product.isAuthorized) {
      pushToast({ tone: "error", message: "Ce produit n'est pas autorisé à la vente dans cette boutique." });
      return;
    }
    if (product.stock <= 0) {
      pushToast({
        tone: "error",
        message: "Stock insuffisant : quantité disponible indisponible pour cette vente.",
      });
      return;
    }
    const line: PosCartLine = {
      productId: product.id,
      reference: product.reference,
      name: product.name,
      barcode: product.barcode,
      officialPrice: product.officialPrice,
      discountPercent: product.discountPercent,
      finalUnitPrice: product.finalPrice,
      quantity: 1,
      quantityAvailable: product.stock,
    };
    setCart((prev) => mergeCartLine(prev, line));
  };

  const handleScanSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const code = query.trim();
    if (!code || !storeId) {
      if (!storeId && code) {
        pushToast({ tone: "info", message: "Ouvrez la session de caisse avant de scanner." });
      }
      return;
    }
    try {
      const result = await lookupBarcode(code, storeId);
      if (result.product.status !== "ACTIVE") {
        pushToast({ tone: "error", message: "Produit non vendable." });
        return;
      }
      const available = result.stock?.quantityAvailable ?? null;
      if (available !== null && available <= 0) {
        pushToast({ tone: "error", message: "Rupture sur cette boutique." });
        return;
      }
      const incoming: PosCartLine = {
        productId: result.product.id,
        reference: result.product.reference,
        name: result.product.name,
        barcode: result.barcode?.code ?? null,
        officialPrice: result.product.officialPrice,
        discountPercent: result.product.discountPercent,
        finalUnitPrice: result.product.finalPrice,
        quantity: 1,
        quantityAvailable: available,
      };
      setCart((prev) => mergeCartLine(prev, incoming));
      setQuery("");
      pushToast({ tone: "success", message: `${result.product.reference} ajouté.` });
    } catch (error) {
      // Saisie au clavier : si la recherche ne désigne qu'un seul article, on l'ajoute.
      const only = filteredCatalog.length === 1 ? filteredCatalog[0] : null;
      if (only) {
        addCatalogProduct(only);
        setQuery("");
      } else {
        pushToast({
          tone: "error",
          title: "Article inconnu",
          message: formatApiErrorMessage(error, "Aucun produit pour ce scan."),
        });
      }
    } finally {
      refocusScan();
    }
  };

  const updateCartQty = (productId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((line) => {
          if (line.productId !== productId) {
            return line;
          }
          const next = line.quantity + delta;
          const max = line.quantityAvailable ?? 9_999;
          if (next > max) {
            pushToast({
              tone: "error",
              message: "Stock insuffisant : quantité disponible indisponible pour cette vente.",
            });
            return line;
          }
          return { ...line, quantity: next };
        })
        .filter((line) => line.quantity > 0),
    );
  };

  const confirmSale = (payments: PosPaymentDraft[]) => {
    if (!sessionQuery.data?.id) {
      pushToast({ tone: "error", message: "Veuillez d'abord ouvrir une session de caisse." });
      return;
    }
    if (!canSell || cart.length === 0 || saleMutation.isPending) {
      return;
    }
    // Les paiements restent affichés : en cas de refus, la caissière peut relancer la même vente.
    setPaymentDrafts(payments);
    saleMutation.mutate(payments);
  };

  const canOpenSession = user?.permissions.includes("cash.session") ?? false;
  const canSell = user?.permissions.includes("sales.create") ?? false;

  const printDailySalesReport = useCallback(async () => {
    if (!storeId || !registerId) {
      pushToast({ tone: "info", message: "Sélectionnez une caisse." });
      return;
    }
    setDailyReportBusy(true);
    try {
      const report = await fetchPosDailySalesReport({ storeId, cashRegisterId: registerId });
      setDailyReportPrint(report);
    } catch (error) {
      pushToast({
        tone: "error",
        message: formatApiErrorMessage(error, "Impossible de préparer le rapport journalier."),
      });
    } finally {
      setDailyReportBusy(false);
    }
  }, [pushToast, registerId, storeId]);
  const loadError = workspaceQuery.isError
    ? formatApiErrorMessage(workspaceQuery.error, "Espace caisse indisponible.")
    : null;

  const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  const isWideBar = useMediaQuery("(min-width: 768px)");
  const qtyInCart = (productId: string) => cart.find((line) => line.productId === productId)?.quantity ?? 0;
  const session = sessionQuery.data;
  const fallbackAlertStoreId = workspaceQuery.data?.primaryStoreId ?? user?.stores[0]?.id ?? null;

  const sessionMenuSections: MenuSection[] = [
    // Sur petit écran, les actions de la barre passent dans le menu Session.
    ...(!isWideBar
      ? [
          {
            title: "Caisse",
            items: [
              ...(storeId && registerId
                ? [{ label: "Rapport du jour", hint: "A4", busy: dailyReportBusy, onSelect: () => void printDailySalesReport() }]
                : []),
              ...(hasPermission(user, "cash.session")
                ? [
                    {
                      label: "Dépenses tiroir",
                      hint: expensePendingCount > 0 ? `${expensePendingCount} à confirmer` : undefined,
                      onSelect: () => navigate("/pos/confirm-expenses"),
                    },
                  ]
                : []),
              ...(session && canOpenSession
                ? [
                    {
                      label: "Clôturer la caisse",
                      onSelect: () => {
                        if (cart.length > 0) {
                          pushToast({ tone: "info", message: "Videz le panier avant de clôturer la caisse." });
                          return;
                        }
                        setShowCloseSession(true);
                      },
                    },
                  ]
                : []),
            ],
          },
        ]
      : []),
    {
      title: "Mes ventes",
      items: [
        {
          label: "Mes 5 dernières ventes",
          hint: String(mySales.length),
          onSelect: () => setShowSalesModal(true),
        },
        ...(lastSale
          ? [{ label: "Réimprimer le dernier ticket", hint: lastSale.number, onSelect: () => setReceiptSale(lastSale) }]
          : []),
      ],
    },
    {
      title: "Session",
      items: [
        { label: "Résumé de la session", hint: "Tiroir", disabled: !session, onSelect: () => setShowSessionSummary(true) },
        { label: "Historique des ventes", hint: "Session", disabled: !session, onSelect: () => setShowHistory(true) },
        ...(hasPermission(user, "cash.session")
          ? [{ label: "PV de recouvrement", hint: "A4", onSelect: () => navigate("/pos/remittances") }]
          : []),
      ],
    },
    ...(canReceiveTransfers
      ? [
          {
            title: "Stock",
            items: [{ label: "Réception des transferts", onSelect: () => navigate("/pos/receive-transfers?status=SHIPPED") }],
          },
        ]
      : []),
    {
      title: "Aide",
      items: [{ label: "Aide de la caisse", onSelect: () => navigate("/pos/aide?page=/pos") }],
    },
  ];

  return (
    <main className="flex min-h-0 flex-1 flex-col lg:h-[calc(100dvh-3.75rem)] lg:flex-none lg:overflow-y-auto">
      {receiptSale ? <PosReceiptModal sale={receiptSale} onClose={() => setReceiptSale(null)} /> : null}
      {dailyReportPrint ? (
        <PosDailySalesReportPrint report={dailyReportPrint} onPrinted={() => setDailyReportPrint(null)} />
      ) : null}

      {showCloseSession && session ? (
        <PosCloseSessionModal
          session={session}
          busy={closeSessionMutation.isPending}
          onClose={() => {
            if (!closeSessionMutation.isPending) {
              setShowCloseSession(false);
            }
          }}
          onConfirm={(payload) => {
            void closeSessionMutation.mutateAsync(payload);
          }}
        />
      ) : null}

      <PosSessionBar
        storeLabel={storeLabel ?? null}
        registers={registers}
        registerId={registerId}
        storeLocked={storeLocked}
        onRegisterChange={(id) => {
          setRegisterId(id);
          setCart([]);
          setCustomer(EMPTY_POS_CUSTOMER);
        }}
        sessionOpen={Boolean(session)}
        sessionOpenedAt={session?.openedAt ?? null}
        actions={
          <>
            {storeId && registerId ? (
              <button
                type="button"
                disabled={dailyReportBusy}
                onClick={() => void printDailySalesReport()}
                className={`${posBarButtonClassName()} hidden md:inline-flex`}
                title="Imprimer le rapport A4 des ventes du jour (cette caisse)"
              >
                <DailyReportIcon />
                <span className="text-left leading-tight">
                  {dailyReportBusy ? "Rapport…" : "Rapport jour"}
                  {session ? (
                    <span className="hidden text-[0.6875rem] font-medium text-nav-muted tabular-nums 2xl:block">
                      {session.salesCount} vente{session.salesCount > 1 ? "s" : ""} dans la session
                    </span>
                  ) : null}
                </span>
              </button>
            ) : null}
            {hasPermission(user, "cash.session") ? (
              <Link to="/pos/confirm-expenses" className={`${posBarButtonClassName("warn")} hidden md:inline-flex`}>
                <WalletIcon />
                Dépenses tiroir
                {expensePendingCount > 0 ? (
                  <span className="absolute -top-2 -right-2 grid h-5 min-w-5 place-items-center rounded-full bg-[#f59e0b] px-1 text-[0.6875rem] font-extrabold text-[#0b1b4d] tabular-nums ring-2 ring-nav">
                    {expensePendingCount > 9 ? "9+" : expensePendingCount}
                  </span>
                ) : null}
              </Link>
            ) : null}
            <Menu label="Session" sections={sessionMenuSections} icon={<HistoryIcon />} />
            {session && canOpenSession ? (
              <button
                type="button"
                onClick={() => {
                  if (cart.length > 0) {
                    pushToast({ tone: "info", message: "Videz le panier avant de clôturer la caisse." });
                    return;
                  }
                  setShowCloseSession(true);
                }}
                className={`${posBarButtonClassName("danger")} hidden md:inline-flex`}
              >
                <LockIcon />
                <span className="hidden sm:inline">Clôturer</span>
              </button>
            ) : null}
          </>
        }
      />

      {loadError ? (
        <div className="px-4 pt-4">
          <Alert tone="error">{loadError}</Alert>
        </div>
      ) : null}

      {!session && !sessionQuery.isLoading && activeRegister ? (
        <div className="mx-auto w-full max-w-3xl px-4 py-8">
          <PosOpenSessionPanel
            register={activeRegister}
            canOpen={canOpenSession && Boolean(registerId)}
            busy={openSessionMutation.isPending}
            onOpen={(payload) =>
              openSessionMutation.mutate({
                cashRegisterId: registerId,
                ...payload,
              })
            }
          />
        </div>
      ) : null}

      {session ? (
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-rows-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_24rem] xl:grid-cols-[6.25rem_minmax(0,1fr)_27rem]">
          <div className="hidden min-h-0 xl:block">
            <PosCategoryRail
              families={families}
              total={catalogItems.length}
              promoCount={promoCount}
              selected={family}
              onSelect={(id) => {
                setFamily(id);
                setLeaf(null);
              }}
            />
          </div>

          <section className="@container flex min-h-0 min-w-0 flex-col gap-3 overflow-y-auto px-4 py-4 lg:px-5" aria-label="Catalogue">
            <PosTransferShippedAlert storeId={storeId} fallbackStoreId={fallbackAlertStoreId} pollEnabled={canReadNotifications} />
            <PosInternalIssueAlert storeId={storeId} fallbackStoreId={fallbackAlertStoreId} pollEnabled={canReadNotifications} />
            <PosExpensePendingAlert storeId={storeId} fallbackStoreId={fallbackAlertStoreId} pollEnabled={canReadNotifications} />

            <div className="flex gap-2.5">
              <form
                onSubmit={handleScanSubmit}
                className="flex h-14 min-w-0 flex-1 items-center gap-3 rounded-[12px] border-2 border-ink bg-surface pr-2 pl-4 shadow-[0_0_0_4px_rgb(31_58_138/0.12)]"
              >
                <BarcodeIcon className="size-5 shrink-0 text-fg-strong" />
                <label className="min-w-0 flex-1">
                  <span className="sr-only">Scanner un code-barres ou rechercher un article</span>
                  <input
                    ref={scanRef}
                    type="text"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Scanner un code-barres ou rechercher un article…"
                    className="h-full w-full bg-transparent text-base text-fg-strong outline-none placeholder:text-fg-subtle"
                    autoComplete="off"
                    spellCheck={false}
                  />
                </label>
                {query ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      refocusScan();
                    }}
                    aria-label="Effacer la recherche"
                    className="grid size-8 shrink-0 place-items-center rounded-control text-fg-muted hover:bg-wash"
                  >
                    <svg className="size-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden>
                      <path d="M4 4l8 8M12 4l-8 8" />
                    </svg>
                  </button>
                ) : (
                  <kbd className="hidden shrink-0 rounded border border-line px-1.5 py-0.5 text-xs text-fg-muted sm:block">F2</kbd>
                )}
                <button
                  type="submit"
                  className="ey-press h-10 shrink-0 rounded-control bg-ink px-4 text-sm font-bold text-on-ink hover:bg-ink-hover"
                >
                  Ajouter
                </button>
              </form>
              <div className="flex shrink-0 rounded-[12px] border border-line bg-surface p-1" role="radiogroup" aria-label="Affichage du catalogue">
                {(["cartes", "liste"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    role="radio"
                    aria-checked={displayMode === mode}
                    aria-label={mode === "cartes" ? "Afficher en cartes" : "Afficher en liste"}
                    onClick={() => {
                      setDisplayMode(mode);
                      writePosDisplayMode(mode);
                    }}
                    className={`grid w-11 place-items-center rounded-control ${
                      displayMode === mode ? "bg-ink text-on-ink" : "text-fg-muted hover:bg-wash"
                    }`}
                  >
                    {mode === "cartes" ? <GridIcon /> : <ListIcon />}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Sous xl, la colonne des familles devient une rangée de filtres. */}
              <div className="flex flex-wrap gap-2 xl:hidden">
                {[{ id: ALL_FAMILIES, name: "Tout" }, ...families, ...(promoCount > 0 ? [{ id: PROMO_FAMILY, name: "Promos" }] : [])].map((row) => (
                  <FilterChip
                    key={row.id}
                    active={family === row.id}
                    onClick={() => {
                      setFamily(row.id);
                      setLeaf(null);
                    }}
                  >
                    {row.name}
                  </FilterChip>
                ))}
              </div>
              {leaves.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  <FilterChip active={leaf === null} onClick={() => setLeaf(null)}>
                    Toutes
                  </FilterChip>
                  {leaves.map((row) => (
                    <FilterChip key={row.id} active={leaf === row.id} onClick={() => setLeaf(row.id)}>
                      {row.name}
                    </FilterChip>
                  ))}
                </div>
              ) : null}
              <p className="ml-auto text-[0.8125rem] text-fg-muted tabular-nums">
                {filteredCatalog.length} article{filteredCatalog.length > 1 ? "s" : ""}
                {storeLabel ? ` à ${storeLabel.name}` : ""}
              </p>
            </div>

            {catalogQuery.isLoading ? (
              <div className="grid grid-cols-2 gap-2.5 @min-[30rem]:grid-cols-3 @min-[40rem]:grid-cols-4 @min-[48rem]:grid-cols-5" aria-busy="true">
                {Array.from({ length: 10 }, (_, index) => (
                  <div key={index} className="ey-skeleton aspect-[3/4] rounded-[12px]" />
                ))}
              </div>
            ) : catalogQuery.isError ? (
              <Alert tone="error">{formatApiErrorMessage(catalogQuery.error, "Catalogue indisponible.")}</Alert>
            ) : filteredCatalog.length === 0 ? (
              <div className="rounded-panel border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
                <p className="font-semibold text-fg-strong">Aucun article ne correspond</p>
                <p className="mt-1 text-sm text-fg-muted">Modifiez la recherche ou choisissez une autre famille.</p>
              </div>
            ) : displayMode === "cartes" ? (
              <div className="grid grid-cols-2 gap-2.5 @min-[30rem]:grid-cols-3 @min-[40rem]:grid-cols-4 @min-[48rem]:grid-cols-5">
                {filteredCatalog.map((product) => (
                  <PosProductTile
                    key={product.id}
                    product={product}
                    inCart={qtyInCart(product.id)}
                    onAdd={() => addCatalogProduct(product)}
                  />
                ))}
              </div>
            ) : (
              <div className="overflow-hidden rounded-panel border border-line bg-surface">
                {filteredCatalog.map((product) => (
                  <PosProductListRow
                    key={product.id}
                    product={product}
                    inCart={qtyInCart(product.id)}
                    onAdd={() => addCatalogProduct(product)}
                  />
                ))}
              </div>
            )}
          </section>

          <aside
            id="pos-ticket"
            className="flex min-h-0 scroll-mt-16 flex-col border-t border-line bg-surface pb-20 lg:overflow-y-auto lg:border-t-0 lg:border-l lg:pb-0"
            aria-label="Ticket et encaissement"
          >
            <div className="flex shrink-0 items-baseline justify-between gap-3 border-b border-dashed border-line-strong px-5 pt-4 pb-3 short:pt-2.5 short:pb-2">
              <h2 className="font-wide text-xl font-[650] text-fg-strong short:text-lg">Ticket</h2>
              <span className="text-[0.8125rem] text-fg-muted tabular-nums">
                {cartCount === 0 ? "Nouvelle vente" : `${cartCount} article${cartCount > 1 ? "s" : ""}`}
              </span>
            </div>

            <div className="min-h-[7rem] flex-1 px-5 lg:min-h-[10rem] lg:overflow-y-auto short:min-h-[7rem]">
              {cart.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-8 text-center lg:py-5 short:py-3">
                  <span className="grid size-11 place-items-center rounded-full bg-sunken text-fg-muted">
                    <BagIcon className="size-5" />
                  </span>
                  <p className="text-sm font-semibold text-fg-strong">Ticket vide</p>
                  <p className="max-w-[16rem] text-xs leading-relaxed text-fg-muted short:hidden">
                    Scannez un code-barres ou touchez un article pour démarrer la vente.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-line">
                  {cart.map((line) => (
                    <li key={line.productId} className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 py-2.5 short:py-1.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-fg-strong">{line.name}</p>
                        <p className="truncate text-xs text-fg-muted tabular-nums">
                          {formatUsd(line.finalUnitPrice)} l’unité
                          {line.discountPercent > 0 ? <span className="text-success">, remise {line.discountPercent} %</span> : null}
                        </p>
                      </div>
                      <div className="flex items-center overflow-hidden rounded-control border border-line-strong">
                        <QtyButton label={`Retirer un ${line.name}`} onClick={() => updateCartQty(line.productId, -1)}>
                          −
                        </QtyButton>
                        <span className="grid h-9 w-8 place-items-center border-x border-line bg-sunken text-sm font-bold text-fg-strong tabular-nums">
                          {line.quantity}
                        </span>
                        <QtyButton label={`Ajouter un ${line.name}`} onClick={() => updateCartQty(line.productId, 1)}>
                          +
                        </QtyButton>
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="min-w-[4.5rem] text-right text-sm font-bold text-fg-strong tabular-nums">
                          {formatUsd(line.finalUnitPrice * line.quantity)}
                        </span>
                        <button
                          type="button"
                          className="grid size-8 place-items-center rounded-control text-fg-subtle hover:bg-danger-soft hover:text-danger"
                          aria-label={`Retirer ${line.name} du ticket`}
                          onClick={() => updateCartQty(line.productId, -line.quantity)}
                        >
                          <TrashIcon />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="shrink-0 space-y-1 border-t border-dashed border-line-strong px-5 py-3 text-[0.8125rem] short:grid short:grid-cols-2 short:gap-x-6 short:space-y-0 short:py-2">
              <div className="flex justify-between text-fg-muted">
                <span>Sous-total</span>
                <span className="tabular-nums">{formatUsd(totals.subtotal)}</span>
              </div>
              <div className="flex justify-between text-fg-muted">
                <span>Remises</span>
                <span className={`tabular-nums ${totals.discount > 0 ? "font-semibold text-success" : ""}`}>
                  {totals.discount > 0 ? `−${formatUsd(totals.discount)}` : formatUsd(0)}
                </span>
              </div>
            </div>

            <PosCustomerFields
              // Après chaque vente, le bloc client se referme.
              key={lastSale?.id ?? "first"}
              value={customer}
              onChange={setCustomer}
              disabled={!canSell || saleMutation.isPending}
            />

            <div className="ey-nav-ink ey-ink-scope shrink-0 bg-nav px-5 pt-4 pb-5 text-nav-fg short:pt-3 short:pb-3">
              <div className="mb-3 flex items-end justify-between gap-3 short:mb-2">
                <div className="min-w-0">
                  <p className="text-[0.8125rem] text-nav-muted">Total à payer</p>
                  <p className="font-wide text-[2.5rem] leading-none font-[680] text-nav-strong tabular-nums short:text-[2rem]">{formatUsd(totals.total)}</p>
                </div>
                <p className="shrink-0 text-right text-[0.8125rem] text-nav-muted">
                  soit
                  <span className="block text-[0.9375rem] font-semibold text-nav-strong tabular-nums">{formatCdf(totalDisplayCdf)}</span>
                </p>
              </div>
              <PosInlinePayment
                // Un ticket vide (vente validée ou articles retirés) remet la saisie à zéro : montant, devise, moyen, référence.
                key={cart.length === 0 ? "idle" : "sale"}
                saleTotalUsd={totals.total}
                encaissementRate={encaissementRate}
                decaissementRate={decaissementRate}
                busy={saleMutation.isPending}
                disabled={!canSell || cart.length === 0}
                drafts={paymentDrafts}
                onDraftsChange={setPaymentDrafts}
                onConfirm={confirmSale}
                onValidationMessage={(message) => pushToast({ tone: "error", message })}
              />
              {!canSell ? (
                <p className="mt-2 text-center text-xs text-nav-muted">Votre profil ne permet pas d’enregistrer des ventes.</p>
              ) : null}
            </div>
          </aside>
        </div>
      ) : null}

      {session && cart.length > 0 ? (
        <a
          href="#pos-ticket"
          className="ey-nav-ink fixed inset-x-3 bottom-3 z-20 flex items-center justify-between gap-3 rounded-panel bg-nav px-4 py-3 text-nav-strong shadow-float lg:hidden"
        >
          <span className="text-[0.8125rem] text-nav-fg">
            Ticket, {cartCount} article{cartCount > 1 ? "s" : ""}
          </span>
          <span className="flex items-center gap-2 font-wide text-lg font-bold tabular-nums">
            {formatUsd(totals.total)}
            <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
              <path d="M6 9l6 6 6-6" />
            </svg>
          </span>
        </a>
      ) : null}

      {showSalesModal ? (
        <RecentSalesModal sales={mySales} onClose={() => setShowSalesModal(false)} onReprint={setReceiptSale} />
      ) : null}

      {showSessionSummary && session ? (
        <Modal title="Résumé de la session" description="Fond de caisse, encaissements et dépenses du tiroir." onClose={() => setShowSessionSummary(false)} size="md">
          <CashSessionLedgerSummary session={session} variant="pos" title={`Session #${session.id.slice(0, 8).toUpperCase()}`} />
        </Modal>
      ) : null}

      {showHistory && session && storeLabel ? (
        <Modal
          title="Historique des ventes de la session"
          description={`${storeLabel.name}${storeLabel.city ? `, ${storeLabel.city}` : ""}`}
          onClose={() => setShowHistory(false)}
          size="xl"
        >
          <div className="-mx-5 overflow-x-auto border-y border-line sm:-mx-6">
            <table className="ey-table min-w-[720px]">
              <thead>
                <tr>
                  <th scope="col">N° de ticket</th>
                  <th scope="col">Date</th>
                  <th scope="col">Caissier</th>
                  <th scope="col">Paiement</th>
                  <th scope="col" className="is-num">
                    Total
                  </th>
                  <th scope="col" className="is-num">
                    Encaissé
                  </th>
                  <th scope="col">
                    <span className="sr-only">Ticket</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {(storeHistoryQuery.data?.items ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-fg-muted">
                      {storeHistoryQuery.isLoading ? "Chargement…" : "Aucune vente enregistrée sur cette session de caisse."}
                    </td>
                  </tr>
                ) : (
                  storeHistoryQuery.data?.items.map((sale) => (
                    <tr key={sale.id}>
                      <td className="font-mono font-semibold text-fg-strong">{sale.number}</td>
                      <td className="text-fg-muted tabular-nums">{new Date(sale.completedAt).toLocaleString("fr-FR")}</td>
                      <td>{sale.cashierName}</td>
                      <td className="text-fg-muted">
                        {formatSalePaymentLabel(sale)}
                        {sale.primaryPayment?.providerReference ? ` · ${sale.primaryPayment.providerReference}` : ""}
                      </td>
                      <td className="is-num">{formatUsd(sale.total)}</td>
                      <td className="is-num font-semibold text-fg-strong">{formatSaleCollected(sale)}</td>
                      <td className="text-right">
                        <button
                          type="button"
                          onClick={() => void reprintListSale(sale.id, setReceiptSale)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-control border border-line-strong px-2.5 text-xs font-semibold text-fg-strong hover:bg-wash"
                        >
                          <PrinterIcon className="size-3.5" />
                          Ticket
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {storeHistoryQuery.data ? (
            <div className="pt-3">
              <Pagination
                page={storeHistoryQuery.data.page}
                totalPages={storeHistoryQuery.data.totalPages}
                totalItems={storeHistoryQuery.data.total}
                onPageChange={setSessionHistoryPage}
                itemLabel="ventes"
              />
            </div>
          ) : null}
        </Modal>
      ) : null}
    </main>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`ey-press h-9 rounded-full border px-3.5 text-[0.8125rem] font-semibold transition-colors ${
        active ? "border-ink bg-selected text-fg-strong" : "border-line-strong bg-surface text-fg-muted hover:text-fg-strong"
      }`}
    >
      {children}
    </button>
  );
}

function GridIcon() {
  return (
    <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <rect x="4" y="4" width="7" height="7" rx="1.5" />
      <rect x="13" y="4" width="7" height="7" rx="1.5" />
      <rect x="4" y="13" width="7" height="7" rx="1.5" />
      <rect x="13" y="13" width="7" height="7" rx="1.5" />
    </svg>
  );
}

function ListIcon() {
  return (
    <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <path d="M4 6h16M4 12h16M4 18h16" strokeLinecap="round" />
    </svg>
  );
}

function WalletIcon() {
  return (
    <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
      <rect x="3" y="6" width="18" height="14" rx="2" />
      <path d="M3 10h18M16 15h2" />
    </svg>
  );
}

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => true,
  );
}

async function reprintListSale(saleId: string, onPrint: (sale: SaleDetail) => void) {
  const detail = await fetchSale(saleId);
  onPrint(detail);
}

function RecentSalesModal({
  sales,
  onClose,
  onReprint,
}: {
  sales: SaleListItem[];
  onClose: () => void;
  onReprint: (sale: SaleDetail) => void;
}) {
  return (
    <Modal title="Mes 5 dernières ventes" description="Ventes validées par votre compte sur cette session." onClose={onClose}>
      {sales.length === 0 ? (
        <p className="py-6 text-center text-sm text-fg-muted">Aucune vente sur cette session de caisse.</p>
      ) : (
        <ul className="-mx-5 divide-y divide-line border-y border-line sm:-mx-6">
          {sales.map((sale) => (
            <li key={sale.id} className="flex items-center justify-between gap-3 px-5 py-3 sm:px-6">
              <div className="min-w-0">
                <p className="font-mono text-sm font-semibold text-fg-strong">{sale.number}</p>
                <p className="text-xs text-fg-muted tabular-nums">
                  {new Date(sale.completedAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })},{" "}
                  {formatSalePaymentLabel(sale)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span className="text-sm font-bold text-fg-strong tabular-nums">{formatSaleCollected(sale)}</span>
                <button
                  type="button"
                  className="inline-flex h-9 items-center gap-1.5 rounded-control border border-line-strong px-3 text-xs font-semibold text-fg-strong hover:bg-wash"
                  onClick={async () => {
                    const detail = await fetchSale(sale.id);
                    onReprint(detail);
                    onClose();
                  }}
                >
                  <PrinterIcon className="size-3.5" />
                  Ticket
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

function QtyButton({
  children,
  label,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="ey-press grid h-9 w-9 place-items-center text-base font-bold text-fg-strong hover:bg-wash"
    >
      {children}
    </button>
  );
}

function BarcodeIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M4 7v10M7 7v10M10 7v10M13 7v4M16 7v10M19 7v10M22 7v10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

function PrinterIcon({ className = "size-3.5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path
        d="M7 8V4h10v4M7 16v4h10v-4M5 8h14a2 2 0 012 2v6H3v-6a2 2 0 012-2z"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg className="size-3.5" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="5" y="11" width="14" height="10" rx="2" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 11V8a4 4 0 018 0v3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function DailyReportIcon() {
  return (
    <svg viewBox="0 0 20 20" className="size-4" aria-hidden fill="currentColor">
      <path d="M6 2a1 1 0 0 0-1 1v1H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-1V3a1 1 0 1 0-2 0v1H7V3a1 1 0 0 0-1-1Zm8 5H6v8h8V7Z" />
    </svg>
  );
}

function HistoryIcon() {
  return (
    <svg className="size-3.5" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M4 12a8 8 0 101.5-6M4 4v5h5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M12 8v5l3 2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function BagIcon({ className = "size-4 text-fg" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M6 8h12l-1 13H7L6 8z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M9 8V6a3 3 0 016 0v2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg className="size-3.5" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M5 7h14M9 7V5h6v2M8 7l.8 12h6.4L16 7" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}