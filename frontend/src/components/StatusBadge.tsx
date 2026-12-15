type StatusBadgeProps = {
  label: string;
  tone: "success" | "warning" | "neutral" | "muted" | "info" | "danger";
  compact?: boolean;
};

const toneClasses: Record<StatusBadgeProps["tone"], string> = {
  success: "bg-success-soft text-success",
  warning: "bg-warn-soft text-warn",
  neutral: "bg-sunken text-fg ring-1 ring-inset ring-line",
  muted: "bg-sunken text-fg-muted",
  info: "bg-info-soft text-info",
  danger: "bg-danger-soft text-danger",
};

export function StatusBadge({ label, tone, compact = false }: StatusBadgeProps) {
  const sizeClass = compact ? "px-2 py-0.5 text-[0.6875rem]" : "px-2.5 py-0.5 text-xs";
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full font-semibold leading-5 ${sizeClass} ${toneClasses[tone]}`}
    >
      {label}
    </span>
  );
}
