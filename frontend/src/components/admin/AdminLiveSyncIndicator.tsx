import { useLiveSyncConnection } from "../../lib/live-sync/use-live-sync-connection";

export function AdminLiveSyncIndicator() {
  const connected = useLiveSyncConnection();

  return (
    <span
      className={`hidden items-center gap-1.5 text-[0.8125rem] font-medium sm:inline-flex ${
        connected ? "text-success" : "text-warn"
      }`}
      title={
        connected
          ? "Les écrans se mettent à jour automatiquement dès qu’un autre poste modifie les données."
          : "Connexion temps réel en cours ou indisponible : un rafraîchissement automatique de secours est actif."
      }
      role="status"
      aria-live="polite"
    >
      <span className="relative flex size-2 shrink-0" aria-hidden>
        {connected ? (
          <span className="absolute inset-0 animate-ping rounded-full bg-success/40 [animation-duration:2.4s] motion-reduce:hidden" />
        ) : null}
        <span className={`relative size-2 rounded-full ${connected ? "bg-success" : "bg-warn"}`} />
      </span>
      <span className="hidden lg:inline">{connected ? "Synchronisé" : "Reconnexion…"}</span>
    </span>
  );
}
