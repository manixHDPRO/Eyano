import { Module, forwardRef } from "@nestjs/common";
import { AuditLogsModule } from "../audit-logs/audit-logs.module";
import { LiveSyncModule } from "../live-sync/live-sync.module";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JwtTokenService } from "./jwt-token.service";
import { PasswordService } from "./password.service";
import { RefreshCookieService } from "./refresh-cookie.service";
import { TwoFactorController } from "./two-factor/two-factor.controller";
import { TwoFactorPolicyService } from "./two-factor/two-factor-policy.service";
import { TwoFactorService } from "./two-factor/two-factor.service";

@Module({
  imports: [AuditLogsModule, forwardRef(() => LiveSyncModule)],
  controllers: [AuthController, TwoFactorController],
  providers: [
    AuthService,
    JwtTokenService,
    PasswordService,
    RefreshCookieService,
    TwoFactorService,
    TwoFactorPolicyService,
  ],
  exports: [AuthService, JwtTokenService, TwoFactorPolicyService],
})
export class AuthModule {}
