import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ghostLinkClassName, linkButtonClassName } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { fieldClassName, filterLabelClassName } from "../../components/ui/form-styles";
import { PageHeader } from "../../components/ui/PageHeader";
import { Pagination } from "../../components/ui/Pagination";
import { formatApiErrorMessage } from "../../lib/api/errors";
import {
  createVaultMovement,
  fetchCashVault,
  fetchVaultMovements,
  type VaultMovementType,
} from "../../lib/api/cash-vault";
import { fetchStores } from "../../lib/api/stores";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../auth/AuthProvider";
import { formatCdf, formatUsd } from "../catalog/money";
import { vaultMovementTypeLabel } from "./vault-labels";

const OUT_TYPES: Array<Exclude<VaultMovementType, "REMITTANCE_DEPOSIT" | "AGENT_EXPENSE">> = [
  "FLOAT_OUT",
  "PURCHASE_PAYMENT",
  "BANK_DEPOSIT",
  "PAYMENT",
  "ADJUSTMENT_IN",
  "ADJUSTMENT_OUT",
];

export function CashVaultPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const canMove = hasPermission(user, "vault.move");
  const canAdjust = hasPermission(user, "vault.adjust");
  const [page, setPage] = useState(1);
  const [typeFilter, setTypeFilter] = useState<VaultMovementType | "">("");
  const [showForm, setShowForm] = useState(false);
  const [formType, setFormType] = useState<(typeof OUT_TYPES)[number]>("BANK_DEPOSIT");
  const [amountUsd, setAmountUsd] = useState("0");
  const [amountCdf, setAmountCdf] = useState("0");
  const [storeId, setStoreId] = useState("");
  const [note, setNote] = useState("");
  const [reference, setReference] = useState("");

  const vaultQuery = useQuery({
    queryKey: ["cash-vault"],
    queryFn: fetchCashVault,
  });

  const movementsQuery = useQuery({
    queryKey: ["vault-movements", page, typeFilter],
    queryFn: () =>
      fetchVaultMovements({
        page,
        pageSize: 20,
        type: typeFilter || undefined,
      }),
  });

  const storesQuery = useQuery({
    queryKey: ["stores-vault"],
    queryFn: () => fetchStores({ page: 1, pageSize: 100 }),
    enabled: showForm,
  });

  const createMutation = useMutation({
    mutationFn: createVaultMovement,
    onSuccess: async () => {
      setShowForm(false);
      setAmountUsd("0");
      setAmountCdf("0");
      setNote("");
      setReference("");
      setStoreId("");
      await queryClient.invalidateQueries({ queryKey: ["cash-vault"] });
      await queryClient.invalidateQueries({ queryKey: ["vault-movements"] });
    },
  });

  const errorMessage =
    vaultQuery.isError || movementsQuery.isError
      ? formatApiErrorMessage(vaultQuery.error ?? movementsQuery.error, "Chargement impossible.")
      : createMutation.isError
        ? formatApiErrorMessage(createMutation.error, "Enregistrement impossible.")
        : null;

  const allowedTypes = OUT_TYPES.filter((t) => {
    if (t === "ADJUSTMENT_IN" || t === "ADJUSTMENT_OUT") return canAdjust;
    return canMove;
  });

  return (
    <div className="mx-auto flex w-full max-w-[1360px] flex-col gap-6">
      <PageHeader
        title="Coffre-fort"
        description="Solde central et journal des mouvements (recouvrements, versements, achats, fonds boutique)."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/admin/cash-remittances" className={ghostLinkClassName}>
              Recouvrements
            </Link>
            <Link to="/admin/vault-report" className={ghostLinkClassName}>
              Rapport quinzaine
            </Link>
            {allowedTypes.length > 0 ? (
              <button
                type="button"
                className={showForm ? ghostLinkClassName : linkButtonClassName}
                onClick={() => setShowForm((v) => !v)}
                aria-expanded={showForm}
              >
                {showForm ? "Fermer le formulaire" : "Nouveau mouvement"}
              </button>
            ) : null}
          </div>
        }
      />

      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

      <section
        aria-label="Solde du coffre-fort"
        className="ey-nav-ink relative grid overflow-hidden rounded-panel bg-nav text-nav-fg sm:grid-cols-2"
      >
        <div className="min-w-0 px-6 py-6 sm:px-8">
          <p className="text-[0.8125rem] font-medium text-nav-muted">Solde en dollars</p>
          <p className="mt-2 font-wide text-[clamp(1.75rem,9vw,2.5rem)] leading-none font-[640] break-words text-nav-strong tabular-nums sm:text-[clamp(2rem,4.2vw,3rem)]">
            {vaultQuery.data ? formatUsd(vaultQuery.data.balanceUsd) : "-"}
          </p>
        </div>
        <div className="min-w-0 border-t border-nav-line px-6 py-6 sm:border-t-0 sm:border-l sm:px-8">
          <p className="text-[0.8125rem] font-medium text-nav-muted">Solde en francs congolais</p>
          <p className="mt-2 font-wide text-[clamp(1.75rem,9vw,2.5rem)] leading-none font-[640] break-words text-nav-strong tabular-nums sm:text-[clamp(2rem,4.2vw,3rem)]">
            {vaultQuery.data ? formatCdf(vaultQuery.data.balanceCdf) : "-"}
          </p>
        </div>
        <span className="absolute inset-x-0 bottom-0 h-1 bg-signal" aria-hidden />
      </section>

      {showForm ? (
        <form
          className="space-y-4 rounded-panel border border-line bg-surface p-5 sm:p-6"
          onSubmit={(event) => {
            event.preventDefault();
            createMutation.mutate({
              type: formType,
              amountUsd: Number(amountUsd) || 0,
              amountCdf: Number(amountCdf) || 0,
              storeId: formType === "FLOAT_OUT" ? storeId || undefined : storeId || undefined,
              note: note.trim() || undefined,
              reference: reference.trim() || undefined,
            });
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block">
              <span className={filterLabelClassName}>Type</span>
              <select
                className={`${fieldClassName} mt-1.5 w-full`}
                value={formType}
                onChange={(e) => setFormType(e.target.value as (typeof OUT_TYPES)[number])}
              >
                {allowedTypes.map((t) => (
                  <option key={t} value={t}>
                    {vaultMovementTypeLabel(t)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className={filterLabelClassName}>Montant USD</span>
              <input
                className={`${fieldClassName} mt-1.5 w-full`}
                type="number"
                min={0}
                step={0.01}
                value={amountUsd}
                onChange={(e) => setAmountUsd(e.target.value)}
              />
            </label>
            <label className="block">
              <span className={filterLabelClassName}>Montant CDF</span>
              <input
                className={`${fieldClassName} mt-1.5 w-full`}
                type="number"
                min={0}
                step={1}
                value={amountCdf}
                onChange={(e) => setAmountCdf(e.target.value)}
              />
            </label>
            {formType === "FLOAT_OUT" ? (
              <label className="block sm:col-span-2">
                <span className={filterLabelClassName}>Boutique</span>
                <select
                  className={`${fieldClassName} mt-1.5 w-full`}
                  value={storeId}
                  onChange={(e) => setStoreId(e.target.value)}
                  required
                >
                  <option value="">Sélectionner…</option>
                  {(storesQuery.data?.items ?? []).map((store) => (
                    <option key={store.id} value={store.id}>
                      {store.code} · {store.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="block">
              <span className={filterLabelClassName}>Référence</span>
              <input
                className={`${fieldClassName} mt-1.5 w-full`}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              />
            </label>
            <label className="block sm:col-span-2">
              <span className={filterLabelClassName}>Note</span>
              <input className={`${fieldClassName} mt-1.5 w-full`} value={note} onChange={(e) => setNote(e.target.value)} />
            </label>
          </div>
          <button type="submit" className={linkButtonClassName} disabled={createMutation.isPending}>
            {createMutation.isPending ? "Enregistrement…" : "Enregistrer"}
          </button>
        </form>
      ) : null}

      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className={filterLabelClassName}>Filtrer par type</span>
          <select
            className={`${fieldClassName} mt-1.5 w-full`}
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as VaultMovementType | "");
              setPage(1);
            }}
          >
            <option value="">Tous</option>
            {(
              [
                ...OUT_TYPES,
                "REMITTANCE_DEPOSIT",
                "AGENT_EXPENSE",
              ] as VaultMovementType[]
            ).map((t) => (
              <option key={t} value={t}>
                {vaultMovementTypeLabel(t)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="overflow-hidden rounded-panel border border-line bg-surface">
        <table className="ey-table">
          <thead className="border-b border-line bg-sunken text-xs text-fg-muted">
            <tr>
              <th className="px-4 py-3 font-medium">Date</th>
              <th className="px-4 py-3 font-medium">Type</th>
              <th className="px-4 py-3 font-medium">USD</th>
              <th className="px-4 py-3 font-medium">CDF</th>
              <th className="px-4 py-3 font-medium">Détail</th>
            </tr>
          </thead>
          <tbody>
            {(movementsQuery.data?.items ?? []).map((row) => (
              <tr key={row.id} className="border-b border-line last:border-0">
                <td className="px-4 py-3 whitespace-nowrap text-fg-muted">
                  {new Date(row.occurredAt).toLocaleString("fr-FR")}
                </td>
                <td className="px-4 py-3 text-fg-strong">{vaultMovementTypeLabel(row.type)}</td>
                <td className="px-4 py-3 font-mono">
                  {row.direction === "OUT" ? "−" : "+"}
                  {formatUsd(row.amountUsd)}
                </td>
                <td className="px-4 py-3 font-mono">
                  {row.direction === "OUT" ? "−" : "+"}
                  {formatCdf(row.amountCdf)}
                </td>
                <td className="px-4 py-3 text-fg-muted">
                  {[row.store ? `${row.store.code}` : null, row.remittance?.number, row.reference, row.note]
                    .filter(Boolean)
                    .join(" · ") || "-"}
                </td>
              </tr>
            ))}
            {!movementsQuery.isLoading && (movementsQuery.data?.items.length ?? 0) === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-fg-muted">
                  Aucun mouvement pour le moment.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      {movementsQuery.data ? (
        <Pagination
          page={movementsQuery.data.page}
          totalPages={movementsQuery.data.totalPages}
          totalItems={movementsQuery.data.total}
          onPageChange={setPage}
          itemLabel="mouvements"
        />
      ) : null}
    </div>
  );
}
