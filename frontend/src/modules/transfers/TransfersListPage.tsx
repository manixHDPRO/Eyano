import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { StatusBadge } from "../../components/StatusBadge";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { Disclosure } from "../../components/ui/Disclosure";
import { EmptyState } from "../../components/ui/EmptyState";
import { fieldClassName } from "../../components/ui/form-styles";
import { PageHeader } from "../../components/ui/PageHeader";
import { Pagination } from "../../components/ui/Pagination";
import { useToast } from "../../components/ui/Toast";
import { formatApiErrorMessage } from "../../lib/api/errors";
import {
  cancelTransfer,
  fetchTransfer,
  fetchTransferDestinations,
  fetchTransfers,
  prepareTransfer,
  receiveTransfer,
  shipTransfer,
  submitTransfer,
  validateTransfer,
} from "../../lib/api/transfers";
import type { TransferDetail, TransferListItem } from "../../lib/api/types";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../auth/AuthProvider";
import { TransferCreateModal } from "./TransferCreateModal";
import { TransferReceiveModal } from "./TransferReceiveModal";
import { TransferShipPrint } from "./TransferShipPrint";
import {
  buildTransferShipPrintPayload,
  canPrintTransferShipFiche,
  type TransferShipPrintPayload,
} from "./transfer-ship-print-data";
import { canReceiveTransfer } from "./transfer-receive-access";
import { transferStatusLabel, transferStatusTone } from "./transfer-status";

/** Libellés du filtre de statut reçu par l'URL (liens du tableau de bord, notifications). */
const STATUS_FILTER_LABELS: Record<string, string> = {
  DRAFT: "Brouillons",
  PENDING: "En attente",
  VALIDATED: "Validés",
  PREPARING: "En préparation",
  SHIPPED: "Expédiés",
  PARTIALLY_RECEIVED: "Partiels",
  RECEIVED: "Réceptionnés",
  CANCELLED: "Annulés",
};

type TransfersListPageProps = {
  /** Vue caisse : réception uniquement, sans liens administration. */
  posReceiveMode?: boolean;
};

export function TransfersListPage({ posReceiveMode = false }: TransfersListPageProps) {
  const { user } = useAuth();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const canCreate = hasPermission(user, "transfers.create");
  const canValidate = hasPermission(user, "transfers.validate");
  const canShip = hasPermission(user, "transfers.prepare_ship");
  const canReceive = hasPermission(user, "transfers.receive");
  const cashierReceiveOnly =
    posReceiveMode || (canReceive && !canCreate && !canValidate && !canShip);
  const canCancel = canCreate || canValidate;

  const [searchParams] = useSearchParams();
  const statusFromUrl = searchParams.get("status") ?? "";
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState(statusFromUrl || (cashierReceiveOnly ? "SHIPPED" : ""));
  const [search, setSearch] = useState("");
  const [storeId, setStoreId] = useState("");
  const [receivingTransfer, setReceivingTransfer] = useState<TransferListItem | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createBusy, setCreateBusy] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [shipPrintPayload, setShipPrintPayload] = useState<TransferShipPrintPayload | null>(null);
  const [printBusyId, setPrintBusyId] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ["transfers", page, status, search, storeId],
    queryFn: () =>
      fetchTransfers({
        page,
        pageSize: 20,
        status: status || undefined,
        storeId: storeId || undefined,
        search: search.trim() || undefined,
      }),
  });

  const destinationsQuery = useQuery({
    queryKey: ["transfer-destinations"],
    queryFn: fetchTransferDestinations,
    enabled: !cashierReceiveOnly,
  });
  const storeOptions = destinationsQuery.data?.items ?? [];

  const invalidate = async () => {
    await queryClient.invalidateQueries({ queryKey: ["transfers"] });
    await queryClient.invalidateQueries({ queryKey: ["transfers-summary"] });
    await queryClient.invalidateQueries({ queryKey: ["stock-levels"] });
  };

  const actionMutation = useMutation({
    mutationFn: async (action: { type: "submit" | "validate" | "prepare" | "ship"; id: string }) => {
      switch (action.type) {
        case "submit":
          return submitTransfer(action.id);
        case "validate":
          return validateTransfer(action.id);
        case "prepare":
          return prepareTransfer(action.id);
        case "ship":
          return shipTransfer(action.id);
        default: {
          const unexpected: never = action.type;
          return unexpected;
        }
      }
    },
    onSuccess: async (data, variables) => {
      await invalidate();
      if (variables.type === "ship") {
        setShipPrintPayload(buildTransferShipPrintPayload(data as TransferDetail));
        pushToast({
          tone: "success",
          message: "Expédié — imprimez la fiche de transfert (caissière, témoin, expéditeur).",
        });
        return;
      }
      pushToast({ tone: "success", message: "Statut du transfert mis à jour." });
    },
    onError: (error) => pushToast({ tone: "error", message: formatApiErrorMessage(error, "Action impossible.") }),
  });

  const receiveMutation = useMutation({
    mutationFn: (payload: { id: string; items: Array<{ transferItemId: string; quantityReceived: number }> }) =>
      receiveTransfer(payload.id, { complete: true, items: payload.items }),
    onSuccess: async (result) => {
      setReceivingTransfer(null);
      await invalidate();
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
      await queryClient.invalidateQueries({ queryKey: ["notification-unread"] });
      pushToast({
        tone: result.hasVariance ? "info" : "success",
        message: result.hasVariance
          ? "Réception enregistrée avec écart."
          : "Statut du transfert mis à jour (réceptionné).",
      });
    },
    onError: (error) => pushToast({ tone: "error", message: formatApiErrorMessage(error, "Réception impossible.") }),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => cancelTransfer(id),
    onSuccess: async () => {
      await invalidate();
      pushToast({ tone: "success", message: "Transfert annulé." });
    },
    onError: (error) => pushToast({ tone: "error", message: formatApiErrorMessage(error, "Annulation impossible.") }),
  });

  const errorMessage = listQuery.isError ? formatApiErrorMessage(listQuery.error, "Chargement impossible.") : null;
  const items = listQuery.data?.items ?? [];

  const handleReprintShipFiche = async (transferId: string) => {
    setPrintBusyId(transferId);
    try {
      const detail = await fetchTransfer(transferId);
      setShipPrintPayload(buildTransferShipPrintPayload(detail));
    } catch (error) {
      pushToast({ tone: "error", message: formatApiErrorMessage(error, "Impossible de préparer l’impression.") });
    } finally {
      setPrintBusyId(null);
    }
  };

  const title = cashierReceiveOnly ? "Réception des transferts" : "Transferts";
  const subtitle = cashierReceiveOnly
    ? "Vérifiez les quantités expédiées puis confirmez la réception pour mettre à jour le stock de votre boutique."
    : "Approvisionnement des boutiques depuis l’entrepôt central, avec validation et contrôle des écarts à la réception.";

  return (
    <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6">
      {shipPrintPayload ? (
        <TransferShipPrint payload={shipPrintPayload} onPrinted={() => setShipPrintPayload(null)} />
      ) : null}
      <PageHeader
        title={title}
        description={subtitle}
        actions={
          canCreate ? (
            <Button icon={<TruckIcon className="size-4 shrink-0" />} onClick={() => setShowCreateModal(true)}>
              Nouveau transfert
            </Button>
          ) : null
        }
      />

      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}
      {inlineError ? <Alert tone="error">{inlineError}</Alert> : null}

      {!cashierReceiveOnly ? (
        <section
          aria-label="Filtres"
          className="flex flex-col gap-3 rounded-panel border border-line bg-surface p-3 lg:flex-row lg:items-center"
        >
          <label className="relative min-w-0 lg:w-64 lg:shrink-0">
            <span className="sr-only">Rechercher un transfert</span>
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPage(1);
              }}
              placeholder="Référence TR, boutique…"
              className={`${fieldClassName} w-full`}
            />
          </label>
          <label className="min-w-0 lg:w-64 lg:shrink-0">
            <span className="sr-only">Filtrer par boutique</span>
            <select
              value={storeId}
              onChange={(event) => {
                setStoreId(event.target.value);
                setPage(1);
              }}
              className={`${fieldClassName} w-full`}
            >
              <option value="">Toutes les boutiques</option>
              {storeOptions.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                  {store.city ? ` (${store.city})` : ""}
                </option>
              ))}
            </select>
          </label>
          {status ? (
            <button
              type="button"
              onClick={() => {
                setStatus("");
                setPage(1);
              }}
              className="ey-press inline-flex h-8 items-center gap-1.5 self-start rounded-full bg-ink px-3 text-[0.8125rem] font-semibold text-on-ink lg:self-auto"
              aria-label={`Retirer le filtre de statut ${STATUS_FILTER_LABELS[status] ?? status}`}
            >
              Statut : {STATUS_FILTER_LABELS[status] ?? status}
              <span aria-hidden>×</span>
            </button>
          ) : null}
        </section>
      ) : null}

      {listQuery.isLoading ? (
        <div className="flex flex-col gap-4" aria-busy="true">
          {[1, 2, 3].map((key) => (
            <div key={key} className="ey-skeleton h-44 rounded-panel" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-panel border border-line bg-surface">
          <EmptyState
            icon={<TruckIcon className="size-5" />}
            title={
              cashierReceiveOnly
                ? "Aucun transfert en attente de réception"
                : search || status || storeId
                  ? "Aucun transfert ne correspond à ces filtres"
                  : "Aucun transfert enregistré"
            }
            description={
              cashierReceiveOnly
                ? "Les transferts expédiés vers votre boutique apparaîtront ici."
                : "Un transfert approvisionne une boutique depuis l’entrepôt central."
            }
            action={
              canCreate && !cashierReceiveOnly ? (
                <Button icon={<TruckIcon className="size-4 shrink-0" />} onClick={() => setShowCreateModal(true)}>
                  Nouveau transfert
                </Button>
              ) : null
            }
          />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {items.map((transfer) => (
            <TransferCard
              key={transfer.id}
              transfer={transfer}
              canCreate={canCreate}
              canValidate={canValidate}
              canShip={canShip}
              canReceive={canReceiveTransfer(user, transfer)}
              canCancel={canCancel}
              canPrintShipFiche={canPrintTransferShipFiche(transfer.status)}
              printBusy={printBusyId === transfer.id}
              actionBusy={actionMutation.isPending || cancelMutation.isPending}
              onAction={(type) => void actionMutation.mutateAsync({ type, id: transfer.id })}
              onReceive={() => setReceivingTransfer(transfer)}
              onCancel={() => void cancelMutation.mutateAsync(transfer.id)}
              onPrintShipFiche={() => void handleReprintShipFiche(transfer.id)}
            />
          ))}
        </div>
      )}

      {listQuery.data && listQuery.data.totalPages > 1 ? (
        <Pagination
          page={listQuery.data.page}
          totalPages={listQuery.data.totalPages}
          totalItems={listQuery.data.total}
          onPageChange={setPage}
          itemLabel="transferts"
        />
      ) : null}

      {receivingTransfer ? (
        <TransferReceiveModal
          transfer={receivingTransfer}
          busy={receiveMutation.isPending}
          onClose={() => setReceivingTransfer(null)}
          onConfirm={(items) => receiveMutation.mutate({ id: receivingTransfer.id, items })}
        />
      ) : null}

      {showCreateModal ? (
        <TransferCreateModal
          busy={createBusy}
          setBusy={setCreateBusy}
          onError={setInlineError}
          onClose={() => setShowCreateModal(false)}
          onCreated={async () => {
            await invalidate();
            pushToast({ tone: "success", message: "Transfert créé et soumis (en attente de validation)." });
          }}
        />
      ) : null}
    </div>
  );
}

function TransferCard(props: {
  transfer: TransferListItem;
  canCreate: boolean;
  canValidate: boolean;
  canShip: boolean;
  canReceive: boolean; // déjà filtré boutique + statut expédié
  canCancel: boolean;
  canPrintShipFiche: boolean;
  printBusy: boolean;
  actionBusy: boolean;
  onAction: (type: "submit" | "validate" | "prepare" | "ship") => void;
  onReceive: () => void;
  onCancel: () => void;
  onPrintShipFiche: () => void;
}) {
  const { transfer } = props;
  const [open, setOpen] = useState(false);
  const detailId = `transfer-lines-${transfer.id}`;
  const toggle = () => setOpen((value) => !value);
  const showReceive = props.canReceive;
  const showCancel =
    props.canCancel && !["RECEIVED", "PARTIALLY_RECEIVED", "CANCELLED", "SHIPPED"].includes(transfer.status);
  const totals = transfer.items.reduce(
    (acc, line) => ({
      requested: acc.requested + line.quantityRequested,
      shipped: acc.shipped + line.quantityShipped,
      received: acc.received + line.quantityReceived,
    }),
    { requested: 0, shipped: 0, received: 0 },
  );

  return (
    <article className="overflow-hidden rounded-panel border border-line bg-surface">
      {/* Un clic sur l'en-tête déplie les lignes du transfert ; les boutons d'action ne déplient pas. */}
      <div
        className={`flex cursor-pointer flex-col gap-3 px-5 py-4 transition-colors md:flex-row md:items-center md:justify-between ${
          open ? "bg-selected" : "hover:bg-wash"
        }`}
        onClick={toggle}
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="font-mono text-[0.9375rem] font-semibold text-fg-strong">{transfer.reference}</span>
            <StatusBadge label={transferStatusLabel(transfer.status)} tone={transferStatusTone(transfer.status)} compact />
          </div>
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-fg">
            <span className="font-medium">{transfer.warehouse.name}</span>
            <ArrowRightIcon className="size-4 shrink-0 text-signal-fg" />
            <span className="font-medium">{transfer.store.name}</span>
            <span className="text-fg-subtle" aria-hidden>
              /
            </span>
            <span className="text-fg-muted tabular-nums">
              Créé le {new Date(transfer.createdAt).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}
            </span>
            <span className="text-fg-subtle" aria-hidden>
              /
            </span>
            <span className="text-fg-muted tabular-nums">
              {transfer.items.length} article{transfer.items.length > 1 ? "s" : ""}, {totals.requested} pièce
              {totals.requested > 1 ? "s" : ""}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2" onClick={(event) => event.stopPropagation()}>
          {props.canPrintShipFiche && !showReceive ? (
            <button
              type="button"
              disabled={props.printBusy || props.actionBusy}
              onClick={props.onPrintShipFiche}
              title="Imprimer la fiche de transfert (expédition)"
              aria-label={`Imprimer la fiche du transfert ${transfer.reference}`}
              className="ey-press grid size-8 place-items-center rounded-control border border-line-strong text-fg-muted hover:bg-wash hover:text-fg-strong disabled:opacity-50"
            >
              <PrinterIcon className="size-4" />
            </button>
          ) : null}
          {showCancel ? (
            <Button size="sm" variant="danger" disabled={props.actionBusy} onClick={props.onCancel}>
              Annuler le transfert
            </Button>
          ) : null}
          {transfer.status === "DRAFT" && props.canCreate ? (
            <Button size="sm" disabled={props.actionBusy} onClick={() => props.onAction("submit")}>
              Soumettre
            </Button>
          ) : null}
          {transfer.status === "PENDING" && props.canValidate ? (
            <Button size="sm" disabled={props.actionBusy} onClick={() => props.onAction("validate")}>
              Valider
            </Button>
          ) : null}
          {transfer.status === "VALIDATED" && props.canShip ? (
            <>
              <Button size="sm" variant="secondary" disabled={props.actionBusy} onClick={() => props.onAction("prepare")}>
                Mettre en préparation
              </Button>
              <Button size="sm" disabled={props.actionBusy} onClick={() => props.onAction("ship")}>
                Expédier
              </Button>
            </>
          ) : null}
          {transfer.status === "PREPARING" && props.canShip ? (
            <Button size="sm" disabled={props.actionBusy} onClick={() => props.onAction("ship")}>
              Expédier
            </Button>
          ) : null}
          {showReceive ? (
            <Button size="sm" disabled={props.actionBusy} onClick={props.onReceive}>
              Confirmer la réception
            </Button>
          ) : null}
          <button
            type="button"
            aria-expanded={open}
            aria-controls={detailId}
            aria-label={`${open ? "Masquer" : "Afficher"} les articles du transfert ${transfer.reference}`}
            onClick={toggle}
            className="inline-grid size-8 place-items-center rounded-control text-fg-muted hover:bg-wash hover:text-fg-strong"
          >
            <svg
              className={`size-4 transition-transform duration-200 ${open ? "rotate-180" : ""}`}
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden
            >
              <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </div>
      </div>

      <Disclosure open={open}>
        <div id={detailId} className="overflow-x-auto border-t border-line">
          <table className="ey-table min-w-[560px]">
            <thead>
              <tr>
                <th scope="col">Article</th>
                <th scope="col" className="is-num">
                  Demandé
                </th>
                <th scope="col" className="is-num">
                  Expédié
                </th>
                <th scope="col" className="is-num">
                  Reçu
                </th>
                <th scope="col" className="is-num">
                  Écart
                </th>
              </tr>
            </thead>
            <tbody>
              {transfer.items.map((line) => {
                const discrepancy = line.discrepancy ?? line.quantityShipped - line.quantityReceived;
                return (
                  <tr key={line.id}>
                    <td>
                      <span className="block font-semibold text-fg-strong">{line.productName}</span>
                      <span className="font-mono text-[0.6875rem] text-fg-muted">{line.productReference}</span>
                    </td>
                    <td className="is-num">{line.quantityRequested}</td>
                    <td className="is-num">{line.quantityShipped}</td>
                    <td className="is-num">{line.quantityReceived}</td>
                    <td className={`is-num font-semibold ${discrepancy === 0 ? "text-fg-subtle" : "text-danger"}`}>
                      {discrepancy}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {transfer.items.length > 1 ? (
              <tfoot>
                <tr>
                  <th scope="row" className="text-left">
                    {transfer.items.length} articles
                  </th>
                  <td className="is-num">{totals.requested}</td>
                  <td className="is-num">{totals.shipped}</td>
                  <td className="is-num">{totals.received}</td>
                  <td className="is-num" />
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      </Disclosure>
    </article>
  );
}

/** Même pictogramme que Lucide `Truck` (import-hd-eyano-app LogisticsView). */
function TruckIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" />
      <path d="M15 18H9" />
      <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.24A1 1 0 0 0 17.52 8H14" />
      <circle cx="17" cy="18" r="2" />
      <circle cx="7" cy="18" r="2" />
    </svg>
  );
}

function ArrowRightIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PrinterIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6" />
      <rect x="6" y="14" width="12" height="8" rx="1" />
    </svg>
  );
}