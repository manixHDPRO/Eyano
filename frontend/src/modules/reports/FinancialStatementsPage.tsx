import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { Metric, MetricStrip } from "../../components/ui/Money";
import { PageHeader } from "../../components/ui/PageHeader";
import { fieldClassName, filterLabelClassName } from "../../components/ui/form-styles";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { fetchFinancialStatements, type FinancialStatements } from "../../lib/api/reports";
import { fetchStores } from "../../lib/api/stores";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../auth/AuthProvider";
import { formatCdf, formatUsd } from "../catalog/money";
import {
  FinancialStatementPrint,
  type FinancialStatementKind,
  type FinancialStatementPrintPayload,
} from "./FinancialStatementPrint";

type PeriodMode = "month" | "previous-month" | "year" | "custom";

const PERIOD_OPTIONS: { value: PeriodMode; label: string }[] = [
  { value: "month", label: "Mois en cours" },
  { value: "previous-month", label: "Mois précédent" },
  { value: "year", label: "Année en cours" },
  { value: "custom", label: "Dates au choix" },
];

/**
 * États financiers imprimables : compte de résultat, état des dépenses, situation de trésorerie,
 * pour une période et un périmètre (toutes les boutiques ou une seule).
 */
export function FinancialStatementsPage() {
  const { user } = useAuth();
  const [mode, setMode] = useState<PeriodMode>("month");
  const [customFrom, setCustomFrom] = useState(() => isoDay(firstDayOfMonth(new Date())));
  const [customTo, setCustomTo] = useState(() => isoDay(new Date()));
  const [storeId, setStoreId] = useState("");
  const [printPayload, setPrintPayload] = useState<FinancialStatementPrintPayload | null>(null);

  const canStores = hasPermission(user, "stores.manage");
  const storesQuery = useQuery({
    queryKey: ["stores-reports-filter"],
    queryFn: () => fetchStores({ page: 1, pageSize: 100 }),
    enabled: canStores,
  });
  const storeOptions = useMemo(
    () => (canStores ? (storesQuery.data?.items ?? []) : (user?.stores ?? [])),
    [canStores, storesQuery.data?.items, user?.stores],
  );

  const range = useMemo(() => computeRange(mode, customFrom, customTo), [mode, customFrom, customTo]);
  const rangeValid = range.from <= range.to;

  const statementsQuery = useQuery({
    queryKey: ["financial-statements", storeId, range.from, range.to],
    queryFn: () => fetchFinancialStatements({ storeId: storeId || undefined, from: range.from, to: range.to }),
    enabled: rangeValid,
  });
  const data = statementsQuery.data;

  const scopeLabel = (() => {
    if (!storeId) return canStores ? "Toutes les boutiques" : "Mes boutiques";
    const store = storeOptions.find((row) => row.id === storeId);
    return store ? `${store.name} (${store.code})` : "Boutique sélectionnée";
  })();
  const periodLabel = describePeriod(mode, range);

  function print(kind: FinancialStatementKind) {
    if (data) {
      setPrintPayload({ kind, data, periodLabel, scopeLabel });
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6">
      {printPayload ? <FinancialStatementPrint payload={printPayload} onPrinted={() => setPrintPayload(null)} /> : null}

      <PageHeader
        title="États financiers"
        description="Compte de résultat, état des dépenses et situation de trésorerie, prêts à imprimer pour la période choisie."
      />

      <div className="flex flex-wrap items-end gap-4 rounded-panel border border-line bg-surface px-5 py-4">
        <div>
          <label className={`${filterLabelClassName} block`} htmlFor="fs-period">
            Période
          </label>
          <select id="fs-period" className={`${fieldClassName} mt-1.5 min-w-48`} value={mode} onChange={(event) => setMode(event.target.value as PeriodMode)}>
            {PERIOD_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
        {mode === "custom" ? (
          <>
            <div>
              <label className={`${filterLabelClassName} block`} htmlFor="fs-from">
                Du
              </label>
              <input id="fs-from" type="date" className={`${fieldClassName} mt-1.5`} value={customFrom} max={customTo} onChange={(event) => setCustomFrom(event.target.value)} />
            </div>
            <div>
              <label className={`${filterLabelClassName} block`} htmlFor="fs-to">
                Au
              </label>
              <input id="fs-to" type="date" className={`${fieldClassName} mt-1.5`} value={customTo} min={customFrom} onChange={(event) => setCustomTo(event.target.value)} />
            </div>
          </>
        ) : null}
        {storeOptions.length > 0 ? (
          <div>
            <label className={`${filterLabelClassName} block`} htmlFor="fs-store">
              Boutique
            </label>
            <select id="fs-store" className={`${fieldClassName} mt-1.5 min-w-56`} value={storeId} onChange={(event) => setStoreId(event.target.value)}>
              <option value="">{canStores ? "Toutes les boutiques" : "Mes boutiques"}</option>
              {storeOptions.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.code} · {store.name}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <p className="ml-auto text-right text-[0.8125rem] text-fg-muted">
          <span className="font-medium text-fg">{periodLabel}</span>
          <br />
          {scopeLabel}
        </p>
      </div>

      {!rangeValid ? <Alert tone="warning">La date de fin doit suivre la date de début.</Alert> : null}
      {statementsQuery.isError ? (
        <Alert tone="error">{formatApiErrorMessage(statementsQuery.error, "Chargement des états financiers impossible.")}</Alert>
      ) : null}
      {statementsQuery.isLoading ? <div className="ey-skeleton h-64 rounded-panel" /> : null}

      {data ? (
        <>
          <div className="grid gap-4 lg:grid-cols-3">
            <StatementCard
              title="Compte de résultat"
              description="Chiffre d’affaires, coût d’achat, marge, charges et résultat net, par boutique."
              lines={[
                ["Chiffre d’affaires net", formatUsd(data.income.total.revenueUsd)],
                ["Marge brute", formatUsd(data.income.total.grossMarginUsd)],
                ["Résultat net", formatUsd(data.income.total.netResultUsd)],
              ]}
              onPrint={() => print("income")}
              busy={printPayload?.kind === "income"}
            />
            <StatementCard
              title="État des dépenses"
              description="Dépenses par catégorie et par site, puis le détail des pièces."
              lines={[
                ["Total des dépenses", formatUsd(data.expenses.totalUsd)],
                ["Pièces", data.expenses.count.toLocaleString("fr-FR")],
                ["Sites concernés", String(data.expenses.bySite.length)],
              ]}
              onPrint={() => print("expenses")}
              busy={printPayload?.kind === "expenses"}
            />
            <StatementCard
              title="Situation de trésorerie"
              description="Sessions de caisse clôturées avec leurs écarts, et mouvements du coffre central."
              lines={[
                ["Sessions clôturées", String(data.treasury.closedSessions.length)],
                ["Écart cumulé", `${formatUsd(sumVariance(data, "varianceUsd"))} · ${formatCdf(sumVariance(data, "varianceCdf"))}`],
                [
                  data.treasury.vault ? "Coffre en fin de période" : "Sessions encore ouvertes",
                  data.treasury.vault ? formatUsd(data.treasury.vault.closingUsd) : String(data.treasury.openSessions.length),
                ],
              ]}
              onPrint={() => print("treasury")}
              busy={printPayload?.kind === "treasury"}
            />
          </div>

          <IncomePreview data={data} />
        </>
      ) : null}
    </div>
  );
}

function StatementCard(props: {
  title: string;
  description: string;
  lines: [string, string][];
  onPrint: () => void;
  busy: boolean;
}) {
  return (
    <article className="flex flex-col rounded-panel border border-line bg-surface p-5">
      <h2 className="text-base font-semibold text-fg-strong">{props.title}</h2>
      <p className="mt-1 text-[0.8125rem] leading-relaxed text-fg-muted">{props.description}</p>
      <dl className="mt-4 flex flex-1 flex-col divide-y divide-line">
        {props.lines.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-3 py-2 text-[0.8125rem]">
            <dt className="text-fg-muted">{label}</dt>
            <dd className="font-semibold tabular-nums text-fg-strong">{value}</dd>
          </div>
        ))}
      </dl>
      <Button className="mt-4 w-full" onClick={props.onPrint} loading={props.busy}>
        Imprimer
      </Button>
    </article>
  );
}

/** Aperçu à l'écran du compte de résultat (total de la période). */
function IncomePreview({ data }: { data: FinancialStatements }) {
  const total = data.income.total;
  return (
    <section className="rounded-panel border border-line bg-surface">
      <div className="border-b border-line px-5 py-3.5">
        <h2 className="text-base font-semibold text-fg-strong">Aperçu du compte de résultat</h2>
      </div>
      <MetricStrip>
        <Metric label="Ventes avant remises" value={formatUsd(total.grossSalesUsd)} hint={`Remises ${formatUsd(total.discountsUsd)}`} />
        <Metric label="Chiffre d’affaires net" value={formatUsd(total.revenueUsd)} hint={`${total.salesCount} vente(s)`} />
        <Metric
          label="Marge brute"
          value={formatUsd(total.grossMarginUsd)}
          hint={total.grossMarginRate === null ? "Aucune vente" : `${total.grossMarginRate.toLocaleString("fr-FR")} % du CA`}
          tone={total.grossMarginUsd < 0 ? "danger" : "default"}
        />
        <Metric
          label="Résultat net"
          value={formatUsd(total.netResultUsd)}
          hint={`Charges ${formatUsd(total.expensesUsd)}`}
          tone={total.netResultUsd < 0 ? "danger" : "success"}
        />
      </MetricStrip>
    </section>
  );
}

function sumVariance(data: FinancialStatements, key: "varianceUsd" | "varianceCdf"): number {
  return data.treasury.closedSessions.reduce((sum, row) => sum + (row[key] ?? 0), 0);
}

function firstDayOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

function isoDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Bornes de la période en heure locale : du premier jour 00:00 au dernier jour 23:59:59. */
function computeRange(mode: PeriodMode, customFrom: string, customTo: string): { from: string; to: string } {
  const now = new Date();
  let start: Date;
  let end: Date;
  if (mode === "month") {
    start = firstDayOfMonth(now);
    end = now;
  } else if (mode === "previous-month") {
    start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    end = new Date(now.getFullYear(), now.getMonth(), 0);
  } else if (mode === "year") {
    start = new Date(now.getFullYear(), 0, 1);
    end = now;
  } else {
    start = customFrom ? new Date(`${customFrom}T00:00:00`) : firstDayOfMonth(now);
    end = customTo ? new Date(`${customTo}T00:00:00`) : now;
  }
  start.setHours(0, 0, 0, 0);
  const endOfDay = new Date(end);
  endOfDay.setHours(23, 59, 59, 999);
  return { from: start.toISOString(), to: endOfDay.toISOString() };
}

function describePeriod(mode: PeriodMode, range: { from: string; to: string }): string {
  const from = new Date(range.from);
  const to = new Date(range.to);
  const monthName = (date: Date) => date.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  const day = (date: Date) => date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  if (mode === "previous-month") {
    return capitalize(monthName(from));
  }
  if (mode === "month") {
    return `${capitalize(monthName(from))}, jusqu’au ${day(to)}`;
  }
  if (mode === "year") {
    return `Année ${from.getFullYear()}, jusqu’au ${day(to)}`;
  }
  return `Du ${day(from)} au ${day(to)}`;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
