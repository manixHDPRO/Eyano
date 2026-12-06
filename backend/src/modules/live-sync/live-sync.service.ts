import { Injectable, Logger } from "@nestjs/common";
import type { Server, Socket } from "socket.io";
import type { LiveSyncInvalidatePayload, LiveSyncQueryRoot } from "./live-sync.types";
import { LIVE_SYNC_EVENT } from "./live-sync.types";

@Injectable()
export class LiveSyncService {
  private readonly logger = new Logger(LiveSyncService.name);
  private server: Server | null = null;
  private readonly socketsByUser = new Map<string, Set<Socket>>();

  attachServer(server: Server): void {
    this.server = server;
  }

  trackConnection(userId: string, client: Socket): void {
    let sockets = this.socketsByUser.get(userId);
    if (!sockets) {
      sockets = new Set();
      this.socketsByUser.set(userId, sockets);
    }
    sockets.add(client);
  }

  untrackConnection(userId: string, client: Socket): void {
    const sockets = this.socketsByUser.get(userId);
    if (!sockets) {
      return;
    }
    sockets.delete(client);
    if (sockets.size === 0) {
      this.socketsByUser.delete(userId);
    }
  }

  /** Coupe toutes les connexions live-sync d'un utilisateur (désactivation, verrouillage, etc.). */
  disconnectUserSessions(userId: string): void {
    const sockets = this.socketsByUser.get(userId);
    if (!sockets || sockets.size === 0) {
      return;
    }
    const copies = [...sockets];
    for (const client of copies) {
      client.disconnect(true);
    }
    this.socketsByUser.delete(userId);
    this.logger.debug(`live-sync : ${copies.length} connexion(s) coupée(s) pour l'utilisateur ${userId}`);
  }

  broadcastInvalidation(keys: LiveSyncQueryRoot[]): void {
    if (!this.server || keys.length === 0) {
      return;
    }
    const payload: LiveSyncInvalidatePayload = {
      keys,
      at: new Date().toISOString(),
    };
    this.server.emit(LIVE_SYNC_EVENT, payload);
    this.logger.debug(`live-sync invalidate (${keys.join(", ")})`);
  }
}