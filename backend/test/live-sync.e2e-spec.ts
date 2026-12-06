import { INestApplication } from "@nestjs/common";
import { ReferentialStatus, UserStatus } from "@prisma/client";
import request from "supertest";
import { io, type Socket } from "socket.io-client";
import { hashPassword } from "../src/common/crypto/argon2";
import { PrismaService } from "../src/prisma/prisma.service";
import { JwtTokenService } from "../src/modules/auth/jwt-token.service";
import { LiveSyncService } from "../src/modules/live-sync/live-sync.service";
import { LIVE_SYNC_EVENT, type LiveSyncInvalidatePayload } from "../src/modules/live-sync/live-sync.types";
import { createListeningApp, listeningPort } from "./app.helper";

const PASSWORD = "Test_Eyano_LiveSync_Phase2";
const ALLOWED_ORIGIN = process.env.CORS_ORIGIN?.split(",")[0]?.trim() ?? "http://localhost:5173";

function liveSyncUrl(port: number): string {
  return `http://127.0.0.1:${port}/live-sync`;
}

async function loginAccessToken(app: INestApplication, email: string): Promise<string> {
  const response = await request(app.getHttpServer())
    .post("/api/v1/auth/login")
    .send({ email, password: PASSWORD })
    .expect(200);
  return response.body.accessToken as string;
}

type LiveSyncClientOptions = {
  token?: string;
  origin?: string;
  /** Polling envoie l’en-tête Origin (requis pour tester CORS en e2e). */
  transports?: ("websocket" | "polling")[];
};

function openLiveSyncSocket(port: number, options: LiveSyncClientOptions): Socket {
  return io(liveSyncUrl(port), {
    path: "/socket.io",
    transports: options.transports ?? ["websocket"],
    reconnection: false,
    timeout: 4_000,
    autoConnect: true,
    auth: options.token ? { token: options.token } : {},
    extraHeaders: options.origin ? { Origin: options.origin } : undefined,
  });
}

async function waitForConnect(socket: Socket, ms = 4_000): Promise<boolean> {
  if (socket.connected) {
    return true;
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(socket.connected), ms);
    socket.once("connect", () => {
      clearTimeout(timer);
      resolve(true);
    });
    socket.once("connect_error", () => {
      clearTimeout(timer);
      resolve(false);
    });
  });
}

async function waitForStableConnection(socket: Socket, settleMs = 1_500): Promise<boolean> {
  await waitForConnect(socket, 4_000);
  await new Promise((resolve) => setTimeout(resolve, settleMs));
  return socket.connected;
}

async function waitForInvalidate(socket: Socket, ms = 4_000): Promise<LiveSyncInvalidatePayload> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("Timeout en attente de l’événement live-sync invalidate."));
    }, ms);
    socket.once(LIVE_SYNC_EVENT, (payload: LiveSyncInvalidatePayload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

describe("Live Sync Socket.IO (e2e)", () => {
  jest.setTimeout(30_000);
  let app: INestApplication;
  let prisma: PrismaService;
  let port: number;
  const cleanup = {
    users: [] as string[],
    stores: [] as string[],
  };
  let suffix = "";
  let activeEmail = "";
  let storeAUserEmail = "";
  let storeBUserEmail = "";

  beforeAll(async () => {
    app = await createListeningApp();
    port = listeningPort(app);
    prisma = app.get(PrismaService);
    const passwordHash = await hashPassword(PASSWORD);
    suffix = `${Date.now()}`;

    const roles = await Promise.all([
      prisma.role.findUniqueOrThrow({ where: { code: "CENTRAL_ADMIN" } }),
      prisma.role.findUniqueOrThrow({ where: { code: "CASHIER" } }),
    ]);

    const active = await prisma.user.create({
      data: {
        email: `live.active.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Live",
        lastName: "Active",
        status: UserStatus.ACTIVE,
        roleId: roles[0].id,
      },
    });
    const inactive = await prisma.user.create({
      data: {
        email: `live.inactive.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Live",
        lastName: "Inactive",
        status: UserStatus.INACTIVE,
        roleId: roles[0].id,
      },
    });
    cleanup.users.push(active.id, inactive.id);
    activeEmail = active.email;

    const storeA = await prisma.store.create({
      data: {
        code: `LS-A-${suffix}`,
        name: `Boutique A ${suffix}`,
        status: ReferentialStatus.ACTIVE,
      },
    });
    const storeB = await prisma.store.create({
      data: {
        code: `LS-B-${suffix}`,
        name: `Boutique B ${suffix}`,
        status: ReferentialStatus.ACTIVE,
      },
    });
    cleanup.stores.push(storeA.id, storeB.id);

    const cashierA = await prisma.user.create({
      data: {
        email: `live.cashier.a.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Caisse",
        lastName: "A",
        status: UserStatus.ACTIVE,
        roleId: roles[1].id,
      },
    });
    const cashierB = await prisma.user.create({
      data: {
        email: `live.cashier.b.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Caisse",
        lastName: "B",
        status: UserStatus.ACTIVE,
        roleId: roles[1].id,
      },
    });
    cleanup.users.push(cashierA.id, cashierB.id);
    storeAUserEmail = cashierA.email;
    storeBUserEmail = cashierB.email;

    await prisma.storeUser.createMany({
      data: [
        { storeId: storeA.id, userId: cashierA.id },
        { storeId: storeB.id, userId: cashierB.id },
      ],
    });
  });

  afterAll(async () => {
    if (cleanup.stores.length > 0) {
      await prisma.storeUser.deleteMany({ where: { storeId: { in: cleanup.stores } } });
      await prisma.store.deleteMany({ where: { id: { in: cleanup.stores } } });
    }
    if (cleanup.users.length > 0) {
      await prisma.refreshToken.deleteMany({ where: { userId: { in: cleanup.users } } });
      await prisma.loginHistory.deleteMany({ where: { userId: { in: cleanup.users } } });
      await prisma.user.deleteMany({ where: { id: { in: cleanup.users } } });
    }
    await app.close();
  });

  it("accepte une connexion avec JWT valide", async () => {
    const token = await loginAccessToken(app, activeEmail);
    const socket = openLiveSyncSocket(port, { token, origin: ALLOWED_ORIGIN });
    try {
      const connected = await waitForStableConnection(socket);
      expect(connected).toBe(true);
    } finally {
      socket.close();
    }
  });

  it("refuse une connexion sans JWT", async () => {
    const socket = openLiveSyncSocket(port, { origin: ALLOWED_ORIGIN });
    try {
      const connected = await waitForStableConnection(socket);
      expect(connected).toBe(false);
    } finally {
      socket.close();
    }
  });

  it("refuse une connexion avec JWT invalide", async () => {
    const socket = openLiveSyncSocket(port, { token: "not.a.valid.jwt", origin: ALLOWED_ORIGIN });
    try {
      const connected = await waitForStableConnection(socket);
      expect(connected).toBe(false);
    } finally {
      socket.close();
    }
  });

  it("refuse une connexion avec JWT expiré", async () => {
    const jwt = app.get(JwtTokenService);
    const expired = jwt.sign(
      { sub: cleanup.users[0], email: activeEmail, role: "CENTRAL_ADMIN" },
      "1ms",
    );
    await new Promise((resolve) => setTimeout(resolve, 25));
    const socket = openLiveSyncSocket(port, { token: expired, origin: ALLOWED_ORIGIN });
    try {
      const connected = await waitForStableConnection(socket);
      expect(connected).toBe(false);
    } finally {
      socket.close();
    }
  });

  it("refuse une connexion pour un compte désactivé", async () => {
    const inactiveEmail = `live.inactive.${suffix}@eyano.test`;
    const jwt = app.get(JwtTokenService);
    const user = await prisma.user.findUniqueOrThrow({ where: { email: inactiveEmail } });
    const token = jwt.sign({ sub: user.id, email: inactiveEmail, role: "CENTRAL_ADMIN" }, "1h");
    const socket = openLiveSyncSocket(port, { token, origin: ALLOWED_ORIGIN });
    try {
      const connected = await waitForStableConnection(socket);
      expect(connected).toBe(false);
    } finally {
      socket.close();
    }
  });

  async function socketIoPollingHandshake(origin: string): Promise<Response> {
    return fetch(`http://127.0.0.1:${port}/socket.io/?EIO=4&transport=polling`, {
      headers: { Origin: origin },
    });
  }

  it("refuse une origine non autorisée (CORS)", async () => {
    const response = await socketIoPollingHandshake("http://evil.eyano.test");
    const allowOrigin = response.headers.get("access-control-allow-origin");
    expect(allowOrigin).not.toBe("http://evil.eyano.test");
  });

  it("accepte une origine autorisée (CORS)", async () => {
    const response = await socketIoPollingHandshake(ALLOWED_ORIGIN);
    expect(response.headers.get("access-control-allow-origin")).toBe(ALLOWED_ORIGIN);
    const token = await loginAccessToken(app, activeEmail);
    const socket = openLiveSyncSocket(port, { token, origin: ALLOWED_ORIGIN });
    try {
      expect(await waitForStableConnection(socket)).toBe(true);
    } finally {
      socket.close();
    }
  });

  it("diffuse des invalidations sans données de périmètre boutique dans le payload", async () => {
    const tokenA = await loginAccessToken(app, storeAUserEmail);
    const tokenB = await loginAccessToken(app, storeBUserEmail);
    const socketA = openLiveSyncSocket(port, { token: tokenA, origin: ALLOWED_ORIGIN });
    const socketB = openLiveSyncSocket(port, { token: tokenB, origin: ALLOWED_ORIGIN });

    try {
      expect(await waitForStableConnection(socketA)).toBe(true);
      expect(await waitForStableConnection(socketB)).toBe(true);

      const liveSync = app.get(LiveSyncService);
      const pendingA = waitForInvalidate(socketA);
      const pendingB = waitForInvalidate(socketB);
      liveSync.broadcastInvalidation(["transfers", "stock-levels"]);

      const [payloadA, payloadB] = await Promise.all([pendingA, pendingB]);
      for (const payload of [payloadA, payloadB]) {
        expect(payload.keys).toEqual(expect.arrayContaining(["transfers", "stock-levels"]));
        expect(payload.at).toEqual(expect.any(String));
        expect(payload).not.toHaveProperty("storeId");
        expect(Object.keys(payload).sort()).toEqual(["at", "keys"].sort());
      }
      /** Comportement actuel : émission globale — les deux caissiers reçoivent la même invalidation. */
      expect(payloadA.keys).toEqual(payloadB.keys);
    } finally {
      socketA.close();
      socketB.close();
    }
  });

  it("refuse Live Sync avec un access token émis avant change-password", async () => {
    const token = await loginAccessToken(app, activeEmail);
    const nextPassword = `${PASSWORD}_ls_chg`;

    await request(app.getHttpServer())
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${token}`)
      .send({ currentPassword: PASSWORD, newPassword: nextPassword })
      .expect(204);

    const staleSocket = openLiveSyncSocket(port, { token, origin: ALLOWED_ORIGIN });
    try {
      expect(await waitForStableConnection(staleSocket)).toBe(false);
    } finally {
      staleSocket.close();
    }

    const relogin = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: activeEmail, password: nextPassword })
      .expect(200);
    const freshSocket = openLiveSyncSocket(port, {
      token: relogin.body.accessToken as string,
      origin: ALLOWED_ORIGIN,
    });
    try {
      expect(await waitForStableConnection(freshSocket)).toBe(true);
    } finally {
      freshSocket.close();
    }

    await prisma.user.update({
      where: { email: activeEmail },
      data: { passwordHash: await hashPassword(PASSWORD), passwordChangedAt: null },
    });
  });
});