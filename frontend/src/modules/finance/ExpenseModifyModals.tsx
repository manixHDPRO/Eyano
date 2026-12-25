import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { FormField } from "../../components/ui/FormField";
import { inputClassName, textareaClassName } from "../../components/ui/form-styles";
import { Modal, ModalFooter } from "../../components/ui/Modal";
import { useToast } from "../../components/ui/Toast";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { deleteExpense, expenseSiteLabel, updateExpense } from "../../lib/api/expenses";
import type { ExpenseCategoryCode, ExpenseListItem } from "../../lib/api/types";
import { formatCdf, formatUsd } from "../catalog/money";
import { EXPENSE_CATEGORY_OPTIONS, expenseCategoryLabel } from "./expense-labels";

const WINDOW_HINT = "Modifiable jusqu’à minuit, le jour de l’enregistrement.";

async function refreshExpenseQueries(queryClient: ReturnType<typeof useQueryClient>): Promise<void> {
  await Promise.all(
    ["expenses", "expenses-summary", "expenses-pending-cashier", "cash-session", "pos-session-expenses", "notifications"].map(
      (key) => queryClient.invalidateQueries({ queryKey: [key] }),
    ),
  );
}

function formatAmount(item: Pick<ExpenseListItem, "amount" | "currency">): string {
  return item.currency === "CDF" ? formatCdf(item.amount) : formatUsd(item.amount);
}

function drawerNote(expense: ExpenseListItem): string | null {
  if (expense.status === "PENDING_CASHIER_CONFIRMATION") {
    return "La caissière n’a pas encore confirmé cette sortie : son alerte sera mise à jour.";
  }
  if (expense.cashSessionId) {
    return "Cette dépense est déjà sortie du tiroir : le solde théorique de la session sera recalculé.";
  }
  return null;
}

export function ExpenseEditModal({ expense, onClose }: { expense: ExpenseListItem; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [category, setCategory] = useState<ExpenseCategoryCode>(expense.category);
  const [amount, setAmount] = useState(String(expense.amount));
  const [currency, setCurrency] = useState<"USD" | "CDF">(expense.currency);
  const [description, setDescription] = useState(expense.description ?? "");

  const numeric = Number(amount);
  const amountValid = Number.isFinite(numeric) && numeric > 0;
  const unchanged =
    category === expense.category &&
    numeric === expense.amount &&
    currency === expense.currency &&
    description.trim() === (expense.description ?? "");

  const mutation = useMutation({
    mutationFn: () =>
      updateExpense(expense.id, {
        category,
        amount: numeric,
        currency,
        description: description.trim() || undefined,
      }),
    onSuccess: async (detail) => {
      await refreshExpenseQueries(queryClient);
      pushToast({ tone: "success", message: `Dépense ${detail.reference} modifiée.` });
      onClose();
    },
    onError: (error) => pushToast({ tone: "error", message: formatApiErrorMessage(error, "Modification impossible.") }),
  });

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (amountValid && !unchanged) {
      mutation.mutate();
    }
  }

  const note = drawerNote(expense);

  return (
    <Modal
      title={`Modifier la dépense ${expense.reference}`}
      description={`${expenseSiteLabel(expense)}. ${WINDOW_HINT}`}
      onClose={onClose}
      busy={mutation.isPending}
      size="md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {note ? <Alert tone="info">{note}</Alert> : null}

        <FormField label="Catégorie" htmlFor="expense-edit-category">
          <select
            id="expense-edit-category"
            value={category}
            onChange={(event) => setCategory(event.target.value as ExpenseCategoryCode)}
            className={inputClassName}
          >
            {EXPENSE_CATEGORY_OPTIONS.map((row) => (
              <option key={row.value} value={row.value}>
                {row.label}
              </option>
            ))}
          </select>
        </FormField>

        <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
          <FormField
            label="Montant"
            htmlFor="expense-edit-amount"
            error={amount !== "" && !amountValid ? "Saisissez un montant supérieur à zéro." : undefined}
          >
            <input
              id="expense-edit-amount"
              type="number"
              min={currency === "USD" ? 0.01 : 1}
              step={currency === "USD" ? 0.01 : 1}
              inputMode="decimal"
              required
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className={`${inputClassName} tabular-nums`}
            />
          </FormField>
          <FormField label="Devise" htmlFor="expense-edit-currency">
            <select
              id="expense-edit-currency"
              value={currency}
              onChange={(event) => setCurrency(event.target.value as "USD" | "CDF")}
              className={inputClassName}
            >
              <option value="USD">USD</option>
              <option value="CDF">CDF</option>
            </select>
          </FormField>
        </div>

        <FormField label="Description" htmlFor="expense-edit-description" optional>
          <textarea
            id="expense-edit-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Motif, fournisseur, notes internes…"
            className={textareaClassName}
          />
        </FormField>

        <p className="text-xs text-fg-muted">
          Le site et le tiroir ne se modifient pas. En cas d’erreur sur ces points, supprimez la dépense puis
          saisissez-la à nouveau.
        </p>

        <ModalFooter>
          <Button variant="quiet" onClick={onClose} disabled={mutation.isPending}>
            Annuler
          </Button>
          <Button type="submit" loading={mutation.isPending} disabled={!amountValid || unchanged}>
            Enregistrer les modifications
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
}

export function ExpenseDeleteModal({ expense, onClose }: { expense: ExpenseListItem; onClose: () => void }) {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const mutation = useMutation({
    mutationFn: () => deleteExpense(expense.id),
    onSuccess: async (result) => {
      await refreshExpenseQueries(queryClient);
      pushToast({ tone: "success", message: `Dépense ${result.reference} supprimée.` });
      onClose();
    },
    onError: (error) => pushToast({ tone: "error", message: formatApiErrorMessage(error, "Suppression impossible.") }),
  });

  const note = drawerNote(expense);

  return (
    <Modal
      title={`Supprimer la dépense ${expense.reference} ?`}
      description="La dépense disparaît du journal et des totaux. La suppression reste tracée dans le journal d’audit."
      onClose={onClose}
      busy={mutation.isPending}
    >
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-control border border-line bg-sunken px-4 py-3 text-sm">
        <dt className="text-fg-muted">Catégorie</dt>
        <dd className="text-fg-strong">{expenseCategoryLabel(expense.category)}</dd>
        <dt className="text-fg-muted">Montant</dt>
        <dd className="font-semibold tabular-nums text-fg-strong">{formatAmount(expense)}</dd>
        <dt className="text-fg-muted">Site</dt>
        <dd className="text-fg-strong">{expenseSiteLabel(expense)}</dd>
      </dl>
      {note ? (
        <div className="mt-4">
          <Alert tone="info">
            {expense.status === "PENDING_CASHIER_CONFIRMATION"
              ? "L’alerte envoyée à la caissière sera retirée."
              : "Le montant sera rendu au solde théorique du tiroir."}
          </Alert>
        </div>
      ) : null}
      <ModalFooter>
        <Button variant="quiet" onClick={onClose} disabled={mutation.isPending}>
          Annuler
        </Button>
        <Button variant="danger" loading={mutation.isPending} onClick={() => mutation.mutate()}>
          Supprimer la dépense
        </Button>
      </ModalFooter>
    </Modal>
  );
}
