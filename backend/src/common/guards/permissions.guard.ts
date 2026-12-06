import { CanActivate, ExecutionContext, HttpStatus, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { AccessService } from "../access/access.service";
import { ACCESS_ERROR } from "../access/access.constants";
import { REQUIRE_PERMISSION_KEY } from "../decorators/require-permission.decorator";
import { assertStoreScopeAllowed, parseStoreIdFromRequest } from "../access/store-scope.util";
import { STORE_SCOPE_KEY, type StoreScopeMeta } from "../decorators/store-scoped.decorator";
import { ApiException } from "../exceptions/api.exception";
import type { AuthenticatedRequest } from "../types/authenticated-request";

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly access: AccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPermission = this.reflector.getAllAndOverride<string | readonly string[] | undefined>(
      REQUIRE_PERMISSION_KEY,
      [context.getHandler(), context.getClass()],
    );
    const storeScope = this.reflector.getAllAndOverride<StoreScopeMeta | undefined>(STORE_SCOPE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredPermission && !storeScope) {
      return true;
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) {
      throw new ApiException(ACCESS_ERROR.FORBIDDEN, "Action non autorisée.", HttpStatus.FORBIDDEN);
    }

    const accessContext = request.access ?? (await this.access.loadContext(request.user.id));
    request.access = accessContext;

    if (requiredPermission) {
      const required = Array.isArray(requiredPermission) ? requiredPermission : [requiredPermission];
      const allowed = required.some((code) => this.access.hasPermission(accessContext, code));
      if (!allowed) {
        throw new ApiException(
          ACCESS_ERROR.FORBIDDEN,
          "Vous n'avez pas la permission requise pour cette action.",
          HttpStatus.FORBIDDEN,
          { permission: required.length === 1 ? required[0] : required },
        );
      }
    }

    if (storeScope) {
      const mode = storeScope.mode ?? "cross-store-only";
      const parsed = parseStoreIdFromRequest(request, storeScope);
      assertStoreScopeAllowed(mode, parsed, (storeId) => this.access.canAccessStore(accessContext, storeId));
    }

    return true;
  }
}