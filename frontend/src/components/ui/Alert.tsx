import type { ReactNode } from "react";

type AlertTone = "error" | "success" | "info" | "warning";

type AlertProps = {
  tone: AlertTone;
  children: ReactNode;
  role?: "alert" | "status";
};

const toneClasses: Record<AlertTone, string> = {
  error: "border-danger/25 bg-danger-soft text-danger",
  success: "border-success/25 bg-success-soft text-success",
  info: "border-line bg-sunken text-fg",
  warning: "border-warn/25 bg-warn-soft text-warn",
};

export function Alert({ tone, children, role = tone === "error" ? "alert" : "status" }: AlertProps) {
  return (
    <p className={`rounded-control border px-4 py-3 text-[0.8125rem] leading-relaxed ${toneClasses[tone]}`} role={role}>
      {children}
    </p>
  );
}
