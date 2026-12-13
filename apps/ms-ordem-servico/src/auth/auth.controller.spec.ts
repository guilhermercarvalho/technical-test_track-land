import { AuthController } from './auth.controller';

describe('AuthController', () => {
  const req = {
    ip: '127.0.0.1',
    headers: { 'user-agent': 'jest' },
  } as never;

  it('delega o login para o AuthService com metadata', async () => {
    const authService = {
      login: jest.fn().mockResolvedValue({ accessToken: 't' }),
      refresh: jest.fn().mockResolvedValue({ accessToken: 't2' }),
      logout: jest.fn().mockResolvedValue(undefined),
    };
    const controller = new AuthController(authService as never);

    const resposta = await controller.login(
      { username: 'dev', password: 'dev-pass' },
      req,
    );

    expect(authService.login).toHaveBeenCalledWith('dev', 'dev-pass', {
      ip: '127.0.0.1',
      userAgent: 'jest',
    });
    expect(resposta).toEqual({ accessToken: 't' });
  });

  it('delega refresh e logout', async () => {
    const authService = {
      refresh: jest.fn().mockResolvedValue({ accessToken: 't2' }),
      logout: jest.fn().mockResolvedValue(undefined),
    };
    const controller = new AuthController(authService as never);

    await controller.refresh({ refreshToken: 'r1' }, req);
    await controller.logout({ refreshToken: 'r1' }, req);

    expect(authService.refresh).toHaveBeenCalledWith('r1', {
      ip: '127.0.0.1',
      userAgent: 'jest',
    });
    expect(authService.logout).toHaveBeenCalledWith('r1', {
      ip: '127.0.0.1',
      userAgent: 'jest',
    });
  });
});
