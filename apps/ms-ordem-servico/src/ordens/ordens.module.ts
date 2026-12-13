import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrdensController } from './ordens.controller';
import { OrdensService } from './ordens.service';
import { OrdensRepository } from './ordens.repository';
import { EstoqueEventConsumer } from './estoque-event.consumer';
import { ReconciliaNaoAlocadasJob } from './reconcilia-nao-alocadas.job';
import { OrdensMetricsJob } from './ordens-metrics.job';
import { OrdemServico } from './ordem.entity';
import { HttpIdempotencyRecord } from '../idempotency/http-idempotency.entity';
import { HttpIdempotencyService } from '../idempotency/http-idempotency.service';
import { HttpIdempotencyCleanupJob } from '../idempotency/http-idempotency-cleanup.job';

@Module({
  imports: [TypeOrmModule.forFeature([OrdemServico, HttpIdempotencyRecord])],
  controllers: [OrdensController, EstoqueEventConsumer],
  providers: [
    OrdensService,
    OrdensRepository,
    HttpIdempotencyService,
    HttpIdempotencyCleanupJob,
    ReconciliaNaoAlocadasJob,
    OrdensMetricsJob,
  ],
  exports: [OrdensService],
})
export class OrdensModule {}
