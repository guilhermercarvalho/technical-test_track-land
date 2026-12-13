import { ConfigService } from '@nestjs/config';
import { Role } from '@trackland/contracts';
import { AuthSeeder } from './auth.seeder';
import { User } from './user.entity';

jest.mock('bcrypt', () => ({ hash: jest.fn(), compare: jest.fn() }));
import * as bcrypt from 'bcrypt';

describe('AuthSeeder', () => {
  let seeder: AuthSeeder;
  let users: { findOne: jest.Mock; save: jest.Mock; create: jest.Mock };
  let config: { get: jest.Mock };

  beforeEach(() => {
    jest.mocked(bcrypt.hash).mockReset();
    users = { findOne: jest.fn(), save: jest.fn(), create: jest.fn() };
    config = { get: jest.fn() };
    seeder = new AuthSeeder(users as never, config as never);
  });

  it('não recria quando o admin já existe com role correta', async () => {
    config.get.mockImplementation((key: string, fallback: unknown) => {
      if (key === 'ADMIN_USER') return 'dev';
      if (key === 'SEED_DEMO_USERS') return 'false';
      return fallback;
    });
    users.findOne.mockResolvedValueOnce(
      Object.assign(new User(), {
        username: 'dev',
        role: Role.ADMIN,
        clienteId: null,
        isAdmin: true,
      }),
    );

    await seeder.onApplicationBootstrap();

    expect(users.findOne).toHaveBeenCalledWith({ where: { username: 'dev' } });
    expect(users.save).not.toHaveBeenCalled();
  });

  it('cria o admin com role ADMIN', async () => {
    config.get.mockImplementation((key: string, fallback: unknown) => {
      if (key === 'ADMIN_USER') return 'dev';
      if (key === 'SEED_DEMO_USERS') return 'false';
      return fallback;
    });
    users.findOne.mockResolvedValueOnce(null);
    jest.mocked(bcrypt.hash).mockResolvedValueOnce('hashed' as never);
    users.create.mockImplementation((data) => data);

    await seeder.onApplicationBootstrap();

    expect(users.create).toHaveBeenCalledWith({
      username: 'dev',
      passwordHash: 'hashed',
      role: Role.ADMIN,
      clienteId: null,
      isAdmin: true,
    });
  });

  it('cria clientes com role CLIENTE e clienteId estável', async () => {
    config.get.mockImplementation((key: string, fallback: unknown) => {
      if (key === 'ADMIN_USER') return 'dev';
      if (key === 'SEED_DEMO_USERS') return 'true';
      if (key === 'DEMO_USERS') return 'cliente1, cliente2';
      if (key === 'DEMO_PASSWORD') return '123456';
      return fallback;
    });
    users.findOne.mockResolvedValue(null);
    jest.mocked(bcrypt.hash).mockResolvedValue('hashed' as never);
    users.create.mockImplementation((data) => data);

    await seeder.onApplicationBootstrap();

    expect(users.create).toHaveBeenCalledWith(
      expect.objectContaining({
        username: 'cliente1',
        role: Role.CLIENTE,
        clienteId: '11111111-1111-4111-8111-111111111111',
        isAdmin: false,
      }),
    );
    expect(users.create).toHaveBeenCalledWith(
      expect.objectContaining({
        username: 'cliente2',
        role: Role.CLIENTE,
        clienteId: '11111111-1111-4111-8111-111111111112',
        isAdmin: false,
      }),
    );
  });

  it('atualiza role/clienteId de usuário existente', async () => {
    config.get.mockImplementation((key: string, fallback: unknown) => {
      if (key === 'ADMIN_USER') return 'admin';
      if (key === 'SEED_DEMO_USERS') return 'true';
      if (key === 'DEMO_USERS') return 'cliente1';
      if (key === 'DEMO_PASSWORD') return '123456';
      return fallback;
    });
    const existing = Object.assign(new User(), {
      username: 'cliente1',
      role: Role.ADMIN,
      clienteId: null,
      isAdmin: true,
    });
    users.findOne.mockResolvedValue(existing);

    await seeder.onApplicationBootstrap();

    expect(existing.role).toBe(Role.CLIENTE);
    expect(existing.clienteId).toBe('11111111-1111-4111-8111-111111111111');
    expect(existing.isAdmin).toBe(false);
    expect(users.save).toHaveBeenCalledWith(existing);
  });
});
