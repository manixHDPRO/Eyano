import {
  DocEmpty,
  DocFacts,
  DocFigures,
  DocLetterhead,
  DocNote,
  DocSection,
  DocTitle,
  PrintDocumentPortal,
  formatPrintedAt,
} from "../../components/print/PrintDocument";
import type { ReportsOverview } from "../../lib/api/reports";
import type { PaymentMethod, TransferStatus } from "../../lib/api/types";
import { formatCdfPerUsd } from "../../lib/money/exchange-rate-defaults";
import { formatCdf, formatUsd } from "../catalog/money";
import { PAYMENT_METHOD_LABELS } from "../pos/pos-payments";
import { transferStatusLabel } from "../transfers/transfer-status";

export type ReportsOverviewPrintPayload = {
  data: ReportsOverview;
  periodLabel: string;
  scopeLabel: string;
};

type ReportsOverviewPrintProps = {
  payload: ReportsOverviewPrintPayload;
  onPrinted: () => void;
};

/** Impression de la page Rapports : document complet (tous les tableaux, sans pagination d'écran). */
export function ReportsOverviewPrint({ payload, onPrinted }: ReportsOverviewPrintProps) {
  return (
    <PrintDocumentPortal documentName="Rapport de synthèse" generatedAt={payload.data.generatedAt} onPrinted={onPrinted}>
      <ReportsOverviewPrintSheet payload={payload} />
    </PrintDocumentPortal>
  );
}

function ReportsOverviewPrintSheet({ payload }: { payload: ReportsOverviewPrintPayload }) {
  const { data } = payload;
  const summary = data.financialSummary;
  const printedAt = formatPrintedAt(data.generatedAt);
  const stores = [...data.byStore].sort((a, b) => b.revenueUsd - a.revenueUsd || a.name.localeCompare(b.name, "fr"));
  const storeTotals = stores.reduce(
    (acc, row) => ({
      sales: acc.sales + row.salesCount,
      revenue: acc.revenue + row.revenueUsd,
      expenses: acc.expenses + row.expensesUsd,
    }),
    { sales: 0, revenue: 0, expenses: 0 },
  );
  const payments = (Object.entries(summary.collectionsByMethod) as Array<[PaymentMethod, { count: number; totalUsd: number }]>)
    .map(([method, stats]) => ({ method, ...stats }))
    .sort((a, b) => b.totalUsd - a.totalUsd);
  const paymentsTotal = payments.reduce((sum, row) => sum + row.totalUsd, 0);
  const stockRows = data.stock
    ? [...data.stock.rows].sort((a, b) => b.valuationUsd - a.valuationUsd || a.name.localeCompare(b.name, "fr"))
    : [];

  return (
    <>
      <DocLetterhead kind="Rapport de synthèse" dateLabel={`Édité le ${printedAt}`} />
      <DocTitle
        title="Synthèse commerciale"
        lead="Ventes, marge, encaissements, stocks et caisses sur la période. Montants en dollars américains sauf mention contraire."
      />
      <DocFacts
        items={[
          { label: "Période", value: periodWithDates(payload.periodLabel, data.period) },
          { label: "Périmètre", value: payload.scopeLabel },
          { label: "Taux de change", value: ratesLabel(data) },
        ]}
      />
      <DocFigures
        items={[
          {
            label: "Chiffre d'affaires net",
            value: formatUsd(summary.revenueUsd),
            hint: `${summary.salesCount.toLocaleString("fr-FR")} vente(s), remises ${formatUsd(summary.discountsUsd)}`,
          },
          {
            label: "Marge brute",
            value: formatUsd(summary.grossMarginUsd),
            hint: `Coût d'achat vendu ${formatUsd(summary.costUsd)}`,
            tone: tone(summary.grossMarginUsd),
          },
          {
            label: "Résultat net",
            value: formatUsd(summary.netResultUsd),
            hint: `Dépenses ${formatUsd(summary.expensesUsd)}`,
            tone: tone(summary.netResultUsd),
          },
          {
            label: "Encaissements",
            value: formatUsd(summary.collectionsByCurrency.usd),
            hint: `dont ${formatCdf(summary.collectionsByCurrency.cdf)} en espèces CDF`,
          },
        ]}
      />

      <DocSection title="Ventes et dépenses par boutique" aside={`${stores.length} boutique(s)`}>
        {stores.length === 0 ? (
          <DocEmpty>Aucune vente ni dépense sur la période.</DocEmpty>
        ) : (
          <table className="doc-table">
            <colgroup>
              <col style={{ width: "13%" }} />
              <col />
              <col style={{ width: "12%" }} />
              <col style={{ width: "18%" }} />
              <col style={{ width: "18%" }} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Code</th>
                <th scope="col">Boutique</th>
                <th scope="col" className="doc-num">
                  Ventes
                </th>
                <th scope="col" className="doc-num">
                  CA
                </th>
                <th scope="col" className="doc-num">
                  Dépenses
                </th>
              </tr>
            </thead>
            <tbody>
              {stores.map((row) => (
                <tr key={row.storeId}>
                  <td className="doc-ref">{row.code}</td>
                  <td className="doc-strong">{row.name}</td>
                  <td className="doc-num">{row.salesCount.toLocaleString("fr-FR")}</td>
                  <td className="doc-num">{formatUsd(row.revenueUsd)}</td>
                  <td className="doc-num doc-muted">{formatUsd(row.expensesUsd)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}>Total</td>
                <td className="doc-num">{storeTotals.sales.toLocaleString("fr-FR")}</td>
                <td className="doc-num">{formatUsd(storeTotals.revenue)}</td>
                <td className="doc-num">{formatUsd(storeTotals.expenses)}</td>
              </tr>
            </tfoot>
          </table>
        )}
      </DocSection>

      <DocSection title="Encaissements par moyen de paiement" keepTogether>
        {payments.length === 0 ? (
          <DocEmpty>Aucun paiement sur la période.</DocEmpty>
        ) : (
          <table className="doc-table">
            <colgroup>
              <col />
              <col style={{ width: "16%" }} />
              <col style={{ width: "20%" }} />
              <col style={{ width: "14%" }} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Moyen</th>
                <th scope="col" className="doc-num">
                  Lignes
                </th>
                <th scope="col" className="doc-num">
                  Montant
                </th>
                <th scope="col" className="doc-num">
                  Part
                </th>
              </tr>
            </thead>
            <tbody>
              {payments.map((row) => (
                <tr key={row.method}>
                  <td className="doc-strong">{PAYMENT_METHOD_LABELS[row.method] ?? row.method}</td>
                  <td className="doc-num">{row.count.toLocaleString("fr-FR")}</td>
                  <td className="doc-num">{formatUsd(row.totalUsd)}</td>
                  <td className="doc-num doc-muted">{share(row.totalUsd, paymentsTotal)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}>Total</td>
                <td className="doc-num">{formatUsd(paymentsTotal)}</td>
                <td className="doc-num">100 %</td>
              </tr>
            </tfoot>
          </table>
        )}
      </DocSection>

      <DocSection title="Produits par chiffre d'affaires" aside={`${data.topProducts.length} produit(s)`}>
        {data.topProducts.length === 0 ? (
          <DocEmpty>Aucune vente de produit sur la période.</DocEmpty>
        ) : (
          <table className="doc-table">
            <colgroup>
              <col style={{ width: "6%" }} />
              <col style={{ width: "16%" }} />
              <col />
              <col style={{ width: "10%" }} />
              <col style={{ width: "16%" }} />
              <col style={{ width: "16%" }} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className="doc-center">
                  Rang
                </th>
                <th scope="col">Référence</th>
                <th scope="col">Produit</th>
                <th scope="col" className="doc-num">
                  Qté
                </th>
                <th scope="col" className="doc-num">
                  CA
                </th>
                <th scope="col" className="doc-num">
                  Marge
                </th>
              </tr>
            </thead>
            <tbody>
              {data.topProducts.map((row, index) => (
                <tr key={row.productId}>
                  <td className="doc-center doc-muted">{index + 1}</td>
                  <td className="doc-ref">{row.reference}</td>
                  <td className="doc-strong">{row.name}</td>
                  <td className="doc-num">{row.qtySold.toLocaleString("fr-FR")}</td>
                  <td className="doc-num">{formatUsd(row.revenueUsd)}</td>
                  <td className={`doc-num doc-tone--${tone(row.marginUsd)}`}>{formatUsd(row.marginUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </DocSection>

      {data.stock ? (
        <DocSection
          title="Valorisation des stocks"
          aside={`${formatUsd(data.stock.totalValuationUsd)} pour ${data.stock.totalUnits.toLocaleString("fr-FR")} unités`}
        >
          {data.stock.truncated ? (
            <DocNote>Liste limitée aux 300 premiers articles ; l&apos;export Excel des stocks contient le détail complet.</DocNote>
          ) : null}
          {stockRows.length === 0 ? (
            <DocEmpty>Aucun article en stock.</DocEmpty>
          ) : (
            <table className="doc-table">
              <colgroup>
                <col style={{ width: "16%" }} />
                <col />
                {data.stock.showWarehouse ? <col style={{ width: "11%" }} /> : null}
                <col style={{ width: "11%" }} />
                <col style={{ width: "10%" }} />
                <col style={{ width: "16%" }} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Référence</th>
                  <th scope="col">Produit</th>
                  {data.stock.showWarehouse ? (
                    <th scope="col" className="doc-num">
                      Entrepôt
                    </th>
                  ) : null}
                  <th scope="col" className="doc-num">
                    Boutiques
                  </th>
                  <th scope="col" className="doc-num">
                    Total
                  </th>
                  <th scope="col" className="doc-num">
                    Valeur
                  </th>
                </tr>
              </thead>
              <tbody>
                {stockRows.map((row) => (
                  <tr key={row.productId}>
                    <td className="doc-ref">{row.reference}</td>
                    <td className="doc-strong">{row.name}</td>
                    {data.stock!.showWarehouse ? (
                      <td className="doc-num">{row.warehouseQty.toLocaleString("fr-FR")}</td>
                    ) : null}
                    <td className="doc-num">{row.storesQty.toLocaleString("fr-FR")}</td>
                    <td className="doc-num doc-strong">{row.totalQty.toLocaleString("fr-FR")}</td>
                    <td className="doc-num">{formatUsd(row.valuationUsd)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={data.stock.showWarehouse ? 4 : 3}>Total</td>
                  <td className="doc-num">{data.stock.totalUnits.toLocaleString("fr-FR")}</td>
                  <td className="doc-num">{formatUsd(data.stock.totalValuationUsd)}</td>
                </tr>
              </tfoot>
            </table>
          )}
        </DocSection>
      ) : null}

      <DocSection title="Écarts de clôture de caisse" aside="Compté moins attendu">
        {data.cashVariances.length === 0 ? (
          <DocEmpty>Aucune session clôturée sur la période.</DocEmpty>
        ) : (
          <table className="doc-table">
            <colgroup>
              <col />
              <col style={{ width: "22%" }} />
              <col style={{ width: "22%" }} />
              <col style={{ width: "14%" }} />
              <col style={{ width: "15%" }} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Boutique</th>
                <th scope="col">Caisse</th>
                <th scope="col">Clôture</th>
                <th scope="col" className="doc-num">
                  Écart USD
                </th>
                <th scope="col" className="doc-num">
                  Écart CDF
                </th>
              </tr>
            </thead>
            <tbody>
              {data.cashVariances.map((row) => {
                const rowTone = varianceTone(row.varianceUsd, row.varianceCdf);
                return (
                  <tr key={row.sessionId}>
                    <td className="doc-strong">{row.storeName}</td>
                    <td>{row.registerLabel}</td>
                    <td className="doc-muted">{formatPrintedAt(row.closedAt)}</td>
                    <td className={`doc-num doc-tone--${rowTone}`}>{formatUsd(row.varianceUsd)}</td>
                    <td className={`doc-num doc-tone--${rowTone}`}>{formatCdf(row.varianceCdf)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </DocSection>

      <DocSection title="Dernières ventes de la période">
        {data.recentSales.length === 0 ? (
          <DocEmpty>Aucune vente sur la période.</DocEmpty>
        ) : (
          <table className="doc-table">
            <colgroup>
              <col style={{ width: "24%" }} />
              <col />
              <col style={{ width: "26%" }} />
              <col style={{ width: "16%" }} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">N° de vente</th>
                <th scope="col">Boutique</th>
                <th scope="col">Date</th>
                <th scope="col" className="doc-num">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {data.recentSales.map((row) => (
                <tr key={row.id}>
                  <td className="doc-ref">{row.saleNumber}</td>
                  <td>{row.storeName}</td>
                  <td className="doc-muted">{formatPrintedAt(row.completedAt)}</td>
                  <td className="doc-num doc-strong">{formatUsd(row.totalUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </DocSection>

      {data.activeTransfers ? (
        <DocSection title="Transferts en cours" aside={`${data.activeTransfers.activeCount} dossier(s) ni reçus ni annulés`}>
          {data.activeTransfers.recent.length === 0 ? (
            <DocEmpty>Aucun transfert en cours.</DocEmpty>
          ) : (
            <table className="doc-table">
              <colgroup>
                <col style={{ width: "24%" }} />
                <col />
                <col style={{ width: "22%" }} />
                <col style={{ width: "24%" }} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Référence</th>
                  <th scope="col">Boutique</th>
                  <th scope="col">Statut</th>
                  <th scope="col">Créé le</th>
                </tr>
              </thead>
              <tbody>
                {data.activeTransfers.recent.map((row) => (
                  <tr key={row.id}>
                    <td className="doc-ref">{row.reference}</td>
                    <td className="doc-strong">{row.storeName}</td>
                    <td>
                      <span className="doc-tag">{transferStatusLabel(row.status as TransferStatus)}</span>
                    </td>
                    <td className="doc-muted">{formatPrintedAt(row.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </DocSection>
      ) : null}
    </>
  );
}

function tone(value: number): "positive" | "negative" | "neutral" {
  if (value < -0.004) return "negative";
  if (value > 0.004) return "positive";
  return "neutral";
}

function varianceTone(usd: number, cdf: number): "positive" | "negative" | "neutral" {
  if (usd < -0.004 || cdf < -0.5) return "negative";
  if (usd > 0.004 || cdf > 0.5) return "positive";
  return "neutral";
}

function share(part: number, total: number): string {
  if (total <= 0) return "—";
  return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format((part / total) * 100)} %`;
}

function periodWithDates(label: string, period: ReportsOverview["period"]): string {
  if (!period.from && !period.to) return label;
  const day = (iso: string | null) =>
    iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" }) : "…";
  return `${label} (${day(period.from)} au ${day(period.to)})`;
}

function ratesLabel(data: ReportsOverview): string {
  const enc = data.exchangeRates.encaissementRate;
  const dec = data.exchangeRates.decaissementRate;
  if (enc == null && dec == null) return "Non renseignés";
  const fmt = (rate: number | null) => (rate == null ? "—" : `${formatCdfPerUsd(rate)} CDF`);
  return `Encaissement ${fmt(enc)}, décaissement ${fmt(dec)}`;
}
