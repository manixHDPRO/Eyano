import { INestApplication } from "@nestjs/common";
import { Test, TestingModule } from "@nestjs/testing";
import { IoAdapter } from "@nestjs/platform-socket.io";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/bootstrap";

async function bootstrapNestApp(options: { webSockets: boolean }): Promise<INestApplication> {
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleFixture.createNestApplication();
  if (options.webSockets) {
    app.useWebSocketAdapter(new IoAdapter(app));
  }
  configureApp(app);
  await app.init();
  return app;
}

export async function createApp(): Promise<INestApplication> {
  return bootstrapNestApp({ webSockets: false });
}

/** Écoute TCP (port éphémère) — requis pour socket.io-client en e2e. */
export async function createListeningApp(): Promise<INestApplication> {
  const app = await bootstrapNestApp({ webSockets: true });
  await app.listen(0, "127.0.0.1");
  return app;
}

export function listeningPort(app: INestApplication): number {
  const address = app.getHttpServer().address();
  if (!address || typeof address === "string") {
    throw new Error("Adresse du serveur e2e indisponible — utiliser createListeningApp().");
  }
  return address.port;
}
