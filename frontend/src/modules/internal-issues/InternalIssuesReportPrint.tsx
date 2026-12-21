import {
  DocEmpty,
  DocFacts,
  DocFigures,
  DocLetterhead,
  DocNote,
  DocSection,
  DocSignatures,
  DocTitle,
  PrintDocumentPortal,
  formatPrintedAt,
} from "../../components/print/PrintDocument";
import type { InternalIssuesReport } from "../../lib/api/internal-issues";
import type { InternalIssueStatus } from "../../lib/api/types";
import { formatUsd } from "../catalog/money";
import { internalIssueReasonLabel, internalIssueStatusLabel } from "./internal-issue-status";

export type InternalIssuesReportPrintPayload = {
  report: InternalIssuesReport;
  periodLabel: string;
  placeLabel: string;
  statusLabel: string;
  reasonLabel: string;
};

const STATUS_TAG: Record<InternalIssueStatus, string> = {
  APPROVED: "doc-tag doc-tag--positive",
  PENDING: "doc-tag doc-tag--warn",
  DRAFT: "doc-tag doc-tag--muted",
  REJECTED: "doc-tag doc-tag--negative",
  CANCELLED: "doc-tag doc-tag--muted",
};

/** Rapport imprimable des sorties internes (format des documents Eyano, A4 paysage). */
export function InternalIssuesReportPrint({
  payload,
  onPrinted,
}: {
  payload: InternalIssuesReportPrintPayload;
  onPrinted: () => void;
}) {
  const { report } = payload;
  const printedAt = formatPrintedAt(report.generatedAt);
  const { totals } = report;

  return (
    <PrintDocumentPortal documentName="Rapport des sorties internes" generatedAt={report.generatedAt} orientation="landscape" onPrinted={onPrinted}>
      <DocLetterhead kind="Rapport de stock" dateLabel={`Édité le ${printedAt}`} />
      <DocTitle
        title="Sorties internes"
        lead="Articles retirés du stock hors vente (nettoyage, maintenance, usage interne, casse). Seules les sorties validées diminuent le stock ; la valeur est calculée au prix d’achat actuel du produit."
      />
      <DocFacts
        items={[
          { label: "Période (date de demande)", value: payload.periodLabel },
          { label: "Lieu", value: payload.placeLabel },
          { label: "Statut", value: payload.statusLabel },
          { label: "Motif", value: payload.reasonLabel },
        ]}
      />
      <DocFigures
        items={[
          { label: "Demandes", value: totals.count.toLocaleString("fr-FR"), hint: "Sur la période et les filtres" },
          { label: "Sorties validées", value: totals.approvedCount.toLocaleString("fr-FR"), hint: "Stock déjà diminué" },
          { label: "Quantité sortie", value: totals.approvedQuantity.toLocaleString("fr-FR"), hint: "Unités validées" },
          {
            label: "Valeur sortie",
            value: formatUsd(totals.approvedValueUsd),
            hint: "Au prix d’achat",
            tone: totals.approvedValueUsd > 0 ? "negative" : "neutral",
          },
          {
            label: "En attente",
            value: totals.pendingCount.toLocaleString("fr-FR"),
            hint: "À valider",
            tone: totals.pendingCount > 0 ? "negative" : "neutral",
          },
        ]}
      />

      {totals.count === 0 ? (
        <DocEmpty>Aucune sortie interne pour cette période et ces filtres.</DocEmpty>
      ) : (
        <>
          <div className="doc-columns">
            <DocSection title="Par motif" keepTogether>
              <GroupTable
                rows={report.byReason.map((row) => ({ ...row, label: internalIssueReasonLabel(row.key) }))}
                firstHeader="Motif"
              />
            </DocSection>
            <DocSection title="Par statut" keepTogether>
              <GroupTable
                rows={report.byStatus.map((row) => ({ ...row, label: internalIssueStatusLabel(row.key) }))}
                firstHeader="Statut"
              />
            </DocSection>
          </div>

          <DocSection title="Par lieu" keepTogether>
            <GroupTable rows={report.byPlace.map((row) => ({ ...row, label: row.key }))} firstHeader="Lieu" />
          </DocSection>

          <DocSection title="Détail des sorties" aside={`${report.items.length} ligne(s), par date de demande`}>
            {report.truncated ? (
              <DocNote>
                Liste limitée aux {report.items.length} premières sorties ; les totaux portent sur les{" "}
                {totals.count.toLocaleString("fr-FR")} sorties filtrées.
              </DocNote>
            ) : null}
            <table className="doc-table">
              <colgroup>
                <col style={{ width: "8%" }} />
                <col style={{ width: "9%" }} />
                <col style={{ width: "15%" }} />
                <col />
                <col style={{ width: "14%" }} />
                <col style={{ width: "6%" }} />
                <col style={{ width: "9%" }} />
                <col style={{ width: "9%" }} />
                <col style={{ width: "12%" }} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Demandée le</th>
                  <th scope="col">Référence</th>
                  <th scope="col">Lieu</th>
                  <th scope="col">Article</th>
                  <th scope="col">Motif</th>
                  <th scope="col" className="doc-num">
                    Qté
                  </th>
                  <th scope="col" className="doc-num">
                    Valeur
                  </th>
                  <th scope="col">Statut</th>
                  <th scope="col">Demandée / validée par</th>
                </tr>
              </thead>
              <tbody>
                {report.items.map((item) => (
                  <tr key={item.id}>
                    <td className="doc-muted">{shortDate(item.createdAt)}</td>
                    <td className="doc-ref">{item.reference}</td>
                    <td>{item.placeLabel}</td>
                    <td>
                      <span className="doc-strong">{item.productName}</span>
                      <span className="doc-sub">{item.productReference}</span>
                    </td>
                    <td>
                      {internalIssueReasonLabel(item.reasonCode)}
                      {item.reasonText ? <span className="doc-sub">{item.reasonText}</span> : null}
                    </td>
                    <td className="doc-num doc-strong">{item.quantity.toLocaleString("fr-FR")}</td>
                    <td className="doc-num">{formatUsd(item.valueUsd)}</td>
                    <td>
                      <span className={STATUS_TAG[item.status]}>{internalIssueStatusLabel(item.status)}</span>
                    </td>
                    <td>
                      {item.requestedByName}
                      {item.reviewedByName ? (
                        <span className="doc-sub">
                          {item.reviewedByName}
                          {item.reviewedAt ? `, le ${shortDate(item.reviewedAt)}` : ""}
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={5} className="doc-total-label">
                    Total des sorties validées
                  </td>
                  <td className="doc-num">{totals.approvedQuantity.toLocaleString("fr-FR")}</td>
                  <td className="doc-num">{formatUsd(totals.approvedValueUsd)}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </DocSection>
        </>
      )}

      <DocSignatures signers={[{ role: "Établi par" }, { role: "Vérifié par" }]} />
    </PrintDocumentPortal>
  );
}

function GroupTable(props: {
  rows: Array<{ label: string; count: number; quantity: number; valueUsd: number }>;
  firstHeader: string;
}) {
  const total = props.rows.reduce(
    (acc, row) => ({ count: acc.count + row.count, quantity: acc.quantity + row.quantity, valueUsd: acc.valueUsd + row.valueUsd }),
    { count: 0, quantity: 0, valueUsd: 0 },
  );
  return (
    <table className="doc-table">
      <colgroup>
        <col />
        <col style={{ width: "15%" }} />
        <col style={{ width: "15%" }} />
        <col style={{ width: "22%" }} />
      </colgroup>
      <thead>
        <tr>
          <th scope="col">{props.firstHeader}</th>
          <th scope="col" className="doc-num">
            Demandes
          </th>
          <th scope="col" className="doc-num">
            Qté
          </th>
          <th scope="col" className="doc-num">
            Valeur
          </th>
        </tr>
      </thead>
      <tbody>
        {props.rows.map((row) => (
          <tr key={row.label}>
            <td className="doc-strong">{row.label}</td>
            <td className="doc-num">{row.count}</td>
            <td className="doc-num">{row.quantity.toLocaleString("fr-FR")}</td>
            <td className="doc-num">{formatUsd(row.valueUsd)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <td>Total</td>
          <td className="doc-num">{total.count}</td>
          <td className="doc-num">{total.quantity.toLocaleString("fr-FR")}</td>
          <td className="doc-num">{formatUsd(total.valueUsd)}</td>
        </tr>
      </tfoot>
    </table>
  );
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
}
