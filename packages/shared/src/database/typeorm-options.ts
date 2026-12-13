import { ConfigService } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';

export interface DatabaseOptions {
  /** Nome lógico do serviço (logs). */
  serviceName: string;
  /** Env com o nome do banco, ex.: POSTGRES_OS_DB. */
  databaseEnv: string;
  /** Glob absoluto das migrations compiladas. */
  migrations: string[];
}

function buildUrl(config: ConfigService, databaseEnv: string): string {
  const explicit = config.get<string>('DATABASE_URL');
  if (explicit) return explicit;

  const user = config.get<string>('POSTGRES_USER', 'dev');
  const password = config.get<string>('POSTGRES_PASSWORD', 'dev-pass');
  const host = config.get<string>('POSTGRES_HOST', 'localhost');
  const port = config.get<string>('POSTGRES_PORT', '5432');
  const database = config.get<string>(databaseEnv, `trackland_${databaseEnv}`);
  return `postgresql://${user}:${password}@${host}:${port}/${database}`;
}

/**
 * Opções TypeORM compartilhadas.
 *
 * - `synchronize` desligado por padrão; migrations são a fonte de verdade.
 * - Em dev, `DB_SYNCHRONIZE=true` pode ser usado para prototipar (desliga
 *   `migrationsRun` para evitar conflito).
 */
export function createTypeOrmOptions(options: DatabaseOptions) {
  return (config: ConfigService): TypeOrmModuleOptions => {
    const synchronize =
      config.get<string>('DB_SYNCHRONIZE', 'false') === 'true';
    const migrationsRun =
      !synchronize &&
      config.get<string>('DB_MIGRATIONS_RUN', 'true') === 'true';

    return {
      type: 'postgres',
      url: buildUrl(config, options.databaseEnv),
      autoLoadEntities: true,
      synchronize,
      migrationsRun,
      migrations: options.migrations,
      logging: config.get<string>('DB_LOGGING', 'false') === 'true',
      applicationName: options.serviceName,
    };
  };
}
