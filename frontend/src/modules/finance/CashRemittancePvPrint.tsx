import { Fragment } from "react";
import {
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
import type { RemittanceDetail } from "../../lib/api/cash-vault";
import { cdfInWords, usdInWords } from "../../lib/format/amount-in-words";
import { formatCdf, formatUsd } from "../catalog/money";
import { groupRemittanceByStore, type RemittanceLine } from "./remittance-groups";

export type RemittancePvPayload = {
  remittance: RemittanceDetail;
  /** Boutiques à imprimer, dans l'ordre : un procès-verbal par boutique, chacun sur sa propre page. */
  storeIds: string[];
  generatedAt: string;
};

/**
 * Procès-verbal de recouvrement par boutique : fonds remis par la caissière à l'agent de recouvrement,
 * montant arrêté en toutes lettres, signé par la caissière, le recouvreur et le comptable.
 */
export function CashRemittancePvPrint({ payload, onPrinted }: { payload: RemittancePvPayload; onPrinted: () => void }) {
  const { remittance } = payload;
  const groups = groupRemittanceByStore(remittance).filter((group) => payload.storeIds.includes(group.store.id));
  const single = groups.length === 1 ? groups[0] : null;

  return (
    <PrintDocumentPortal
      documentName="Procès-verbal de recouvrement"
      reference={single ? `${remittance.number} · ${single.store.code}` : remittance.number}
      generatedAt={payload.generatedAt}
      onPrinted={onPrinted}
    >
      {groups.map((group, index) => (
        <div key={group.store.id} className={index > 0 ? "doc-break" : undefined}>
          <StorePv remittance={remittance} store={group.store} lines={group.lines} generatedAt={payload.generatedAt} />
        </div>
      ))}
    </PrintDocumentPortal>
  );
}

function StorePv({
  remittance,
  store,
  lines,
  generatedAt,
}: {
  remittance: RemittanceDetail;
  store: RemittanceLine["store"];
  lines: RemittanceLine[];
  generatedAt: string;
}) {
  const collectedAt = remittance.collectedAt ?? remittance.createdAt;
  const cashiers = unique(lines.map((line) => line.cashSession.cashierName).filter(Boolean));
  const cashierNames = cashiers.join(", ");

  const total = lines.reduce(
    (acc, line) => ({
      floatUsd: acc.floatUsd + line.cashSession.openingFloatUsd,
      floatCdf: acc.floatCdf + line.cashSession.openingFloatCdf,
      expectedUsd: acc.expectedUsd + (line.cashSession.expectedUsd ?? 0),
      expectedCdf: acc.expectedCdf + (line.cashSession.expectedCdf ?? 0),
      countedUsd: acc.countedUsd + line.countedUsd,
      countedCdf: acc.countedCdf + line.countedCdf,
      varianceUsd: acc.varianceUsd + (line.cashSession.varianceUsd ?? 0),
      varianceCdf: acc.varianceCdf + (line.cashSession.varianceCdf ?? 0),
      amountUsd: acc.amountUsd + line.amountUsd,
      amountCdf: acc.amountCdf + line.amountCdf,
    }),
    { floatUsd: 0, floatCdf: 0, expectedUsd: 0, expectedCdf: 0, countedUsd: 0, countedCdf: 0, varianceUsd: 0, varianceCdf: 0, amountUsd: 0, amountCdf: 0 },
  );
  const hasVariance = Math.abs(total.varianceUsd) >= 0.005 || Math.abs(total.varianceCdf) >= 0.5;
  const notes = lines.filter((line) => line.varianceNote?.trim());

  return (
    <>
      <DocLetterhead
        kind="Procès-verbal de recouvrement"
        reference={`${remittance.number} · ${store.code}`}
        dateLabel={`Édité le ${formatPrintedAt(generatedAt)}`}
      />
      <DocTitle title="Procès-verbal de recouvrement" lead="Remise des fonds de la boutique à l’agent de recouvrement." />
      <DocFacts
        items={[
          { label: "Boutique", value: `${store.code} · ${store.name}${store.city ? `, ${store.city}` : ""}`, wide: true },
          { label: "Date du recouvrement", value: formatPrintedAt(collectedAt) },
          { label: "Bordereau", value: remittance.number },
          { label: "Recouvreur", value: remittance.agentName },
          { label: cashiers.length > 1 ? "Caissières" : "Caissière", value: cashierNames || "Non renseignée", wide: true },
          { label: "Sessions de caisse", value: `${lines.length} clôturée${lines.length > 1 ? "s" : ""}` },
        ]}
      />
      <DocFigures
        items={[
          { label: "Remis en dollars", value: formatUsd(total.amountUsd), hint: "Espèces USD" },
          { label: "Remis en francs", value: formatCdf(total.amountCdf), hint: "Espèces CDF" },
          {
            label: "Écart de caisse",
            value: hasVariance ? `${formatUsd(total.varianceUsd)} · ${formatCdf(total.varianceCdf)}` : "Aucun",
            hint: "Compté moins attendu, à la clôture",
            tone: hasVariance ? "negative" : "positive",
          },
        ]}
      />

      <DocSection title="Détail des caisses" aside="Montants en dollars, puis en francs congolais">
        <table className="doc-table doc-table--dense">
          <colgroup>
            <col style={{ width: "10%" }} />
            <col style={{ width: "15%" }} />
            <col style={{ width: "13%" }} />
            <col style={{ width: "11.5%" }} />
            <col style={{ width: "12.5%" }} />
            <col style={{ width: "12.5%" }} />
            <col style={{ width: "11.5%" }} />
            <col style={{ width: "14%" }} />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">Caisse</th>
              <th scope="col">Session</th>
              <th scope="col">Caissière</th>
              <th scope="col" className="doc-num">
                Fond de caisse
              </th>
              <th scope="col" className="doc-num">
                Attendu
              </th>
              <th scope="col" className="doc-num">
                Compté
              </th>
              <th scope="col" className="doc-num">
                Écart
              </th>
              <th scope="col" className="doc-num">
                Remis
              </th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.id}>
                <td>
                  <span className="doc-strong">{line.cashRegister.code}</span>
                  <span className="doc-sub">{line.cashRegister.name}</span>
                </td>
                <td className="doc-muted">
                  <SessionSpan openedAt={line.cashSession.openedAt} closedAt={line.cashSession.closedAt} />
                </td>
                <td>{line.cashSession.cashierName || "Non renseignée"}</td>
                <MoneyCell usd={line.cashSession.openingFloatUsd} cdf={line.cashSession.openingFloatCdf} />
                <MoneyCell usd={line.cashSession.expectedUsd} cdf={line.cashSession.expectedCdf} />
                <MoneyCell usd={line.countedUsd} cdf={line.countedCdf} />
                <MoneyCell usd={line.cashSession.varianceUsd} cdf={line.cashSession.varianceCdf} variance />
                <MoneyCell usd={line.amountUsd} cdf={line.amountCdf} strong />
              </tr>
            ))}
          </tbody>
          {lines.length > 1 ? (
            <tfoot>
              <tr>
                <td colSpan={3} className="doc-total-label">
                  Total de la boutique
                </td>
                <MoneyCell usd={total.floatUsd} cdf={total.floatCdf} />
                <MoneyCell usd={total.expectedUsd} cdf={total.expectedCdf} />
                <MoneyCell usd={total.countedUsd} cdf={total.countedCdf} />
                <MoneyCell usd={total.varianceUsd} cdf={total.varianceCdf} variance />
                <MoneyCell usd={total.amountUsd} cdf={total.amountCdf} strong />
              </tr>
            </tfoot>
          ) : null}
        </table>
      </DocSection>

      {notes.length > 0 ? (
        <DocNote>
          {notes.map((line, index) => (
            <Fragment key={line.id}>
              {index > 0 ? <br /> : null}
              Observation sur {line.cashRegister.code} : {line.varianceNote}
            </Fragment>
          ))}
        </DocNote>
      ) : null}

      <div className="doc-keep">
        <p className="doc-attest">
          Arrêté le présent procès-verbal à la somme de <AmountWords usd={total.amountUsd} cdf={total.amountCdf} />,
          remise en espèces par {cashiers.length > 1 ? "les caissières" : "la caissière"} à l’agent de recouvrement,
          qui en accuse réception après comptage contradictoire.
          <br />
          Fait {store.city ? `à ${store.city}, ` : ""}le {longDate(collectedAt)}, en trois exemplaires : boutique, recouvreur et
          comptabilité.
        </p>

        <DocSignatures
          signers={[
            { role: cashiers.length > 1 ? "Les caissières" : "La caissière", name: cashierNames },
            { role: "Le recouvreur", name: remittance.agentName },
            { role: "Le comptable" },
          ]}
        />
      </div>
    </>
  );
}

/** « mille dollars américains (1 000,00 $US) et cinquante mille francs congolais (50 000 FC) ». */
function AmountWords({ usd, cdf }: { usd: number; cdf: number }) {
  const hasUsd = Math.abs(usd) >= 0.005;
  const hasCdf = Math.abs(cdf) >= 0.5;
  if (!hasUsd && !hasCdf) {
    return <strong>zéro dollar américain et zéro franc congolais</strong>;
  }
  return (
    <>
      {hasUsd ? (
        <>
          <strong>{usdInWords(usd)}</strong> ({formatUsd(usd)})
        </>
      ) : null}
      {hasUsd && hasCdf ? " et de " : null}
      {hasCdf ? (
        <>
          <strong>{cdfInWords(cdf)}</strong> ({formatCdf(cdf)})
        </>
      ) : null}
    </>
  );
}

function MoneyCell({
  usd,
  cdf,
  strong = false,
  variance = false,
}: {
  usd: number | null;
  cdf: number | null;
  strong?: boolean;
  variance?: boolean;
}) {
  if (usd === null && cdf === null) {
    return <td className="doc-num doc-muted">Non renseigné</td>;
  }
  const tone = variance && ((usd ?? 0) < -0.004 || (cdf ?? 0) < -0.4) ? " doc-tone--negative" : "";
  return (
    <td className={`doc-num${strong ? " doc-strong" : ""}${tone}`}>
      {formatUsd(usd ?? 0)}
      <span className="doc-sub">{formatCdf(cdf ?? 0)}</span>
    </td>
  );
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

/** « 19/12/2026 » puis « de 09:02 à 19:40 », ou « du 15/12 18:26 au 16/12 22:08 » sur deux jours. */
function SessionSpan({ openedAt, closedAt }: { openedAt: string; closedAt: string | null }) {
  const opened = new Date(openedAt);
  const closed = closedAt ? new Date(closedAt) : null;
  const day = (date: Date) => date.toLocaleDateString("fr-FR");
  const dayShort = (date: Date) => date.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
  const time = (date: Date) => date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (!closed) {
    return (
      <>
        {day(opened)}
        <span className="doc-sub">ouverte à {time(opened)}, non clôturée</span>
      </>
    );
  }
  if (day(opened) === day(closed)) {
    return (
      <>
        {day(opened)}
        <span className="doc-sub">
          de {time(opened)} à {time(closed)}
        </span>
      </>
    );
  }
  return (
    <>
      {day(closed)}
      <span className="doc-sub">
        du {dayShort(opened)} {time(opened)} au {dayShort(closed)} {time(closed)}
      </span>
    </>
  );
}

function longDate(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}
