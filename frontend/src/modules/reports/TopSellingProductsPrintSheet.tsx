import { DocFacts, DocFigures, DocLetterhead, DocTitle, formatPrintedAt } from "../../components/print/PrintDocument";
import { formatUsd } from "../catalog/money";
import type { TopSellingPrintPayload } from "./top-selling-print-data";

type TopSellingProductsPrintSheetProps = {
  payload: TopSellingPrintPayload;
};

export function TopSellingProductsPrintSheet({ payload }: TopSellingProductsPrintSheetProps) {
  const { report } = payload;
  const printedAt = formatPrintedAt(payload.generatedAt);
  const count = report.items.length;
  const leader = report.items[0];

  return (
    <>
      <DocLetterhead kind="Rapport de ventes" dateLabel={`Édité le ${printedAt}`} />
      <DocTitle
        title="Produits les plus vendus"
        lead="Classement par quantité vendue sur la période ; ventes annulées exclues."
      />
      <DocFacts
        items={[
          { label: "Boutique", value: `${report.store.name} (${report.store.code})` },
          { label: "Période", value: payload.periodLabel },
          { label: "Produits classés", value: count.toLocaleString("fr-FR") },
        ]}
      />
      <DocFigures
        items={[
          { label: "Quantité vendue", value: report.totalQtySold.toLocaleString("fr-FR"), hint: "Toutes références classées" },
          { label: "Chiffre d'affaires", value: formatUsd(report.totalRevenueUsd), hint: "Montant net des remises" },
          {
            label: "Meilleure vente",
            value: leader ? `${leader.qtySold.toLocaleString("fr-FR")} unités` : "-",
            hint: leader ? leader.name : "Aucune vente sur la période",
          },
        ]}
      />

      <table className="doc-table">
        <colgroup>
          <col style={{ width: "8%" }} />
          <col style={{ width: "19%" }} />
          <col />
          <col style={{ width: "14%" }} />
          <col style={{ width: "17%" }} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className="doc-center">
              Rang
            </th>
            <th scope="col">Référence</th>
            <th scope="col">Désignation</th>
            <th scope="col" className="doc-num">
              Qté vendue
            </th>
            <th scope="col" className="doc-num">
              CA (USD)
            </th>
          </tr>
        </thead>
        <tbody>
          {report.items.map((row, index) => (
            <tr key={row.productId}>
              <td className="doc-center doc-muted">{index + 1}</td>
              <td className="doc-ref">{row.reference}</td>
              <td className="doc-strong">{row.name}</td>
              <td className="doc-num doc-strong">{row.qtySold.toLocaleString("fr-FR")}</td>
              <td className="doc-num">{formatUsd(row.revenueUsd)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={3} className="doc-total-label">
              Total de la période
            </td>
            <td className="doc-num">{report.totalQtySold.toLocaleString("fr-FR")}</td>
            <td className="doc-num">{formatUsd(report.totalRevenueUsd)}</td>
          </tr>
        </tfoot>
      </table>
    </>
  );
}
