import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

/**
 * Spec 5 §5.8: guarda de serviço interno.
 * - Sem usuário autenticado (sem/ token inválido) → 401;
 * - Autenticado mas sem credencial de serviço → 403.
 */
@Injectable()
export class ServiceGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const user = request.user;
    if (!user) {
      throw new UnauthorizedException('Autenticação obrigatória');
    }
    const isValid = user.clientId === 'ms-ordem-servico' || user.role === 'service';
    if (!isValid) {
      throw new ForbiddenException('Acesso permitido apenas para o serviço ms-ordem-servico');
    }
    return true;
  }
}
