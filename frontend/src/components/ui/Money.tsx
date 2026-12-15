import { Children, type ReactNode } from "react";
import { formatCdfAmount, formatUsdAmount } from "../../lib/money/format-amount";

/**
 * Montant en double devise : USD en évidence, équivalent CDF en dessous.
 * C'est l'élément signature du design system (Archivo élargi, chiffres tabulaires).
 */

type MoneySize = "hero" | "lg" | "md" | "sm";

const amountClass: Record<MoneySize, string> = {
  hero: "font-wider text-[2.5rem] leading-none font-[640] tracking-[-0.025em] sm:text-[3.5rem]",
  lg: "font-wide text-[1.75rem] leading-tight font-[640] tracking-[-0.01em]",
  md: "text-base font-semibold",
  sm: "text-[0.8125rem] font-semibold",
};

const currencyClass: Record<MoneySize, string> = {
  hero: "text-base sm:text-xl",
  lg: "text-sm",
  md: "text-xs",
  sm: "text-[0.6875rem]",
};

const cdfClass: Record<MoneySize, string> = {
  hero: "mt-2 text-[0.9375rem] sm:text-base",
  lg: "mt-1 text-[0.8125rem]",
  md: "mt-0.5 text-xs",
  sm: "text-[0.6875rem]",
};

type MoneyProps = {
  usd: number;
  /** Taux CDF par USD : affiche l'équivalent en francs congolais sous le montant. */
  cdfRate?: number | null;
  /** Texte qui suit l'équivalent CDF (ex. « au taux d'encaissement »). */
  cdfSuffix?: ReactNode;
  size?: MoneySize;
  /** Couleur du montant ; par défaut l'encre de la marque. */
  tone?: "strong" | "danger" | "success" | "muted";
  align?: "left" | "right";
  className?: string;
};

const toneClass = {
  strong: "text-fg-strong",
  danger: "text-danger",
  success: "text-success",
  muted: "text-fg-muted",
} as const;

export function Money({
  usd,
  cdfRate,
  cdfSuffix,
  size = "md",
  tone = "strong",
  align = "left",
  className = "",
}: MoneyProps) {
  const showCdf = typeof cdfRate === "number" && cdfRate > 0;
  return (
    <span className={`inline-flex flex-col tabular-nums ${align === "right" ? "items-end text-right" : ""} ${className}`}>
      <span className={`inline-flex items-baseline gap-1.5 ${toneClass[tone]}`}>
        <span className={amountClass[size]}>{formatUsdAmount(usd)}</span>
        <span className={`font-semibold text-fg-muted ${currencyClass[size]}`}>USD</span>
      </span>
      {showCdf ? (
        <span className={`text-fg-muted ${cdfClass[size]}`}>
          {formatCdfAmount(usd * cdfRate)} CDF{cdfSuffix ? <> {cdfSuffix}</> : null}
        </span>
      ) : null}
    </span>
  );
}

type MetricProps = {
  label: string;
  value: ReactNode;
  /** Ligne d'explication ou de comparaison sous la valeur. */
  hint?: ReactNode;
  tone?: "default" | "danger" | "warn" | "success";
  icon?: ReactNode;
};

const metricTone = {
  default: "text-fg-strong",
  danger: "text-danger",
  warn: "text-warn",
  success: "text-success",
} as const;

/** Indicateur secondaire, destiné à une bande `MetricStrip`. */
export function Metric({ label, value, hint, tone = "default", icon }: MetricProps) {
  return (
    <div className="min-w-0 px-5 py-4">
      <div className="flex items-center justify-between gap-2 text-[0.8125rem] font-semibold text-fg-muted">
        <span className="truncate">{label}</span>
        {icon ? <span className="shrink-0 text-fg-subtle">{icon}</span> : null}
      </div>
      <div className={`mt-1.5 font-wide text-[1.625rem] leading-tight font-[640] tabular-nums ${metricTone[tone]}`}>
        {value}
      </div>
      {hint ? <div className="mt-1 text-[0.8125rem] text-fg-muted">{hint}</div> : null}
    </div>
  );
}

/** Bande d'indicateurs séparés par des filets, au lieu d'une grille de cartes identiques. */
const stripColumns: Record<number, string> = {
  1: "",
  2: "sm:grid-cols-2",
  3: "sm:grid-cols-3",
  4: "sm:grid-cols-2 xl:grid-cols-4",
};

export function MetricStrip({ children, label }: { children: ReactNode; label?: string }) {
  const count = Children.toArray(children).filter(Boolean).length;
  // Les filets sont le fond (bg-line) visible dans l'espace de 1 px entre les cellules.
  return (
    <section
      aria-label={label}
      className={`grid grid-cols-1 gap-px overflow-hidden rounded-panel border border-line bg-line [&>*]:bg-surface ${
        stripColumns[count] ?? "sm:grid-cols-2 xl:grid-cols-4"
      }`}
    >
      {children}
    </section>
  );
}
