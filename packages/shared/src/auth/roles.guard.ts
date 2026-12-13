import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@trackland/contracts';
import { JwtPayload } from './jwt-payload';
import { ROLES_KEY } from './roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<Role[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const request = context.switchToHttp().getRequest<{ user?: JwtPayload }>();
    const user = request.user;
    const allowed =
      user &&
      (required.includes(user.role) ||
        (user.isAdmin && required.includes(Role.ADMIN)));

    if (!allowed) {
      throw new ForbiddenException('Acesso não autorizado para este perfil');
    }
    return true;
  }
}
