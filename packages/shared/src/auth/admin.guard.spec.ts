import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { AdminGuard } from './admin.guard';

function contextWithUser(user?: unknown): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('AdminGuard', () => {
  const guard = new AdminGuard();

  it('permite admin', () => {
    expect(guard.canActivate(contextWithUser({ isAdmin: true }))).toBe(true);
  });

  it('bloqueia usuário comum', () => {
    expect(() =>
      guard.canActivate(contextWithUser({ isAdmin: false })),
    ).toThrow(ForbiddenException);
  });

  it('bloqueia request sem usuário', () => {
    expect(() => guard.canActivate(contextWithUser(undefined))).toThrow(
      ForbiddenException,
    );
  });
});
