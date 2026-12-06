import { createWriteStream } from "node:fs";
import { mkdir, readdir, stat, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { finished } from "node:stream/promises";
import { createGzip } from "node:zlib";
import { HttpStatus, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { ApiException } from "../exceptions/api.exception";
import { readBackupStatus, resolveBackupStatusFilePath, type BackupStatusSnapshot } from "./backup-status";

const RETENTION_DAYS = 30;

export type BackupRunResult = {
  fileName: string;
  filePath: string;
  lastSuccessAt: string;
  backup: BackupStatusSnapshot;
};

@Injectable()
export class PostgresBackupService {
  constructor(private readonly config: ConfigService) {}

  async runManualBackup(): Promise<BackupRunResult> {
    const databaseUrl = process.env.DATABASE_URL?.trim();
    if (!databaseUrl) {
      throw new ApiException(
        "BACKUP_DATABASE_URL_MISSING",
        "DATABASE_URL n’est pas configuré sur le serveur.",
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    const backupDir = this.resolveBackupDir();
    await mkdir(backupDir, { recursive: true });

    const stamp = formatBackupStamp();
    const fileName = `eyano_${stamp}.sql.gz`;
    const filePath = join(backupDir, fileName);

    try {
      await dumpDatabaseToGzip(databaseUrl, filePath);
    } catch (error) {
      await unlink(filePath).catch(() => undefined);
      const message = error instanceof Error ? error.message : "Échec de pg_dump.";
      throw new ApiException("BACKUP_FAILED", message, HttpStatus.INTERNAL_SERVER_ERROR);
    }

    await pruneOldBackups(backupDir);

    const lastSuccessAt = new Date().toISOString();
    const statusFile = this.resolveStatusFile(backupDir);
    await writeFile(statusFile, JSON.stringify({ lastSuccessAt, lastFile: fileName }), "utf8");

    const backup = readBackupStatus(statusFile);
    if (!backup) {
      throw new ApiException(
        "BACKUP_STATUS_WRITE_FAILED",
        "Sauvegarde créée mais impossible de lire l’état.",
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }

    return { fileName, filePath, lastSuccessAt, backup };
  }

  private resolveBackupDir(): string {
    const configured = this.config.get<string>("app.backupDir", "")?.trim();
    if (configured) {
      return configured;
    }
    return join(process.cwd(), "data", "backups");
  }

  private resolveStatusFile(backupDir: string): string {
    return resolveBackupStatusFilePath({
      backupDir,
      statusFile: this.config.get<string>("app.backupStatusFile", ""),
    });
  }
}

async function dumpDatabaseToGzip(databaseUrl: string, outputPath: string): Promise<void> {
  const child = spawn("pg_dump", [databaseUrl], {
    stdio: ["ignore", "pipe", "pipe"],
    env: process.env,
  });

  const gzip = createGzip();
  const file = createWriteStream(outputPath);
  child.stdout.pipe(gzip).pipe(file);

  const stderrChunks: Buffer[] = [];
  child.stderr.on("data", (chunk: Buffer) => stderrChunks.push(chunk));

  const exitCode = await new Promise<number>((resolve, reject) => {
    child.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") {
        reject(
          new Error(
            "pg_dump introuvable. Installez les outils PostgreSQL ou lancez la sauvegarde via le script cron du VPS.",
          ),
        );
        return;
      }
      reject(error);
    });
    child.on("close", resolve);
  });

  await finished(file);

  if (exitCode !== 0) {
    const detail = Buffer.concat(stderrChunks).toString("utf8").trim();
    throw new Error(detail || `pg_dump a quitté avec le code ${exitCode}.`);
  }
}

async function pruneOldBackups(backupDir: string): Promise<void> {
  const maxAgeMs = RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const now = Date.now();
  let entries: string[];
  try {
    entries = await readdir(backupDir);
  } catch {
    return;
  }

  await Promise.all(
    entries
      .filter((name) => name.startsWith("eyano_") && name.endsWith(".sql.gz"))
      .map(async (name) => {
        const fullPath = join(backupDir, name);
        const info = await stat(fullPath);
        if (now - info.mtimeMs > maxAgeMs) {
          await unlink(fullPath).catch(() => undefined);
        }
      }),
  );
}

function formatBackupStamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}_${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;
}