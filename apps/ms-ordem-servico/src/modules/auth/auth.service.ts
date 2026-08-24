import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from './users.service';

@Injectable()
export class AuthService {
  constructor(
    private usersService: UsersService,
    private jwtService: JwtService,
  ) { }

  async login(username: string, password: string): Promise<{ access_token: string }> {
    const user = await this.usersService.validateUser(username, password);
    const role = username === 'admin' ? 'admin' : undefined;
    // CORRETO: usa clientId (inglês)
    const payload = { sub: user.id, username: user.username, clientId: user.clientId, ...(role && { role })  };
    return {
      access_token: this.jwtService.sign(payload),
    };
  }
}
