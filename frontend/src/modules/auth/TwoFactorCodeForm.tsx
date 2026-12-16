import { useState } from "react";
import type { FormEvent } from "react";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { inputClassName } from "../../components/ui/form-styles";

type TwoFactorCodeFormProps = {
  onSubmit: (code: string) => void;
  pending: boolean;
  error: string | null;
  onCancel?: () => void;
  cancelLabel?: string;
  submitLabel?: string;
};

/**
 * Saisie du code de vérification : 6 chiffres de l'application (envoi automatique au sixième),
 * ou, au choix, un code de secours.
 */
export function TwoFactorCodeForm({
  onSubmit,
  pending,
  error,
  onCancel,
  cancelLabel = "Revenir à la connexion",
  submitLabel = "Vérifier",
}: TwoFactorCodeFormProps) {
  const [mode, setMode] = useState<"app" | "recovery">("app");
  const [code, setCode] = useState("");
  // Nouveau message d'erreur : on vide le champ pour la saisie suivante (sans effet, pendant le rendu).
  const [seenError, setSeenError] = useState(error);
  if (error !== seenError) {
    setSeenError(error);
    if (error) {
      setCode("");
    }
  }

  const ready = mode === "app" ? code.length === 6 : code.replace(/[^A-Za-z0-9]/g, "").length === 10;

  function submit(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();
    if (ready && !pending) {
      onSubmit(code);
    }
  }

  function onAppCodeChange(value: string) {
    const digits = value.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    if (digits.length === 6 && !pending) {
      onSubmit(digits);
    }
  }

  function switchMode() {
    setMode((current) => (current === "app" ? "recovery" : "app"));
    setCode("");
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={submit}>
      {error ? <Alert tone="error">{error}</Alert> : null}

      {mode === "app" ? (
        <label className="block" htmlFor="two-factor-code">
          <span className="text-[0.8125rem] font-medium text-fg">Code à 6 chiffres</span>
          <input
            id="two-factor-code"
            key="app"
            autoFocus
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            placeholder="000000"
            value={code}
            onChange={(event) => onAppCodeChange(event.target.value)}
            aria-describedby="two-factor-code-hint"
            className={`${inputClassName} h-14 text-center font-mono text-[1.625rem] tracking-[0.45em] tabular-nums placeholder:text-fg-subtle/50`}
          />
          <span id="two-factor-code-hint" className="mt-1.5 block text-xs text-fg-muted">
            Le code change toutes les 30 secondes. Saisissez celui affiché maintenant.
          </span>
        </label>
      ) : (
        <label className="block" htmlFor="two-factor-recovery">
          <span className="text-[0.8125rem] font-medium text-fg">Code de secours</span>
          <input
            id="two-factor-recovery"
            key="recovery"
            autoFocus
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={13}
            placeholder="XXXXX-XXXXX"
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            aria-describedby="two-factor-recovery-hint"
            className={`${inputClassName} h-14 text-center font-mono text-xl tracking-[0.2em] placeholder:text-fg-subtle/50`}
          />
          <span id="two-factor-recovery-hint" className="mt-1.5 block text-xs text-fg-muted">
            Un des codes imprimés à l&apos;activation. Chaque code ne sert qu&apos;une fois.
          </span>
        </label>
      )}

      <Button type="submit" size="lg" loading={pending} disabled={!ready} className="w-full">
        {pending ? "Vérification…" : submitLabel}
      </Button>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[0.8125rem]">
        <button type="button" onClick={switchMode} className="font-medium text-fg-muted underline-offset-4 hover:text-fg-strong hover:underline">
          {mode === "app" ? "Téléphone indisponible ? Utiliser un code de secours" : "Utiliser l’application d’authentification"}
        </button>
        {onCancel ? (
          <button type="button" onClick={onCancel} className="font-medium text-fg-muted underline-offset-4 hover:text-fg-strong hover:underline">
            {cancelLabel}
          </button>
        ) : null}
      </div>
    </form>
  );
}
