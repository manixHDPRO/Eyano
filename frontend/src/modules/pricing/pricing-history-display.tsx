import type { ReactNode } from "react";
import { formatUsd } from "../catalog/money";

export function PeriodSnapshotValues({
  items,
}: {
  items: { label: string; value: string }[];
}) {
  const multi = items.length > 1;
  return (
    <dl
      className={
        multi ? "grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2" : "grid min-w-0 grid-cols-1 gap-2"
      }
    >
      {items.map((item) => (
        <div
          key={item.label}
          className="min-w-0 rounded-lg border border-[var(--eyano-line)] bg-[var(--eyano-card)] px-3 py-2.5"
        >
          <dt className="text-[11px] font-medium leading-snug text-[var(--eyano-muted)]">{item.label}</dt>
          <dd className="mt-1 text-sm font-semibold tabular-nums leading-none text-[var(--eyano-text)] sm:text-base">
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function HistoryMeta({
  from,
  to,
  author,
  reason,
}: {
  from: string;
  to: string | null;
  author: string | null;
  reason: string | null;
}) {
  return (
    <div className="mt-3 space-y-1 border-t border-[var(--eyano-line)] pt-2.5">
      {reason ? <p className="text-xs leading-snug text-[var(--eyano-muted)]">{reason}</p> : null}
      <p className="break-words text-[11px] leading-snug text-[var(--eyano-faint)]">
        {formatPeriod(from, to)}
        {author ? (
          <>
            <span aria-hidden="true"> · </span>
            <span className="font-medium text-[var(--eyano-muted)]">{author}</span>
          </>
        ) : null}
      </p>
    </div>
  );
}

function formatPeriod(from: string, to: string | null): string {
  const start = new Date(from).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
  if (!to) {
    return `En vigueur depuis le ${start}`;
  }
  const end = new Date(to).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
  return `Du ${start} au ${end}`;
}

export function HistoryPeriodCard({
  tone,
  badge,
  children,
}: {
  tone: "current" | "archived";
  badge: string;
  children: ReactNode;
}) {
  const border =
    tone === "current"
      ? "border-emerald-500/35 bg-emerald-500/10"
      : "border-[var(--eyano-line)] bg-[var(--eyano-soft)]";

  return (
    <li className={`min-w-0 rounded-xl border px-3 py-3 ${border}`}>
      <div className="mb-3 flex items-start justify-between gap-3">
        <p className="min-w-0 flex-1 text-xs font-semibold leading-snug text-[var(--eyano-text)]">{badge}</p>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase leading-none ${
            tone === "current"
              ? "bg-emerald-600 text-white"
              : "bg-[var(--eyano-soft)] text-[var(--eyano-muted)] ring-1 ring-[var(--eyano-line)]"
          }`}
        >
          {tone === "current" ? "Actuel" : "Archivé"}
        </span>
      </div>
      <div className="min-w-0">{children}</div>
    </li>
  );
}

export function formatPriceSnapshot(purchase: number, official: number): { label: string; value: string }[] {
  return [
    { label: "Prix d’achat", value: formatUsd(purchase) },
    { label: "Prix officiel", value: formatUsd(official) },
  ];
}

export function formatDiscountSnapshot(percent: number): { label: string; value: string }[] {
  return [{ label: "Remise appliquée", value: `${percent.toFixed(2)} %` }];
}