import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Button } from "../../components/ui/Button";
import { fetchAvailableFloats } from "../../lib/api/cash-vault";
import type { PosWorkspaceRegister } from "../../lib/api/types";
import { formatCdf, formatUsd } from "../catalog/money";
import { posPanelBodyClassName, posPanelClassName } from "./pos-shell-styles";

type PosOpenSessionPanelProps = {
  register: PosWorkspaceRegister;
  canOpen: boolean;
  busy: boolean;
  onOpen: (payload: {
    openingFloatUsd: number;
    openingFloatCdf: number;
    floatMovementId?: string;
  }) => void;
};

export function PosOpenSessionPanel({ register, canOpen, busy, onOpen }: PosOpenSessionPanelProps) {
  const [floatMovementId, setFloatMovementId] = useState("");
  const [floatUsd, setFloatUsd] = useState("0");
  const [floatCdf, setFloatCdf] = useState("0");

  const floatsQuery = useQuery({
    queryKey: ["available-floats", register.store.id],
    queryFn: () => fetchAvailableFloats(register.store.id),
  });

  useEffect(() => {
    if (!floatMovementId) return;
    const selected = floatsQuery.data?.items.find((item) => item.id === floatMovementId);
    if (!selected) return;
    setFloatUsd(String(selected.amountUsd));
    setFloatCdf(String(selected.amountCdf));
  }, [floatMovementId, floatsQuery.data]);

  return (
    <section className={`mx-auto max-w-xl ${posPanelClassName}`}>
      <header className="border-b border-success/25 bg-gradient-to-br from-emerald-50 via-white to-white px-6 py-5">
        <p className="text-xs font-semibold text-success">Démarrage</p>
        <h2 className="mt-1 text-xl font-bold tracking-tight text-fg-strong">Ouverture de session</h2>
        <p className="mt-2 text-sm leading-relaxed text-fg-muted">
          Déclarez le fond de caisse pour <span className="font-medium text-fg-strong">{register.store.name}</span> (
          {register.code}) avant la première vente. Vous pouvez lier une remise de fond issue du coffre.
        </p>
      </header>
      <form
        className={`space-y-5 ${posPanelBodyClassName}`}
        onSubmit={(event) => {
          event.preventDefault();
          if (!canOpen) {
            return;
          }
          const usd = Number(floatUsd);
          const cdf = Number(floatCdf);
          onOpen({
            openingFloatUsd: Number.isFinite(usd) ? usd : 0,
            openingFloatCdf: Number.isFinite(cdf) ? cdf : 0,
            floatMovementId: floatMovementId || undefined,
          });
        }}
      >
        {(floatsQuery.data?.items.length ?? 0) > 0 ? (
          <label className="block">
            <span className="text-xs font-medium text-fg">Remise de fond coffre (optionnel)</span>
            <select
              className="mt-1.5 w-full rounded-control border border-line-strong px-3 py-2.5 text-sm outline-none focus:border-ink focus:ring-2 focus:ring-focus/20"
              value={floatMovementId}
              onChange={(event) => setFloatMovementId(event.target.value)}
            >
              <option value="">Saisie manuelle</option>
              {floatsQuery.data?.items.map((item) => (
                <option key={item.id} value={item.id}>
                  {formatUsd(item.amountUsd)} / {formatCdf(item.amountCdf)} —{" "}
                  {new Date(item.occurredAt).toLocaleDateString("fr-FR")}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="grid grid-cols-2 gap-4">
          <label className="block">
            <span className="text-xs font-medium text-fg">Fond initial USD</span>
            <input
              name="floatUsd"
              type="number"
              min={0}
              step={0.01}
              value={floatUsd}
              onChange={(event) => setFloatUsd(event.target.value)}
              readOnly={Boolean(floatMovementId)}
              className="mt-1.5 w-full rounded-control border border-line-strong px-3 py-2.5 font-mono text-sm outline-none focus:border-ink focus:ring-2 focus:ring-focus/20 read-only:bg-sunken"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-fg">Fond initial CDF</span>
            <input
              name="floatCdf"
              type="number"
              min={0}
              step={100}
              value={floatCdf}
              onChange={(event) => setFloatCdf(event.target.value)}
              readOnly={Boolean(floatMovementId)}
              className="mt-1.5 w-full rounded-control border border-line-strong px-3 py-2.5 font-mono text-sm outline-none focus:border-ink focus:ring-2 focus:ring-focus/20 read-only:bg-sunken"
            />
          </label>
        </div>
        <Button type="submit" className="w-full py-2.5" disabled={!canOpen || busy}>
          {busy ? "Ouverture…" : "Ouvrir la session de caisse"}
        </Button>
        {!canOpen ? <p className="text-center text-xs text-fg-muted">Permission cash.session requise.</p> : null}
      </form>
    </section>
  );
}
