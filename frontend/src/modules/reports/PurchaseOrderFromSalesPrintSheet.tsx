import {
  DocFacts,
  DocLetterhead,
  DocSignatures,
  DocTitle,
  formatPrintedAt,
} from "../../components/print/PrintDocument";
import { formatUsd } from "../catalog/money";
import type { PurchaseOrderPrintPayload } from "./purchase-order-print-data";

type PurchaseOrderFromSalesPrintSheetProps = {
  payload: PurchaseOrderPrintPayload;
};

function basisLabel(basis: PurchaseOrderPrintPayload["basis"]): string {
  return basis === "replenish"
    ? "Quantité commandée = ventes de la période moins le stock entrepôt."
    : "Quantité commandée = quantité vendue sur la période.";
}

export function PurchaseOrderFromSalesPrintSheet({ payload }: PurchaseOrderFromSalesPrintSheetProps) {
  const printedAt = formatPrintedAt(payload.generatedAt);
  const count = payload.lines.length;

  return (
    <>
      <DocLetterhead kind="Bon de commande" dateLabel={`Édité le ${printedAt}`} />
      <DocTitle title="Bon de commande fournisseur" lead={basisLabel(payload.basis)} />
      <DocFacts
        items={[
          { label: "Fournisseur", value: payload.supplierName ?? "À compléter" },
          { label: "Livraison à l'entrepôt", value: payload.warehouseLabel },
          { label: "Ventes analysées", value: `${payload.scopeLabel}, ${payload.periodLabel}`, wide: true },
          { label: "Lignes", value: count.toLocaleString("fr-FR") },
          { label: "Quantité totale", value: payload.totalOrderQty.toLocaleString("fr-FR") },
          { label: "Montant estimé", value: formatUsd(payload.totalOrderUsd), wide: true },
        ]}
      />

      <table className="doc-table">
        <colgroup>
          <col style={{ width: "6%" }} />
          <col style={{ width: "16%" }} />
          <col />
          <col style={{ width: "10%" }} />
          <col style={{ width: "11%" }} />
          <col style={{ width: "12%" }} />
          <col style={{ width: "14%" }} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className="doc-center">
              N°
            </th>
            <th scope="col">Référence</th>
            <th scope="col">Désignation</th>
            <th scope="col" className="doc-num">
              Vendu
            </th>
            <th scope="col" className="doc-num">
              À commander
            </th>
            <th scope="col" className="doc-num">
              P.U. (USD)
            </th>
            <th scope="col" className="doc-num">
              Total (USD)
            </th>
          </tr>
        </thead>
        <tbody>
          {payload.lines.map((row, index) => (
            <tr key={row.productId}>
              <td className="doc-center doc-muted">{index + 1}</td>
              <td className="doc-ref">{row.reference}</td>
              <td className="doc-strong">{row.name}</td>
              <td className="doc-num doc-muted">{row.qtySold.toLocaleString("fr-FR")}</td>
              <td className="doc-num doc-strong">{row.orderQty.toLocaleString("fr-FR")}</td>
              <td className="doc-num">{formatUsd(row.purchasePriceUsd)}</td>
              <td className="doc-num">{formatUsd(row.lineTotalUsd)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={4} className="doc-total-label">
              Total du bon de commande
            </td>
            <td className="doc-num">{payload.totalOrderQty.toLocaleString("fr-FR")}</td>
            <td />
            <td className="doc-num">{formatUsd(payload.totalOrderUsd)}</td>
          </tr>
        </tfoot>
      </table>

      <DocSignatures signers={[{ role: "Établi par" }, { role: "Approuvé par" }, { role: "Fournisseur", name: payload.supplierName }]} />
    </>
  );
}
