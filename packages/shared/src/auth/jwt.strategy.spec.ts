import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@trackland/contracts';
import { JwtStrategy } from './jwt.strategy';

describe('JwtStrategy', () => {
  let strategy: JwtStrategy;

  beforeEach(() => {
    strategy = new JwtStrategy({
      get: () => 'test-secret',
    } as unknown as ConfigService);
  });

  it('normaliza o payload quando sub está presente', () => {
    expect(
      strategy.validate({
        sub: 'u-1',
        username: 'dev',
        isAdmin: true,
      }),
    ).toEqual({
      sub: 'u-1',
      username: 'dev',
      role: Role.ADMIN,
      clienteId: undefined,
      isAdmin: true,
    });
  });

  it('assume CLIENTE quando role/isAdmin ausentes', () => {
    expect(strategy.validate({ sub: 'u-1' })).toEqual({
      sub: 'u-1',
      username: '',
      role: Role.CLIENTE,
      clienteId: undefined,
      isAdmin: false,
    });
  });

  it('lança UnauthorizedException quando sub está ausente', () => {
    expect(() => strategy.validate({})).toThrow(UnauthorizedException);
  });
});
