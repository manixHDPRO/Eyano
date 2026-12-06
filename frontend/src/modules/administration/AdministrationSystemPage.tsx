import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { StatusBadge } from "../../components/StatusBadge";
import { Alert } from "../../components/ui/Alert";
import { Button } from "../../components/ui/Button";
import { useToast } from "../../components/ui/Toast";
import { ApiError } from "../../lib/api/errors";
import { formatApiErrorMessage } from "../../lib/api/errors";
import { fetchHealth } from "../../lib/api/health";
import { fetchSettings, runDatabaseBackup, type BackupStatusSnapshot } from "../../lib/api/settings";
import { hasPermission } from "../../lib/auth/permissions";
import { useAuth } from "../auth/AuthProvider";

export function AdministrationSystemPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const canRunBackup = hasPermission(user, "settings.update_critical");

  const healthQuery = useQuery({
    queryKey: ["health"],
    queryFn: fetchHealth,
    refetchInterval: 60_000,
  });

  const settingsQuery = useQuery({
    queryKey: ["settings"],
    queryFn: fetchSettings,
  });

  const backup = settingsQuery.data?.backup ?? null;

  const apiTone =
    healthQuery.data?.status === "ok" ? "success" : healthQuery.isError ? "warning" : "neutral";

  const apiLabel = healthQuery.isLoading
    ? "Vérification…"
    : healthQuery.isError
      ? healthQuery.error instanceof ApiError
        ? healthQuery.error.message
        : "API injoignable"
      : healthQuery.data?.status === "ok"
        ? `API v${healthQuery.data.version}`
        : "API dégradée";

  const backupMutation = useMutation({
    mutationFn: runDatabaseBackup,
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ["settings"] });
      pushToast({
        tone: "success",
        message: `Sauvegarde créée : ${result.fileName}`,
      });
    },
    onError: (error) => {
      pushToast({ tone: "error", message: formatApiErrorMessage(error, "Sauvegarde impossible.") });
    },
  });

  const settingsError = settingsQuery.isError
    ? formatApiErrorMessage(settingsQuery.error, "Impossible de lire l’état des sauvegardes.")
    : null;

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        État du serveur Eyano et sauvegardes PostgreSQL (fichiers compressés, rétention 30 jours).
      </p>

      {settingsError ? <Alert tone="error">{settingsError}</Alert> : null}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-semibold text-slate-900">Santé technique</h2>
        <p className="mt-0.5 text-xs text-slate-500">Vérification automatique toutes les 60 secondes sur cette page.</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <StatusBadge label={apiLabel} tone={apiTone} />
          {healthQuery.data?.database.status === "up" ? (
            <span className="text-sm text-slate-600">
              PostgreSQL — <span className="font-mono tabular-nums">{healthQuery.data.database.latencyMs ?? "—"} ms</span>
            </span>
          ) : healthQuery.data?.database.status === "down" ? (
            <span className="text-sm font-medium text-red-700">Base de données injoignable</span>
          ) : null}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Sauvegarde PostgreSQL</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Dump compressé (.sql.gz). En production, complétez avec le cron <code className="font-mono text-[11px]">backup-postgres.sh</code>.
            </p>
          </div>
          {canRunBackup ? (
            <Button
              type="button"
              disabled={backupMutation.isPending}
              onClick={() => backupMutation.mutate()}
            >
              {backupMutation.isPending ? "Sauvegarde en cours…" : "Lancer une sauvegarde"}
            </Button>
          ) : null}
        </div>
        <div className="mt-4">
          <BackupStatusPanel backup={backup} loading={settingsQuery.isLoading} />
        </div>
        {!canRunBackup ? (
          <p className="mt-3 text-xs text-slate-500">
            Seuls les profils avec permission « paramètres critiques » peuvent lancer une sauvegarde manuelle.
          </p>
        ) : null}
      </section>
    </div>
  );
}

function BackupStatusPanel({ backup, loading }: { backup: BackupStatusSnapshot | null; loading: boolean }) {
  if (loading) {
    return <p className="text-sm text-slate-500">Lecture de l’état…</p>;
  }

  if (!backup) {
    return (
      <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
        Aucune sauvegarde enregistrée pour l’instant. Lancez une sauvegarde manuelle ou configurez{" "}
        <code className="font-mono text-xs">BACKUP_STATUS_FILE</code> sur le VPS après le cron.
      </div>
    );
  }

  const tone = backup.stale
    ? "border-amber-200 bg-amber-50 text-amber-900"
    : "border-emerald-200 bg-emerald-50 text-emerald-900";

  return (
    <div className={`rounded-lg border px-4 py-3 text-sm ${tone}`}>
      <p className="font-semibold">Dernière sauvegarde réussie</p>
      <p className="mt-1">
        {backup.lastSuccessAt
          ? new Date(backup.lastSuccessAt).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })
          : "—"}
        {backup.lastFile ? (
          <>
            {" "}
            · fichier <span className="font-mono text-xs">{backup.lastFile}</span>
          </>
        ) : null}
      </p>
      {backup.stale ? (
        <p className="mt-1 text-amber-800">Alerte : aucune sauvegarde récente (plus de 36 h).</p>
      ) : null}
    </div>
  );
}