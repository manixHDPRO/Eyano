import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Pagination } from "../../components/ui/Pagination";
import { StatusBadge } from "../../components/StatusBadge";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { EmptyState } from "../../components/ui/EmptyState";
import { PageHeader } from "../../components/ui/PageHeader";
import { TableSkeletonRows } from "../../components/ui/Table";
import { useToast } from "../../components/ui/Toast";
import { formatApiErrorMessage } from "../../lib/api/errors";
import {
  approveInternalIssue,
  fetchInternalIssues,
  rejectInternalIssue,
} from "../../lib/api/internal-issues";
import type { InternalIssueListItem, InternalIssueStatus } from "../../lib/api/types";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../auth/AuthProvider";
import { InternalIssueCreateModal } from "./InternalIssueCreateModal";
import { InternalIssuesReportModal } from "./InternalIssuesReportModal";
import { InternalIssuesReportPrint, type InternalIssuesReportPrintPayload } from "./InternalIssuesReportPrint";
import {
  internalIssueReasonLabel,
  internalIssueStatusLabel,
  internalIssueStatusTone,
  locationLabel,
  personName,
} from "./internal-issue-status";

export function InternalIssuesListPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const canRequest = hasPermission(user, "internal_issues.request");
  const canValidate = hasPermission(user, "internal_issues.validate");

  const [showModal, setShowModal] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [reportPayload, setReportPayload] = useState<InternalIssuesReportPrintPayload | null>(null);
  const [page, setPage] = useState(1);

  const listQuery = useQuery({
    queryKey: ["internal-issues", "hd-table", page],
    queryFn: () => fetchInternalIssues({ page, pageSize: 20 }),
  });

  const reviewMutation = useMutation({
    mutationFn: async ({ id, decision }: { id: string; decision: "approve" | "reject" }) => {
      if (decision === "approve") {
        return approveInternalIssue(id);
      }
      return rejectInternalIssue(id, "Refus centrale");
    },
    onSuccess: async (_data, variables) => {
      await queryClient.invalidateQueries({ queryKey: ["internal-issues"] });
      await queryClient.invalidateQueries({ queryKey: ["internal-issues-summary"] });
      pushToast({
        tone: "success",
        message:
          variables.decision === "approve"
            ? "Sortie interne validée et stock déduit."
            : "Demande de sortie interne refusée.",
      });
    },
    onError: (error) =>
      pushToast({ tone: "error", message: formatApiErrorMessage(error, "Action impossible.") }),
  });

  const items = listQuery.data?.items ?? [];
  const errorMessage = listQuery.isError ? formatApiErrorMessage(listQuery.error, "Chargement impossible.") : null;

  return (
    <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6">
      <PageHeader
        title="Sorties internes"
        description="Consommation interne, entretien ou casse, soumis à validation centrale avant de sortir du stock."
        actions={
          <>
            <Button variant="secondary" onClick={() => setShowReport(true)}>
              Imprimer le rapport
            </Button>
            {canRequest ? <Button onClick={() => setShowModal(true)}>Demander une sortie</Button> : null}
          </>
        }
      />

      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

      <div className="overflow-hidden rounded-panel border border-line bg-surface">
        <div className="overflow-x-auto">
          <table className="ey-table min-w-[880px]" aria-busy={listQuery.isLoading || undefined}>
            <thead>
              <tr>
                <th scope="col">N° de demande</th>
                <th scope="col">Site</th>
                <th scope="col">Article</th>
                <th scope="col" className="is-num">
                  Quantité
                </th>
                <th scope="col">Motif</th>
                <th scope="col">Statut</th>
                <th scope="col" className="is-num">
                  Validation centrale
                </th>
              </tr>
            </thead>
            <tbody>
              {listQuery.isLoading ? (
                <TableSkeletonRows columns={7} rows={5} />
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <EmptyState
                      compact
                      title="Aucune demande de sortie interne"
                      description="Les demandes de consommation, d’entretien ou de casse apparaîtront ici."
                    />
                  </td>
                </tr>
              ) : (
                items.map((issue) => (
                  <InternalIssueRow
                    key={issue.id}
                    issue={issue}
                    canValidate={canValidate}
                    busy={reviewMutation.isPending}
                    onApprove={() => reviewMutation.mutate({ id: issue.id, decision: "approve" })}
                    onReject={() => reviewMutation.mutate({ id: issue.id, decision: "reject" })}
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
              itemLabel="demandes"
            />
          </div>
        ) : null}
      </div>

      <InternalIssueCreateModal open={showModal} onClose={() => setShowModal(false)} />
      {showReport ? (
        <InternalIssuesReportModal
          onClose={() => setShowReport(false)}
          onReady={(payload) => {
            setShowReport(false);
            setReportPayload(payload);
          }}
        />
      ) : null}
      {reportPayload ? <InternalIssuesReportPrint payload={reportPayload} onPrinted={() => setReportPayload(null)} /> : null}
    </div>
  );
}

function InternalIssueRow({
  issue,
  canValidate,
  busy,
  onApprove,
  onReject,
}: {
  issue: InternalIssueListItem;
  canValidate: boolean;
  busy: boolean;
  onApprove: () => void;
  onReject: () => void;
}) {
  const motive = issue.reasonText
    ? `${internalIssueReasonLabel(issue.reasonCode)} · ${issue.reasonText}`
    : internalIssueReasonLabel(issue.reasonCode);

  const reviewedName = issue.reviewedBy ? personName(issue.reviewedBy) : null;

  return (
    <tr>
      <td className="px-4 py-3 font-mono font-semibold text-fg-strong">
        <Link to={`/admin/internal-issues/${issue.id}`} className="hover:underline">
          {issue.reference}
        </Link>
      </td>
      <td className="px-4 py-3 text-fg">{locationLabel(issue)}</td>
      <td className="px-4 py-3 font-medium text-fg-strong">{issue.productName}</td>
      <td className="is-num font-semibold text-fg-strong">{issue.quantity}</td>
      <td className="px-4 py-3 text-fg-muted">{motive}</td>
      <td className="px-4 py-3">
        <IssueStatusCell status={issue.status} />
      </td>
      <td className="px-4 py-3 text-right">
        {issue.status === "PENDING" && canValidate ? (
          issue.store && !issue.storeConfirmedAt ? (
            <span className="text-[0.8125rem] font-medium text-warn">En attente de la boutique</span>
          ) : (
            <div className="inline-flex gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={onApprove}
                className="ey-press h-8 rounded-control bg-ink px-3 text-[0.8125rem] font-semibold text-on-ink hover:bg-ink-hover disabled:opacity-50"
              >
                Valider
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={onReject}
                className="ey-press h-8 rounded-control border border-danger/25 px-3 text-[0.8125rem] font-semibold text-danger hover:bg-danger-soft disabled:opacity-50"
              >
                Refuser
              </button>
            </div>
          )
        ) : (
          <span className="text-fg-subtle">{reviewedName ?? "-"}</span>
        )}
      </td>
    </tr>
  );
}

function IssueStatusCell({ status }: { status: InternalIssueStatus }) {
  return <StatusBadge compact label={internalIssueStatusLabel(status)} tone={internalIssueStatusTone(status)} />;
}
