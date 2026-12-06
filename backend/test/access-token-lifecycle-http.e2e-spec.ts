import { INestApplication } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { UserStatus } from "@prisma/client";
import jwt from "jsonwebtoken";
import request from "supertest";
import { hashPassword } from "../src/common/crypto/argon2";
import { PrismaService } from "../src/prisma/prisma.service";
import { createApp } from "./app.helper";

const PASSWORD = "Test_Eyano_Access_Lifecycle";

function cookieValue(setCookie: string[] | string | undefined, name: string): string | undefined {
  const headers = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  for (const header of headers) {
    if (header.startsWith(`${name}=`)) {
      return header.split(";")[0]?.slice(name.length + 1);
    }
  }
  return undefined;
}

describe("Invalidation access token HTTP (post changement mot de passe)", () => {
  jest.setTimeout(60_000);

  let app: INestApplication;
  let prisma: PrismaService;
  let jwtSecret = "";
  const userIds: string[] = [];

  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    jwtSecret = app.get(ConfigService).getOrThrow<string>("auth.jwtSecret");

    const role = await prisma.role.findUniqueOrThrow({ where: { code: "CENTRAL_ADMIN" } });
    const passwordHash = await hashPassword(PASSWORD);
    const suffix = `${Date.now()}`;

    const primary = await prisma.user.create({
      data: {
        email: `lifecycle.primary.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Primary",
        lastName: "Lifecycle",
        status: UserStatus.ACTIVE,
        roleId: role.id,
      },
    });
    const other = await prisma.user.create({
      data: {
        email: `lifecycle.other.${suffix}@eyano.test`,
        passwordHash,
        firstName: "Other",
        lastName: "User",
        status: UserStatus.ACTIVE,
        roleId: role.id,
      },
    });
    userIds.push(primary.id, other.id);
  });

  afterAll(async () => {
    if (userIds.length) {
      await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.loginHistory.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    await app.close();
  });

  it("scénario complet : login → route protégée → change-password → ancien token rejeté → relogin OK", async () => {
    const email = (await prisma.user.findUnique({ where: { id: userIds[0] } }))?.email;
    const nextPassword = `${PASSWORD}_next`;

    const login = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email, password: PASSWORD })
      .expect(200);
    const staleAccess = login.body.accessToken as string;
    const staleRefresh = cookieValue(login.headers["set-cookie"], "eyano_refresh");

    await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${staleAccess}`)
      .expect(200);

    await request(app.getHttpServer())
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${staleAccess}`)
      .send({ currentPassword: PASSWORD, newPassword: nextPassword })
      .expect(204);

    const rejected = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${staleAccess}`)
      .expect(401);
    expect(rejected.body.code).toBe("TOKEN_SUPERSEDED");

    await request(app.getHttpServer())
      .get("/api/v1/reports/overview")
      .set("Authorization", `Bearer ${staleAccess}`)
      .expect(401);

    const refreshFail = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("Cookie", `eyano_refresh=${staleRefresh}`)
      .expect(401);
    expect(["REFRESH_INVALID", "REFRESH_REUSE"]).toContain(refreshFail.body.code);

    const relogin = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email, password: nextPassword })
      .expect(200);

    await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${relogin.body.accessToken as string}`)
      .expect(200);

    await prisma.user.update({
      where: { id: userIds[0] },
      data: { passwordHash: await hashPassword(PASSWORD), passwordChangedAt: null },
    });
    await prisma.refreshToken.deleteMany({ where: { userId: userIds[0] } });
  });

  it("un autre utilisateur conserve son accès pendant la rotation du mot de passe", async () => {
    const primaryEmail = (await prisma.user.findUnique({ where: { id: userIds[0] } }))?.email;
    const otherEmail = (await prisma.user.findUnique({ where: { id: userIds[1] } }))?.email;
    const nextPassword = `${PASSWORD}_other_test`;

    const primaryLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: primaryEmail, password: PASSWORD })
      .expect(200);
    const otherLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/login")
      .send({ email: otherEmail, password: PASSWORD })
      .expect(200);

    await request(app.getHttpServer())
      .post("/api/v1/auth/change-password")
      .set("Authorization", `Bearer ${primaryLogin.body.accessToken as string}`)
      .send({ currentPassword: PASSWORD, newPassword: nextPassword })
      .expect(204);

    await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${otherLogin.body.accessToken as string}`)
      .expect(200);

    await prisma.user.update({
      where: { id: userIds[0] },
      data: { passwordHash: await hashPassword(PASSWORD), passwordChangedAt: null },
    });
    await prisma.refreshToken.deleteMany({ where: { userId: userIds[0] } });
  });

  it("jeton d'accès sans claim iat : rejeté à la vérification (401)", async () => {
    const email = (await prisma.user.findUnique({ where: { id: userIds[1] } }))?.email;
    const user = await prisma.user.findUniqueOrThrow({ where: { email: email! }, include: { role: true } });

    const tokenWithoutIat = jwt.sign(
      { sub: user.id, email: user.email, role: user.role.code },
      jwtSecret,
      { algorithm: "HS256", expiresIn: "15m", noTimestamp: true },
    );

    const response = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${tokenWithoutIat}`)
      .expect(401);
    expect(response.body.code).toBe("UNAUTHORIZED");
  });
});