import { DynamicModule, Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { envFilePaths } from './env-files';
import { validateEnv } from './validate-env';

/**
 * Configuração compartilhada de ambiente.
 *
 * - Carrega o `.env` da raiz do monorepo mesmo quando o processo é iniciado
 *   com cwd em `apps/<serviço>` (bug comum em monorepos com Turborepo).
 * - `cache: true` evita leituras repetidas em tempo de request.
 * - `validate` falha rápido em produção se faltar variável crítica.
 */
@Global()
@Module({})
export class TracklandConfigModule {
  static forRoot(): DynamicModule {
    return {
      global: true,
      module: TracklandConfigModule,
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          cache: true,
          expandVariables: true,
          envFilePath: envFilePaths(),
          validate: validateEnv,
        }),
      ],
      exports: [ConfigModule],
    };
  }
}
