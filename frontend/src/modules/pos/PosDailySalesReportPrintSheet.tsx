import {
  DocEmpty,
  DocFacts,
  DocFigures,
  DocLetterhead,
  DocSection,
  DocSignatures,
  DocTitle,
  formatPrintedAt,
} from "../../components/print/PrintDocument";
import type { PosDailySalesReport } from "../../lib/api/types";
import { formatCdf, formatUsd } from "../catalog/money";
import { PAYMENT_METHOD_LABELS } from "./pos-payments";

type PosDailySalesReportPrintSheetProps = {
  report: PosDailySalesReport;
};

export function PosDailySalesReportPrintSheet({ report }: PosDailySalesReportPrintSheetProps) {
  const storeTitle = report.store.receiptHeader?.trim() || report.store.name;
  const printedAt = formatPrintedAt(report.generatedAt);
  const reportDay = new Date(`${report.reportDate}T12:00:00`).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const voidedCount = report.tickets.filter((row) => row.status === "VOIDED").length;
  const paymentTotalUsd = report.paymentBreakdown.reduce((sum, row) => sum + row.amountUsd, 0);
  const paymentTotalCdf = report.paymentBreakdown.reduce((sum, row) => sum + row.cashCdfCollected, 0);
  const session = report.openSession;

  return (
    <>
      <DocLetterhead
        kind="Rapport de caisse"
        reference={report.cashRegister.name}
        dateLabel={`Édité le ${printedAt}`}
      />
      <DocTitle title="Rapport journalier des ventes" lead={`${storeTitle}, ${reportDay}.`} />
      <DocFacts
        items={[
          { label: "Boutique", value: report.store.name },
          { label: "Ville", value: report.store.city || "-" },
          { label: "Caisse", value: report.cashRegister.name },
          { label: "Journée", value: reportDay },
        ]}
      />
      <DocFigures
        items={[
          {
            label: "Ventes validées",
            value: report.totals.completedSales.toLocaleString("fr-FR"),
            hint: "Tickets encaissés",
          },
          { label: "Chiffre d'affaires", value: formatUsd(report.totals.grossUsd), hint: "Total des tickets validés" },
          {
            label: "Annulations",
            value: report.totals.voidedSales.toLocaleString("fr-FR"),
            hint: report.totals.voidedSales > 0 ? "Tickets annulés dans la journée" : "Aucune annulation",
            tone: report.totals.voidedSales > 0 ? "negative" : "neutral",
          },
        ]}
      />

      <div className="doc-columns">
        <DocSection title="Encaissements par mode" aside="Contre-valeur en USD" keepTogether>
          {report.paymentBreakdown.length === 0 ? (
            <DocEmpty>Aucun encaissement ce jour.</DocEmpty>
          ) : (
            <table className="doc-table">
              <colgroup>
                <col />
                <col style={{ width: "15%" }} />
                <col style={{ width: "29%" }} />
                <col style={{ width: "28%" }} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Mode</th>
                  <th scope="col" className="doc-num">
                    Lignes
                  </th>
                  <th scope="col" className="doc-num">
                    USD
                  </th>
                  <th scope="col" className="doc-num">
                    Espèces CDF
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.paymentBreakdown.map((row) => (
                  <tr key={row.method}>
                    <td className="doc-strong">{PAYMENT_METHOD_LABELS[row.method]}</td>
                    <td className="doc-num">{row.paymentLines}</td>
                    <td className="doc-num">{formatUsd(row.amountUsd)}</td>
                    <td className="doc-num doc-muted">
                      {row.cashCdfCollected > 0 ? formatCdf(row.cashCdfCollected) : "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2}>Total</td>
                  <td className="doc-num">{formatUsd(paymentTotalUsd)}</td>
                  <td className="doc-num">{paymentTotalCdf > 0 ? formatCdf(paymentTotalCdf) : "-"}</td>
                </tr>
              </tfoot>
            </table>
          )}
        </DocSection>

        <DocSection title="Ventes par caissier" aside="Tickets validés" keepTogether>
          {report.cashierBreakdown.length === 0 ? (
            <DocEmpty>Aucune vente enregistrée ce jour.</DocEmpty>
          ) : (
            <table className="doc-table">
              <colgroup>
                <col />
                <col style={{ width: "20%" }} />
                <col style={{ width: "32%" }} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Caissier</th>
                  <th scope="col" className="doc-num">
                    Tickets
                  </th>
                  <th scope="col" className="doc-num">
                    Total USD
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.cashierBreakdown.map((row) => (
                  <tr key={row.name}>
                    <td className="doc-strong">{row.name}</td>
                    <td className="doc-num">{row.sales}</td>
                    <td className="doc-num">{formatUsd(row.totalUsd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </DocSection>
      </div>

      {session ? (
        <DocSection
          title="Session de caisse en cours"
          aside={`Ouverte le ${formatPrintedAt(session.openedAt)} par ${session.openedByName}, ${session.salesOnSession} vente${session.salesOnSession > 1 ? "s" : ""}`}
          keepTogether
        >
          <table className="doc-table">
            <colgroup>
              <col />
              <col style={{ width: "26%" }} />
              <col style={{ width: "26%" }} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Mouvement</th>
                <th scope="col" className="doc-num">
                  USD
                </th>
                <th scope="col" className="doc-num">
                  CDF
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Fond initial</td>
                <td className="doc-num">{formatUsd(session.openingFloatUsd)}</td>
                <td className="doc-num">{formatCdf(session.openingFloatCdf)}</td>
              </tr>
              <tr>
                <td>Encaissements en espèces</td>
                <td className="doc-num">+ {formatUsd(session.collectionsUsd)}</td>
                <td className="doc-num">+ {formatCdf(session.collectionsCdf)}</td>
              </tr>
              <tr>
                <td>Dépenses payées depuis le tiroir</td>
                <td className="doc-num">− {formatUsd(session.expensesUsd)}</td>
                <td className="doc-num">− {formatCdf(session.expensesCdf)}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td>Solde théorique du tiroir</td>
                <td className="doc-num">{formatUsd(session.theoreticalBalanceUsd)}</td>
                <td className="doc-num">{formatCdf(session.theoreticalBalanceCdf)}</td>
              </tr>
            </tfoot>
          </table>
        </DocSection>
      ) : null}

      <DocSection
        title="Journal des tickets"
        aside={`${report.tickets.length} ticket${report.tickets.length > 1 ? "s" : ""}${voidedCount > 0 ? `, dont ${voidedCount} annulé${voidedCount > 1 ? "s" : ""}` : ""}`}
      >
        {report.tickets.length === 0 ? (
          <DocEmpty>Aucune vente sur cette caisse pour la journée.</DocEmpty>
        ) : (
          <table className="doc-table">
            <colgroup>
              <col style={{ width: "17%" }} />
              <col style={{ width: "10%" }} />
              <col style={{ width: "22%" }} />
              <col />
              <col style={{ width: "13%" }} />
              <col style={{ width: "15%" }} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">N° de ticket</th>
                <th scope="col">Heure</th>
                <th scope="col">Caissier</th>
                <th scope="col">Client</th>
                <th scope="col">Statut</th>
                <th scope="col" className="doc-num">
                  Total USD
                </th>
              </tr>
            </thead>
            <tbody>
              {report.tickets.map((ticket) => {
                const voided = ticket.status === "VOIDED";
                return (
                  <tr key={`${ticket.number}-${ticket.completedAt}`} className={voided ? "doc-row--void" : undefined}>
                    <td className="doc-ref">{ticket.number}</td>
                    <td>
                      {new Date(ticket.completedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}
                    </td>
                    <td>{ticket.cashierName}</td>
                    <td>{ticket.customerName ?? "-"}</td>
                    <td>
                      <span className={voided ? "doc-tag doc-tag--negative" : "doc-tag doc-tag--positive"}>
                        {voided ? "Annulé" : "Validé"}
                      </span>
                    </td>
                    <td className="doc-num">{voided ? "-" : formatUsd(ticket.totalUsd)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5} className="doc-total-label">
                  Total des ventes validées
                </td>
                <td className="doc-num">{formatUsd(report.totals.grossUsd)}</td>
              </tr>
            </tfoot>
          </table>
        )}
      </DocSection>

      <DocSignatures signers={[{ role: "Caissier(ère)" }, { role: "Responsable de boutique" }]} />
    </>
  );
}
