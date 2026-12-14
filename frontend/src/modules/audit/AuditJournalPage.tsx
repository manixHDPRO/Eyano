import { useQuery } from "@tanstack/react-query";
import { useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Metric, MetricStrip } from "../../components/ui/Money";
import { Link } from "react-router-dom";
import { StatusBadge } from "../../components/StatusBadge";
import { ghostLinkClassName } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { Disclosure } from "../../components/ui/Disclosure";
import { filterInputClassName, filterLabelClassName } from "../../components/ui/form-styles";
import { Pagination } from "../../components/ui/Pagination";
import { fetchAuditLogs, fetchAuditLogsCatalog, fetchAuditLogsSummary } from "../../lib/api/audit-logs";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { fetchStores } from "../../lib/api/stores";
import type { AuditDomain, AuditLogItem } from "../../lib/api/types";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../auth/AuthProvider";
import {
  AUDIT_DOMAIN_OPTIONS,
  auditActionLabel,
  auditActionTone,
  auditActorName,
  auditEntityHref,
  auditEntityLabel,
  formatAuditWhen,
} from "./audit-display";
import {
  auditEntityName,
  describeAuditChanges,
  describeDevice,
  readableAuditSummary,
  type AuditChangeRow,
} from "./audit-readable";

type PeriodPreset = "today" | "7d" | "30d" | "all";

export function AuditJournalPage() {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const [storeId, setStoreId] = useState("");
  const [domain, setDomain] = useState<AuditDomain | "">("");
  const [action, setAction] = useState("");
  const [search, setSearch] = useState("");
  const [period, setPeriod] = useState<PeriodPreset>("7d");
  const [sensitiveOnly, setSensitiveOnly] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const canStores = hasPermission(user, "stores.manage");
  const canSettings = hasPermission(user, "settings.update") || hasPermission(user, "settings.update_critical");
  const canUsers = hasPermission(user, "users.manage");
  const range = useMemo(() => computeCreatedRange(period), [period]);

  const storesQuery = useQuery({
    queryKey: ["stores-audit-filter"],
    queryFn: () => fetchStores({ page: 1, pageSize: 100 }),
    enabled: canStores,
  });

  const catalogQuery = useQuery({
    queryKey: ["audit-logs-catalog"],
    queryFn: fetchAuditLogsCatalog,
  });

  const summaryQuery = useQuery({
    queryKey: ["audit-logs-summary", storeId],
    queryFn: () => fetchAuditLogsSummary(storeId || undefined),
  });

  const listQuery = useQuery({
    queryKey: ["audit-logs", page, storeId, domain, action, search, range.from, range.to, sensitiveOnly],
    queryFn: () =>
      fetchAuditLogs({
        page,
        pageSize: 20,
        storeId: storeId || undefined,
        domain: domain || undefined,
        action: action || undefined,
        search: search.trim() || undefined,
        from: range.from,
        to: range.to,
        sensitiveOnly: sensitiveOnly || undefined,
      }),
  });

  const storeOptions = useMemo(() => {
    if (canStores) {
      return storesQuery.data?.items ?? [];
    }
    return user?.stores ?? [];
  }, [canStores, storesQuery.data?.items, user?.stores]);

  const actionOptions = useMemo(() => {
    const rows = catalogQuery.data?.actions ?? [];
    const filtered = domain ? rows.filter((row) => row.domain === domain) : rows;
    return [...filtered].sort((a, b) => auditActionLabel(a.value).localeCompare(auditActionLabel(b.value), "fr"));
  }, [catalogQuery.data?.actions, domain]);

  const errorMessage = listQuery.isError ? formatApiErrorMessage(listQuery.error, "Chargement impossible.") : null;
  const items = listQuery.data?.items ?? [];
  const summary = summaryQuery.data;

  return (
    <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-fg-strong">Journal d’audit</h2>
          <p className="mt-0.5 max-w-2xl text-sm leading-relaxed text-fg-muted">
            Qui a fait quoi, quand et sur quel élément. Cliquez sur une ligne pour voir ce qui a changé ; les quantités de
            stock se suivent dans Soldes &amp; mouvements.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canUsers ? (
            <Link to="/admin/users" className={ghostLinkClassName}>
              Utilisateurs & rôles
            </Link>
          ) : null}
          {canSettings ? (
            <Link to="/admin/settings" className={ghostLinkClassName}>
              Paramètres
            </Link>
          ) : null}
          <Link to="/admin/login-history" className={ghostLinkClassName}>
            Historique des connexions
          </Link>
        </div>
      </div>

      <MetricStrip>
        <Kpi label="Événements aujourd’hui" value={String(summary?.todayCount ?? "—")} hint="Depuis minuit" />
        <Kpi
          label="7 derniers jours"
          value={String(summary?.last7DaysCount ?? "—")}
          hint="Volume d’activité"
        />
        <Kpi
          label="Sensibles aujourd’hui"
          value={String(summary?.sensitiveTodayCount ?? "—")}
          hint="Prix, caisse, ventes, paramètres"
          emphasize
        />
        <Kpi
          label="Auteurs distincts"
          value={String(summary?.uniqueActorsToday ?? "—")}
          hint="Comptes actifs aujourd’hui"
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
                placeholder="Nom, e-mail, action, référence, boutique…"
                className={filterInputClassName}
              />
            </label>
            <label className="lg:col-span-3">
              <span className={filterLabelClassName}>Boutique</span>
              <select
                value={storeId}
                onChange={(event) => {
                  setStoreId(event.target.value);
                  setPage(1);
                }}
                className={filterInputClassName}
              >
                <option value="">Toutes (périmètre)</option>
                {storeOptions.map((store) => (
                  <option key={store.id} value={store.id}>
                    {store.code} — {store.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="lg:col-span-2">
              <span className={filterLabelClassName}>Domaine</span>
              <select
                value={domain}
                onChange={(event) => {
                  const next = event.target.value as AuditDomain | "";
                  setDomain(next);
                  setAction("");
                  setPage(1);
                }}
                className={filterInputClassName}
              >
                {AUDIT_DOMAIN_OPTIONS.map((option) => (
                  <option key={option.value || "all"} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="lg:col-span-3">
              <span className={filterLabelClassName}>Action</span>
              <select
                value={action}
                onChange={(event) => {
                  setAction(event.target.value);
                  setPage(1);
                }}
                className={filterInputClassName}
              >
                <option value="">Toutes</option>
                {actionOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {auditActionLabel(option.value)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {(
              [
                ["today", "Aujourd’hui"],
                ["7d", "7 jours"],
                ["30d", "30 jours"],
                ["all", "Tout"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setPeriod(value);
                  setPage(1);
                }}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  period === value
                    ? "bg-ink text-on-ink"
                    : "border border-line bg-surface text-fg-muted hover:border-fg-subtle"
                }`}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setSensitiveOnly((current) => !current);
                setPage(1);
              }}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                sensitiveOnly
                  ? "border border-warn/25 bg-warn-soft text-warn"
                  : "border border-line bg-surface text-fg-muted hover:border-fg-subtle"
              }`}
            >
              Actions sensibles
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="ey-table min-w-[760px]">
            <thead>
              <tr>
                <th scope="col">Date</th>
                <th scope="col">Utilisateur</th>
                <th scope="col">Action</th>
                <th scope="col">Élément concerné</th>
                <th scope="col">Boutique</th>
                <th scope="col">
                  <span className="sr-only">Afficher le détail</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {listQuery.isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-fg-muted">
                    Chargement du journal…
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-fg-muted">
                    Aucune entrée pour ces filtres. Les actions sensibles (prix, paramètres, caisse, ventes) sont
                    journalisées automatiquement.
                  </td>
                </tr>
              ) : (
                items.map((row) => (
                  <AuditRow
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
              itemLabel="événements"
            />
          </div>
        ) : null}
      </section>
    </div>
  );
}

/** Ligne du journal : un clic la déplie (animation Disclosure) sur un détail rédigé pour un lecteur non technique. */
function AuditRow({
  row,
  expanded,
  onToggle,
}: {
  row: AuditLogItem;
  expanded: boolean;
  onToggle: () => void;
}) {
  const href = auditEntityHref(row.entityType, row.entityId);
  const entityName = auditEntityName(row.oldValue, row.newValue);
  const detailId = `audit-detail-${row.id}`;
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
        <td className="whitespace-nowrap text-fg-muted tabular-nums">{formatAuditWhen(row.createdAt)}</td>
        <td>
          <p className="font-semibold text-fg-strong">{auditActorName(row)}</p>
          <p className="text-xs text-fg-muted">{row.actor ? row.actor.email : "Action automatique"}</p>
        </td>
        <td>
          <div className="flex flex-wrap items-center gap-1.5">
            <StatusBadge label={auditActionLabel(row.action)} tone={auditActionTone(row.action, row.sensitive)} compact />
            {row.sensitive ? <StatusBadge label="Sensible" tone="warning" compact /> : null}
          </div>
          <p className="mt-1.5 max-w-sm text-fg-muted">{readableAuditSummary(row.summary)}</p>
        </td>
        <td>
          <p className="text-xs text-fg-muted">{auditEntityLabel(row.entityType)}</p>
          {href ? (
            <Link
              to={href}
              onClick={(event) => event.stopPropagation()}
              className="font-semibold text-fg-strong underline-offset-2 hover:underline"
            >
              {entityName ?? "Ouvrir la fiche"}
            </Link>
          ) : (
            <p className="font-semibold text-fg-strong">{entityName ?? "—"}</p>
          )}
        </td>
        <td className="max-w-[12rem] truncate text-fg-muted" title={row.store?.name}>
          {row.store ? row.store.name : "Tout le réseau"}
        </td>
        <td className="text-right">
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={detailId}
            aria-label={`${expanded ? "Masquer" : "Afficher"} le détail : ${auditActionLabel(row.action)}`}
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
                  <AuditDetail row={row} />
                </div>
              </Disclosure>
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function AuditDetail({ row }: { row: AuditLogItem }) {
  const changes = describeAuditChanges(row.oldValue, row.newValue, row.action);
  const device = describeDevice(row.userAgent);
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <section aria-label="Ce qui a changé" className="overflow-hidden rounded-panel border border-line bg-surface">
        <h3 className="border-b border-line px-4 py-2 text-xs font-semibold text-fg-muted">
          {changes.mode === "diff"
            ? "Ce qui a changé"
            : changes.mode === "created"
              ? "Informations enregistrées"
              : changes.mode === "removed"
                ? "Informations avant suppression"
                : "Détail"}
        </h3>
        {changes.mode === "none" ? (
          <p className="px-4 py-3 text-[0.8125rem] text-fg-muted">{readableAuditSummary(row.summary) || "Aucun détail supplémentaire pour cette action."}</p>
        ) : changes.mode === "diff" ? (
          <>
            <table className="w-full text-[0.8125rem]">
              <thead>
                <tr className="border-b border-line text-xs text-fg-muted">
                  <th scope="col" className="px-4 py-2 text-left font-semibold">
                    Information
                  </th>
                  <th scope="col" className="px-3 py-2 text-left font-semibold">
                    Avant
                  </th>
                  <th scope="col" className="px-4 py-2 text-left font-semibold">
                    Après
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {changes.rows.map((change) => (
                  <AuditDiffRow key={change.key} change={change} />
                ))}
              </tbody>
            </table>
            {changes.unchangedCount > 0 ? (
              <p className="border-t border-line bg-sunken px-4 py-2 text-xs text-fg-muted">
                {changes.unchangedCount} autre{changes.unchangedCount > 1 ? "s" : ""} information
                {changes.unchangedCount > 1 ? "s" : ""} inchangée{changes.unchangedCount > 1 ? "s" : ""}.
              </p>
            ) : null}
          </>
        ) : (
          <dl className="divide-y divide-line text-[0.8125rem]">
            {changes.rows.map((change) => (
              <div key={change.key} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)] gap-3 px-4 py-2">
                <dt className="text-fg-muted">{change.label}</dt>
                <dd className="font-medium break-words text-fg-strong">{change.after ?? change.before}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section aria-label="Contexte" className="rounded-panel border border-line bg-surface">
        <h3 className="border-b border-line px-4 py-2 text-xs font-semibold text-fg-muted">Contexte</h3>
        <dl className="divide-y divide-line text-[0.8125rem]">
          <ContextRow label="Quand">
            {new Date(row.createdAt).toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "medium" })}
          </ContextRow>
          <ContextRow label="Par">
            {auditActorName(row)}
            {row.actor ? <span className="block text-xs text-fg-muted">{row.actor.email}</span> : null}
          </ContextRow>
          <ContextRow label="Boutique">{row.store ? `${row.store.name} (${row.store.code})` : "Tout le réseau"}</ContextRow>
          <ContextRow label="Appareil">{device ?? "Non enregistré"}</ContextRow>
          <ContextRow label="Adresse IP">{row.ip ?? "Non enregistrée"}</ContextRow>
          <ContextRow label="Réf. technique">
            <span className="font-mono text-[0.6875rem] break-all text-fg-muted" title="Identifiant à communiquer au support">
              {row.entityId}
            </span>
          </ContextRow>
        </dl>
      </section>
    </div>
  );
}

function AuditDiffRow({ change }: { change: AuditChangeRow }) {
  return (
    <tr className={change.changed ? undefined : "text-fg-muted"}>
      <th scope="row" className="px-4 py-2 text-left font-medium text-fg">
        {change.label}
      </th>
      <td className="px-3 py-2 break-words">
        {change.before === null ? (
          <span className="text-fg-subtle">—</span>
        ) : change.changed ? (
          <span className="text-fg-muted line-through decoration-fg-subtle">{change.before}</span>
        ) : (
          change.before
        )}
      </td>
      <td className="px-4 py-2 break-words">
        {!change.changed ? (
          <span className="text-fg-muted">inchangé</span>
        ) : change.removed ? (
          <span className="rounded bg-danger-soft px-1.5 py-0.5 font-semibold text-danger">Retiré</span>
        ) : change.after === null ? (
          <span className="text-fg-subtle">non précisé</span>
        ) : (
          <span className="rounded bg-success-soft px-1.5 py-0.5 font-semibold text-success">{change.after}</span>
        )}
      </td>
    </tr>
  );
}

function ContextRow({ label, children }: { label: string; children: ReactNode }) {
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
