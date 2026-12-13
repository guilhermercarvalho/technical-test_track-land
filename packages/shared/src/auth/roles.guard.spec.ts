import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@trackland/contracts';
import { RolesGuard } from './roles.guard';
import { Roles } from './roles.decorator';
import { JwtPayload } from './jwt-payload';

function contextWithUser(user?: JwtPayload): ExecutionContext {
  return {
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  const reflector = {
    getAllAndOverride: jest.fn(),
  } as unknown as Reflector;

  beforeEach(() => {
    jest.mocked(reflector.getAllAndOverride).mockReset();
  });

  it('permite sem metadados de role', () => {
    jest.mocked(reflector.getAllAndOverride).mockReturnValueOnce(undefined);
    expect(new RolesGuard(reflector).canActivate(contextWithUser())).toBe(true);
  });

  it('permite admin', () => {
    jest.mocked(reflector.getAllAndOverride).mockReturnValueOnce([Role.ADMIN]);
    const user: JwtPayload = {
      sub: 'u1',
      username: 'admin',
      role: Role.ADMIN,
      isAdmin: true,
    };
    expect(new RolesGuard(reflector).canActivate(contextWithUser(user))).toBe(
      true,
    );
  });

  it('bloqueia cliente em rota admin', () => {
    jest.mocked(reflector.getAllAndOverride).mockReturnValueOnce([Role.ADMIN]);
    const user: JwtPayload = {
      sub: 'u2',
      username: 'cliente',
      role: Role.CLIENTE,
      clienteId: 'c1',
      isAdmin: false,
    };
    expect(() =>
      new RolesGuard(reflector).canActivate(contextWithUser(user)),
    ).toThrow(ForbiddenException);
  });

  it('Roles monta metadados', () => {
    const decorator = Roles(Role.ADMIN);
    expect(decorator).toBeInstanceOf(Function);
  });
});
