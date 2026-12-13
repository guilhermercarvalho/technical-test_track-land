import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Role } from '@trackland/contracts';
import { JwtPayload } from './jwt-payload';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get<string>('JWT_SECRET', 'dev-secret'),
    });
  }

  validate(payload: Partial<JwtPayload> | undefined): JwtPayload {
    if (!payload?.sub) {
      throw new UnauthorizedException('Token inválido');
    }
    const role = payload.role ?? (payload.isAdmin ? Role.ADMIN : Role.CLIENTE);
    return {
      sub: payload.sub,
      username: payload.username ?? '',
      role,
      clienteId: payload.clienteId,
      isAdmin: role === Role.ADMIN || Boolean(payload.isAdmin),
    };
  }
}
