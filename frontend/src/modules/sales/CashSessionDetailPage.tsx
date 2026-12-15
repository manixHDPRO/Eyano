import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { StatusBadge } from "../../components/StatusBadge";
import { ghostLinkClassName, linkButtonClassName } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { PageHeader } from "../../components/ui/PageHeader";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { fetchCashSession } from "../../lib/api/cash-sessions";
import { formatCdf, formatUsd } from "../catalog/money";
import { CashSessionLedgerSummary } from "./CashSessionLedgerSummary";

function personName(row: { firstName: string; lastName: string }): string {
  return `${row.firstName} ${row.lastName}`.trim();
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("fr-FR", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function sessionDurationLabel(openedAt: string, closedAt: string | null): string {
  const start = new Date(openedAt).getTime();
  const end = closedAt ? new Date(closedAt).getTime() : Date.now();
  const hours = Math.max(0, Math.round((end - start) / (1000 * 60 * 60)));
  if (hours < 1) {
    return "Moins d’une heure";
  }
  if (hours === 1) {
    return "1 heure";
  }
  return `${hours} heures`;
}

export function CashSessionDetailPage() {
  const { id } = useParams<{ id: string }>();

  const detailQuery = useQuery({
    queryKey: ["cash-session", id],
    queryFn: () => fetchCashSession(id!),
    enabled: Boolean(id),
  });

  const loadError = detailQuery.isError ? formatApiErrorMessage(detailQuery.error, "Chargement impossible.") : null;

  if (loadError) {
    return (
      <div className="space-y-4">
        <Link to="/admin/cash-sessions" className={ghostLinkClassName}>
          ← Sessions de caisse
        </Link>
        <Alert tone="error">{loadError}</Alert>
      </div>
    );
  }

  const session = detailQuery.data;
  if (!session) {
    return (
      <div className="space-y-4">
        <div className="ey-skeleton h-10 w-72" />
        <div className="ey-skeleton h-64 rounded-panel" />
      </div>
    );
  }

  const isOpen = session.status === "OPEN";
  const registerTitle = `${session.cashRegister.code} — ${session.cashRegister.name}`;

  return (
    <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6">
      <nav className="flex flex-wrap items-center gap-2 text-sm">
        <Link to="/admin/cash-sessions" className={ghostLinkClassName}>
          ← Sessions de caisse
        </Link>
        <span className="text-fg-subtle" aria-hidden>
          /
        </span>
        <span className="font-mono text-xs text-fg-muted">{session.id.slice(0, 8).toUpperCase()}</span>
      </nav>

      <PageHeader
        eyebrow={`${session.store.code} · ${session.store.name}`}
        title={registerTitle}
        description={`Ouverte le ${formatDateTime(session.openedAt)} par ${personName(session.openedBy)} · durée ${sessionDurationLabel(session.openedAt, session.closedAt)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge label={isOpen ? "Ouverte" : "Clôturée"} tone={isOpen ? "success" : "neutral"} />
            {isOpen ? (
              <Link to="/pos" className={linkButtonClassName}>
                Aller au POS
              </Link>
            ) : null}
          </div>
        }
      />

      {isOpen ? (
        <Alert tone="info">
          Cette session est toujours active sur la caisse. Les encaissements et dépenses tiroir confirmées mettent à jour
          le relevé ci-dessous en temps réel.
        </Alert>
      ) : null}

      <section className="grid gap-5 xl:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <aside className="space-y-4">
          <article className="overflow-hidden rounded-panel border border-line bg-surface">
            <header className="border-b border-line px-4 py-3">
              <h2 className="text-[0.9375rem] font-[650] text-fg-strong">Identité</h2>
            </header>
            <dl className="divide-y divide-line px-4 py-1">
              <MetaRow label="Référence session">
                <span className="font-mono text-xs" title={session.id}>
                  {session.id}
                </span>
              </MetaRow>
              <MetaRow label="Boutique">
                {session.store.name}
                {session.store.city ? (
                  <span className="block text-xs font-normal text-fg-muted">{session.store.city}</span>
                ) : null}
              </MetaRow>
              <MetaRow label="Caisse">{registerTitle}</MetaRow>
              <MetaRow label="Ventes enregistrées">
                <span className="text-lg font-bold tabular-nums text-fg-strong">{session.salesCount}</span>
              </MetaRow>
            </dl>
          </article>

          <article className="overflow-hidden rounded-panel border border-line bg-surface">
            <header className="border-b border-line px-4 py-3">
              <h2 className="text-[0.9375rem] font-[650] text-fg-strong">Cycle de vie</h2>
            </header>
            <dl className="divide-y divide-line px-4 py-1">
              <MetaRow label="Ouverture">{formatDateTime(session.openedAt)}</MetaRow>
              <MetaRow label="Ouverte par">{personName(session.openedBy)}</MetaRow>
              {session.closedAt ? <MetaRow label="Clôture">{formatDateTime(session.closedAt)}</MetaRow> : null}
              {session.closedBy ? <MetaRow label="Clôturée par">{personName(session.closedBy)}</MetaRow> : null}
            </dl>
          </article>

          <article className="ey-nav-ink overflow-hidden rounded-panel bg-nav p-5 text-nav-fg">
            <p className="text-[0.8125rem] font-medium text-nav-muted">Solde théorique du tiroir</p>
            <p className="mt-2 font-wide text-[2rem] leading-none font-[640] text-nav-strong tabular-nums">
              {formatUsd(session.theoreticalBalanceUsd)}
            </p>
            <p className="mt-1.5 text-[0.9375rem] text-nav-fg tabular-nums">{formatCdf(session.theoreticalBalanceCdf)}</p>
            <p className="mt-4 border-t border-nav-line pt-3 text-xs leading-relaxed text-nav-muted">
              Fond de caisse, plus les ventes en espèces, moins les dépenses du tiroir.
            </p>
          </article>
        </aside>

        <CashSessionLedgerSummary
          session={session}
          variant="admin"
          title="Situation financière"
          subtitle="Même structure que l’écran de clôture POS : vous voyez ce qui est entré en caisse (ventes), ce qui est sorti (dépenses confirmées) et le solde attendu."
        />
      </section>

      <section className="flex flex-wrap gap-2 border-t border-line pt-4">
        <Link
          to={`/admin/sales?${new URLSearchParams({ storeId: session.store.id }).toString()}`}
          className={ghostLinkClassName}
        >
          Ventes de la boutique
        </Link>
        <Link to="/admin/expenses" className={ghostLinkClassName}>
          Journal des dépenses
        </Link>
        <Link to="/admin/payments" className={ghostLinkClassName}>
          Encaissements
        </Link>
      </section>
    </div>
  );
}

function MetaRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-3">
      <dt className="text-xs font-medium text-fg-muted">{label}</dt>
      <dd className="text-sm font-medium text-fg-strong">{children}</dd>
    </div>
  );
}