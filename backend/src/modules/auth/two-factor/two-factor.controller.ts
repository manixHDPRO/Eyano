import { Body, Controller, Get, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { AllowTwoFactorSetup } from "../../../common/decorators/allow-two-factor-setup.decorator";
import { CurrentUser } from "../../../common/decorators/current-user.decorator";
import { CurrentRequestMeta } from "../../../common/decorators/request-meta.decorator";
import type { RequestMeta } from "../../../common/http/request-meta";
import type { AuthUser } from "../../../common/types/auth-user";
import { TwoFactorCodeDto, TwoFactorDisableDto, TwoFactorSetupDto } from "../dto/two-factor.dto";
import { TwoFactorService } from "./two-factor.service";

/** Double authentification du compte connecté. Accessible même si l'activation est encore exigée. */
@Controller("auth/two-factor")
@AllowTwoFactorSetup()
export class TwoFactorController {
  constructor(private readonly twoFactor: TwoFactorService) {}

  @Get()
  status(@CurrentUser() user: AuthUser) {
    return this.twoFactor.status(user);
  }

  @Post("setup")
  @HttpCode(HttpStatus.OK)
  setup(@CurrentUser() user: AuthUser, @Body() dto: TwoFactorSetupDto) {
    return this.twoFactor.beginSetup(user, dto.password);
  }

  @Post("enable")
  @HttpCode(HttpStatus.OK)
  enable(@CurrentUser() user: AuthUser, @CurrentRequestMeta() meta: RequestMeta, @Body() dto: TwoFactorCodeDto) {
    return this.twoFactor.enable(user, dto.code, meta);
  }

  @Post("disable")
  @HttpCode(HttpStatus.NO_CONTENT)
  async disable(
    @CurrentUser() user: AuthUser,
    @CurrentRequestMeta() meta: RequestMeta,
    @Body() dto: TwoFactorDisableDto,
  ): Promise<void> {
    await this.twoFactor.disable(user, dto.password, dto.code, meta);
  }

  @Post("recovery-codes")
  @HttpCode(HttpStatus.OK)
  regenerate(@CurrentUser() user: AuthUser, @CurrentRequestMeta() meta: RequestMeta, @Body() dto: TwoFactorCodeDto) {
    return this.twoFactor.regenerateRecoveryCodes(user, dto.code, meta);
  }
}
