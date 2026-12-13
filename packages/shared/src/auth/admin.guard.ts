import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Role } from '@trackland/contracts';
import { JwtPayload } from './jwt-payload';

/** Atalho para Role.ADMIN (mantido por compatibilidade). */
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ user?: JwtPayload }>();
    const user = request.user;
    if (user?.isAdmin || user?.role === Role.ADMIN) {
      return true;
    }
    throw new ForbiddenException('Acesso restrito a administradores');
  }
}
