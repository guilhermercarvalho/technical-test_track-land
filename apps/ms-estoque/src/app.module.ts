import { join } from 'node:path';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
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
  TracklandConfigModule,
} from '@trackland/shared';
import { EstoqueModule } from './estoque/estoque.module';

@Module({
  imports: [
    TracklandConfigModule.forRoot(),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: createTypeOrmOptions({
        serviceName: 'ms-estoque',
        databaseEnv: 'POSTGRES_ESTOQUE_DB',
        migrations: [join(__dirname, 'database', 'migrations', '*{.ts,.js}')],
      }),
    }),
    ScheduleModule.forRoot(),
    MessagingModule.forRoot(),
    JwtAuthModule.forRoot(),
    MetricsModule.forRoot({ serviceName: 'ms-estoque' }),
    OutboxModule.forRoot(),
    AuditModule.forRoot(),
    HealthModule.forRoot({ serviceName: 'ms-estoque' }),
    EstoqueModule,
  ],
})
export class AppModule {}
