import type { InventoryStatus } from "../../lib/api/types";
import { INVENTORY_PIPELINE, inventoryStatusLabel } from "./inventory-status";

type InventoryTimelineProps = {
  status: InventoryStatus;
};

function stepState(
  step: InventoryStatus,
  current: InventoryStatus,
): "done" | "current" | "upcoming" | "skipped" {
  if (current === "CANCELLED") {
    return step === "DRAFT" ? "done" : "skipped";
  }
  const currentIndex = INVENTORY_PIPELINE.indexOf(current);
  const stepIndex = INVENTORY_PIPELINE.indexOf(step);
  if (stepIndex < 0 || currentIndex < 0) {
    return "upcoming";
  }
  if (stepIndex < currentIndex) return "done";
  if (stepIndex === currentIndex) return "current";
  return "upcoming";
}

export function InventoryTimeline({ status }: InventoryTimelineProps) {
  return (
    <ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      {INVENTORY_PIPELINE.map((step, index) => {
        const state = stepState(step, status);
        return (
          <li
            key={step}
            className={`relative overflow-hidden rounded-panel border px-3 py-3 ${
              state === "current"
                ? "border-ink bg-selected"
                : state === "done"
                  ? "border-success/25 bg-success-soft"
                  : "border-line bg-surface"
            }`}
          >
            <p className="text-xs font-semibold text-fg-muted">
              {String(index + 1).padStart(2, "0")}
            </p>
            <p
              className={`mt-1 text-sm font-semibold ${
                state === "current"
                  ? "text-fg-strong"
                  : state === "done"
                    ? "text-success"
                    : state === "skipped"
                      ? "text-fg-muted line-through"
                      : "text-fg-subtle"
              }`}
            >
              {inventoryStatusLabel(step)}
            </p>
          </li>
        );
      })}
    </ol>
  );
}