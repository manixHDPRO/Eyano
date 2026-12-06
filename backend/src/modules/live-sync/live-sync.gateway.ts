import { Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { UserStatus } from "@prisma/client";
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import type { Server, Socket } from "socket.io";
import { buildSocketCorsOptions } from "../../common/http/cors-options";
import { PrismaService } from "../../prisma/prisma.service";
import { isAccessTokenStaleForPasswordChange } from "../auth/access-token-lifecycle";
import { JwtTokenService } from "../auth/jwt-token.service";
import { LIVE_SYNC_SESSION_WATCH_MS } from "./live-sync.constants";
import { LiveSyncService } from "./live-sync.service";

@WebSocketGateway({
  namespace: "/live-sync",
  cors: buildSocketCorsOptions({
    nodeEnv: process.env.NODE_ENV ?? "development",
    corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:5173",
  }),
})
export class LiveSyncGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(LiveSyncGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly liveSync: LiveSyncService,
    private readonly jwt: JwtTokenService,
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  afterInit(server: Server): void {
    this.liveSync.attachServer(server);
    const corsOrigin = this.config.get<string>("CORS_ORIGIN", "http://localhost:5173");
    this.logger.log(`Passerelle live-sync prête (origines CORS : ${corsOrigin})`);
  }

  handleConnection(client: Socket): void {
    void this.authenticateConnection(client);
  }

  private async authenticateConnection(client: Socket): Promise<void> {
    const token = extractHandshakeToken(client);
    if (!token) {
      client.disconnect(true);
      return;
    }
    try {
      const payload = this.jwt.verify(token);
      const user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, status: true, passwordChangedAt: true, lockedUntil: true },
      });
      if (!user || user.status !== UserStatus.ACTIVE) {
        client.disconnect(true);
        return;
      }
      if (user.lockedUntil !== null && user.lockedUntil.getTime() > Date.now()) {
        client.disconnect(true);
        return;
      }
      if (isAccessTokenStaleForPasswordChange(payload.iat, user.passwordChangedAt)) {
        client.disconnect(true);
        return;
      }
      client.data.userId = payload.sub;
      client.data.tokenIssuedAt = payload.iat;
      this.liveSync.trackConnection(payload.sub, client);
      this.startSessionWatch(client, payload.sub, payload.iat);
    } catch {
      client.disconnect(true);
    }
  }

  handleDisconnect(client: Socket): void {
    const userId = typeof client.data.userId === "string" ? client.data.userId : undefined;
    if (userId) {
      this.liveSync.untrackConnection(userId, client);
    }
    this.logger.verbose(`Client live-sync déconnecté (${userId ?? "anonymous"})`);
  }

  private startSessionWatch(client: Socket, userId: string, tokenIssuedAt: number): void {
    const timer = setInterval(() => {
      void this.ensureSessionStillValid(client, userId, tokenIssuedAt);
    }, LIVE_SYNC_SESSION_WATCH_MS);
    client.once("disconnect", () => clearInterval(timer));
  }

  private async ensureSessionStillValid(client: Socket, userId: string, tokenIssuedAt: number): Promise<void> {
    if (!client.connected) {
      return;
    }
    try {
      const user = await this.prisma.user.findUnique({
        where: { id: userId },
        select: { id: true, status: true, passwordChangedAt: true, lockedUntil: true },
      });
      if (
        !user ||
        user.status !== UserStatus.ACTIVE ||
        (user.lockedUntil !== null && user.lockedUntil.getTime() > Date.now()) ||
        isAccessTokenStaleForPasswordChange(tokenIssuedAt, user.passwordChangedAt)
      ) {
        client.disconnect(true);
        this.liveSync.untrackConnection(userId, client);
      }
    } catch {
      client.disconnect(true);
      this.liveSync.untrackConnection(userId, client);
    }
  }
}

function extractHandshakeToken(client: Socket): string | undefined {
  const auth = client.handshake.auth;
  if (typeof auth?.token === "string" && auth.token.length > 0) {
    return auth.token;
  }
  const header = client.handshake.headers.authorization;
  if (typeof header === "string") {
    const [scheme, token] = header.split(" ");
    if (scheme === "Bearer" && token) {
      return token;
    }
  }
  return undefined;
}