import { DynamicModule, Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OutboxCleanupJob } from './outbox-cleanup.job';
import { OutboxMessage } from './outbox.entity';
import { OutboxPublisherJob } from './outbox-publisher.job';
import { OutboxService } from './outbox.service';

/**
 * Módulo global do outbox. Depende de `EventPublisher` (MessagingModule) e de
 * `ScheduleModule.forRoot()`/`MetricsModule` no app. O app importa
 * `MessagingModule.forRoot()`, `MetricsModule.forRoot()` e
 * `OutboxModule.forRoot()`.
 */
@Global()
@Module({})
export class OutboxModule {
  static forRoot(): DynamicModule {
    return {
      global: true,
      module: OutboxModule,
      imports: [TypeOrmModule.forFeature([OutboxMessage])],
      providers: [OutboxService, OutboxPublisherJob, OutboxCleanupJob],
      exports: [OutboxService],
    };
  }
}
