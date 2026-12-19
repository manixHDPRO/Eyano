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
import type { FinancialStatements, IncomeStatementColumn, TreasuryVaultLine } from "../../lib/api/reports";
import type { ExpenseCategoryCode } from "../../lib/api/types";
import { formatCdf, formatUsd } from "../catalog/money";
import { expenseCategoryLabel } from "../finance/expense-labels";
import { vaultMovementTypeLabel } from "../finance/vault-labels";

export type FinancialStatementKind = "income" | "expenses" | "treasury";

export type FinancialStatementPrintPayload = {
  kind: FinancialStatementKind;
  data: FinancialStatements;
  periodLabel: string;
  scopeLabel: string;
};

const DOCUMENT_NAMES: Record<FinancialStatementKind, string> = {
  income: "Compte de résultat",
  expenses: "État des dépenses",
  treasury: "Situation de trésorerie",
};

/** Impression d'un état financier (format des documents Eyano : en-tête, fond de page, pagination). */
export function FinancialStatementPrint({
  payload,
  onPrinted,
}: {
  payload: FinancialStatementPrintPayload;
  onPrinted: () => void;
}) {
  const { kind, data } = payload;
  const landscape =
    kind === "treasury" || (kind === "income" && data.income.columns.length > 3);

  return (
    <PrintDocumentPortal
      documentName={DOCUMENT_NAMES[kind]}
      generatedAt={data.generatedAt}
      orientation={landscape ? "landscape" : "portrait"}
      onPrinted={onPrinted}
    >
      <DocLetterhead kind="États financiers" dateLabel={`Édité le ${formatPrintedAt(data.generatedAt)}`} />
      {kind === "income" ? <IncomeStatement payload={payload} /> : null}
      {kind === "expenses" ? <ExpensesStatement payload={payload} /> : null}
      {kind === "treasury" ? <TreasuryStatement payload={payload} /> : null}
      <DocSignatures signers={[{ role: "Établi par" }, { role: "Vérifié par" }]} />
    </PrintDocumentPortal>
  );
}

function StatementFacts({ payload, extra = [] }: { payload: FinancialStatementPrintPayload; extra?: { label: string; value: string }[] }) {
  const rate = payload.data.exchangeRates.decaissementRate;
  return (
    <DocFacts
      items={[
        { label: "Période", value: payload.periodLabel },
        { label: "Périmètre", value: payload.scopeLabel },
        { label: "Taux de conversion CDF", value: rate ? `1 USD = ${rate.toLocaleString("fr-FR")} CDF (décaissement)` : "Non renseigné" },
        ...extra,
      ]}
    />
  );
}

// ─── Compte de résultat ───────────────────────────────────────────────────

type IncomeLine = {
  label: string;
  value: (column: IncomeStatementColumn) => string;
  variant?: "subtotal" | "result" | "info";
};

const INCOME_LINES: IncomeLine[] = [
  { label: "Ventes avant remises", value: (col) => formatUsd(col.grossSalesUsd) },
  { label: "Remises accordées", value: (col) => deduction(col.discountsUsd) },
  { label: "Chiffre d’affaires net", value: (col) => formatUsd(col.revenueUsd), variant: "subtotal" },
  { label: "Coût d’achat des marchandises vendues", value: (col) => deduction(col.costUsd) },
  { label: "Marge brute", value: (col) => formatUsd(col.grossMarginUsd), variant: "subtotal" },
  { label: "Taux de marge brute", value: (col) => (col.grossMarginRate === null ? "-" : percent(col.grossMarginRate)), variant: "info" },
  { label: "Charges d’exploitation (dépenses)", value: (col) => deduction(col.expensesUsd) },
  { label: "Résultat net", value: (col) => formatUsd(col.netResultUsd), variant: "result" },
];

function IncomeStatement({ payload }: { payload: FinancialStatementPrintPayload }) {
  const { income } = payload.data;
  const total = income.total;
  const showTotal = income.columns.length > 1;
  const columns = showTotal ? [...income.columns, total] : income.columns;
  const labelWidth = columns.length > 4 ? "24%" : "34%";

  return (
    <>
      <DocTitle
        title="Compte de résultat"
        lead="Ventes validées, coût d’achat des articles vendus et dépenses de la période. Montants en dollars américains ; les dépenses en CDF sont converties au taux de décaissement."
      />
      <StatementFacts payload={payload} />
      <DocFigures
        items={[
          { label: "Chiffre d’affaires net", value: formatUsd(total.revenueUsd), hint: `${total.salesCount.toLocaleString("fr-FR")} vente(s)` },
          {
            label: "Marge brute",
            value: formatUsd(total.grossMarginUsd),
            hint: total.grossMarginRate === null ? "Aucune vente" : `${percent(total.grossMarginRate)} du chiffre d’affaires`,
            tone: tone(total.grossMarginUsd),
          },
          { label: "Charges", value: formatUsd(total.expensesUsd), hint: "Dépenses non annulées" },
          { label: "Résultat net", value: formatUsd(total.netResultUsd), hint: total.netResultUsd >= 0 ? "Bénéfice" : "Perte", tone: tone(total.netResultUsd) },
        ]}
      />

      <DocSection title="Compte de résultat par boutique" aside="Montants en USD" keepTogether>
        <table className="doc-table">
          <colgroup>
            <col style={{ width: labelWidth }} />
            {columns.map((col) => (
              <col key={col.key} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th scope="col">Poste</th>
              {columns.map((col) => (
                <th key={col.key} scope="col" className="doc-num">
                  {col.code ?? col.label}
                  {col.code ? <span className="doc-sub">{col.label}</span> : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {INCOME_LINES.map((line) => (
              <tr key={line.label} className={line.variant ? `doc-row--${line.variant}` : undefined}>
                <th scope="row" className="doc-row-label">
                  {line.label}
                </th>
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`doc-num${line.variant === "result" ? ` doc-tone--${tone(col.netResultUsd)}` : ""}`}
                  >
                    {line.value(col)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </DocSection>

      <DocSection title="Détail des charges par catégorie" aside={`${formatUsd(total.expensesUsd)} au total`} keepTogether>
        {income.expensesByCategory.length === 0 ? (
          <DocEmpty>Aucune dépense sur la période.</DocEmpty>
        ) : (
          <table className="doc-table">
            <colgroup>
              <col />
              <col style={{ width: "22%" }} />
              <col style={{ width: "14%" }} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Catégorie</th>
                <th scope="col" className="doc-num">
                  Montant (USD)
                </th>
                <th scope="col" className="doc-num">
                  Part
                </th>
              </tr>
            </thead>
            <tbody>
              {income.expensesByCategory.map((row) => (
                <tr key={row.category}>
                  <td className="doc-strong">{categoryLabel(row.category)}</td>
                  <td className="doc-num">{formatUsd(row.amountUsd)}</td>
                  <td className="doc-num doc-muted">{share(row.amountUsd, total.expensesUsd)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total des charges</td>
                <td className="doc-num">{formatUsd(total.expensesUsd)}</td>
                <td className="doc-num">100 %</td>
              </tr>
            </tfoot>
          </table>
        )}
      </DocSection>
    </>
  );
}

// ─── État des dépenses ────────────────────────────────────────────────────

function ExpensesStatement({ payload }: { payload: FinancialStatementPrintPayload }) {
  const { expenses } = payload.data;
  const leader = expenses.byCategory[0];
  const usdTotal = expenses.byCategory.reduce((sum, row) => sum + row.usd, 0);
  const cdfTotal = expenses.byCategory.reduce((sum, row) => sum + row.cdf, 0);

  return (
    <>
      <DocTitle
        title="État des dépenses"
        lead="Dépenses non annulées de la période, par catégorie et par site, puis le détail des pièces. L’équivalent USD des montants en CDF suit le taux de décaissement."
      />
      <StatementFacts payload={payload} />
      <DocFigures
        items={[
          { label: "Total des dépenses", value: formatUsd(expenses.totalUsd), hint: "Équivalent USD" },
          { label: "Pièces", value: expenses.count.toLocaleString("fr-FR"), hint: "Dépenses enregistrées" },
          { label: "Payé en USD", value: formatUsd(usdTotal), hint: "Montants d’origine" },
          { label: "Payé en CDF", value: formatCdf(cdfTotal), hint: "Montants d’origine" },
        ]}
      />

      {expenses.count === 0 ? (
        <DocEmpty>Aucune dépense sur la période.</DocEmpty>
      ) : (
        <>
          <DocSection title="Par catégorie" aside={leader ? `Premier poste : ${categoryLabel(leader.category)}` : undefined} keepTogether>
            <table className="doc-table">
              <colgroup>
                <col />
                <col style={{ width: "10%" }} />
                <col style={{ width: "17%" }} />
                <col style={{ width: "19%" }} />
                <col style={{ width: "17%" }} />
                <col style={{ width: "10%" }} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Catégorie</th>
                  <th scope="col" className="doc-num">
                    Pièces
                  </th>
                  <th scope="col" className="doc-num">
                    Payé en USD
                  </th>
                  <th scope="col" className="doc-num">
                    Payé en CDF
                  </th>
                  <th scope="col" className="doc-num">
                    Équivalent USD
                  </th>
                  <th scope="col" className="doc-num">
                    Part
                  </th>
                </tr>
              </thead>
              <tbody>
                {expenses.byCategory.map((row) => (
                  <tr key={row.category}>
                    <td className="doc-strong">{categoryLabel(row.category)}</td>
                    <td className="doc-num">{row.count}</td>
                    <td className="doc-num doc-muted">{row.usd > 0 ? formatUsd(row.usd) : "-"}</td>
                    <td className="doc-num doc-muted">{row.cdf > 0 ? formatCdf(row.cdf) : "-"}</td>
                    <td className="doc-num">{formatUsd(row.amountUsd)}</td>
                    <td className="doc-num doc-muted">{share(row.amountUsd, expenses.totalUsd)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>Total</td>
                  <td className="doc-num">{expenses.count}</td>
                  <td className="doc-num">{formatUsd(usdTotal)}</td>
                  <td className="doc-num">{formatCdf(cdfTotal)}</td>
                  <td className="doc-num">{formatUsd(expenses.totalUsd)}</td>
                  <td className="doc-num">100 %</td>
                </tr>
              </tfoot>
            </table>
          </DocSection>

          <DocSection title="Par site" keepTogether>
            <table className="doc-table">
              <colgroup>
                <col style={{ width: "14%" }} />
                <col />
                <col style={{ width: "12%" }} />
                <col style={{ width: "20%" }} />
                <col style={{ width: "12%" }} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Code</th>
                  <th scope="col">Site</th>
                  <th scope="col" className="doc-num">
                    Pièces
                  </th>
                  <th scope="col" className="doc-num">
                    Équivalent USD
                  </th>
                  <th scope="col" className="doc-num">
                    Part
                  </th>
                </tr>
              </thead>
              <tbody>
                {expenses.bySite.map((row) => (
                  <tr key={`${row.kind}-${row.code}-${row.label}`}>
                    <td className="doc-ref">{row.code ?? "-"}</td>
                    <td className="doc-strong">
                      {row.label}
                      <span className="doc-sub">{row.kind === "store" ? "Boutique" : "Entrepôt"}</span>
                    </td>
                    <td className="doc-num">{row.count}</td>
                    <td className="doc-num">{formatUsd(row.amountUsd)}</td>
                    <td className="doc-num doc-muted">{share(row.amountUsd, expenses.totalUsd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DocSection>

          <DocSection title="Détail des pièces" aside={`${expenses.items.length} pièce(s), par date`}>
            {expenses.truncated ? (
              <DocNote>
                Liste limitée aux {expenses.items.length} premières pièces ; les totaux ci-dessus portent sur les{" "}
                {expenses.count.toLocaleString("fr-FR")} dépenses de la période.
              </DocNote>
            ) : null}
            <table className="doc-table">
              <colgroup>
                <col style={{ width: "10%" }} />
                <col style={{ width: "13%" }} />
                <col style={{ width: "16%" }} />
                <col style={{ width: "13%" }} />
                <col />
                <col style={{ width: "14%" }} />
                <col style={{ width: "12%" }} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">Date</th>
                  <th scope="col">Référence</th>
                  <th scope="col">Site</th>
                  <th scope="col">Catégorie</th>
                  <th scope="col">Description</th>
                  <th scope="col" className="doc-num">
                    Montant
                  </th>
                  <th scope="col" className="doc-num">
                    Éq. USD
                  </th>
                </tr>
              </thead>
              <tbody>
                {expenses.items.map((row) => (
                  <tr key={row.id}>
                    <td className="doc-muted">{shortDate(row.spentAt)}</td>
                    <td className="doc-ref">{row.reference}</td>
                    <td>{row.siteLabel}</td>
                    <td>{categoryLabel(row.category)}</td>
                    <td>
                      {row.description || <span className="doc-muted">-</span>}
                      {row.fromDrawer || row.status !== "CONFIRMED" ? (
                        <span className="doc-sub">
                          {[row.fromDrawer ? "Payée depuis le tiroir de caisse" : null, row.status !== "CONFIRMED" ? "En attente de confirmation" : null]
                            .filter(Boolean)
                            .join(", ")}
                        </span>
                      ) : null}
                    </td>
                    <td className="doc-num">{row.currency === "USD" ? formatUsd(row.amount) : formatCdf(row.amount)}</td>
                    <td className="doc-num">{formatUsd(row.amountUsd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </DocSection>
        </>
      )}
    </>
  );
}

// ─── Situation de trésorerie ──────────────────────────────────────────────

function TreasuryStatement({ payload }: { payload: FinancialStatementPrintPayload }) {
  const { treasury } = payload.data;
  const closed = treasury.closedSessions;
  const sum = (key: "expectedUsd" | "countedUsd" | "varianceUsd" | "expectedCdf" | "countedCdf" | "varianceCdf") =>
    closed.reduce((acc, row) => acc + (row[key] ?? 0), 0);
  const varianceUsd = sum("varianceUsd");
  const varianceCdf = sum("varianceCdf");
  const withVariance = closed.filter((row) => Math.abs(row.varianceUsd ?? 0) > 0.004 || Math.abs(row.varianceCdf ?? 0) > 0.5).length;

  return (
    <>
      <DocTitle
        title="Situation de trésorerie"
        lead="Sessions de caisse clôturées sur la période avec l’écart entre l’argent compté et le solde attendu, puis les mouvements du coffre central."
      />
      <StatementFacts payload={payload} />
      <DocFigures
        items={[
          { label: "Sessions clôturées", value: closed.length.toLocaleString("fr-FR"), hint: `${withVariance} avec écart` },
          { label: "Écart cumulé USD", value: formatUsd(varianceUsd), hint: "Compté moins attendu", tone: tone(varianceUsd) },
          { label: "Écart cumulé CDF", value: formatCdf(varianceCdf), hint: "Compté moins attendu", tone: tone(varianceCdf) },
          ...(treasury.vault
            ? [{ label: "Coffre en fin de période", value: formatUsd(treasury.vault.closingUsd), hint: formatCdf(treasury.vault.closingCdf) }]
            : [{ label: "Sessions encore ouvertes", value: String(treasury.openSessions.length), hint: "À clôturer" }]),
        ]}
      />

      <DocSection title="Sessions de caisse clôturées" aside="Attendu : fond initial plus ventes en espèces, moins dépenses du tiroir">
        {closed.length === 0 ? (
          <DocEmpty>Aucune session clôturée sur la période.</DocEmpty>
        ) : (
          <table className="doc-table">
            <colgroup>
              <col style={{ width: "17%" }} />
              <col style={{ width: "13%" }} />
              <col style={{ width: "12%" }} />
              <col style={{ width: "9%" }} />
              <col style={{ width: "9%" }} />
              <col style={{ width: "8%" }} />
              <col style={{ width: "11%" }} />
              <col style={{ width: "11%" }} />
              <col style={{ width: "10%" }} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Caisse</th>
                <th scope="col">Clôturée le</th>
                <th scope="col">Caissier</th>
                <th scope="col" className="doc-num">
                  Attendu USD
                </th>
                <th scope="col" className="doc-num">
                  Compté USD
                </th>
                <th scope="col" className="doc-num">
                  Écart USD
                </th>
                <th scope="col" className="doc-num">
                  Attendu CDF
                </th>
                <th scope="col" className="doc-num">
                  Compté CDF
                </th>
                <th scope="col" className="doc-num">
                  Écart CDF
                </th>
              </tr>
            </thead>
            <tbody>
              {closed.map((row) => (
                <tr key={row.id}>
                  <td className="doc-strong">
                    {row.registerLabel}
                    <span className="doc-sub">{row.storeLabel}</span>
                  </td>
                  <td className="doc-muted">{row.closedAt ? shortDateTime(row.closedAt) : "-"}</td>
                  <td>{row.closedByName ?? row.openedByName}</td>
                  <td className="doc-num">{usdOrDash(row.expectedUsd)}</td>
                  <td className="doc-num">{usdOrDash(row.countedUsd)}</td>
                  <td className={`doc-num doc-strong doc-tone--${tone(row.varianceUsd ?? 0)}`}>{usdOrDash(row.varianceUsd)}</td>
                  <td className="doc-num">{cdfOrDash(row.expectedCdf)}</td>
                  <td className="doc-num">{cdfOrDash(row.countedCdf)}</td>
                  <td className={`doc-num doc-strong doc-tone--${tone(row.varianceCdf ?? 0)}`}>{cdfOrDash(row.varianceCdf)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={3}>Total des {closed.length} session(s)</td>
                <td className="doc-num">{formatUsd(sum("expectedUsd"))}</td>
                <td className="doc-num">{formatUsd(sum("countedUsd"))}</td>
                <td className="doc-num">{formatUsd(varianceUsd)}</td>
                <td className="doc-num">{formatCdf(sum("expectedCdf"))}</td>
                <td className="doc-num">{formatCdf(sum("countedCdf"))}</td>
                <td className="doc-num">{formatCdf(varianceCdf)}</td>
              </tr>
            </tfoot>
          </table>
        )}
      </DocSection>

      {treasury.openSessions.length > 0 ? (
        <DocSection title="Sessions encore ouvertes" aside="À clôturer en caisse" keepTogether>
          <table className="doc-table">
            <colgroup>
              <col style={{ width: "30%" }} />
              <col style={{ width: "22%" }} />
              <col />
              <col style={{ width: "15%" }} />
              <col style={{ width: "15%" }} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col">Caisse</th>
                <th scope="col">Ouverte le</th>
                <th scope="col">Par</th>
                <th scope="col" className="doc-num">
                  Fond USD
                </th>
                <th scope="col" className="doc-num">
                  Fond CDF
                </th>
              </tr>
            </thead>
            <tbody>
              {treasury.openSessions.map((row) => (
                <tr key={row.id}>
                  <td className="doc-strong">
                    {row.registerLabel}
                    <span className="doc-sub">{row.storeLabel}</span>
                  </td>
                  <td className="doc-muted">{shortDateTime(row.openedAt)}</td>
                  <td>{row.openedByName}</td>
                  <td className="doc-num">{formatUsd(row.openingFloatUsd)}</td>
                  <td className="doc-num">{formatCdf(row.openingFloatCdf)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </DocSection>
      ) : null}

      {treasury.vault ? <VaultStatement vault={treasury.vault} /> : (
        <DocNote>Le coffre central figure uniquement dans la situation de toutes les boutiques.</DocNote>
      )}
    </>
  );
}

function VaultStatement({ vault }: { vault: NonNullable<FinancialStatements["treasury"]["vault"]> }) {
  const total = (lines: TreasuryVaultLine[]) => ({
    count: lines.reduce((acc, line) => acc + line.count, 0),
    usd: lines.reduce((acc, line) => acc + line.usd, 0),
    cdf: lines.reduce((acc, line) => acc + line.cdf, 0),
  });
  const inTotal = total(vault.inflows);
  const outTotal = total(vault.outflows);

  return (
    <DocSection title="Coffre central" aside="Solde de début, entrées, sorties et solde de fin" keepTogether>
      <table className="doc-table">
        <colgroup>
          <col />
          <col style={{ width: "13%" }} />
          <col style={{ width: "20%" }} />
          <col style={{ width: "22%" }} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">Poste</th>
            <th scope="col" className="doc-num">
              Opérations
            </th>
            <th scope="col" className="doc-num">
              USD
            </th>
            <th scope="col" className="doc-num">
              CDF
            </th>
          </tr>
        </thead>
        <tbody>
          <tr className="doc-row--subtotal">
            <th scope="row" className="doc-row-label">
              Solde en début de période
            </th>
            <td />
            <td className="doc-num">{formatUsd(vault.openingUsd)}</td>
            <td className="doc-num">{formatCdf(vault.openingCdf)}</td>
          </tr>
          {vault.inflows.map((line) => (
            <tr key={`in-${line.type}`}>
              <th scope="row" className="doc-row-label doc-row-label--indent">
                {vaultMovementTypeLabel(line.type)}
              </th>
              <td className="doc-num doc-muted">{line.count}</td>
              <td className="doc-num">{formatUsd(line.usd)}</td>
              <td className="doc-num">{formatCdf(line.cdf)}</td>
            </tr>
          ))}
          <tr className="doc-row--subtotal">
            <th scope="row" className="doc-row-label">
              Total des entrées
            </th>
            <td className="doc-num">{inTotal.count}</td>
            <td className="doc-num">{formatUsd(inTotal.usd)}</td>
            <td className="doc-num">{formatCdf(inTotal.cdf)}</td>
          </tr>
          {vault.outflows.map((line) => (
            <tr key={`out-${line.type}`}>
              <th scope="row" className="doc-row-label doc-row-label--indent">
                {vaultMovementTypeLabel(line.type)}
              </th>
              <td className="doc-num doc-muted">{line.count}</td>
              <td className="doc-num">{formatUsd(line.usd)}</td>
              <td className="doc-num">{formatCdf(line.cdf)}</td>
            </tr>
          ))}
          <tr className="doc-row--subtotal">
            <th scope="row" className="doc-row-label">
              Total des sorties
            </th>
            <td className="doc-num">{outTotal.count}</td>
            <td className="doc-num">{formatUsd(outTotal.usd)}</td>
            <td className="doc-num">{formatCdf(outTotal.cdf)}</td>
          </tr>
          <tr className="doc-row--result">
            <th scope="row" className="doc-row-label">
              Solde en fin de période
            </th>
            <td />
            <td className="doc-num">{formatUsd(vault.closingUsd)}</td>
            <td className="doc-num">{formatCdf(vault.closingCdf)}</td>
          </tr>
        </tbody>
      </table>
    </DocSection>
  );
}

// ─── Utilitaires ──────────────────────────────────────────────────────────

function categoryLabel(category: string): string {
  return expenseCategoryLabel(category as ExpenseCategoryCode);
}

/** Montant retranché : affiché entre parenthèses, comme en comptabilité. */
function deduction(value: number): string {
  return value > 0.004 ? `(${formatUsd(value)})` : formatUsd(0);
}

function percent(value: number): string {
  return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(value)} %`;
}

function share(part: number, total: number): string {
  return total > 0 ? percent((part / total) * 100) : "-";
}

function tone(value: number): "positive" | "negative" | "neutral" {
  if (value < -0.004) return "negative";
  if (value > 0.004) return "positive";
  return "neutral";
}

function usdOrDash(value: number | null): string {
  return value === null ? "-" : formatUsd(value);
}

function cdfOrDash(value: number | null): string {
  return value === null ? "-" : formatCdf(value);
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function shortDateTime(iso: string): string {
  return new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
