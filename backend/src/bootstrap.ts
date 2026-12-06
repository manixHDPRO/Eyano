import { INestApplication, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { NestExpressApplication } from "@nestjs/platform-express";
import cookieParser from "cookie-parser";
import type { NextFunction, Request, Response } from "express";
import { ApiExceptionFilter } from "./common/filters/api-exception.filter";
import { validationExceptionFactory } from "./common/pipes/validation-exception.factory";
import { buildHttpCorsOptions } from "./common/http/cors-options";
import { registerSecurityHeaders } from "./common/http/security-headers";
import { blockExpenseReceiptStaticAccess } from "./common/uploads/block-expense-receipt-static.middleware";
import { ensureUploadDirectories, resolveUploadRoot } from "./common/uploads/upload-root";

export function configureApp(app: INestApplication): void {
  const config = app.get(ConfigService);
  const nodeEnv = config.get<string>("NODE_ENV", "development");
  const corsOrigin = config.get<string>("CORS_ORIGIN", "http://localhost:5173");
  const enableHsts = config.get<string>("HELMET_HSTS", nodeEnv === "production" ? "true" : "false") === "true";
  const uploadRoot = resolveUploadRoot(config.get<string>("UPLOAD_DIR"));

  const expressApp = app as NestExpressApplication;
  if (nodeEnv === "production") {
    expressApp.set("trust proxy", 1);
  }

  app.setGlobalPrefix("api/v1");
  registerSecurityHeaders(expressApp, { nodeEnv, enableHsts });
  app.use(cookieParser());
  app.useGlobalFilters(new ApiExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
      exceptionFactory: validationExceptionFactory,
    }),
  );

  ensureUploadDirectories(uploadRoot);
  expressApp.use(blockExpenseReceiptStaticAccess);
  expressApp.useStaticAssets(uploadRoot, {
    prefix: "/uploads/",
    index: false,
  });

  if (nodeEnv !== "production") {
    app.enableCors(
      buildHttpCorsOptions({
        nodeEnv,
        corsOrigin,
      }),
    );
  }
}