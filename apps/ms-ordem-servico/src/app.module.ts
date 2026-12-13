import { join } from 'node:path';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  AuditModule,
  createTypeOrmOptions,
  HealthModule,
  JwtAuthModule,
  MessagingModule,
  MetricsModule,
  OutboxModule,
  RateLimitModule,
  TracklandConfigModule,
  UserThrottlerGuard,
} from '@trackland/shared';
import { AuthModule } from './auth/auth.module';
import { OrdensModule } from './ordens/ordens.module';

@Module({
  imports: [
    TracklandConfigModule.forRoot(),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: createTypeOrmOptions({
        serviceName: 'ms-ordem-servico',
        databaseEnv: 'POSTGRES_OS_DB',
        migrations: [join(__dirname, 'database', 'migrations', '*{.ts,.js}')],
      }),
    }),
    ScheduleModule.forRoot(),
    MessagingModule.forRoot(),
    RateLimitModule.forRoot(),
    JwtAuthModule.forRoot(),
    MetricsModule.forRoot({ serviceName: 'ms-ordem-servico' }),
    OutboxModule.forRoot(),
    AuditModule.forRoot(),
    HealthModule.forRoot({ serviceName: 'ms-ordem-servico' }),
    AuthModule,
    OrdensModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: UserThrottlerGuard }],
})
export class AppModule {}
