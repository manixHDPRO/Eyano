import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import type { FormEvent } from "react";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { Modal } from "../../components/ui/Modal";
import { fieldClassName, labelClassName } from "../../components/ui/form-styles";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { fetchInternalIssueLocations, fetchInternalIssuesReport } from "../../lib/api/internal-issues";
import type { InternalIssueReason, InternalIssueStatus } from "../../lib/api/types";
import {
  PERIOD_OPTIONS,
  computeRange,
  describePeriod,
  firstDayOfMonth,
  isoDay,
  type PeriodMode,
} from "../../lib/reports/report-period";
import { internalIssueReasonLabel, internalIssueStatusLabel, locationKeyFromOption } from "./internal-issue-status";
import type { InternalIssuesReportPrintPayload } from "./InternalIssuesReportPrint";

const STATUSES: InternalIssueStatus[] = ["APPROVED", "PENDING", "DRAFT", "REJECTED", "CANCELLED"];
const REASONS: InternalIssueReason[] = ["CLEANING", "MAINTENANCE", "INTERNAL_USE", "DAMAGED", "OTHER"];

/** Choix des filtres du rapport imprimable des sorties internes. */
export function InternalIssuesReportModal({
  onClose,
  onReady,
}: {
  onClose: () => void;
  onReady: (payload: InternalIssuesReportPrintPayload) => void;
}) {
  const [mode, setMode] = useState<PeriodMode>("month");
  const [customFrom, setCustomFrom] = useState(() => isoDay(firstDayOfMonth(new Date())));
  const [customTo, setCustomTo] = useState(() => isoDay(new Date()));
  const [placeKey, setPlaceKey] = useState("");
  const [status, setStatus] = useState<InternalIssueStatus | "">("");
  const [reason, setReason] = useState<InternalIssueReason | "">("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const locationsQuery = useQuery({ queryKey: ["internal-issue-locations"], queryFn: fetchInternalIssueLocations });
  const locations = locationsQuery.data?.items ?? [];
  const range = computeRange(mode, customFrom, customTo);
  const rangeValid = range.from <= range.to;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!rangeValid) return;
    setPending(true);
    setError(null);
    try {
      const place = locations.find((row) => locationKeyFromOption(row) === placeKey);
      const report = await fetchInternalIssuesReport({
        from: range.from,
        to: range.to,
        status: status || undefined,
        reasonCode: reason || undefined,
        scopeType: place?.scopeType,
        storeId: place?.store?.id,
        warehouseId: place?.warehouse?.id,
      });
      onReady({
        report,
        periodLabel: describePeriod(mode, range),
        placeLabel: place ? placeName(place) : "Tous les lieux",
        statusLabel: status ? internalIssueStatusLabel(status) : "Tous les statuts",
        reasonLabel: reason ? internalIssueReasonLabel(reason) : "Tous les motifs",
      });
    } catch (caught) {
      setError(formatApiErrorMessage(caught, "Préparation du rapport impossible."));
      setPending(false);
    }
  }

  return (
    <Modal title="Rapport des sorties internes" description="Choisissez la période et les filtres, puis imprimez." onClose={onClose} size="md" busy={pending}>
      <form className="space-y-4" onSubmit={(event) => void onSubmit(event)}>
        {error ? <Alert tone="error">{error}</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className={labelClassName}>Période (date de demande)</span>
            <select className={`${fieldClassName} mt-1.5 w-full`} value={mode} onChange={(event) => setMode(event.target.value as PeriodMode)}>
              {PERIOD_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={labelClassName}>Lieu</span>
            <select className={`${fieldClassName} mt-1.5 w-full`} value={placeKey} onChange={(event) => setPlaceKey(event.target.value)}>
              <option value="">Tous les lieux</option>
              {locations.map((row) => (
                <option key={locationKeyFromOption(row)} value={locationKeyFromOption(row)}>
                  {placeName(row)}
                </option>
              ))}
            </select>
          </label>
          {mode === "custom" ? (
            <>
              <label className="block">
                <span className={labelClassName}>Du</span>
                <input type="date" className={`${fieldClassName} mt-1.5 w-full`} value={customFrom} max={customTo} onChange={(event) => setCustomFrom(event.target.value)} />
              </label>
              <label className="block">
                <span className={labelClassName}>Au</span>
                <input type="date" className={`${fieldClassName} mt-1.5 w-full`} value={customTo} min={customFrom} onChange={(event) => setCustomTo(event.target.value)} />
              </label>
            </>
          ) : null}
          <label className="block">
            <span className={labelClassName}>Statut</span>
            <select className={`${fieldClassName} mt-1.5 w-full`} value={status} onChange={(event) => setStatus(event.target.value as InternalIssueStatus | "")}>
              <option value="">Tous les statuts</option>
              {STATUSES.map((value) => (
                <option key={value} value={value}>
                  {internalIssueStatusLabel(value)}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={labelClassName}>Motif</span>
            <select className={`${fieldClassName} mt-1.5 w-full`} value={reason} onChange={(event) => setReason(event.target.value as InternalIssueReason | "")}>
              <option value="">Tous les motifs</option>
              {REASONS.map((value) => (
                <option key={value} value={value}>
                  {internalIssueReasonLabel(value)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="text-[0.8125rem] text-fg-muted">{describePeriod(mode, range)}</p>
        {!rangeValid ? <Alert tone="warning">La date de fin doit suivre la date de début.</Alert> : null}
        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <Button variant="ghost" onClick={onClose} disabled={pending}>
            Annuler
          </Button>
          <Button type="submit" loading={pending} disabled={!rangeValid}>
            Imprimer le rapport
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function placeName(row: { scopeType: "WAREHOUSE" | "STORE"; warehouse?: { code: string; name: string }; store?: { code: string; name: string } }): string {
  if (row.scopeType === "WAREHOUSE" && row.warehouse) return `Entrepôt ${row.warehouse.code} · ${row.warehouse.name}`;
  if (row.store) return `${row.store.code} · ${row.store.name}`;
  return "Lieu";
}
