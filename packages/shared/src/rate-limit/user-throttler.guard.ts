import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * Rate limit por identidade autenticada.
 *
 * O `APP_GUARD` do throttler roda antes dos guards de rota, portanto
 * `req.user` ainda pode não estar preenchido. Para não cair no IP (o que
 * faria todos os clientes compartilharem o mesmo bucket), extraímos o `sub`
 * do JWT sem verificar assinatura — a autenticação real continua sendo feita
 * pelo `JwtAuthGuard` na rota.
 */
@Injectable()
export class UserThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const subject = req.user?.sub ?? this.subjectFromAuthorization(req);
    return subject ? `user:${subject}` : `ip:${req.ip}`;
  }

  private subjectFromAuthorization(
    req: Record<string, any>,
  ): string | undefined {
    const header = req.headers?.authorization ?? req.headers?.Authorization;
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) {
      return undefined;
    }

    const payload = header.slice('Bearer '.length).trim().split('.')[1];
    if (!payload) return undefined;

    try {
      const decoded = JSON.parse(
        Buffer.from(payload, 'base64url').toString('utf8'),
      ) as { sub?: string };
      return decoded.sub;
    } catch {
      return undefined;
    }
  }
}
