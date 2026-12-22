import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { EyanoLogo } from "../../components/EyanoLogo";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { QrCode } from "../../components/ui/QrCode";
import { inputClassName } from "../../components/ui/form-styles";
import { useToast } from "../../components/ui/Toast";
import {
  disableTwoFactor,
  enableTwoFactor,
  fetchTwoFactorStatus,
  renewRecoveryCodes,
  resolvePostLoginPath,
  startTwoFactorSetup,
} from "../../lib/api/auth";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { canAccessAdmin } from "../../lib/navigation/admin-access";
import type { TwoFactorSetup } from "../../lib/api/types";
import { useBranding } from "../branding/BrandingProvider";
import { useAuth } from "./AuthProvider";
import { TwoFactorRecoveryCodesPrint, type RecoveryCodesPrintPayload } from "./TwoFactorRecoveryCodesPrint";

const STATUS_KEY = ["two-factor-status"];

/**
 * Double authentification du compte connecté : activation guidée (mot de passe, QR code, premier code,
 * codes de secours), puis renouvellement des codes et désactivation si le rôle le permet.
 */
export function TwoFactorPage() {
  const { user, reloadUser, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const statusQuery = useQuery({ queryKey: STATUS_KEY, queryFn: fetchTwoFactorStatus });
  /** Codes de secours tout juste générés : affichés une seule fois. */
  const [freshCodes, setFreshCodes] = useState<string[] | null>(null);

  const status = statusQuery.data;
  const forced = Boolean(user?.twoFactor.required && !user.twoFactor.enabled);
  const from = (location.state as { from?: string } | null)?.from;

  async function finish() {
    setFreshCodes(null);
    await queryClient.invalidateQueries({ queryKey: STATUS_KEY });
    const refreshed = await reloadUser();
    if (forced && refreshed) {
      navigate(resolvePostLoginPath(refreshed, from), { replace: true });
    }
  }

  let body: ReactNode;
  if (freshCodes) {
    body = <RecoveryCodesStep codes={freshCodes} onDone={() => void finish()} />;
  } else if (statusQuery.isLoading || !status) {
    body = statusQuery.isError ? (
      <Alert tone="error">{formatApiErrorMessage(statusQuery.error, "Chargement impossible.")}</Alert>
    ) : (
      <div className="ey-skeleton h-48 rounded-panel" />
    );
  } else if (!status.enabled) {
    body = <SetupFlow onEnabled={setFreshCodes} />;
  } else {
    body = (
      <ManageTwoFactor
        enabledAt={status.enabledAt}
        remaining={status.recoveryCodesRemaining}
        required={status.required}
        onRenewed={setFreshCodes}
        onDisabled={() => void finish()}
      />
    );
  }

  return (
    <div className="flex min-h-dvh flex-col items-center bg-sunken px-4 py-10 sm:py-14">
      <div className="w-full max-w-xl rounded-panel border border-line bg-surface p-6 sm:p-8">
        <EyanoLogo />
        <h1 className="mt-6 font-wide text-[1.75rem] leading-tight font-[650] tracking-[-0.01em] text-fg-strong sm:text-[2rem]">
          Double authentification
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">
          À chaque connexion, en plus du mot de passe, un code à 6 chiffres affiché par votre téléphone. Un mot de passe
          volé ne suffit plus pour entrer.
        </p>

        {forced && !freshCodes ? (
          <div className="mt-5">
            <Alert tone="warning">
              Votre rôle ({user?.role.name}) exige la double authentification. Activez-la pour accéder à Eyano : cela
              prend deux minutes.
            </Alert>
          </div>
        ) : null}

        <div className="mt-6">{body}</div>

        <p className="mt-8 flex flex-wrap justify-center gap-x-4 gap-y-1 border-t border-line pt-5 text-xs text-fg-muted">
          {forced ? (
            <button type="button" onClick={() => void logout()} className="font-medium text-fg hover:text-fg-strong">
              Se déconnecter
            </button>
          ) : canAccessAdmin(user) ? (
            <Link to="/admin" className="font-medium text-fg hover:text-fg-strong">
              Retour à l&apos;administration
            </Link>
          ) : (
            <Link to="/pos" className="font-medium text-fg hover:text-fg-strong">
              Retour à la caisse
            </Link>
          )}
        </p>
      </div>
    </div>
  );
}

/** Activation : 1. mot de passe, 2. QR code et premier code. */
function SetupFlow({ onEnabled }: { onEnabled: (codes: string[]) => void }) {
  const [setup, setSetup] = useState<TwoFactorSetup | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");

  const start = useMutation({
    mutationFn: () => startTwoFactorSetup(password),
    onSuccess: (result) => {
      setSetup(result);
      setPassword("");
    },
  });
  const enable = useMutation({
    mutationFn: () => enableTwoFactor(code),
    onSuccess: (result) => onEnabled(result.recoveryCodes),
    onError: () => setCode(""),
  });

  if (!setup) {
    return (
      <div className="space-y-5">
        <Steps current={1} />
        <div className="rounded-panel border border-line bg-sunken p-4 text-[0.8125rem] leading-relaxed text-fg">
          <p className="font-semibold text-fg-strong">Avant de commencer</p>
          <p className="mt-1">
            Installez sur votre téléphone une application d&apos;authentification gratuite : Google Authenticator,
            Microsoft Authenticator ou une autre. Elle fonctionne sans connexion internet.
          </p>
        </div>
        <form
          className="space-y-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (password) start.mutate();
          }}
        >
          {start.isError ? <Alert tone="error">{formatApiErrorMessage(start.error, "Impossible de commencer.")}</Alert> : null}
          <label className="block" htmlFor="tfa-password">
            <span className="text-[0.8125rem] font-medium text-fg">Votre mot de passe</span>
            <input
              id="tfa-password"
              type="password"
              autoComplete="current-password"
              required
              autoFocus
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className={`${inputClassName} h-11`}
            />
          </label>
          <Button type="submit" size="lg" loading={start.isPending} disabled={!password} className="w-full">
            Continuer
          </Button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <Steps current={2} />
      <div className="grid gap-5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:items-start">
        <div className="mx-auto w-44 rounded-panel border border-line bg-white p-2 sm:mx-0">
          <QrCode value={setup.otpauthUrl} label={`QR code à scanner pour ${setup.issuer}`} className="size-full" />
        </div>
        <div className="space-y-3 text-[0.8125rem] leading-relaxed text-fg">
          <p>
            Dans l&apos;application, touchez <span className="font-semibold text-fg-strong">Ajouter</span> (ou « + »)
            puis <span className="font-semibold text-fg-strong">Scanner un QR code</span>. Le compte apparaît sous le nom{" "}
            <span className="font-semibold text-fg-strong">{setup.issuer}</span>.
          </p>
          <div>
            <p className="text-xs text-fg-muted">Impossible de scanner ? Saisissez cette clé à la main :</p>
            <CopyableValue value={setup.secret} copyValue={setup.secret.replace(/\s/g, "")} label="Copier la clé" />
          </div>
        </div>
      </div>

      <form
        className="space-y-4 border-t border-line pt-5"
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          if (code.length === 6) enable.mutate();
        }}
      >
        {enable.isError ? <Alert tone="error">{formatApiErrorMessage(enable.error, "Code refusé.")}</Alert> : null}
        <label className="block" htmlFor="tfa-first-code">
          <span className="text-[0.8125rem] font-medium text-fg">Code affiché par l&apos;application</span>
          <input
            id="tfa-first-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]*"
            maxLength={6}
            placeholder="000000"
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
            className={`${inputClassName} h-14 text-center font-mono text-[1.625rem] tracking-[0.45em] tabular-nums placeholder:text-fg-subtle/50`}
          />
        </label>
        <Button type="submit" size="lg" loading={enable.isPending} disabled={code.length !== 6} className="w-full">
          Activer la double authentification
        </Button>
      </form>
    </div>
  );
}

/** Codes de secours : montrés une seule fois, à copier, télécharger ou imprimer avant de continuer. */
function RecoveryCodesStep({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const { branding } = useBranding();
  const { user } = useAuth();
  const { pushToast } = useToast();
  const [saved, setSaved] = useState(false);
  const [printPayload, setPrintPayload] = useState<RecoveryCodesPrintPayload | null>(null);
  const text = codes.join("\n");

  function print() {
    setPrintPayload({
      codes,
      holderName: user ? `${user.firstName} ${user.lastName}`.trim() : "",
      holderEmail: user?.email ?? "",
      generatedAt: new Date().toISOString(),
    });
  }

  function download() {
    const header = [
      `Codes de secours ${branding.legalName || "Eyano"}`,
      `Compte : ${user?.email ?? ""}`,
      `Générés le ${new Date().toLocaleString("fr-FR")}`,
      "Chaque code ne sert qu'une fois. Gardez cette liste en lieu sûr, hors du téléphone.",
      "",
    ];
    const blob = new Blob([[...header, ...codes, ""].join("\r\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "codes-de-secours-eyano.txt";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      pushToast({ tone: "success", message: "Codes copiés." });
    } catch {
      pushToast({ tone: "error", message: "Copie impossible : notez les codes à la main." });
    }
  }

  return (
    <div className="space-y-5">
      {printPayload ? <TwoFactorRecoveryCodesPrint payload={printPayload} onPrinted={() => setPrintPayload(null)} /> : null}
      <Steps current={3} />
      <Alert tone="success">La double authentification est activée.</Alert>
      <div>
        <p className="text-[0.9375rem] font-semibold text-fg-strong">Vos codes de secours</p>
        <p className="mt-1 text-[0.8125rem] leading-relaxed text-fg-muted">
          Si vous perdez votre téléphone, chacun de ces codes remplace une fois le code de l&apos;application. Ils ne
          seront plus jamais affichés : imprimez-les ou téléchargez-les maintenant et rangez-les hors du téléphone.
        </p>
      </div>
      <ol className="grid grid-cols-2 gap-x-6 gap-y-2 rounded-panel border border-line bg-sunken px-5 py-4 font-mono text-[0.9375rem] tracking-[0.06em] text-fg-strong">
        {codes.map((code, index) => (
          <li key={code} className="flex items-baseline gap-2.5">
            <span className="w-5 text-right text-xs text-fg-subtle">{index + 1}.</span>
            {code}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={download}>
          Télécharger (.txt)
        </Button>
        <Button variant="secondary" onClick={() => void copy()}>
          Copier
        </Button>
        <Button variant="quiet" onClick={print}>
          Imprimer
        </Button>
      </div>
      <label className="flex items-start gap-2.5 text-[0.8125rem] text-fg">
        <input type="checkbox" checked={saved} onChange={(event) => setSaved(event.target.checked)} className="mt-0.5 size-4 accent-[var(--ey-ink)]" />
        J&apos;ai rangé ces codes en lieu sûr.
      </label>
      <Button size="lg" disabled={!saved} onClick={onDone} className="w-full">
        Terminer
      </Button>
    </div>
  );
}

function ManageTwoFactor(props: {
  enabledAt: string | null;
  remaining: number;
  required: boolean;
  onRenewed: (codes: string[]) => void;
  onDisabled: () => void;
}) {
  const [renewCode, setRenewCode] = useState("");
  const [disablePassword, setDisablePassword] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const { pushToast } = useToast();

  const renew = useMutation({
    mutationFn: () => renewRecoveryCodes(renewCode),
    onSuccess: (result) => props.onRenewed(result.recoveryCodes),
    onError: () => setRenewCode(""),
  });
  const disable = useMutation({
    mutationFn: () => disableTwoFactor(disablePassword, disableCode),
    onSuccess: () => {
      pushToast({ tone: "success", message: "Double authentification désactivée." });
      props.onDisabled();
    },
    onError: () => setDisableCode(""),
  });

  const enabledLabel = props.enabledAt
    ? new Date(props.enabledAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" })
    : null;
  const low = props.remaining <= 3;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 rounded-panel border border-success/25 bg-success-soft px-4 py-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-success text-white" aria-hidden>
          <svg className="size-5" viewBox="0 0 24 24" fill="none">
            <path d="M6 12.5l4 4 8-9" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <div className="text-[0.8125rem]">
          <p className="font-semibold text-success">Activée{enabledLabel ? ` depuis le ${enabledLabel}` : ""}</p>
          <p className="text-fg">
            {props.remaining} code{props.remaining > 1 ? "s" : ""} de secours restant{props.remaining > 1 ? "s" : ""}
            {props.required ? " · obligatoire pour votre rôle" : ""}
          </p>
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="text-[0.9375rem] font-semibold text-fg-strong">Nouveaux codes de secours</h2>
        {low ? (
          <Alert tone="warning">
            Il vous reste peu de codes de secours. Générez-en de nouveaux pour ne pas risquer d&apos;être bloqué.
          </Alert>
        ) : (
          <p className="text-[0.8125rem] text-fg-muted">
            Les anciens codes cessent de fonctionner. Confirmez avec le code actuel de l&apos;application.
          </p>
        )}
        {renew.isError ? <Alert tone="error">{formatApiErrorMessage(renew.error, "Code refusé.")}</Alert> : null}
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(event: FormEvent) => {
            event.preventDefault();
            if (renewCode.length === 6) renew.mutate();
          }}
        >
          <CodeInput id="tfa-renew-code" value={renewCode} onChange={setRenewCode} />
          <Button type="submit" variant="secondary" loading={renew.isPending} disabled={renewCode.length !== 6}>
            Générer de nouveaux codes
          </Button>
        </form>
      </section>

      {props.required ? null : (
        <section className="space-y-3 border-t border-line pt-5">
          <h2 className="text-[0.9375rem] font-semibold text-fg-strong">Désactiver</h2>
          <p className="text-[0.8125rem] text-fg-muted">
            Votre compte ne sera plus protégé que par le mot de passe.
          </p>
          {disable.isError ? (
            <Alert tone="error">{formatApiErrorMessage(disable.error, "Désactivation impossible.")}</Alert>
          ) : null}
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(event: FormEvent) => {
              event.preventDefault();
              if (disablePassword && disableCode.length >= 6) disable.mutate();
            }}
          >
            <label className="block min-w-48 flex-1" htmlFor="tfa-disable-password">
              <span className="text-[0.8125rem] font-medium text-fg">Mot de passe</span>
              <input
                id="tfa-disable-password"
                type="password"
                autoComplete="current-password"
                value={disablePassword}
                onChange={(event) => setDisablePassword(event.target.value)}
                className={inputClassName}
              />
            </label>
            <CodeInput id="tfa-disable-code" value={disableCode} onChange={setDisableCode} />
            <Button
              type="submit"
              variant="danger"
              loading={disable.isPending}
              disabled={!disablePassword || disableCode.length !== 6}
            >
              Désactiver
            </Button>
          </form>
        </section>
      )}
    </div>
  );
}

function CodeInput({ id, value, onChange }: { id: string; value: string; onChange: (next: string) => void }) {
  return (
    <label className="block w-36" htmlFor={id}>
      <span className="text-[0.8125rem] font-medium text-fg">Code à 6 chiffres</span>
      <input
        id={id}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={6}
        placeholder="000000"
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, "").slice(0, 6))}
        className={`${inputClassName} text-center font-mono tracking-[0.3em] tabular-nums placeholder:text-fg-subtle/50`}
      />
    </label>
  );
}

function CopyableValue({ value, copyValue, label }: { value: string; copyValue: string; label: string }) {
  const { pushToast } = useToast();
  return (
    <div className="mt-1 flex items-center gap-2">
      <code className="min-w-0 flex-1 rounded-control border border-line bg-sunken px-3 py-2 font-mono text-[0.8125rem] tracking-[0.08em] break-all text-fg-strong">
        {value}
      </code>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => {
          void navigator.clipboard
            .writeText(copyValue)
            .then(() => pushToast({ tone: "success", message: "Clé copiée." }))
            .catch(() => pushToast({ tone: "error", message: "Copie impossible : recopiez la clé." }));
        }}
      >
        {label}
      </Button>
    </div>
  );
}

const STEP_LABELS = ["Identité", "Application", "Codes de secours"];

function Steps({ current }: { current: 1 | 2 | 3 }) {
  return (
    <ol className="flex gap-2" aria-label={`Étape ${current} sur 3`}>
      {STEP_LABELS.map((label, index) => {
        const step = index + 1;
        const state = step < current ? "done" : step === current ? "current" : "todo";
        return (
          <li key={label} className="flex-1" aria-current={state === "current" ? "step" : undefined}>
            <span
              className={`block h-1 rounded-full ${state === "todo" ? "bg-line" : state === "done" ? "bg-success" : "bg-ink"}`}
            />
            <span className={`mt-1.5 block text-xs ${state === "current" ? "font-semibold text-fg-strong" : "text-fg-muted"}`}>
              {step}. {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
