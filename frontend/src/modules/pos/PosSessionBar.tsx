import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { PosWorkspaceRegister } from "../../lib/api/types";
import { POS_BAR_SLOT_ID } from "./pos-bar";

type StoreLabel = { name: string; city?: string | null; code?: string } | null;

type PosSessionBarProps = {
  storeLabel: StoreLabel;
  registers: PosWorkspaceRegister[];
  registerId: string;
  storeLocked: boolean;
  onRegisterChange: (registerId: string) => void;
  sessionOpen: boolean;
  /** Heure d'ouverture de la session en cours (ISO). */
  sessionOpenedAt?: string | null;
  /** Actions de caisse (rapport, dépenses, menu session, clôture). */
  actions: ReactNode;
};

/**
 * Barre de caisse insérée dans l'en-tête marine du POS : boutique, terminal,
 * état de la session et actions. Rendue dans l'emplacement prévu par PosLayout.
 */
export function PosSessionBar(props: PosSessionBarProps) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setSlot(document.getElementById(POS_BAR_SLOT_ID));
  }, []);

  if (!slot) {
    return null;
  }

  const active = props.registers.find((row) => row.id === props.registerId);
  const openedAt = props.sessionOpenedAt
    ? new Date(props.sessionOpenedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })
    : null;

  return createPortal(
    <>
      {/* Le nom complet de la boutique prime : il ne se raccourcit que si la barre manque vraiment de place. */}
      <div className="min-w-[9rem] max-w-[30rem] shrink leading-tight">
        <p
          className="line-clamp-2 font-wide text-sm leading-tight font-[650] break-words text-nav-strong min-[1500px]:text-base"
          title={props.storeLabel?.name ?? undefined}
        >
          {props.storeLabel?.name ?? "Caisse"}
        </p>
        {props.storeLocked || props.registers.length <= 1 ? (
          <p className="truncate text-xs text-nav-muted">
            {active ? active.name : props.storeLabel?.city ?? "Point de vente"}
          </p>
        ) : (
          <label className="flex items-center gap-1 text-xs text-nav-muted">
            <span className="sr-only">Terminal de caisse</span>
            <select
              value={props.registerId}
              onChange={(event) => props.onRegisterChange(event.target.value)}
              className="max-w-[15rem] cursor-pointer truncate rounded bg-transparent py-0.5 pr-1 text-xs font-medium text-nav-fg outline-none hover:text-nav-strong focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              {props.registers.map((register) => (
                <option key={register.id} value={register.id} className="bg-surface text-fg-strong">
                  {register.store.name} · {register.name}
                  {register.openSession ? " · ouverte" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <span
        className={`hidden shrink-0 items-center gap-2 rounded-full px-3 py-1.5 text-[0.8125rem] font-medium min-[1800px]:inline-flex ${
          props.sessionOpen ? "bg-success-soft text-success" : "bg-nav-hover text-nav-fg"
        }`}
        role="status"
      >
        <span
          className={`size-2 rounded-full ${props.sessionOpen ? "bg-[#4ade80] shadow-[0_0_0_3px_rgb(74_222_128/0.2)]" : "bg-nav-muted"}`}
          aria-hidden
        />
        {props.sessionOpen ? (openedAt ? `Session ouverte depuis ${openedAt}` : "Session ouverte") : "Session fermée"}
      </span>
      <div className="min-w-0 flex-1" />
      <div className="flex shrink-0 items-center gap-2">{props.actions}</div>
    </>,
    slot,
  );
}
