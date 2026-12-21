/** Choix de période des rapports imprimables (états financiers, sorties internes). */

export type PeriodMode = "month" | "previous-month" | "year" | "custom";

export const PERIOD_OPTIONS: { value: PeriodMode; label: string }[] = [
  { value: "month", label: "Mois en cours" },
  { value: "previous-month", label: "Mois précédent" },
  { value: "year", label: "Année en cours" },
  { value: "custom", label: "Dates au choix" },
];

export function firstDayOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function isoDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Bornes de la période en heure locale : du premier jour 00:00 au dernier jour 23:59:59. */
export function computeRange(mode: PeriodMode, customFrom: string, customTo: string): { from: string; to: string } {
  const now = new Date();
  let start: Date;
  let end: Date;
  if (mode === "month") {
    start = firstDayOfMonth(now);
    end = now;
  } else if (mode === "previous-month") {
    start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    end = new Date(now.getFullYear(), now.getMonth(), 0);
  } else if (mode === "year") {
    start = new Date(now.getFullYear(), 0, 1);
    end = now;
  } else {
    start = customFrom ? new Date(`${customFrom}T00:00:00`) : firstDayOfMonth(now);
    end = customTo ? new Date(`${customTo}T00:00:00`) : now;
  }
  start.setHours(0, 0, 0, 0);
  const endOfDay = new Date(end);
  endOfDay.setHours(23, 59, 59, 999);
  return { from: start.toISOString(), to: endOfDay.toISOString() };
}

export function describePeriod(mode: PeriodMode, range: { from: string; to: string }): string {
  const from = new Date(range.from);
  const to = new Date(range.to);
  const monthName = (date: Date) => date.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
  const day = (date: Date) => date.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  if (mode === "previous-month") {
    return capitalize(monthName(from));
  }
  if (mode === "month") {
    return `${capitalize(monthName(from))}, jusqu’au ${day(to)}`;
  }
  if (mode === "year") {
    return `Année ${from.getFullYear()}, jusqu’au ${day(to)}`;
  }
  return `Du ${day(from)} au ${day(to)}`;
}

export function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
