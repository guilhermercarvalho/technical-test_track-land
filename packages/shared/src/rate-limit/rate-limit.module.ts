import { DynamicModule, Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import Redis from 'ioredis';

/**
 * Rate limiting compartilhado.
 *
 * Usa Redis quando `REDIS_HOST` está definido (estado distribuído entre
 * réplicas) e cai para memória em dev/testes. O app registra o guard
 * (`UserThrottlerGuard`) via `APP_GUARD`.
 */
@Global()
@Module({})
export class RateLimitModule {
  static forRoot(): DynamicModule {
    return {
      global: true,
      module: RateLimitModule,
      imports: [
        ThrottlerModule.forRootAsync({
          inject: [ConfigService],
          useFactory: (config: ConfigService) => {
            const redisHost = config.get<string>('REDIS_HOST');
            const storage = redisHost
              ? new ThrottlerStorageRedisService(
                  new Redis({
                    host: redisHost,
                    port: Number(config.get('REDIS_PORT', 6379)),
                    password: config.get<string>('REDIS_PASSWORD') || undefined,
                    maxRetriesPerRequest: 2,
                  }),
                )
              : undefined;

            return {
              throttlers: [
                {
                  ttl: Number(config.get('THROTTLER_TTL_MS', 60_000)),
                  limit: Number(config.get('THROTTLER_LIMIT', 100)),
                },
              ],
              storage,
            };
          },
        }),
      ],
      exports: [ThrottlerModule],
    };
  }
}
