import { useMemo, useState, type KeyboardEvent } from "react";
import { Spinner } from "../../components/ui/Button";
import type { PaymentMethod } from "../../lib/api/types";
import { formatCdf, formatUsd } from "../catalog/money";
import {
  convertCdfToUsd,
  convertUsdToCdf,
  draftToAmountUsd,
  PAYMENT_METHOD_LABELS,
  paymentRequiresReference,
  remainingUsd,
  roundHalfUp,
  type PosPaymentDraft,
} from "./pos-payments";

const METHODS: Array<{ key: PaymentMethod; label: string }> = [
  { key: "CASH", label: "Espèces" },
  { key: "MPESA", label: "M-Pesa" },
  { key: "ORANGE_MONEY", label: "Orange" },
  { key: "AIRTEL_MONEY", label: "Airtel" },
];

type PosInlinePaymentProps = {
  saleTotalUsd: number;
  /** Taux appliqué à l'argent qui entre (montant dû en CDF). */
  encaissementRate: number;
  /** Taux appliqué à l'argent qui sort du tiroir (conversion de la monnaie à rendre). */
  decaissementRate: number;
  busy: boolean;
  /** Vente impossible (panier vide, droits manquants) : le paiement reste visible mais inactif. */
  disabled: boolean;
  drafts: PosPaymentDraft[];
  onDraftsChange: (drafts: PosPaymentDraft[]) => void;
  onConfirm: (drafts: PosPaymentDraft[]) => void;
  onValidationMessage: (message: string) => void;
};

function parseAmount(raw: string): number {
  const normalized = raw.replace(/\s/g, "").replace(",", ".");
  const value = Number(normalized);
  return Number.isFinite(value) ? value : 0;
}

function formatInput(value: number, currency: "USD" | "CDF"): string {
  return currency === "USD" ? value.toFixed(2).replace(".", ",") : String(Math.round(value));
}

/**
 * Encaissement intégré au ticket de caisse : moyen de paiement, devise,
 * montant reçu au pavé numérique et monnaie à rendre. Les lignes de paiement
 * envoyées au serveur sont identiques à l'ancienne fenêtre d'encaissement :
 * leur somme couvre exactement le total ; la monnaie n'est qu'un affichage.
 */
export function PosInlinePayment({
  saleTotalUsd,
  encaissementRate,
  decaissementRate,
  busy,
  disabled,
  drafts,
  onDraftsChange,
  onConfirm,
  onValidationMessage,
}: PosInlinePaymentProps) {
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [currency, setCurrency] = useState<"USD" | "CDF">("USD");
  const [received, setReceived] = useState("");
  const [reference, setReference] = useState("");

  const reste = useMemo(
    () => remainingUsd(saleTotalUsd, drafts, encaissementRate),
    [drafts, encaissementRate, saleTotalUsd],
  );
  const resteCdf = convertUsdToCdf(reste, encaissementRate);
  const isCash = method === "CASH";
  const needRef = paymentRequiresReference(method);
  const amount = parseAmount(received);
  const dueInCurrency = currency === "USD" ? reste : resteCdf;
  const covers = received !== "" && amount >= dueInCurrency - (currency === "USD" ? 0.001 : 0.5);
  const settled = drafts.length > 0 && reste <= 0;
  const changeInCurrency = isCash && covers ? amount - dueInCurrency : 0;
  // La monnaie rendue sort du tiroir : sa contre-valeur dans l'autre devise suit le taux de décaissement.
  const changeUsd = currency === "USD" ? roundHalfUp(changeInCurrency, 2) : convertCdfToUsd(changeInCurrency, decaissementRate);
  const changeCdf = currency === "CDF" ? Math.round(changeInCurrency) : convertUsdToCdf(changeInCurrency, decaissementRate);

  const quickSteps = currency === "USD" ? [50, 100] : [50_000, 100_000];

  function press(key: string) {
    if (disabled || busy || settled) {
      return;
    }
    setReceived((current) => {
      if (key === "back") {
        return current.slice(0, -1);
      }
      if (key === ",") {
        if (currency === "CDF" || current.includes(",")) {
          return current;
        }
        return current === "" ? "0," : `${current},`;
      }
      const decimals = current.split(",")[1];
      if (decimals !== undefined && decimals.length >= 2) {
        return current;
      }
      const next = `${current}${key}`;
      return next.replace(/^0+(?=\d)/, "");
    });
  }

  function setExact() {
    if (reste <= 0) {
      return;
    }
    setReceived(formatInput(dueInCurrency, currency));
  }

  function addStep(step: number) {
    setReceived(formatInput(parseAmount(received) + step, currency));
  }

  function switchCurrency(next: "USD" | "CDF") {
    if (next === currency) {
      return;
    }
    setCurrency(next);
    setReceived("");
  }

  function switchMethod(next: PaymentMethod) {
    setMethod(next);
    setReference("");
    if (next !== "CASH" && reste > 0) {
      // Mobile Money : on encaisse le montant exact, sans monnaie à rendre.
      setReceived(formatInput(currency === "USD" ? reste : resteCdf, currency));
    }
  }

  function buildDraft(capToDue: boolean): PosPaymentDraft | null {
    if (amount <= 0) {
      onValidationMessage("Saisissez le montant reçu.");
      return null;
    }
    const ref = reference.trim();
    if (needRef && ref.length < 3) {
      onValidationMessage(`Référence ${PAYMENT_METHOD_LABELS[method]} obligatoire (min. 3 caractères).`);
      return null;
    }
    if (!isCash && amount > dueInCurrency + (currency === "USD" ? 0.001 : 0.5)) {
      onValidationMessage(`Montant trop élevé : reste à payer ${currency === "USD" ? formatUsd(reste) : formatCdf(resteCdf)}.`);
      return null;
    }
    const value = capToDue ? Math.min(amount, dueInCurrency) : amount;
    return {
      localId: crypto.randomUUID(),
      method,
      currency,
      amount: currency === "CDF" ? Math.round(value) : roundHalfUp(value, 2),
      providerReference: ref || undefined,
    };
  }

  function primaryAction() {
    if (disabled || busy) {
      return;
    }
    if (settled) {
      onConfirm(drafts);
      return;
    }
    if (received === "") {
      onValidationMessage("Saisissez le montant reçu ou touchez « Exact ».");
      return;
    }
    if (covers) {
      const final = buildDraft(true);
      if (final) {
        onConfirm([...drafts, final]);
      }
      return;
    }
    const partial = buildDraft(false);
    if (partial) {
      onDraftsChange([...drafts, partial]);
      setReceived("");
      setReference("");
    }
  }

  function onAmountKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      primaryAction();
    }
  }

  const ctaLabel = busy
    ? "Enregistrement…"
    : settled || covers
      ? "Valider et imprimer le ticket"
      : received === ""
        ? "Saisissez le montant reçu"
        : `Ajouter ce paiement, reste ${currency === "USD" ? formatUsd(reste - (amount || 0)) : formatCdf(resteCdf - (amount || 0))}`;

  const padKey =
    "ey-press grid h-10 place-items-center rounded-control bg-white/8 short:h-9 text-[1.0625rem] font-semibold text-nav-strong hover:bg-white/14 disabled:opacity-40";
  const quickKey =
    "ey-press grid h-10 place-items-center rounded-control bg-signal/15 short:h-9 text-[0.8125rem] font-bold text-[#fdba74] hover:bg-signal/25 disabled:opacity-40";

  return (
    <div className="flex flex-col gap-3 short:gap-2">
      {drafts.length > 0 ? (
        <ul className="flex flex-col gap-1.5" aria-label="Paiements déjà saisis">
          {drafts.map((row) => (
            <li key={row.localId} className="flex items-center justify-between gap-2 rounded-control bg-white/8 px-3 py-2 text-[0.8125rem]">
              <span className="min-w-0 truncate">
                <span className="font-semibold text-nav-strong">{PAYMENT_METHOD_LABELS[row.method]}</span>{" "}
                <span className="text-nav-fg tabular-nums">
                  {row.currency === "USD" ? formatUsd(row.amount) : formatCdf(row.amount)}
                </span>
                {row.providerReference ? <span className="text-nav-muted"> · {row.providerReference}</span> : null}
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="text-xs text-nav-muted tabular-nums">{formatUsd(draftToAmountUsd(row, encaissementRate))}</span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onDraftsChange(drafts.filter((item) => item.localId !== row.localId))}
                  aria-label="Retirer ce paiement"
                  className="grid size-7 place-items-center rounded text-nav-muted hover:bg-white/10 hover:text-nav-strong"
                >
                  <svg className="size-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                    <path d="M4 4l8 8M12 4l-8 8" />
                  </svg>
                </button>
              </span>
            </li>
          ))}
          {!settled ? (
            <li className="flex justify-between px-1 text-[0.8125rem] text-[#fde68a] tabular-nums">
              <span>Reste à payer</span>
              <span className="font-semibold">
                {formatUsd(reste)} <span className="font-normal opacity-80">ou {formatCdf(resteCdf)}</span>
              </span>
            </li>
          ) : null}
        </ul>
      ) : null}

      {!settled ? (
        <>
          <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Moyen de paiement">
            {METHODS.map((option) => (
              <button
                key={option.key}
                type="button"
                role="radio"
                aria-checked={method === option.key}
                disabled={disabled || busy}
                onClick={() => switchMethod(option.key)}
                className={`ey-press h-11 rounded-control border text-[0.8125rem] short:h-9 font-semibold transition-colors disabled:opacity-40 ${
                  method === option.key
                    ? "border-[#fff] bg-[#fff] text-[#0b1b4d]"
                    : "border-white/14 bg-white/6 text-nav-fg hover:bg-white/12"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-2">
            <label className="block rounded-control border border-white/16 bg-white/6 px-3 py-2 short:py-1.5 focus-within:border-[#fdba74]">
              <span className="flex justify-between text-xs text-nav-muted">
                <span>{isCash ? "Montant reçu" : "Montant encaissé"}</span>
                <span>{PAYMENT_METHOD_LABELS[method].toLowerCase()}</span>
              </span>
              <span className="mt-0.5 flex items-baseline gap-1.5">
                <input
                  value={received}
                  onChange={(event) => setReceived(event.target.value.replace(/[^\d,.\s]/g, "").replace(".", ","))}
                  onKeyDown={onAmountKey}
                  inputMode="decimal"
                  disabled={disabled || busy}
                  placeholder="0"
                  aria-label="Montant reçu"
                  className="w-full min-w-0 bg-transparent font-wide text-[1.625rem] leading-tight short:text-[1.375rem] font-[650] text-nav-strong tabular-nums outline-none placeholder:text-nav-muted"
                />
                <span className="text-sm font-semibold text-nav-muted">{currency}</span>
              </span>
            </label>
            <div className="grid grid-rows-2 gap-1.5" role="radiogroup" aria-label="Devise">
              {(["USD", "CDF"] as const).map((cur) => (
                <button
                  key={cur}
                  type="button"
                  role="radio"
                  aria-checked={currency === cur}
                  disabled={disabled || busy}
                  onClick={() => switchCurrency(cur)}
                  className={`ey-press rounded-control border text-[0.8125rem] font-bold disabled:opacity-40 ${
                    currency === cur ? "border-signal bg-signal text-[#0b1b4d]" : "border-white/14 bg-white/6 text-nav-fg hover:bg-white/12"
                  }`}
                >
                  {cur}
                </button>
              ))}
            </div>
          </div>

          {needRef ? (
            <label className="block">
              <span className="sr-only">Référence de la transaction</span>
              <input
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                onKeyDown={onAmountKey}
                disabled={disabled || busy}
                placeholder={`Référence ${PAYMENT_METHOD_LABELS[method]} (ex. MP261117.8842)`}
                className="h-11 w-full rounded-control border border-white/16 short:h-9 bg-white/6 px-3 text-sm text-nav-strong outline-none placeholder:text-nav-muted focus:border-[#fdba74]"
              />
            </label>
          ) : null}

          <div className="grid grid-cols-4 gap-1.5 short:gap-1" aria-label="Pavé numérique">
            {["7", "8", "9"].map((key) => (
              <button key={key} type="button" className={padKey} disabled={disabled || busy} onClick={() => press(key)}>
                {key}
              </button>
            ))}
            <button type="button" className={quickKey} disabled={disabled || busy || reste <= 0} onClick={setExact}>
              Exact
            </button>
            {["4", "5", "6"].map((key) => (
              <button key={key} type="button" className={padKey} disabled={disabled || busy} onClick={() => press(key)}>
                {key}
              </button>
            ))}
            <button type="button" className={quickKey} disabled={disabled || busy} onClick={() => addStep(quickSteps[0]!)}>
              +{currency === "USD" ? "50 $" : "50 000"}
            </button>
            {["1", "2", "3"].map((key) => (
              <button key={key} type="button" className={padKey} disabled={disabled || busy} onClick={() => press(key)}>
                {key}
              </button>
            ))}
            <button type="button" className={quickKey} disabled={disabled || busy} onClick={() => addStep(quickSteps[1]!)}>
              +{currency === "USD" ? "100 $" : "100 000"}
            </button>
            <button type="button" className={padKey} disabled={disabled || busy} onClick={() => press("00")}>
              00
            </button>
            <button type="button" className={padKey} disabled={disabled || busy} onClick={() => press("0")}>
              0
            </button>
            <button type="button" className={padKey} disabled={disabled || busy || currency === "CDF"} onClick={() => press(",")}>
              ,
            </button>
            <button type="button" className={padKey} disabled={disabled || busy} onClick={() => press("back")} aria-label="Effacer le dernier chiffre">
              <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
                <path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9l-6-7z" />
                <path d="M12 9l5 6M17 9l-5 6" />
              </svg>
            </button>
          </div>

          {isCash && covers && changeInCurrency > 0.004 ? (
            <div className="flex items-center justify-between rounded-control border border-[#4ade80]/30 bg-[#4ade80]/12 px-3 py-2.5 short:py-1.5" role="status">
              <span className="text-[0.8125rem] text-[#bbf7d0]">Monnaie à rendre</span>
              <span className="text-lg font-bold text-nav-strong tabular-nums">
                {currency === "USD" ? formatUsd(changeUsd) : formatCdf(changeCdf)}
                <span className="ml-1.5 text-xs font-medium text-[#bbf7d0]">
                  ou {currency === "USD" ? formatCdf(changeCdf) : formatUsd(changeUsd)}
                </span>
              </span>
            </div>
          ) : null}
        </>
      ) : null}

      <button
        type="button"
        onClick={primaryAction}
        disabled={disabled || busy || (!settled && received === "")}
        className="ey-press flex h-14 w-full short:h-11 items-center justify-center gap-2 rounded-panel bg-signal px-4 text-base font-extrabold text-[#0b1b4d] hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45"
      >
        {busy ? <Spinner className="size-4" /> : null}
        <span className="truncate">{ctaLabel}</span>
      </button>
    </div>
  );
}
