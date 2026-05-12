import { MessagingModule } from '@infrastructure/messaging/messaging.module';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { MetricsModule } from './infrastructure/metrics/metrics.module';
import { RedisThrottlerStorage } from './infrastructure/throttler/redis-throttler-storage.service';
import { TracingModule } from './infrastructure/tracing/tracing.module';
import { AuthModule } from './modules/auth/auth.module';
import { HealthModule } from './modules/health/health.module';
import { OrdemServicoModule } from './modules/ordem-servico/ordem-servico.module';
import { LoggerModule } from './infrastructure/logger/logger.module';

const isTest = true;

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
        throttlers: isTest
          ? []
          : [
            {
              ttl: config.get<number>('THROTTLER_TTL', 60) * 1000, // agora em milissegundos
              limit: config.get<number>('THROTTLER_LIMIT', 100),
              blockDuration: 60000,
            }
          ],
        storage: isTest
          ? undefined
          : new RedisThrottlerStorage(),
      }),
    }),
    MessagingModule,
    OrdemServicoModule,
    HealthModule,
    AuthModule
  ],
  controllers: [],
  providers: [],
})
export class AppModule { }
