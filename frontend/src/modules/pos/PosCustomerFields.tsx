import { useQuery } from "@tanstack/react-query";
import { useEffect, useState, type KeyboardEvent } from "react";
import { searchPosCustomers } from "../../lib/api/pos";
import type { PosCustomerOption } from "../../lib/api/types";
import { EMPTY_POS_CUSTOMER, hasPosCustomer, type PosCustomerDraft } from "./pos-customer";


function phoneDigits(raw: string): string {
  return raw.replace(/\D/g, "");
}

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs, value]);
  return debounced;
}

type PosCustomerFieldsProps = {
  value: PosCustomerDraft;
  onChange: (value: PosCustomerDraft) => void;
  disabled: boolean;
};

/**
 * Client de la vente, facultatif. Un numéro déjà connu propose la fiche existante ;
 * un nouveau numéro crée la fiche à la validation (le nom est alors demandé).
 * Seul le nom est imprimé sur le ticket.
 */
export function PosCustomerFields({ value, onChange, disabled }: PosCustomerFieldsProps) {
  const [editing, setEditing] = useState(false);
  const [focused, setFocused] = useState<"phone" | "name" | null>(null);

  const rawTerm = focused === "phone" ? value.phone : focused === "name" ? value.name : "";
  const term = useDebouncedValue(rawTerm.trim(), 250);
  const searchable = focused === "phone" ? phoneDigits(term).length >= 3 : term.length >= 2;

  const suggestionsQuery = useQuery({
    queryKey: ["pos-customers", term],
    queryFn: () => searchPosCustomers(term),
    enabled: editing && searchable,
    staleTime: 30_000,
  });
  const suggestions = (editing && searchable ? (suggestionsQuery.data?.items ?? []) : []).filter(
    (row) => !(phoneDigits(row.phone) === phoneDigits(value.phone) && row.name === value.name.trim()),
  );

  function pick(option: PosCustomerOption) {
    onChange({ name: option.name, phone: option.phone });
    setEditing(false);
    setFocused(null);
  }

  function onFieldKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === "Escape") {
      event.preventDefault();
      setEditing(false);
      setFocused(null);
    }
  }

  const filled = hasPosCustomer(value);

  if (!editing) {
    return (
      <div className="flex min-h-9 items-center justify-between gap-3 border-t border-dashed border-line-strong px-5 py-2 text-[0.8125rem] short:py-1.5">
        {filled ? (
          <>
            <p className="min-w-0 truncate">
              <span className="text-fg-muted">Client </span>
              <span className="font-semibold text-fg-strong">{value.name.trim() || "sans nom"}</span>
              {value.phone.trim() ? <span className="text-fg-muted tabular-nums">, {value.phone.trim()}</span> : null}
            </p>
            <span className="flex shrink-0 gap-1">
              <button
                type="button"
                disabled={disabled}
                onClick={() => setEditing(true)}
                className="rounded-control px-2 py-1 text-xs font-semibold text-fg hover:bg-wash disabled:opacity-50"
              >
                Modifier
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(EMPTY_POS_CUSTOMER)}
                className="rounded-control px-2 py-1 text-xs font-semibold text-fg-muted hover:bg-danger-soft hover:text-danger disabled:opacity-50"
              >
                Retirer
              </button>
            </span>
          </>
        ) : (
          <button
            type="button"
            disabled={disabled}
            onClick={() => setEditing(true)}
            className="flex items-center gap-2 rounded-control py-1 font-semibold text-fg hover:text-fg-strong disabled:opacity-50"
          >
            <PersonIcon />
            Ajouter le client
            <span className="font-normal text-fg-muted">(facultatif)</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="relative border-t border-dashed border-line-strong px-5 py-2.5 short:py-1.5">
      <div className="grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)_auto] items-end gap-2">
        <label className="block min-w-0">
          <span className="text-xs text-fg-muted">Téléphone</span>
          <input
            value={value.phone}
            onChange={(event) => onChange({ ...value, phone: event.target.value.replace(/[^\d+\s.-]/g, "") })}
            onFocus={() => setFocused("phone")}
            onKeyDown={onFieldKey}
            inputMode="tel"
            autoComplete="off"
            maxLength={24}
            autoFocus
            placeholder="081 234 5678"
            className="mt-0.5 h-9 w-full rounded-control border border-line-strong bg-surface px-2.5 text-sm text-fg-strong tabular-nums outline-none focus:border-focus"
          />
        </label>
        <label className="block min-w-0">
          <span className="text-xs text-fg-muted">Nom du client</span>
          <input
            value={value.name}
            onChange={(event) => onChange({ ...value, name: event.target.value })}
            onFocus={() => setFocused("name")}
            onKeyDown={onFieldKey}
            autoComplete="off"
            maxLength={120}
            placeholder="Imprimé sur le ticket"
            className="mt-0.5 h-9 w-full rounded-control border border-line-strong bg-surface px-2.5 text-sm text-fg-strong outline-none focus:border-focus"
          />
        </label>
        <button
          type="button"
          onClick={() => {
            setEditing(false);
            setFocused(null);
          }}
          className="h-9 rounded-control bg-ink px-3 text-xs font-semibold text-on-ink hover:bg-ink-hover"
        >
          OK
        </button>
      </div>

      {suggestions.length > 0 ? (
        <ul
          className="absolute inset-x-5 top-full z-30 mt-1 overflow-hidden rounded-control border border-line bg-surface shadow-float"
          aria-label="Clients déjà enregistrés"
        >
          {suggestions.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                // Empêche le champ de perdre le focus avant la sélection.
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => pick(row)}
                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-wash"
              >
                <span className="truncate font-semibold text-fg-strong">{row.name}</span>
                <span className="shrink-0 text-xs text-fg-muted tabular-nums">{row.phone}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function PersonIcon() {
  return (
    <svg className="size-4 text-fg-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" />
    </svg>
  );
}
