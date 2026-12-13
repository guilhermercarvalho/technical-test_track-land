import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  Optional,
} from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { DataSource } from 'typeorm';
import { EventPublisher } from '../messaging/event-publisher.service';
import { MetricService } from '../metrics/metric.service';
import { OutboxMessage, OutboxStatus } from './outbox.entity';

const BATCH_SIZE = 20;
const STALE_PROCESSING_MS = 60_000;

@Injectable()
export class OutboxPublisherJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(OutboxPublisherJob.name);
  private running = false;

  constructor(
    private readonly dataSource: DataSource,
    private readonly publisher: EventPublisher,
    @Optional() private readonly metrics?: MetricService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.drain();
  }

  @Interval(2_000)
  async drain(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const claimed = await this.claim();
      for (const message of claimed) {
        await this.publishOne(message);
      }
      await this.updateGauge();
    } catch (error) {
      this.logger.error(
        `Falha ao processar outbox: ${(error as Error)?.message ?? error}`,
      );
    } finally {
      this.running = false;
    }
  }

  private claim(): Promise<OutboxMessage[]> {
    return this.dataSource.transaction(async (manager) => {
      const now = new Date();
      const stale = new Date(now.getTime() - STALE_PROCESSING_MS);
      const messages = await manager
        .createQueryBuilder(OutboxMessage, 'o')
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .where(
          '(o.status = :pending AND o.nextAttemptAt <= :now) OR (o.status = :processing AND o.lockedAt < :stale)',
          {
            pending: OutboxStatus.PENDING,
            processing: OutboxStatus.PROCESSING,
            now,
            stale,
          },
        )
        .orderBy('o.createdAt', 'ASC')
        // getMany + FOR UPDATE não adiciona LIMIT automaticamente.
        .limit(BATCH_SIZE)
        .getMany();

      if (messages.length === 0) return [];

      for (const message of messages) {
        message.status = OutboxStatus.PROCESSING;
        message.lockedAt = now;
        message.attempts += 1;
      }
      await manager.save(messages);
      return messages;
    });
  }

  private async publishOne(message: OutboxMessage): Promise<void> {
    try {
      const result = await this.publisher.publishEnvelope({
        eventId: message.eventId,
        eventType: message.routingKey,
        occurredAt: message.occurredAt.toISOString(),
        correlationId: message.correlationId ?? undefined,
        payload: message.payload,
      });

      await this.dataSource.transaction(async (manager) => {
        const current = await manager.findOneBy(OutboxMessage, {
          id: message.id,
        });
        if (!current) return;

        current.lockedAt = null;
        if (result.status === 'published') {
          current.status = OutboxStatus.PUBLISHED;
          current.publishedAt = new Date();
          current.lastError = null;
        } else if (result.status === 'dlq') {
          current.status = OutboxStatus.FAILED;
          current.lastError = result.error ?? 'mensagem encaminhada para DLQ';
          this.metrics
            ?.counter(
              'trackland_outbox_failed_total',
              'Mensagens do outbox com falha definitiva',
              ['evento'],
            )
            .inc({ evento: current.routingKey });
        } else {
          current.status = OutboxStatus.PENDING;
          current.lastError = result.error ?? 'falha ao publicar';
          current.nextAttemptAt = new Date(
            Date.now() +
              Math.min(60_000, 2 ** Math.min(current.attempts, 6) * 1000),
          );
        }
        await manager.save(current);
      });
    } catch (error) {
      const messageError = (error as Error)?.message ?? String(error);
      this.logger.error(
        `Outbox ${message.eventId} falhou ao publicar: ${messageError}`,
      );
      await this.dataSource
        .getRepository(OutboxMessage)
        .update(
          { id: message.id },
          {
            status: OutboxStatus.PENDING,
            lockedAt: null,
            lastError: messageError,
            nextAttemptAt: new Date(Date.now() + 5_000),
          },
        )
        .catch(() => undefined);
    }
  }

  private async updateGauge(): Promise<void> {
    if (!this.metrics) return;
    const pending = await this.dataSource.getRepository(OutboxMessage).count({
      where: [
        { status: OutboxStatus.PENDING },
        { status: OutboxStatus.PROCESSING },
      ],
    });
    this.metrics
      .gauge(
        'trackland_outbox_pending',
        'Mensagens do outbox pendentes ou em processamento',
      )
      .set(pending);
  }
}
