import { UserThrottlerGuard } from './user-throttler.guard';

function guard(): UserThrottlerGuard {
  return new UserThrottlerGuard({} as never, {} as never, {} as never);
}

function tokenWith(payload: Record<string, unknown>): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `header.${encoded}.signature`;
}

describe('UserThrottlerGuard', () => {
  const getTracker = (g: UserThrottlerGuard, req: Record<string, any>) =>
    (
      g as unknown as { getTracker(r: Record<string, any>): Promise<string> }
    ).getTracker(req);

  it('usa o sub do usuário já autenticado', async () => {
    await expect(
      getTracker(guard(), { user: { sub: 'u-1' }, ip: '1.1.1.1' }),
    ).resolves.toBe('user:u-1');
  });

  it('extrai o sub do token quando req.user ainda não foi populado', async () => {
    await expect(
      getTracker(guard(), {
        headers: { authorization: `Bearer ${tokenWith({ sub: 'u-2' })}` },
        ip: '1.1.1.1',
      }),
    ).resolves.toBe('user:u-2');
  });

  it('cai para o IP sem token', async () => {
    await expect(
      getTracker(guard(), { headers: {}, ip: '1.1.1.1' }),
    ).resolves.toBe('ip:1.1.1.1');
  });

  it('cai para o IP com token malformado', async () => {
    await expect(
      getTracker(guard(), {
        headers: { authorization: 'Bearer token-invalido' },
        ip: '1.1.1.1',
      }),
    ).resolves.toBe('ip:1.1.1.1');
  });
});
