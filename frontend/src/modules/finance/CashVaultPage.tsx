import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { ghostLinkClassName, linkButtonClassName } from "../../components/ui/Button";
import { Alert } from "../../components/ui/Alert";
import { filterInputClassName, filterLabelClassName } from "../../components/ui/form-styles";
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
    <div className="space-y-6">
      <PageHeader
        eyebrow="Finance"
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
              <button type="button" className={linkButtonClassName} onClick={() => setShowForm((v) => !v)}>
                {showForm ? "Fermer" : "Nouveau mouvement"}
              </button>
            ) : null}
          </div>
        }
      />

      {errorMessage ? <Alert tone="error">{errorMessage}</Alert> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Solde USD</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900">
            {vaultQuery.data ? formatUsd(vaultQuery.data.balanceUsd) : "—"}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Solde CDF</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900">
            {vaultQuery.data ? formatCdf(vaultQuery.data.balanceCdf) : "—"}
          </p>
        </div>
      </div>

      {showForm ? (
        <form
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5"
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
                className={filterInputClassName}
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
                className={filterInputClassName}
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
                className={filterInputClassName}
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
                  className={filterInputClassName}
                  value={storeId}
                  onChange={(e) => setStoreId(e.target.value)}
                  required
                >
                  <option value="">Sélectionner…</option>
                  {(storesQuery.data?.items ?? []).map((store) => (
                    <option key={store.id} value={store.id}>
                      {store.code} — {store.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="block">
              <span className={filterLabelClassName}>Référence</span>
              <input
                className={filterInputClassName}
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              />
            </label>
            <label className="block sm:col-span-2">
              <span className={filterLabelClassName}>Note</span>
              <input className={filterInputClassName} value={note} onChange={(e) => setNote(e.target.value)} />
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
            className={filterInputClassName}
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

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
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
              <tr key={row.id} className="border-b border-slate-100 last:border-0">
                <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                  {new Date(row.occurredAt).toLocaleString("fr-FR")}
                </td>
                <td className="px-4 py-3 text-slate-900">{vaultMovementTypeLabel(row.type)}</td>
                <td className="px-4 py-3 font-mono">
                  {row.direction === "OUT" ? "−" : "+"}
                  {formatUsd(row.amountUsd)}
                </td>
                <td className="px-4 py-3 font-mono">
                  {row.direction === "OUT" ? "−" : "+"}
                  {formatCdf(row.amountCdf)}
                </td>
                <td className="px-4 py-3 text-slate-600">
                  {[row.store ? `${row.store.code}` : null, row.remittance?.number, row.reference, row.note]
                    .filter(Boolean)
                    .join(" · ") || "—"}
                </td>
              </tr>
            ))}
            {!movementsQuery.isLoading && (movementsQuery.data?.items.length ?? 0) === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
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
