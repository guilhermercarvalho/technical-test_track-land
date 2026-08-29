import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import Redis from 'ioredis';
import { RabbitMQModule } from '@golevelup/nestjs-rabbitmq';
import { EXCHANGES } from '@trackland/contracts';
import { HealthModule } from './health/health.module';
import { OrdensModule } from './ordens/ordens.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env'],
    }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres',
        url:
          config.get<string>('DATABASE_URL') ??
          `postgresql://${config.get('POSTGRES_USER')}:${config.get('POSTGRES_PASSWORD')}@localhost:5432/${config.get('POSTGRES_OS_DB')}`,
        autoLoadEntities: true,
        synchronize: config.get('NODE_ENV') !== 'production',
      }),
    }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          {
            ttl: config.get<number>('THROTTLER_TTL_MS', 60000),
            limit: config.get<number>('THROTTLER_LIMIT', 100),
          },
        ],
        storage: new ThrottlerStorageRedisService(
          new Redis({
            host: config.get('REDIS_HOST', 'localhost'),
            port: config.get<number>('REDIS_PORT', 6379),
          }),
        ),
      }),
    }),
    RabbitMQModule.forRoot({
      uri: process.env.RABBITMQ_URL ?? 'amqp://dev:dev-pass@localhost:5672',
      exchanges: [{ name: EXCHANGES.EVENTS, type: 'topic' }],
      connectionInitOptions: { wait: false },
      channels: { default: { prefetchCount: 15, default: true } },
      enableControllerDiscovery: true,
    }),
    HealthModule,
    OrdensModule,
  ],
})
export class AppModule {}
