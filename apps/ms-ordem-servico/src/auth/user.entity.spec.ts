import { Role } from '@trackland/contracts';
import { User } from './user.entity';

describe('User', () => {
  it('instancia um usuário com os campos esperados', () => {
    const user = new User();
    user.id = 'u-1';
    user.username = 'dev';
    user.passwordHash = 'hash';
    user.isAdmin = true;
    user.role = Role.ADMIN;
    user.clienteId = null;

    expect(user).toEqual({
      id: 'u-1',
      username: 'dev',
      passwordHash: 'hash',
      isAdmin: true,
      role: Role.ADMIN,
      clienteId: null,
    });
  });
});
