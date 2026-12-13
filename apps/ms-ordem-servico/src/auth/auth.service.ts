import { createHash, randomBytes } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { IsNull, Repository } from 'typeorm';
import { AuditService, JwtPayload } from '@trackland/shared';
import { Role } from '@trackland/contracts';
import * as bcrypt from 'bcrypt';
import { User } from './user.entity';
import { RefreshToken } from './refresh-token.entity';

export interface AuthMeta {
  userAgent?: string;
  ip?: string;
}

export interface AuthResult {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresIn: string;
}

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(RefreshToken)
    private readonly refreshTokens: Repository<RefreshToken>,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly audit: AuditService,
  ) {}

  async validateCredentials(
    username: string,
    password: string,
  ): Promise<User | null> {
    const user = await this.users.findOne({ where: { username } });
    if (!user) return null;
    const ok = await bcrypt.compare(password, user.passwordHash);
    return ok ? user : null;
  }

  async login(
    username: string,
    password: string,
    meta: AuthMeta = {},
  ): Promise<AuthResult> {
    const user = await this.validateCredentials(username, password);
    if (!user) {
      await this.audit.recordStandalone({
        action: 'LOGIN_FAILED',
        resourceType: 'AUTH',
        actorUsername: username,
        ip: meta.ip,
        metadata: { reason: 'invalid_credentials' },
      });
      throw new UnauthorizedException('Credenciais inválidas');
    }

    const refreshToken = await this.issueRefreshToken(user, meta);
    await this.audit.recordStandalone({
      action: 'LOGIN',
      resourceType: 'AUTH',
      resourceId: user.id,
      actorId: user.id,
      actorUsername: user.username,
      ip: meta.ip,
      metadata: { role: user.role },
    });

    return this.buildAuthResult(user, refreshToken);
  }

  async refresh(rawToken: string, meta: AuthMeta = {}): Promise<AuthResult> {
    if (!rawToken) {
      throw new UnauthorizedException('Refresh token ausente');
    }

    const tokenHash = this.hashToken(rawToken);
    const stored = await this.refreshTokens.findOne({
      where: { tokenHash },
    });
    if (!stored) {
      throw new UnauthorizedException('Refresh token inválido');
    }

    if (stored.revokedAt) {
      // Reutilização de token já rotacionado: revoga toda a família.
      await this.refreshTokens.update(
        { userId: stored.userId, revokedAt: IsNull() },
        { revokedAt: new Date() },
      );
      await this.audit.recordStandalone({
        action: 'REFRESH_REUSE_DETECTED',
        resourceType: 'AUTH',
        resourceId: stored.userId,
        actorId: stored.userId,
        ip: meta.ip,
        metadata: { tokenId: stored.id },
      });
      throw new UnauthorizedException('Refresh token reutilizado');
    }

    if (stored.expiresAt <= new Date()) {
      throw new UnauthorizedException('Refresh token expirado');
    }

    const user = await this.users.findOne({ where: { id: stored.userId } });
    if (!user) {
      throw new UnauthorizedException('Usuário não encontrado');
    }

    const rotated = await this.refreshTokens.manager.transaction(
      async (manager) => {
        const repo = manager.getRepository(RefreshToken);
        const newToken = await this.createRefreshTokenEntity(
          user.id,
          meta,
          manager,
        );
        stored.revokedAt = new Date();
        stored.replacedByTokenId = newToken.entity.id;
        await repo.save(stored);
        return newToken.raw;
      },
    );

    await this.audit.recordStandalone({
      action: 'TOKEN_REFRESHED',
      resourceType: 'AUTH',
      resourceId: user.id,
      actorId: user.id,
      actorUsername: user.username,
      ip: meta.ip,
    });

    return this.buildAuthResult(user, rotated);
  }

  async logout(rawToken: string, meta: AuthMeta = {}): Promise<void> {
    if (!rawToken) return;
    const tokenHash = this.hashToken(rawToken);
    const stored = await this.refreshTokens.findOne({
      where: { tokenHash },
    });
    if (!stored || stored.revokedAt) return;

    stored.revokedAt = new Date();
    await this.refreshTokens.save(stored);
    await this.audit.recordStandalone({
      action: 'LOGOUT',
      resourceType: 'AUTH',
      resourceId: stored.userId,
      actorId: stored.userId,
      ip: meta.ip,
    });
  }

  private async issueRefreshToken(user: User, meta: AuthMeta): Promise<string> {
    const created = await this.createRefreshTokenEntity(user.id, meta);
    return created.raw;
  }

  private async createRefreshTokenEntity(
    userId: string,
    meta: AuthMeta,
    manager?: import('typeorm').EntityManager,
  ): Promise<{ raw: string; entity: RefreshToken }> {
    const raw = randomBytes(32).toString('base64url');
    const days = Number(this.config.get('REFRESH_TOKEN_TTL_DAYS', 7));
    const entity = (manager ?? this.refreshTokens.manager)
      .getRepository(RefreshToken)
      .create({
        userId,
        tokenHash: this.hashToken(raw),
        expiresAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000),
        revokedAt: null,
        replacedByTokenId: null,
        userAgent: meta.userAgent ?? null,
        ip: meta.ip ?? null,
      });
    const saved = await (manager ?? this.refreshTokens.manager)
      .getRepository(RefreshToken)
      .save(entity);
    return { raw, entity: saved };
  }

  private buildAuthResult(user: User, refreshToken: string): AuthResult {
    const payload: JwtPayload = {
      sub: user.id,
      username: user.username,
      role: user.role,
      clienteId: user.clienteId ?? undefined,
      isAdmin: user.role === Role.ADMIN || user.isAdmin,
    };
    return {
      accessToken: this.jwt.sign(payload),
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: this.config.get('JWT_EXPIRES_IN', '15m'),
    };
  }

  private hashToken(raw: string): string {
    return createHash('sha256').update(raw).digest('hex');
  }
}
