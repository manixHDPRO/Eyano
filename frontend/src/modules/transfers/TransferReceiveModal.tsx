import { useEffect, useMemo, useState } from "react";
import { Button } from "../../components/ui/Button";
import { touchFieldClassName } from "../../components/ui/form-styles";
import { Modal, ModalFooter } from "../../components/ui/Modal";
import type { TransferDetail, TransferListItem, TransferListLineItem } from "../../lib/api/types";
import { fetchTransfer } from "../../lib/api/transfers";
import { formatApiErrorMessage } from "../../lib/api/errors";

type TransferReceiveModalProps = {
  transfer: TransferListItem;
  onClose: () => void;
  onConfirm: (items: Array<{ transferItemId: string; quantityReceived: number }>) => void;
  busy: boolean;
};

export function TransferReceiveModal({ transfer, onClose, onConfirm, busy }: TransferReceiveModalProps) {
  const [detail, setDetail] = useState<TransferDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [receivedMap, setReceivedMap] = useState<Record<string, number>>({});

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const full = await fetchTransfer(transfer.id);
        if (cancelled) return;
        setDetail(full);
        setReceivedMap(
          Object.fromEntries(
            full.items.map((line) => [
              line.id,
              line.quantityReceived > 0 ? line.quantityReceived : line.quantityShipped,
            ]),
          ),
        );
      } catch (error) {
        if (!cancelled) {
          setLoadError(formatApiErrorMessage(error, "Impossible de charger le bordereau."));
          setReceivedMap(
            Object.fromEntries(
              transfer.items.map((line) => [line.id, line.quantityShipped]),
            ),
          );
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [transfer.id, transfer.items]);

  const lines: TransferListLineItem[] = useMemo(() => {
    if (detail) {
      return detail.items.map((line) => ({
        id: line.id,
        productId: line.productId,
        productReference: line.productReference,
        productName: line.productName,
        quantityRequested: line.quantityRequested,
        quantityShipped: line.quantityShipped,
        quantityReceived: line.quantityReceived,
        discrepancy: line.quantityShipped - line.quantityReceived,
      }));
    }
    return transfer.items;
  }, [detail, transfer.items]);

  function submit() {
    onConfirm(
      lines.map((line) => ({
        transferItemId: line.id,
        quantityReceived: Number(receivedMap[line.id] ?? line.quantityShipped),
      })),
    );
  }

  const hasInvalid = lines.some((line) => Number(receivedMap[line.id] ?? 0) > line.quantityShipped);

  const discrepancyCount = lines.filter(
    (line) => line.quantityShipped - Number(receivedMap[line.id] ?? line.quantityShipped) !== 0,
  ).length;

  return (
    <Modal
      title={`Réception du transfert ${transfer.reference}`}
      description={
        <>
          Saisissez les quantités réellement reçues à <span className="font-semibold text-fg">{transfer.store.name}</span>.
          Tout écart est signalé automatiquement.
        </>
      }
      onClose={onClose}
      busy={busy}
      size="lg"
    >
      {loadError ? (
        <p className="mb-3 rounded-control bg-warn-soft px-3 py-2 text-xs text-warn" role="status">
          {loadError}
        </p>
      ) : null}

      <div className="-mx-5 overflow-x-auto border-y border-line sm:-mx-6">
        <table className="ey-table min-w-[480px]">
          <thead>
            <tr>
              <th scope="col">Article</th>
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
            {lines.map((line) => {
              const qty = Number(receivedMap[line.id] ?? line.quantityShipped);
              const discrepancy = line.quantityShipped - qty;
              const invalid = qty > line.quantityShipped;
              return (
                <tr key={line.id}>
                  <td>
                    <span className="block font-semibold text-fg-strong">{line.productName}</span>
                    <span className="font-mono text-[0.6875rem] text-fg-muted">{line.productReference}</span>
                  </td>
                  <td className="is-num">{line.quantityShipped}</td>
                  <td className="is-num">
                    <input
                      type="number"
                      min={0}
                      max={line.quantityShipped}
                      value={receivedMap[line.id] ?? line.quantityShipped}
                      disabled={busy}
                      aria-invalid={invalid || undefined}
                      onChange={(event) =>
                        setReceivedMap((current) => ({
                          ...current,
                          [line.id]: Number(event.target.value),
                        }))
                      }
                      className={`${touchFieldClassName} ml-auto w-24 text-right tabular-nums`}
                      aria-label={`Quantité reçue pour ${line.productName}`}
                    />
                  </td>
                  <td className="is-num font-semibold">
                    {invalid ? (
                      <span className="text-danger">Trop élevé</span>
                    ) : discrepancy !== 0 ? (
                      <span className="text-danger" title="Écart (expédié − reçu)">
                        {discrepancy > 0 ? `−${discrepancy}` : `+${Math.abs(discrepancy)}`}
                      </span>
                    ) : (
                      <span className="text-success">Conforme</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-xs text-fg-muted" aria-live="polite">
        {hasInvalid
          ? "Une quantité reçue ne peut pas dépasser la quantité expédiée."
          : discrepancyCount > 0
            ? `${discrepancyCount} ligne(s) avec écart : elles seront signalées à l’entrepôt.`
            : "Toutes les quantités correspondent à l’expédition."}
      </p>

      <ModalFooter>
        <Button variant="secondary" onClick={onClose} disabled={busy}>
          Annuler
        </Button>
        <Button size="lg" loading={busy} disabled={hasInvalid || lines.length === 0} onClick={submit}>
          {busy ? "Enregistrement…" : "Confirmer la réception"}
        </Button>
      </ModalFooter>
    </Modal>
  );
}
