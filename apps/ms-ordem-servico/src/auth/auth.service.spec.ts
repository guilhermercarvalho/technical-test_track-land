import { UnauthorizedException } from '@nestjs/common';
import { Role } from '@trackland/contracts';
import { AuthService } from './auth.service';
import { User } from './user.entity';
import { RefreshToken } from './refresh-token.entity';

jest.mock('bcrypt', () => ({ hash: jest.fn(), compare: jest.fn() }));
import * as bcrypt from 'bcrypt';

describe('AuthService', () => {
  let service: AuthService;
  let users: { findOne: jest.Mock };
  let refreshTokens: {
    findOne: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    manager: {
      transaction: jest.Mock;
      getRepository: jest.Mock;
    };
  };
  let jwt: { sign: jest.Mock };
  let config: { get: jest.Mock };
  let audit: { recordStandalone: jest.Mock };

  const user: User = Object.assign(new User(), {
    id: 'u-1',
    username: 'dev',
    passwordHash: 'hash',
    isAdmin: true,
    role: Role.ADMIN,
    clienteId: null,
  });

  const makeToken = (overrides: Partial<RefreshToken> = {}): RefreshToken =>
    Object.assign(new RefreshToken(), {
      id: 'rt-1',
      userId: 'u-1',
      tokenHash: 'hash',
      expiresAt: new Date(Date.now() + 60_000),
      revokedAt: null,
      replacedByTokenId: null,
      userAgent: null,
      ip: null,
      createdAt: new Date(),
      ...overrides,
    });

  beforeEach(() => {
    jest.mocked(bcrypt.compare).mockReset();
    users = { findOne: jest.fn() };
    const tokenRepo = {
      create: jest.fn((data) => data),
      save: jest.fn(async (data) => ({ id: 'rt-new', ...data })),
    };
    refreshTokens = {
      findOne: jest.fn(),
      save: jest.fn(),
      update: jest.fn(),
      manager: {
        transaction: jest.fn(
          async (cb: (manager: unknown) => Promise<unknown>) =>
            cb({
              getRepository: () => tokenRepo,
            }),
        ),
        getRepository: jest.fn(() => tokenRepo),
      },
    };
    jwt = { sign: jest.fn().mockReturnValue('access-token') };
    config = {
      get: jest.fn((key: string, fallback: unknown) =>
        key === 'JWT_EXPIRES_IN' ? '15m' : fallback,
      ),
    };
    audit = { recordStandalone: jest.fn().mockResolvedValue(undefined) };
    service = new AuthService(
      users as never,
      refreshTokens as never,
      jwt as never,
      config as never,
      audit as never,
    );
  });

  describe('validateCredentials', () => {
    it('retorna usuário quando usuário/senha são válidos', async () => {
      users.findOne.mockResolvedValueOnce(user);
      jest.mocked(bcrypt.compare).mockResolvedValueOnce(true as never);

      await expect(
        service.validateCredentials('dev', 'dev-pass'),
      ).resolves.toBe(user);
      expect(bcrypt.compare).toHaveBeenCalledWith('dev-pass', 'hash');
    });

    it('retorna null quando o usuário não existe', async () => {
      users.findOne.mockResolvedValueOnce(null);
      await expect(
        service.validateCredentials('nope', 'x'),
      ).resolves.toBeNull();
    });

    it('retorna null quando a senha não bate', async () => {
      users.findOne.mockResolvedValueOnce(user);
      jest.mocked(bcrypt.compare).mockResolvedValueOnce(false as never);
      await expect(
        service.validateCredentials('dev', 'errada'),
      ).resolves.toBeNull();
    });
  });

  describe('login', () => {
    it('retorna access + refresh token e audita o login', async () => {
      users.findOne.mockResolvedValueOnce(user);
      jest.mocked(bcrypt.compare).mockResolvedValueOnce(true as never);

      const resposta = await service.login('dev', 'dev-pass', {
        ip: '127.0.0.1',
      });

      expect(resposta.accessToken).toBe('access-token');
      expect(resposta.refreshToken).toBeTruthy();
      expect(resposta.tokenType).toBe('Bearer');
      expect(resposta.expiresIn).toBe('15m');
      expect(jwt.sign).toHaveBeenCalledWith(
        expect.objectContaining({
          sub: 'u-1',
          role: Role.ADMIN,
          isAdmin: true,
        }),
      );
      expect(audit.recordStandalone).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'LOGIN', actorId: 'u-1' }),
      );
    });

    it('audita falha e lança UnauthorizedException', async () => {
      users.findOne.mockResolvedValueOnce(null);
      await expect(service.login('dev', 'errada')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(audit.recordStandalone).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'LOGIN_FAILED',
          actorUsername: 'dev',
        }),
      );
    });
  });

  describe('refresh', () => {
    it('rotaciona o refresh token e emite novo access', async () => {
      const stored = makeToken();
      refreshTokens.findOne.mockResolvedValueOnce(stored);
      users.findOne.mockResolvedValueOnce(user);

      const resposta = await service.refresh('opaque-token', {
        ip: '127.0.0.1',
      });

      expect(resposta.accessToken).toBe('access-token');
      expect(resposta.refreshToken).toBeTruthy();
      expect(stored.revokedAt).toBeInstanceOf(Date);
      expect(stored.replacedByTokenId).toBe('rt-new');
      expect(audit.recordStandalone).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'TOKEN_REFRESHED' }),
      );
    });

    it('detecta reutilização e revoga a família', async () => {
      refreshTokens.findOne.mockResolvedValueOnce(
        makeToken({ revokedAt: new Date() }),
      );

      await expect(service.refresh('reused')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(refreshTokens.update).toHaveBeenCalled();
      expect(audit.recordStandalone).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'REFRESH_REUSE_DETECTED' }),
      );
    });

    it('rejeita token expirado', async () => {
      refreshTokens.findOne.mockResolvedValueOnce(
        makeToken({ expiresAt: new Date(Date.now() - 1000) }),
      );
      await expect(service.refresh('expired')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('rejeita token inexistente', async () => {
      refreshTokens.findOne.mockResolvedValueOnce(null);
      await expect(service.refresh('unknown')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });
  });

  describe('logout', () => {
    it('revoga o token ativo', async () => {
      const stored = makeToken();
      refreshTokens.findOne.mockResolvedValueOnce(stored);

      await service.logout('opaque-token');

      expect(stored.revokedAt).toBeInstanceOf(Date);
      expect(refreshTokens.save).toHaveBeenCalledWith(stored);
      expect(audit.recordStandalone).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'LOGOUT' }),
      );
    });

    it('é no-op para token inexistente', async () => {
      refreshTokens.findOne.mockResolvedValueOnce(null);
      await expect(service.logout('unknown')).resolves.toBeUndefined();
    });
  });
});
