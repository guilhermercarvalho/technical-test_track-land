import { createHash } from 'node:crypto';
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { Repository } from 'typeorm';
import { Role } from '@trackland/contracts';
import { User } from './user.entity';

const DEMO_CLIENTE_IDS: Record<string, string> = {
  cliente1: '11111111-1111-4111-8111-111111111111',
  cliente2: '11111111-1111-4111-8111-111111111112',
  cliente3: '11111111-1111-4111-8111-111111111113',
};

/**
 * Garante usuários de desenvolvimento:
 * - admin (`ADMIN_USER`/`ADMIN_PASS`) com role ADMIN;
 * - usuários de cliente (`DEMO_USERS`) com role CLIENTE e `clienteId` estável.
 * Em produção, o admin é criado a partir das variáveis e os demo são desligados.
 */
@Injectable()
export class AuthSeeder implements OnApplicationBootstrap {
  private readonly logger = new Logger(AuthSeeder.name);

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly config: ConfigService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const isProduction = this.config.get('NODE_ENV') === 'production';
    const adminUser = this.config.get<string>('ADMIN_USER');

    if (adminUser) {
      await this.ensureUser(
        adminUser,
        this.config.get('ADMIN_PASS', 'dev-pass'),
        Role.ADMIN,
        null,
      );
    } else if (!isProduction) {
      await this.ensureUser('dev', 'dev-pass', Role.ADMIN, null);
    }

    if (
      this.config.get('SEED_DEMO_USERS', isProduction ? 'false' : 'true') !==
      'true'
    ) {
      return;
    }

    const demoPassword = this.config.get('DEMO_PASSWORD', 'dev-pass');
    const demoUsers = this.config
      .get<string>('DEMO_USERS', 'cliente1,cliente2,cliente3')
      .split(',')
      .map((user) => user.trim())
      .filter(Boolean);

    for (const demoUser of demoUsers) {
      await this.ensureUser(
        demoUser,
        demoPassword,
        Role.CLIENTE,
        this.demoClienteId(demoUser),
      );
    }
  }

  private async ensureUser(
    username: string,
    password: string,
    role: Role,
    clienteId: string | null,
  ): Promise<void> {
    const exists = await this.users.findOne({ where: { username } });
    if (exists) {
      const needsUpdate =
        exists.role !== role ||
        (exists.clienteId ?? null) !== clienteId ||
        exists.isAdmin !== (role === Role.ADMIN);
      if (needsUpdate) {
        exists.role = role;
        exists.clienteId = clienteId;
        exists.isAdmin = role === Role.ADMIN;
        await this.users.save(exists);
        this.logger.log(
          `Usuário '${username}' atualizado para role=${role}/clienteId=${clienteId ?? '-'}`,
        );
      }
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    await this.users.save(
      this.users.create({
        username,
        passwordHash,
        role,
        clienteId,
        isAdmin: role === Role.ADMIN,
      }),
    );
    this.logger.log(
      `Usuário ${role === Role.ADMIN ? 'admin' : 'de desenvolvimento'} criado: '${username}'`,
    );
  }

  private demoClienteId(username: string): string {
    if (DEMO_CLIENTE_IDS[username]) return DEMO_CLIENTE_IDS[username];
    const hex = createHash('sha256')
      .update(username)
      .digest('hex')
      .slice(0, 32);
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  }
}
