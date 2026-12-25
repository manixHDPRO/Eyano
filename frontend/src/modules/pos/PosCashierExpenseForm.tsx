import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Spinner } from "../../components/ui/Button";
import { useToast } from "../../components/ui/Toast";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { createPosExpense } from "../../lib/api/pos";
import type { PosCashierExpenseCategory, PosSessionExpenses } from "../../lib/api/types";
import { formatCdf, formatUsd } from "../catalog/money";

type PosCashierExpenseFormProps = {
  cashSessionId: string;
  data: PosSessionExpenses;
};

function parseAmount(raw: string): number {
  const value = Number(raw.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(value) ? value : 0;
}

/** Saisie d'une dépense courante payée par le tiroir de la session ouverte. */
export function PosCashierExpenseForm({ cashSessionId, data }: PosCashierExpenseFormProps) {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [category, setCategory] = useState<PosCashierExpenseCategory | null>(null);
  const [currency, setCurrency] = useState<"USD" | "CDF">("CDF");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");

  const value = parseAmount(amount);
  const available = currency === "USD" ? data.drawer.availableUsd : data.drawer.availableCdf;
  const tooMuch = value > available + 1e-9;
  const needsReason = category === "OTHER";
  const reasonMissing = needsReason && description.trim().length < 3;

  const mutation = useMutation({
    mutationFn: () =>
      createPosExpense({
        cashSessionId,
        category: category!,
        amount: currency === "CDF" ? Math.round(value) : Math.round(value * 100) / 100,
        currency,
        description: description.trim() || undefined,
      }),
    onSuccess: async (created) => {
      setCategory(null);
      setAmount("");
      setDescription("");
      await queryClient.invalidateQueries({ queryKey: ["pos-session-expenses"] });
      await queryClient.invalidateQueries({ queryKey: ["cash-session"] });
      pushToast({ tone: "success", message: `Dépense ${created.reference} enregistrée et retirée du tiroir.` });
    },
    onError: (error) => pushToast({ tone: "error", message: formatApiErrorMessage(error, "Dépense refusée.") }),
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!category) {
      pushToast({ tone: "error", message: "Choisissez le type de dépense." });
      return;
    }
    if (value <= 0) {
      pushToast({ tone: "error", message: "Saisissez le montant payé." });
      return;
    }
    if (reasonMissing) {
      pushToast({ tone: "error", message: "Précisez le motif de la dépense." });
      return;
    }
    mutation.mutate();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4 rounded-panel border border-line bg-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-fg-strong">Enregistrer une dépense</h2>
        <p className="text-xs text-fg-muted tabular-nums">
          Dans le tiroir : {formatUsd(data.drawer.availableUsd)} et {formatCdf(data.drawer.availableCdf)}
        </p>
      </div>

      <fieldset>
        <legend className="text-xs font-medium text-fg-muted">Type de dépense</legend>
        <div className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup">
          {data.categories.map((option) => (
            <button
              key={option.code}
              type="button"
              role="radio"
              aria-checked={category === option.code}
              onClick={() => setCategory(option.code)}
              className={`min-h-11 rounded-control border px-3 py-2 text-sm font-semibold transition-colors ${
                category === option.code
                  ? "border-ink bg-ink text-on-ink"
                  : "border-line-strong bg-surface text-fg hover:bg-wash"
              }`}
            >
              {option.code === "OTHER" ? "Autre dépense" : option.label}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
        <label className="block">
          <span className="text-xs font-medium text-fg-muted">Montant payé</span>
          <input
            value={amount}
            onChange={(event) => setAmount(event.target.value.replace(/[^\d,.\s]/g, ""))}
            inputMode="decimal"
            placeholder={currency === "CDF" ? "5 000" : "2,50"}
            className="mt-1 h-11 w-full rounded-control border border-line-strong bg-surface px-3 text-lg font-semibold text-fg-strong tabular-nums outline-none focus:border-focus"
          />
        </label>
        <div className="flex items-end gap-1.5" role="radiogroup" aria-label="Devise">
          {(["CDF", "USD"] as const).map((cur) => (
            <button
              key={cur}
              type="button"
              role="radio"
              aria-checked={currency === cur}
              onClick={() => setCurrency(cur)}
              className={`h-11 w-16 rounded-control border text-sm font-bold ${
                currency === cur ? "border-ink bg-ink text-on-ink" : "border-line-strong bg-surface text-fg hover:bg-wash"
              }`}
            >
              {cur}
            </button>
          ))}
        </div>
      </div>
      {tooMuch && value > 0 ? (
        <p className="text-xs font-medium text-danger" role="status">
          Le tiroir ne contient que {currency === "USD" ? formatUsd(available) : formatCdf(available)}.
        </p>
      ) : null}

      <label className="block">
        <span className="text-xs font-medium text-fg-muted">
          {needsReason ? "Motif (obligatoire)" : "Précision (facultatif)"}
        </span>
        <input
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={300}
          placeholder={needsReason ? "Ex. réparation de la serrure" : "Ex. taxi de Jeanne vers le dépôt"}
          className="mt-1 h-10 w-full rounded-control border border-line-strong bg-surface px-3 text-sm text-fg-strong outline-none focus:border-focus"
        />
      </label>

      <button
        type="submit"
        disabled={mutation.isPending || tooMuch}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-control bg-ink px-4 text-sm font-semibold text-on-ink hover:bg-ink-hover disabled:opacity-50"
      >
        {mutation.isPending ? <Spinner className="size-4" /> : null}
        Enregistrer la dépense
      </button>
    </form>
  );
}
