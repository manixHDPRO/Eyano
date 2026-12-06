import { INestApplication } from "@nestjs/common";
import { UserStatus } from "@prisma/client";
import request from "supertest";
import { io, type Socket } from "socket.io-client";
import { hashPassword } from "../src/common/crypto/argon2";
import { PrismaService } from "../src/prisma/prisma.service";
import { LiveSyncService } from "../src/modules/live-sync/live-sync.service";
import { LIVE_SYNC_EVENT, type LiveSyncInvalidatePayload } from "../src/modules/live-sync/live-sync.types";
import { createListeningApp, listeningPort } from "./app.helper";

const PASSWORD = "Test_Eyano_LsRevoke_L3";
const ALLOWED_ORIGIN = process.env.CORS_ORIGIN?.split(",")[0]?.trim() ?? "http://localhost:5173";

function liveSyncUrl(port: number): string {
  return `http://127.0.0.1:${port}/live-sync`;
}

function openLiveSyncSocket(port: number, token: string): Socket {
  return io(liveSyncUrl(port), {
    path: "/socket.io",
    transports: ["websocket"],
    reconnection: false,
    timeout: 4_000,
    auth: { token },
    extraHeaders: { Origin: ALLOWED_ORIGIN },
  });
}

async function loginToken(app: INestApplication, email: string, password = PASSWORD): Promise<string> {
  const response = await request(app.getHttpServer())
    .post("/api/v1/auth/login")
    .send({ email, password })
    .expect(200);
  return response.body.accessToken as string;
}

async function waitForConnected(socket: Socket, ms = 4_000): Promise<void> {
  if (socket.connected) {
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Connexion WebSocket attendue.")), ms);
    socket.once("connect", () => {
      clearTimeout(timer);
      resolve();
    });
    socket.once("connect_error", () => {
      clearTimeout(timer);
      reject(new Error("Connexion WebSocket refusée."));
    });
  });
  await new Promise((resolve) => setTimeout(resolve, 400));
}

async function waitForDisconnected(socket: Socket, ms = 5_000): Promise<void> {
  if (!socket.connected) {
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Déconnexion WebSocket attendue.")), ms);
    socket.once("disconnect", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function waitForStableNoConnection(socket: Socket): Promise<void> {
  await waitForConnected(socket).catch(() => undefined);
  await new Promise((resolve) => setTimeout(resolve, 1_500));
  expect(socket.connected).toBe(false);
}

describe("Live Sync — révocation WebSocket (LOT 3)", () => {
  jest.setTimeout(90_000);
  let app: INestApplication;
  let port: number;
  let prisma: PrismaService;
  const suffix = `${Date.now()}`;
  let adminEmail = "";
  let victimEmail = "";
  let victimId = "";
  let adminId = "";
  let observerEmail = "";
  const cleanupUsers: string[] = [];

  beforeAll(async () => {
    app = await createListeningApp();
    port = listeningPort(app);
    prisma = app.get(PrismaService);
    const passwordHash = await hashPassword(PASSWORD);
    const [adminRole, cashierRole] = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { code: "CENTRAL_ADMIN" } }),
      prisma.role.findUniqueOrThrow({ where: { code: "CASHIER" } }),
    ]);

    const admin = await prisma.user.create({
      data: {
        email: `ls3.admin.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Admin",
        lastName: "LS3",
        status: UserStatus.ACTIVE,
        roleId: adminRole.id,
      },
    });
    const victim = await prisma.user.create({
      data: {
        email: `ls3.victim.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Victime",
        lastName: "LS3",
        status: UserStatus.ACTIVE,
        roleId: cashierRole.id,
      },
    });
    const observer = await prisma.user.create({
      data: {
        email: `ls3.observer.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Observateur",
        lastName: "LS3",
        status: UserStatus.ACTIVE,
        roleId: cashierRole.id,
      },
    });
    adminEmail = admin.email;
    adminId = admin.id;
    victimEmail = victim.email;
    victimId = victim.id;
    observerEmail = observer.email;
    cleanupUsers.push(admin.id, victim.id, observer.id);
  });

  afterAll(async () => {
    if (cleanupUsers.length > 0) {
      await prisma.refreshToken.deleteMany({ where: { userId: { in: cleanupUsers } } });
      await prisma.loginHistory.deleteMany({ where: { userId: { in: cleanupUsers } } });
      await prisma.user.deleteMany({ where: { id: { in: cleanupUsers } } });
    }
    await app.close();
  });

  async function restoreVictimActive(): Promise<void> {
    await prisma.user.update({
      where: { id: victimId },
      data: {
        status: UserStatus.ACTIVE,
        failedLoginCount: 0,
        lockedUntil: null,
        passwordHash: await hashPassword(PASSWORD),
        passwordChangedAt: null,
      },
    });
  }

  it("T1 — désactivation admin : connexion WebSocket coupée", async () => {
    await restoreVictimActive();
    const token = await loginToken(app, victimEmail);
    const socket = openLiveSyncSocket(port, token);
    try {
      await waitForConnected(socket);
      const adminToken = await loginToken(app, adminEmail);

      await request(app.getHttpServer())
        .post(`/api/v1/users/${victimId}/deactivate`)
        .set("Authorization", `Bearer ${adminToken}`)
        .expect(200);

      await waitForDisconnected(socket);
    } finally {
      socket.close();
      await restoreVictimActive();
    }
  });

  it("T2 — plusieurs connexions : toutes coupées à la désactivation", async () => {
    await restoreVictimActive();
    const token = await loginToken(app, victimEmail);
    const socketA = openLiveSyncSocket(port, token);
    const socketB = openLiveSyncSocket(port, token);
    try {
      await Promise.all([waitForConnected(socketA), waitForConnected(socketB)]);
      const adminToken = await loginToken(app, adminEmail);

      await request(app.getHttpServer())
        .post(`/api/v1/users/${victimId}/deactivate`)
        .set("Authorization", `Bearer ${adminToken}`)
        .expect(200);

      await Promise.all([waitForDisconnected(socketA), waitForDisconnected(socketB)]);
    } finally {
      socketA.close();
      socketB.close();
      await restoreVictimActive();
    }
  });

  it("T3 — verrouillage automatique : connexions coupées", async () => {
    await restoreVictimActive();
    const lockUser = await prisma.user.create({
      data: {
        email: `ls3.lock.${suffix}@eyano.test`,
        passwordHash: await hashPassword(PASSWORD),
        firstName: "Lock",
        lastName: "LS3",
        status: UserStatus.ACTIVE,
        roleId: (await prisma.role.findUniqueOrThrow({ where: { code: "CASHIER" } })).id,
      },
    });
    cleanupUsers.push(lockUser.id);

    const token = await loginToken(app, lockUser.email);
    const socket = openLiveSyncSocket(port, token);
    try {
      await waitForConnected(socket);
      const maxSetting = await prisma.appSetting.findUnique({ where: { key: "security.max_failed_logins" } });
      const maxFailed = typeof maxSetting?.value === "number" ? maxSetting.value : 5;

      for (let i = 0; i < maxFailed; i += 1) {
        await request(app.getHttpServer())
          .post("/api/v1/auth/login")
          .send({ email: lockUser.email, password: "WrongPassword!" })
          .expect(401);
      }

      await waitForDisconnected(socket);
      const persisted = await prisma.user.findUnique({ where: { id: lockUser.id } });
      expect(persisted?.status).toBe(UserStatus.LOCKED);
    } finally {
      socket.close();
    }
  });

  it("T4 — utilisateur INACTIVE : reconnexion WebSocket refusée", async () => {
    await restoreVictimActive();
    const token = await loginToken(app, victimEmail);
    await prisma.user.update({ where: { id: victimId }, data: { status: UserStatus.INACTIVE } });
    const socket = openLiveSyncSocket(port, token);
    try {
      await waitForStableNoConnection(socket);
    } finally {
      socket.close();
      await restoreVictimActive();
    }
  });

  it("T5 — utilisateur LOCKED : reconnexion WebSocket refusée", async () => {
    await restoreVictimActive();
    const token = await loginToken(app, victimEmail);
    await prisma.user.update({
      where: { id: victimId },
      data: { status: UserStatus.LOCKED, lockedUntil: new Date(Date.now() + 60_000) },
    });
    const socket = openLiveSyncSocket(port, token);
    try {
      await waitForStableNoConnection(socket);
    } finally {
      socket.close();
      await restoreVictimActive();
    }
  });

  it("T6 — les autres utilisateurs continuent de recevoir Live Sync", async () => {
    await restoreVictimActive();
    const observerToken = await loginToken(app, observerEmail);
    const victimToken = await loginToken(app, victimEmail);
    const observerSocket = openLiveSyncSocket(port, observerToken);
    const victimSocket = openLiveSyncSocket(port, victimToken);
    try {
      await Promise.all([waitForConnected(observerSocket), waitForConnected(victimSocket)]);
      const adminToken = await loginToken(app, adminEmail);

      await request(app.getHttpServer())
        .post(`/api/v1/users/${victimId}/deactivate`)
        .set("Authorization", `Bearer ${adminToken}`)
        .expect(200);

      await waitForDisconnected(victimSocket);

      const pending = new Promise<LiveSyncInvalidatePayload>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Timeout invalidate.")), 5_000);
        observerSocket.once(LIVE_SYNC_EVENT, (payload: LiveSyncInvalidatePayload) => {
          clearTimeout(timer);
          resolve(payload);
        });
      });
      app.get(LiveSyncService).broadcastInvalidation(["transfers"]);
      const payload = await pending;
      expect(payload.keys).toContain("transfers");
      expect(observerSocket.connected).toBe(true);
    } finally {
      observerSocket.close();
      victimSocket.close();
      await restoreVictimActive();
    }
  });

  it("T7 — compte réactivé : nouvelle connexion WebSocket possible", async () => {
    await restoreVictimActive();
    const adminToken = await loginToken(app, adminEmail);
    await request(app.getHttpServer())
      .post(`/api/v1/users/${victimId}/deactivate`)
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200);

    await prisma.user.update({
      where: { id: victimId },
      data: { status: UserStatus.ACTIVE, failedLoginCount: 0, lockedUntil: null },
    });
    const token = await loginToken(app, victimEmail);
    const socket = openLiveSyncSocket(port, token);
    try {
      await waitForConnected(socket);
      expect(socket.connected).toBe(true);
    } finally {
      socket.close();
      await restoreVictimActive();
    }
  });

  it("T8 — diffusion pendant déconnexion forcée sans erreur serveur", async () => {
    await restoreVictimActive();
    const token = await loginToken(app, victimEmail);
    const socket = openLiveSyncSocket(port, token);
    const adminToken = await loginToken(app, adminEmail);
    try {
      await waitForConnected(socket);
      const deactivate = request(app.getHttpServer())
        .post(`/api/v1/users/${victimId}/deactivate`)
        .set("Authorization", `Bearer ${adminToken}`);
      expect(() => app.get(LiveSyncService).broadcastInvalidation(["stock-levels"])).not.toThrow();
      await deactivate.expect(200);
      await waitForDisconnected(socket);
      expect(() => app.get(LiveSyncService).broadcastInvalidation(["stock-levels"])).not.toThrow();
    } finally {
      socket.close();
      await restoreVictimActive();
    }
  });
});