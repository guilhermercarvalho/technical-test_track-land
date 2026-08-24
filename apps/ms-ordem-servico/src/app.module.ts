import { MessagingModule } from '@infrastructure/messaging/messaging.module';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { HttpThrottlerGuard } from './modules/ordem-servico/infrastructure/guards/http-throttler.guard';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MetricsModule } from '@trackland/shared/observability/metrics.module';
import { RedisThrottlerStorage } from './infrastructure/throttler/redis-throttler-storage.service';
import { TracingModule } from '@trackland/shared/observability/tracing.module';
import { AuthModule } from './modules/auth/auth.module';
import { HealthModule } from './modules/health/health.module';
import { OrdemServicoModule } from './modules/ordem-servico/ordem-servico.module';
import { LoggerModule } from '@trackland/shared/observability/logger.module';

@Module({
  imports: [
    LoggerModule,
    MetricsModule,
    TracingModule,
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      ignoreEnvFile: process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'test',
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        url: configService.get<string>('DATABASE_URL'),
        entities: [__dirname + '/**/*.entity{.ts,.js}'],
        autoLoadEntities: true,
        synchronize: process.env.NODE_ENV === 'test',
        migrations: [__dirname + '/infrastructure/migrations/*{.ts,.js}'],
        migrationsRun: false,
        logging: true,
      }),
      inject: [ConfigService],
    }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
            {
              ttl: config.get<number>('THROTTLER_TTL', 60) * 1000, // agora em milissegundos
              limit: config.get<number>('THROTTLER_LIMIT', 100),
              blockDuration: 60000,
            }
          ],
        storage: new RedisThrottlerStorage(),
      }),
    }),
    MessagingModule,
    OrdemServicoModule,
    HealthModule,
    AuthModule
  ],
  controllers: [],
  providers: [
    // ⭐ B3 (Spec 4 §4.5): ThrottlerGuard global — 429 de fato
    // ⭐ B3 (Spec 4 §4.5): rate limit global restrito a HTTP (consumers AMQP ignorados)
    { provide: APP_GUARD, useClass: HttpThrottlerGuard },
  ],
})
export class AppModule { }
