import { useQuery } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Metric, MetricStrip } from "../../components/ui/Money";
import { Link, useSearchParams } from "react-router-dom";
import { StatusBadge } from "../../components/StatusBadge";
import { ghostLinkClassName } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { Disclosure } from "../../components/ui/Disclosure";
import { deviceKindLabel, parseUserAgent } from "../../lib/device/user-agent";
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
            Toutes les tentatives de connexion, réussies ou refusées, avec l’appareil et l’adresse utilisés. Cliquez sur
            une ligne pour le détail ; les actions faites une fois connecté sont dans le journal d’audit.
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
        <Kpi label="Tentatives aujourd’hui" value={String(summary?.todayTotal ?? "-")} hint="Succès + échecs" />
        <Kpi label="Connexions réussies" value={String(summary?.todaySuccess ?? "-")} hint="Depuis minuit" />
        <Kpi
          label="Échecs aujourd’hui"
          value={String(summary?.todayFailed ?? "-")}
          hint={`${summary?.unknownAttemptsToday ?? "-"} identité(s) inconnue(s)`}
          emphasize={(summary?.todayFailed ?? 0) > 0}
        />
        <Kpi
          label="Échecs 24 h"
          value={String(summary?.failedLast24h ?? "-")}
          hint={`${summary?.last7DaysFailed ?? "-"} sur 7 jours`}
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
                placeholder="Nom, e-mail, adresse IP, navigateur…"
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
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Utilisateur</th>
                <th scope="col">Résultat</th>
                <th scope="col">Appareil</th>
                <th scope="col">Adresse IP</th>
                <th scope="col">
                  <span className="sr-only">Afficher le détail</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {listQuery.isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-fg-muted">
                    Chargement de l’historique…
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-fg-muted">
                    Aucune tentative pour ces filtres. Chaque connexion, réussie ou refusée, est enregistrée automatiquement.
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

/** Ligne de l'historique : un clic la déplie (animation Disclosure) sur un détail lisible par tous. */
function LoginRow({
  row,
  expanded,
  onToggle,
}: {
  row: LoginHistoryItem;
  expanded: boolean;
  onToggle: () => void;
}) {
  const device = parseUserAgent(row.userAgent);
  const detailId = `login-detail-${row.id}`;
  const detailRef = useRef<HTMLDivElement>(null);
  // Monté au premier dépliage puis conservé, pour que la fermeture soit animée elle aussi.
  const [mounted, setMounted] = useState(expanded);
  if (expanded && !mounted) setMounted(true);

  return (
    <>
      <tr
        className={`cursor-pointer ${mounted ? "[&>td]:!border-b-0" : ""}`}
        aria-selected={expanded || undefined}
        onClick={onToggle}
      >
        <td className="whitespace-nowrap text-fg-muted tabular-nums">{formatLoginWhen(row.createdAt)}</td>
        <td>
          {row.user ? (
            <Link to={`/admin/users/${row.user.id}`} onClick={(event) => event.stopPropagation()} className="group block">
              <p className="font-semibold text-fg-strong group-hover:underline">{loginActorLabel(row)}</p>
              <p className="text-xs text-fg-muted">
                {row.user.email}
                {row.user.roleName ? `, ${row.user.roleName}` : ""}
              </p>
            </Link>
          ) : (
            <>
              <p className="font-semibold text-fg-strong">{loginActorLabel(row)}</p>
              <p className="text-xs text-fg-muted">{loginActorSecondary(row)}</p>
            </>
          )}
        </td>
        <td>
          <StatusBadge label={loginOutcomeLabel(row.success)} tone={loginOutcomeTone(row.success)} compact />
        </td>
        <td>
          <p className="text-fg-strong">
            {device ? (device.browser && device.os ? `${device.browser} sur ${device.os}` : deviceKindLabel(device.kind)) : "Non enregistré"}
          </p>
          {device && device.kind !== "unknown" ? <p className="text-xs text-fg-muted">{deviceKindLabel(device.kind)}</p> : null}
        </td>
        <td className="text-fg-muted tabular-nums">{row.ip ?? "Non enregistrée"}</td>
        <td className="text-right">
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={detailId}
            aria-label={`${expanded ? "Masquer" : "Afficher"} le détail de la connexion`}
            onClick={(event) => {
              event.stopPropagation();
              onToggle();
            }}
            className="inline-grid size-8 place-items-center rounded-control text-fg-muted hover:bg-wash hover:text-fg-strong"
          >
            <svg
              className={`size-4 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`}
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden
            >
              <path d="M6 9l6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </td>
      </tr>
      {mounted ? (
        <tr id={detailId} className="hover:!bg-transparent">
          <td colSpan={6} className="!p-0">
            <div ref={detailRef}>
              <Disclosure
                open={expanded}
                className="bg-selected"
                onOpened={() => detailRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" })}
              >
                <div className="px-4 pt-1 pb-5 sm:px-5">
                  <LoginDetail row={row} />
                </div>
              </Disclosure>
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function LoginDetail({ row }: { row: LoginHistoryItem }) {
  const device = parseUserAgent(row.userAgent);
  const who = loginActorLabel(row);
  const story = row.success
    ? `${who} a ouvert une session avec le compte ${row.user?.email ?? ""}.`
    : row.user
      ? `Connexion refusée pour le compte ${row.user.email} : mot de passe incorrect, ou compte verrouillé ou désactivé à ce moment-là.`
      : "Connexion refusée : l’adresse e-mail saisie ne correspond à aucun compte Eyano.";
  const advice = row.success
    ? null
    : row.user
      ? "Si l’utilisateur ne reconnaît pas cette tentative, changez son mot de passe. Après plusieurs échecs, le compte est verrouillé automatiquement."
      : "Des tentatives répétées depuis la même adresse IP peuvent indiquer quelqu’un qui essaie de deviner des comptes.";

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <section aria-label="Ce qui s’est passé" className="rounded-panel border border-line bg-surface">
        <h3 className="border-b border-line px-4 py-2 text-xs font-semibold text-fg-muted">Ce qui s’est passé</h3>
        <div className="flex items-start gap-3 px-4 py-3">
          <span
            className={`mt-0.5 grid size-8 shrink-0 place-items-center rounded-full ${row.success ? "bg-success-soft text-success" : "bg-danger-soft text-danger"}`}
            aria-hidden
          >
            <svg className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              {row.success ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <path d="M7 7l10 10M17 7L7 17" />}
            </svg>
          </span>
          <div className="min-w-0 text-[0.8125rem]">
            <p className="font-semibold text-fg-strong">{story}</p>
            {advice ? <p className="mt-1 text-fg-muted">{advice}</p> : null}
          </div>
        </div>
        <dl className="divide-y divide-line border-t border-line text-[0.8125rem]">
          <DetailRow label="Quand">
            {new Date(row.createdAt).toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "medium" })}
          </DetailRow>
          <DetailRow label="Compte">
            {row.user ? (
              <>
                {who}
                <span className="block text-xs text-fg-muted">
                  {row.user.email}
                  {row.user.roleName ? `, ${row.user.roleName}` : ""}
                </span>
              </>
            ) : (
              "Aucun compte ne correspond"
            )}
          </DetailRow>
          <DetailRow label="Résultat">{row.success ? "Connexion réussie" : "Connexion refusée"}</DetailRow>
        </dl>
      </section>

      <section aria-label="Appareil utilisé" className="rounded-panel border border-line bg-surface">
        <h3 className="border-b border-line px-4 py-2 text-xs font-semibold text-fg-muted">Appareil utilisé</h3>
        <dl className="divide-y divide-line text-[0.8125rem]">
          <DetailRow label="Type">{device ? deviceKindLabel(device.kind) : "Non enregistré"}</DetailRow>
          <DetailRow label="Navigateur">
            {device?.browser ? `${device.browser}${device.browserVersion ? ` (version ${device.browserVersion})` : ""}` : "Non identifié"}
          </DetailRow>
          <DetailRow label="Système">
            {device?.os ? `${device.os}${device.osVersion ? ` ${device.osVersion}` : ""}` : "Non identifié"}
          </DetailRow>
          <DetailRow label="Adresse IP">{row.ip ?? "Non enregistrée"}</DetailRow>
          <DetailRow label="Réf. technique">
            <span className="font-mono text-[0.6875rem] break-all text-fg-muted" title={row.userAgent ?? undefined}>
              {row.id}
            </span>
          </DetailRow>
        </dl>
      </section>
    </div>
  );
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3 px-4 py-2">
      <dt className="text-fg-muted">{label}</dt>
      <dd className="text-fg-strong">{children}</dd>
    </div>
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
  return <Metric label={label} value={value ?? "-"} hint={hint} tone={metricTone} />;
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