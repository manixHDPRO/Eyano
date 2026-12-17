import { useState } from "react";
import { PrintBrandMark } from "../../components/PrintBrandMark";
import { Button } from "../../components/ui/Button";
import type { SaleDetail } from "../../lib/api/types";
import { useBranding } from "../branding/BrandingProvider";
import { formatCdf, formatUsd } from "../catalog/money";
import { PAYMENT_METHOD_LABELS } from "./pos-payments";
import { PosTicketPrint } from "./PosTicketPrint";

type PosReceiptModalProps = {
  sale: SaleDetail;
  onClose: () => void;
};

export function PosReceiptModal({ sale, onClose }: PosReceiptModalProps) {
  const [printRequested, setPrintRequested] = useState(false);
  const { documentImageSrc } = useBranding();
  const header = sale.store.receiptHeader?.trim() || sale.store.name;
  const footer = sale.store.receiptFooter?.trim() || "Merci de votre visite";
  const cdfPayments = sale.payments.filter((row) => row.currency === "CDF");
  const rateSnapshot = cdfPayments[0]?.rateSnapshot ?? null;
  const completed = new Date(sale.completedAt);
  const cashier = `${sale.cashier.firstName} ${sale.cashier.lastName}`.trim();

  return (
    <>
      {printRequested ? (
        // Une fois le ticket parti à l'impression, la fenêtre se ferme : la caisse est prête pour la vente suivante.
        <PosTicketPrint sale={sale} onPrinted={onClose} />
      ) : (
        <div
          className="pos-receipt-modal-overlay eyano-dialog-backdrop fixed inset-0 z-50 flex items-end justify-center bg-scrim/50 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pos-receipt-title"
        >
          <div className="eyano-dialog-panel flex max-h-[92dvh] w-full max-w-md flex-col overflow-hidden rounded-t-dialog border border-line bg-surface shadow-float sm:rounded-dialog">
            <div className="flex items-start justify-between gap-4 px-5 pt-5 sm:px-6">
              <div className="min-w-0">
                <h3 id="pos-receipt-title" className="text-lg font-[650] text-fg-strong">
                  Ticket de caisse
                </h3>
                <p className="mt-1 font-mono text-xs text-fg-muted">{sale.number}</p>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="-mt-1 -mr-2 grid size-9 shrink-0 place-items-center rounded-control text-fg-subtle hover:bg-wash hover:text-fg-strong"
                aria-label="Fermer"
              >
                <svg className="size-4" viewBox="0 0 16 16" fill="none" aria-hidden>
                  <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              </button>
            </div>

            <div className="min-h-0 overflow-y-auto bg-sunken px-5 py-5 sm:px-6">
              <div className="pos-receipt-ticket-paper mx-auto max-w-[300px] space-y-3 rounded-control bg-surface p-4 font-mono text-xs text-fg-strong shadow-raised">
                <div className="border-b border-dashed border-line-strong pb-3 text-center">
                  {documentImageSrc ? (
                    <PrintBrandMark className="mx-auto mb-2 h-12 w-auto max-w-[80%] object-contain" alt={header} />
                  ) : null}
                  <p className="text-sm font-bold uppercase tracking-tight">{header}</p>
                  {sale.store.city ? <p className="mt-0.5 text-[11px] text-fg-muted">{sale.store.city}</p> : null}
                </div>

                <div className="space-y-1 border-b border-dashed border-line-strong pb-2.5 text-[11px]">
                  <ReceiptRow label="Ticket N°" value={sale.number} />
                  <ReceiptRow label="Date" value={completed.toLocaleString("fr-FR")} />
                  <ReceiptRow label="Caissier" value={cashier} />
                </div>

                <div className="space-y-2 border-b border-dashed border-line-strong pb-3">
                  <div className="grid grid-cols-12 gap-x-1.5 text-[10px] font-semibold uppercase text-fg-muted">
                    <span className="col-span-5">Article</span>
                    <span className="col-span-2 text-right">Qté</span>
                    <span className="col-span-2 text-right">Rem.</span>
                    <span className="col-span-3 text-right">Total</span>
                  </div>
                  {sale.items.map((item) => (
                    <div key={item.id} className="grid grid-cols-12 items-start gap-x-1.5">
                      <span className="col-span-5 font-medium leading-tight">{item.name}</span>
                      <span className="col-span-2 text-right tabular-nums">{item.quantity}</span>
                      <span className="col-span-2 text-right tabular-nums">
                        {item.discountPercent > 0 ? `-${item.discountPercent}%` : "0%"}
                      </span>
                      <span className="col-span-3 text-right font-semibold tabular-nums">
                        {formatUsd(item.lineTotal)}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="space-y-1 border-b border-dashed border-line-strong pb-2.5 text-[11px]">
                  <ReceiptRow label="Sous-total initial" value={formatUsd(sale.subtotal)} muted />
                  {sale.discountTotal > 0 ? (
                    <ReceiptRow label="Total remises" value={`-${formatUsd(sale.discountTotal)}`} muted />
                  ) : null}
                  <div className="flex justify-between pt-1 text-sm font-bold">
                    <span>NET À PAYER (USD)</span>
                    <span className="tabular-nums">{formatUsd(sale.total)}</span>
                  </div>
                  {cdfPayments.length > 0 && rateSnapshot != null ? (
                    <div className="flex justify-between text-xs font-bold text-fg-strong">
                      <span>TOTAL CDF ENCAISSÉ (taux {rateSnapshot.toLocaleString("fr-FR")})</span>
                      <span className="tabular-nums">
                        {formatCdf(cdfPayments.reduce((sum, row) => sum + row.amount, 0))}
                      </span>
                    </div>
                  ) : null}
                </div>

                {sale.payments.length > 0 ? (
                  <div className="space-y-1.5 text-[11px]">
                    <p className="font-semibold text-fg-strong">Détail encaissement</p>
                    <ul className="space-y-1">
                      {sale.payments.map((payment) => (
                        <li key={payment.id} className="rounded-control bg-sunken px-2 py-1.5 text-fg-strong">
                          <div className="flex justify-between gap-2 font-semibold text-fg-strong">
                            <span>{PAYMENT_METHOD_LABELS[payment.method]}</span>
                            <span className="tabular-nums">
                              {payment.amount.toFixed(payment.currency === "USD" ? 2 : 0)} {payment.currency}
                            </span>
                          </div>
                          <div className="flex justify-between text-[10px] text-fg-muted">
                            <span>Contre-valeur</span>
                            <span className="tabular-nums">{formatUsd(payment.amountUsd)}</span>
                          </div>
                          {payment.providerReference ? (
                            <p className="mt-0.5 truncate font-mono text-[10px] text-fg-subtle">
                              Réf. {payment.providerReference}
                            </p>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}

                <p className="border-t border-dashed border-line-strong pt-2 text-center text-[10px] text-fg-subtle">
                  {footer}
                </p>
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2 border-t border-line px-5 py-4 sm:flex-row sm:justify-end sm:px-6">
              <Button variant="secondary" onClick={onClose}>
                Fermer
              </Button>
              <Button onClick={() => setPrintRequested(true)}>Imprimer le ticket</Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function ReceiptRow(props: { label: string; value: string; muted?: boolean; strong?: boolean }) {
  return (
    <div
      className={`flex justify-between gap-2 ${props.muted ? "text-fg-muted" : ""} ${props.strong ? "font-semibold" : ""}`}
    >
      <span>{props.label}</span>
      <span className="tabular-nums">{props.value}</span>
    </div>
  );
}
