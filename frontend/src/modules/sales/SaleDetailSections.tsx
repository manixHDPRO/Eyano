import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { FormField, textareaClassName } from "../../components/ui/FormField";
import { useToast } from "../../components/ui/Toast";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { voidSale } from "../../lib/api/sales";
import type { SaleDetail } from "../../lib/api/types";
import { formatCdf, formatUsd } from "../catalog/money";
import { PAYMENT_METHOD_LABELS } from "../pos/pos-payments";

/**
 * Contenu d'une vente : articles, encaissements et annulation.
 * Partagé par la ligne dépliée du journal et par la fiche vente (liens depuis le tableau de bord, les paiements, l'audit).
 */
export function SaleDetailSections({ sale, canVoid }: { sale: SaleDetail; canVoid: boolean }) {
  const collectedUsd = sale.payments.reduce((sum, payment) => sum + payment.amountUsd, 0);
  return (
    <div className="@container space-y-4">
      {sale.voidReason ? <Alert tone="info">Vente annulée. Motif : {sale.voidReason}</Alert> : null}

      <div className="grid gap-4 @min-[44rem]:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <section aria-label="Articles vendus" className="overflow-hidden rounded-panel border border-line bg-surface">
          <table className="w-full text-[0.8125rem] tabular-nums">
            <thead>
              <tr className="border-b border-line text-xs text-fg-muted">
                <th scope="col" className="px-4 py-2 text-left font-semibold">
                  Article
                </th>
                <th scope="col" className="px-2 py-2 text-right font-semibold">
                  Qté
                </th>
                <th scope="col" className="hidden px-2 py-2 text-right font-semibold @min-[30rem]:table-cell">
                  Prix unitaire
                </th>
                <th scope="col" className="px-4 py-2 text-right font-semibold">
                  Total
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {sale.items.map((line) => (
                <tr key={line.id}>
                  <td className="px-4 py-2.5">
                    <span className="block font-semibold text-fg-strong">{line.name}</span>
                    <span className="font-mono text-[0.6875rem] text-fg-muted">{line.reference}</span>
                    {/* Écran étroit : le prix unitaire passe sous l'article, la colonne dédiée est masquée. */}
                    <span className="block text-xs text-fg-muted @min-[30rem]:hidden">
                      {formatUsd(line.finalUnitPrice)} l’unité
                      {line.discountPercent > 0 ? <span className="text-success">, remise {line.discountPercent} %</span> : null}
                    </span>
                  </td>
                  <td className="px-2 py-2.5 text-right text-fg">{line.quantity}</td>
                  <td className="hidden px-2 py-2.5 text-right whitespace-nowrap @min-[30rem]:table-cell">
                    {line.discountPercent > 0 ? (
                      <span className="mr-1.5 text-[0.6875rem] text-fg-subtle line-through">{formatUsd(line.officialUnitPrice)}</span>
                    ) : null}
                    <span className="text-fg">{formatUsd(line.finalUnitPrice)}</span>
                    {line.discountPercent > 0 ? (
                      <span className="ml-1.5 rounded-full bg-success-soft px-1.5 py-px text-[0.6875rem] font-semibold text-success">
                        −{line.discountPercent} %
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-2.5 text-right font-semibold whitespace-nowrap text-fg-strong">{formatUsd(line.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="space-y-1 border-t border-line bg-sunken px-4 py-2.5 text-[0.8125rem] tabular-nums">
            <div className="flex justify-between text-fg-muted">
              <dt>Sous-total</dt>
              <dd>{formatUsd(sale.subtotal)}</dd>
            </div>
            {sale.discountTotal > 0 ? (
              <div className="flex justify-between text-success">
                <dt>Remises</dt>
                <dd>−{formatUsd(sale.discountTotal)}</dd>
              </div>
            ) : null}
            <div className="flex justify-between text-[0.9375rem] font-bold text-fg-strong">
              <dt>Total</dt>
              <dd className={sale.status === "VOIDED" ? "line-through" : undefined}>{formatUsd(sale.total)}</dd>
            </div>
          </dl>
        </section>

        <section aria-label="Encaissements" className="flex flex-col rounded-panel border border-line bg-surface">
          <h3 className="border-b border-line px-4 py-2 text-xs font-semibold text-fg-muted">Encaissements</h3>
          <ul className="flex-1 divide-y divide-line">
            {sale.payments.map((payment) => (
              <li key={payment.id} className="px-4 py-2.5 text-[0.8125rem] tabular-nums">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold text-fg-strong">{PAYMENT_METHOD_LABELS[payment.method]}</span>
                  <span className="font-semibold text-fg-strong">
                    {payment.currency === "USD" ? formatUsd(payment.amount) : formatCdf(payment.amount)}
                  </span>
                </div>
                <div className="mt-0.5 flex flex-wrap justify-between gap-x-3 text-xs text-fg-muted">
                  <span>
                    {payment.providerReference ? (
                      <>
                        Réf. <span className="font-mono">{payment.providerReference}</span>
                      </>
                    ) : (
                      new Date(payment.paidAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
                    )}
                  </span>
                  {payment.currency === "CDF" ? (
                    <span>
                      soit {formatUsd(payment.amountUsd)}
                      {payment.rateSnapshot ? `, taux ${payment.rateSnapshot.toLocaleString("fr-FR")}` : ""}
                    </span>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
          <div className="flex justify-between border-t border-line bg-sunken px-4 py-2.5 text-[0.8125rem] font-semibold text-fg-strong tabular-nums">
            <span>Encaissé</span>
            <span>{formatUsd(collectedUsd)}</span>
          </div>
        </section>
      </div>

      {sale.status === "COMPLETED" && canVoid ? <SaleVoidAction sale={sale} /> : null}
    </div>
  );
}

/** Annulation repliée par défaut : le motif n'apparaît qu'à la demande, pour éviter un clic malheureux. */
function SaleVoidAction({ sale }: { sale: SaleDetail }) {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");

  const voidMutation = useMutation({
    mutationFn: () => voidSale(sale.id, reason.trim()),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["sale", sale.id] });
      await queryClient.invalidateQueries({ queryKey: ["sales"] });
      await queryClient.invalidateQueries({ queryKey: ["sales-summary"] });
      pushToast({ tone: "success", message: `Vente ${sale.number} annulée, stock réintégré.` });
      setReason("");
      setOpen(false);
    },
    onError: (error) => pushToast({ tone: "error", message: formatApiErrorMessage(error, "Annulation impossible.") }),
  });

  if (!open) {
    return (
      <div className="flex justify-end">
        <Button variant="quiet" size="sm" className="!text-danger hover:!bg-danger-soft" onClick={() => setOpen(true)}>
          Annuler cette vente…
        </Button>
      </div>
    );
  }

  return (
    <section className="rounded-panel border border-danger/25 bg-danger-soft p-4">
      <h3 className="text-sm font-semibold text-danger">Annuler la vente {sale.number}</h3>
      <p className="mt-1 text-xs text-danger">Le stock de la boutique est réintégré. L’annulation est définitive pour ce ticket.</p>
      <div className="mt-3">
        <FormField label="Motif">
          <textarea rows={2} value={reason} onChange={(event) => setReason(event.target.value)} className={textareaClassName} autoFocus />
        </FormField>
      </div>
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)} disabled={voidMutation.isPending}>
          Garder la vente
        </Button>
        <Button
          variant="danger"
          size="sm"
          loading={voidMutation.isPending}
          disabled={reason.trim().length < 3 || voidMutation.isPending}
          onClick={() => voidMutation.mutate()}
        >
          Annuler cette vente
        </Button>
      </div>
    </section>
  );
}
