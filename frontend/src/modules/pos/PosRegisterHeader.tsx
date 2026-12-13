import type { ReactNode } from "react";
import { StatusBadge } from "../../components/StatusBadge";
import { formatCdfPerUsd } from "../../lib/money/exchange-rate-defaults";
import type { PosWorkspaceRegister } from "../../lib/api/types";
import { posPanelClassName } from "./pos-shell-styles";

type PosRegisterHeaderProps = {
  storeLabel: { name: string; city: string | null } | null;
  encaissementRate: number;
  sessionOpen: boolean;
  registers: PosWorkspaceRegister[];
  registerId: string;
  storeLocked: boolean;
  onRegisterChange: (id: string) => void;
  actions: ReactNode;
};

export function PosRegisterHeader({
  storeLabel,
  encaissementRate,
  sessionOpen,
  registers,
  registerId,
  storeLocked,
  onRegisterChange,
  actions,
}: PosRegisterHeaderProps) {
  const activeRegister = registers.find((row) => row.id === registerId);

  return (
    <section className={posPanelClassName}>
      <div className="ey-nav-ink relative overflow-hidden bg-nav px-5 py-5 text-nav-fg sm:px-6">
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="text-[0.8125rem] font-medium text-nav-muted">Point de vente</p>
            <h1 className="mt-1 font-wide text-[1.75rem] leading-tight font-[650] tracking-[-0.01em] text-nav-strong sm:text-[2rem]">
              Caisse et encaissement
            </h1>
            <p className="mt-1.5 text-sm text-nav-fg">
              {storeLabel ? (
                <>
                  <span className="font-semibold text-nav-strong">{storeLabel.name}</span>
                  {storeLabel.city ? <span className="text-nav-muted">, {storeLabel.city}</span> : null}
                </>
              ) : (
                "Sélectionnez une caisse"
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <StatusBadge
              label={sessionOpen ? "Session ouverte" : "Session fermée"}
              tone={sessionOpen ? "success" : "neutral"}
            />
            <span className="rounded-control border border-nav-line bg-nav-hover px-3 py-1.5 text-[0.8125rem] text-nav-fg tabular-nums">
              1 USD = <strong className="font-semibold text-nav-strong">{formatCdfPerUsd(encaissementRate)}</strong> CDF
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-3 border-b border-line bg-sunken px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-6">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-fg-muted">Terminal</span>
          {activeRegister ? (
            storeLocked ? (
              <span className="inline-flex items-center gap-1.5 rounded-control border border-line bg-surface px-3 py-2 text-xs font-medium text-fg-strong">
                {activeRegister.store.name} ({activeRegister.store.code}) — {activeRegister.code}
              </span>
            ) : (
              <select
                id="pos-register"
                className="max-w-full rounded-control border border-line-strong bg-surface px-3 py-2 text-xs font-medium text-fg-strong"
                value={registerId}
                onChange={(event) => onRegisterChange(event.target.value)}
              >
                {registers.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.store.name} ({row.store.code}) — {row.code}
                    {row.openSession ? " · ouverte" : ""}
                  </option>
                ))}
              </select>
            )
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">{actions}</div>
      </div>
    </section>
  );
}

// fix typo motionicle -> div in file