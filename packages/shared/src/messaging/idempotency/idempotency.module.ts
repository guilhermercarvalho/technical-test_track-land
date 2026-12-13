import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IdempotencyCleanupJob } from './idempotency-cleanup.job';
import { IdempotencyRecord } from './idempotency.entity';
import { IdempotencyService } from './idempotency.service';

/**
 * O agendamento (`ScheduleModule.forRoot()`) é responsabilidade do app,
 * que deve importá-lo uma única vez no módulo raiz.
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([IdempotencyRecord])],
  providers: [IdempotencyService, IdempotencyCleanupJob],
  exports: [IdempotencyService],
})
export class IdempotencyModule {}
