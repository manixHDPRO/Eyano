/**
 * Classes des boutons du design system Eyano.
 * - primary   : action principale de l'écran (une seule par écran).
 * - secondary : action secondaire, bordée. `ghost` est l'ancien nom, conservé.
 * - quiet     : action discrète, sans bordure (liens d'action, « Annuler »).
 * - danger    : action destructrice.
 * - signal    : accès caisse POS uniquement (orange de la marque).
 */
export type ButtonVariant = "primary" | "secondary" | "ghost" | "quiet" | "danger" | "signal";
export type ButtonSize = "sm" | "md" | "lg";

const base =
  "ey-press inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-control font-semibold disabled:cursor-not-allowed disabled:opacity-50";

const variantClasses: Record<ButtonVariant, string> = {
  primary: "bg-ink text-on-ink hover:bg-ink-hover",
  secondary: "border border-line-strong bg-surface text-fg-strong hover:bg-wash",
  ghost: "border border-line-strong bg-surface text-fg-strong hover:bg-wash",
  quiet: "text-fg-muted hover:bg-wash hover:text-fg-strong",
  danger: "border border-danger/25 bg-danger-soft text-danger hover:border-danger/50",
  signal: "bg-signal text-on-signal hover:brightness-105",
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: "h-8 px-3 text-[0.8125rem]",
  md: "h-10 px-4 text-sm",
  lg: "h-11 px-5 text-sm",
};

export function buttonClassName({
  variant = "primary",
  size = "md",
  className = "",
}: {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
} = {}): string {
  return `${base} ${variantClasses[variant]} ${sizeClasses[size]} ${className}`.trim();
}

/** Classes pour un <Link> présenté comme bouton principal. */
export const linkButtonClassName = buttonClassName({ variant: "primary" });

/** Classes pour un <Link> présenté comme bouton secondaire. */
export const ghostLinkClassName = buttonClassName({ variant: "secondary" });
