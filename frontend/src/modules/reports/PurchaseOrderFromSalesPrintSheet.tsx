import { EYANO_LOGO_ALT, EYANO_LOGO_SRC } from "../../lib/brand";
import { formatUsd } from "../catalog/money";
import type { PurchaseOrderPrintPayload } from "./purchase-order-print-data";

type PurchaseOrderFromSalesPrintSheetProps = {
  payload: PurchaseOrderPrintPayload;
};

function basisLabel(basis: PurchaseOrderPrintPayload["basis"]): string {
  return basis === "replenish"
    ? "Quantités à commander = ventes − stock entrepôt"
    : "Quantités à commander = ventes de la période";
}

export function PurchaseOrderFromSalesPrintSheet({ payload }: PurchaseOrderFromSalesPrintSheetProps) {
  const printedAt = new Date(payload.generatedAt).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const scope = `${payload.scopeLabel} · ${payload.periodLabel}`;

  return (
    <article className="catalog-print" lang="fr" aria-label="Bon de commande">
      <header className="catalog-print__mast">
        <div className="catalog-print__brand">
          <img src={EYANO_LOGO_SRC} alt={EYANO_LOGO_ALT} className="catalog-print__logo" width={140} height={36} />
        </div>
        <div className="catalog-print__edition">
          <p className="catalog-print__edition-count">{payload.lines.length}</p>
          <p className="catalog-print__edition-label">
            ligne{payload.lines.length > 1 ? "s" : ""} à commander
          </p>
          <p className="catalog-print__edition-date">{printedAt}</p>
        </div>
      </header>

      <section className="catalog-print__report-title" aria-label="Titre du document">
        <h1>Bon de commande fournisseur</h1>
        <p className="catalog-print__scope">{scope}</p>
        <p className="catalog-print__scope">
          {payload.supplierName ? `Fournisseur : ${payload.supplierName}` : "Fournisseur : — à compléter —"}
        </p>
        <p className="catalog-print__scope">Livraison entrepôt : {payload.warehouseLabel}</p>
        <p className="catalog-print__scope">{basisLabel(payload.basis)}</p>
      </section>

      <div className="catalog-print__table-wrap">
        <table className="catalog-print__table">
          <colgroup>
            <col className="catalog-print__col-rank" />
            <col className="catalog-print__col-ref" />
            <col className="catalog-print__col-name" />
            <col className="catalog-print__col-qty" />
            <col className="catalog-print__col-qty" />
            <col className="catalog-print__col-money" />
            <col className="catalog-print__col-money" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="catalog-print__num catalog-print__num--center">
                #
              </th>
              <th scope="col">Référence</th>
              <th scope="col">Désignation</th>
              <th scope="col" className="catalog-print__num catalog-print__num--center">
                Vendu
              </th>
              <th scope="col" className="catalog-print__num catalog-print__num--center">
                Qté BC
              </th>
              <th scope="col" className="catalog-print__num">
                P.U. USD
              </th>
              <th scope="col" className="catalog-print__num">
                Total USD
              </th>
            </tr>
          </thead>
          <tbody>
            {payload.lines.map((row, index) => (
              <tr key={row.productId}>
                <td className="catalog-print__num catalog-print__num--center">{index + 1}</td>
                <td className="catalog-print__ref">{row.reference}</td>
                <td className="catalog-print__cell-name">
                  <span className="catalog-print__name">{row.name}</span>
                </td>
                <td className="catalog-print__num catalog-print__num--center">{row.qtySold.toLocaleString("fr-FR")}</td>
                <td className="catalog-print__num catalog-print__num--center catalog-print__num--strong">
                  {row.orderQty.toLocaleString("fr-FR")}
                </td>
                <td className="catalog-print__num">{formatUsd(row.purchasePriceUsd)}</td>
                <td className="catalog-print__num">{formatUsd(row.lineTotalUsd)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={4} className="catalog-print__total-label">
                Total bon de commande
              </td>
              <td className="catalog-print__num catalog-print__num--center catalog-print__num--strong">
                {payload.totalOrderQty.toLocaleString("fr-FR")}
              </td>
              <td />
              <td className="catalog-print__num catalog-print__num--strong">{formatUsd(payload.totalOrderUsd)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <footer className="catalog-print__running-foot" aria-hidden="true">
        <span className="catalog-print__running-foot-brand">
          <img src={EYANO_LOGO_SRC} alt="" className="catalog-print__running-foot-logo" width={72} height={18} />
          Eyano
        </span>
        <span className="catalog-print__running-foot-meta">Bon de commande · {printedAt}</span>
        <span className="catalog-print__running-foot-scope">{scope}</span>
      </footer>
    </article>
  );
}