import { Injectable, UnauthorizedException } from '@nestjs/common';
import { User } from './user.entity';

@Injectable()
export class UsersService {
  private readonly users: User[] = [
    {
      id: '1',
      username: 'cliente1',
      clientId: '550e8400-e29b-41d4-a716-446655440001',
    },
  ];

  async validateUser(username: string, password: string): Promise<User> {
    const user = this.users.find(u => u.username === username);
    if (!user || password !== '123456') {
      throw new UnauthorizedException('Credenciais inválidas');
    }
    return user;
  }
}
