import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Metric, MetricStrip } from "../../components/ui/Money";
import { Link, useSearchParams } from "react-router-dom";
import { StatusBadge } from "../../components/StatusBadge";
import { ghostLinkClassName } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { filterInputClassName, filterLabelClassName } from "../../components/ui/form-styles";
import { Pagination } from "../../components/ui/Pagination";
import { fetchLoginHistories, fetchLoginHistoriesSummary } from "../../lib/api/login-histories";
import { formatApiErrorMessage } from "../../lib/api/errors";
import type { LoginHistoryItem } from "../../lib/api/types";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../auth/AuthProvider";
import {
  formatLoginWhen,
  loginActorLabel,
  loginActorSecondary,
  loginOutcomeLabel,
  loginOutcomeTone,
  parseClientHint,
  summarizeUserAgent,
} from "./login-history-display";

type PeriodPreset = "today" | "7d" | "30d" | "all";
type OutcomeFilter = "all" | "success" | "failed";
type UserScopeFilter = "all" | "known" | "unknown";

export function LoginHistoryJournalPage() {
  const { user } = useAuth();
  const [searchParams] = useSearchParams();
  const initialUserId = searchParams.get("userId") ?? "";
  const canSettings = hasPermission(user, "settings.update") || hasPermission(user, "settings.update_critical");

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [period, setPeriod] = useState<PeriodPreset>("7d");
  const [outcome, setOutcome] = useState<OutcomeFilter>("all");
  const [userScope, setUserScope] = useState<UserScopeFilter>("all");
  const [userId] = useState(initialUserId);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const range = useMemo(() => computeCreatedRange(period), [period]);
  const successFilter = outcome === "all" ? undefined : outcome === "success";

  const summaryQuery = useQuery({
    queryKey: ["login-histories-summary"],
    queryFn: fetchLoginHistoriesSummary,
  });

  const listQuery = useQuery({
    queryKey: ["login-histories", page, search, range.from, range.to, outcome, userScope, userId],
    queryFn: () =>
      fetchLoginHistories({
        page,
        pageSize: 20,
        userId: userId || undefined,
        success: successFilter,
        search: search.trim() || undefined,
        from: range.from,
        to: range.to,
        userScope: userScope === "all" ? undefined : userScope,
      }),
  });

  const errorMessage = listQuery.isError ? formatApiErrorMessage(listQuery.error, "Chargement impossible.") : null;
  const items = listQuery.data?.items ?? [];
  const summary = summaryQuery.data;

  return (
    <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-fg-strong">Historique des connexions</h2>
          <p className="mt-0.5 max-w-2xl text-sm leading-relaxed text-fg-muted">
            Chaque tentative d’authentification est conservée : succès et échecs, adresse IP et signature navigateur.
            Complète le journal d’audit métier sans remplacer celui-ci.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/admin/audit" className={ghostLinkClassName}>
            Journal d’audit
          </Link>
          {canSettings ? (
            <Link to="/admin/settings" className={ghostLinkClassName}>
              Paramètres sécurité
            </Link>
          ) : null}
        </div>
      </div>

      {userId ? (
        <Alert tone="info">
          Filtre actif sur un compte utilisateur.{" "}
          <Link to="/admin/login-history" className="font-medium text-fg-strong underline-offset-2 hover:underline">
            Voir toutes les connexions
          </Link>
        </Alert>
      ) : null}

      <MetricStrip>
        <Kpi label="Tentatives aujourd’hui" value={String(summary?.todayTotal ?? "—")} hint="Succès + échecs" />
        <Kpi label="Connexions réussies" value={String(summary?.todaySuccess ?? "—")} hint="Depuis minuit" />
        <Kpi
          label="Échecs aujourd’hui"
          value={String(summary?.todayFailed ?? "—")}
          hint={`${summary?.unknownAttemptsToday ?? "—"} identité(s) inconnue(s)`}
          emphasize={(summary?.todayFailed ?? 0) > 0}
        />
        <Kpi
          label="Échecs 24 h"
          value={String(summary?.failedLast24h ?? "—")}
          hint={`${summary?.last7DaysFailed ?? "—"} sur 7 jours`}
        />
      </MetricStrip>

      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

      <section className="overflow-hidden rounded-panel border border-line bg-surface">
        <div className="border-b border-line bg-sunken px-4 py-4">
          <div className="grid gap-3 lg:grid-cols-12 lg:items-end">
            <label className="lg:col-span-4">
              <span className={filterLabelClassName}>Recherche</span>
              <input
                type="search"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setPage(1);
                }}
                placeholder="E-mail, nom, IP, navigateur…"
                className={filterInputClassName}
              />
            </label>
            <label className="lg:col-span-2">
              <span className={filterLabelClassName}>Résultat</span>
              <select
                value={outcome}
                onChange={(event) => {
                  setOutcome(event.target.value as OutcomeFilter);
                  setPage(1);
                }}
                className={filterInputClassName}
              >
                <option value="all">Toutes</option>
                <option value="success">Réussies</option>
                <option value="failed">Échouées</option>
              </select>
            </label>
            <label className="lg:col-span-2">
              <span className={filterLabelClassName}>Compte</span>
              <select
                value={userScope}
                onChange={(event) => {
                  setUserScope(event.target.value as UserScopeFilter);
                  setPage(1);
                }}
                disabled={Boolean(userId)}
                className={filterInputClassName}
              >
                <option value="all">Tous</option>
                <option value="known">Compte reconnu</option>
                <option value="unknown">Identité inconnue</option>
              </select>
            </label>
            <label className="lg:col-span-2">
              <span className={filterLabelClassName}>Période</span>
              <select
                value={period}
                onChange={(event) => {
                  setPeriod(event.target.value as PeriodPreset);
                  setPage(1);
                }}
                className={filterInputClassName}
              >
                <option value="today">Aujourd’hui</option>
                <option value="7d">7 jours</option>
                <option value="30d">30 jours</option>
                <option value="all">Tout</option>
              </select>
            </label>
            <div className="flex flex-wrap gap-2 lg:col-span-2 lg:justify-end">
              <button
                type="button"
                className={`rounded-control border px-3 py-2 text-xs font-medium transition ${
                  outcome === "failed"
                    ? "border-danger/25 bg-danger-soft text-danger"
                    : "border-line bg-surface text-fg-muted hover:border-line-strong"
                }`}
                onClick={() => {
                  setOutcome((current) => (current === "failed" ? "all" : "failed"));
                  setPage(1);
                }}
              >
                Échecs uniquement
              </button>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="ey-table min-w-[720px]">
            <thead>
              <tr className="border-b border-line bg-surface text-fg-muted">
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Utilisateur</th>
                <th className="px-4 py-3 font-medium">Résultat</th>
                <th className="px-4 py-3 font-medium">Client</th>
                <th className="px-4 py-3 font-medium">Adresse IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {listQuery.isLoading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-fg-muted">
                    Chargement de l’historique…
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-fg-muted">
                    Aucune tentative pour ces filtres. Les connexions et les échecs sont enregistrés dès la page de login.
                  </td>
                </tr>
              ) : (
                items.map((row) => (
                  <LoginRow
                    key={row.id}
                    row={row}
                    expanded={expandedId === row.id}
                    onToggle={() => setExpandedId((current) => (current === row.id ? null : row.id))}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>

        {listQuery.data ? (
          <div className="border-t border-line px-4 py-3">
            <Pagination
              page={listQuery.data.page}
              totalPages={listQuery.data.totalPages}
              totalItems={listQuery.data.total}
              onPageChange={setPage}
              itemLabel="tentatives"
            />
          </div>
        ) : null}
      </section>
    </div>
  );
}

function LoginRow({
  row,
  expanded,
  onToggle,
}: {
  row: LoginHistoryItem;
  expanded: boolean;
  onToggle: () => void;
}) {
  const client = parseClientHint(row.userAgent);
  const ipLabel = row.ip ?? "—";

  return (
    <>
      <tr className={`cursor-pointer hover:bg-wash ${expanded ? "bg-sunken" : ""}`} onClick={onToggle}>
        <td className="whitespace-nowrap px-4 py-3 font-mono text-fg-muted">{formatLoginWhen(row.createdAt)}</td>
        <td className="px-4 py-3">
          {row.user ? (
            <Link
              to={`/admin/users/${row.user.id}`}
              onClick={(event) => event.stopPropagation()}
              className="group block"
            >
              <p className="font-medium text-fg-strong group-hover:text-fg-strong">{loginActorLabel(row)}</p>
              <p className="font-mono text-xs text-fg-subtle">{loginActorSecondary(row)}</p>
            </Link>
          ) : (
            <>
              <p className="font-medium text-fg-strong">{loginActorLabel(row)}</p>
              <p className="text-xs text-fg-muted">{loginActorSecondary(row)}</p>
            </>
          )}
          {row.user ? (
            <p className="mt-1 text-xs text-fg-subtle">
              {row.user.roleName}{" "}
              <span className="font-mono text-fg-subtle">({row.user.roleCode})</span>
            </p>
          ) : null}
        </td>
        <td className="px-4 py-3">
          <StatusBadge label={loginOutcomeLabel(row.success)} tone={loginOutcomeTone(row.success)} compact />
        </td>
        <td className="px-4 py-3">
          <p className="text-fg-strong">
            {client.browser} · {client.os}
          </p>
          <p className="mt-0.5 max-w-xs truncate text-xs text-fg-muted" title={row.userAgent ?? undefined}>
            {summarizeUserAgent(row.userAgent)}
          </p>
        </td>
        <td className="px-4 py-3 font-mono text-fg-muted">{ipLabel}</td>
      </tr>
      {expanded ? (
        <tr className="bg-sunken">
          <td colSpan={5} className="px-4 py-4">
            <div className="rounded-panel border border-line bg-surface p-3">
              <p className="text-xs font-medium text-fg-muted">Agent utilisateur complet</p>
              <p className="mt-2 font-mono text-xs leading-relaxed text-fg">
                {row.userAgent?.trim() || "Non enregistré"}
              </p>
            </div>
            <p className="mt-3 font-mono text-xs text-fg-subtle">Identifiant journal {row.id}</p>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function Kpi({
  label,
  value,
  hint,
  emphasize = false,
  accent = false,
  tone,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  emphasize?: boolean;
  accent?: boolean;
  tone?: string;
}) {
  // Indicateur du design system : une cellule de MetricStrip.
  const metricTone =
    tone === "danger" ? "danger" : tone === "warning" || tone === "warn" ? "warn" : emphasize || accent || tone === "success" ? "success" : "default";
  return <Metric label={label} value={value ?? "—"} hint={hint} tone={metricTone} />;
}
function computeCreatedRange(period: PeriodPreset): { from?: string; to?: string } {
  if (period === "all") {
    return {};
  }
  const now = new Date();
  const to = now.toISOString();
  const from = new Date(now);
  if (period === "today") {
    from.setHours(0, 0, 0, 0);
  } else if (period === "7d") {
    from.setDate(from.getDate() - 7);
  } else {
    from.setDate(from.getDate() - 30);
  }
  return { from: from.toISOString(), to };
}