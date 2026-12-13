import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Interval } from '@nestjs/schedule';
import { MetricService } from './metric.service';

interface ManagementQueue {
  name: string;
  messages_ready?: number;
  messages_unacknowledged?: number;
  consumers?: number;
}

/**
 * Coleta profundidade de filas/DLQ via RabbitMQ Management API e expõe no
 * Prometheus. Não depende de plugin adicional no broker.
 */
@Injectable()
export class RabbitQueueMetricsJob implements OnApplicationBootstrap {
  private readonly logger = new Logger(RabbitQueueMetricsJob.name);
  private lastError?: string;

  constructor(
    private readonly config: ConfigService,
    @Optional() private readonly metrics?: MetricService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.collect();
  }

  @Interval(15_000)
  async collect(): Promise<void> {
    if (!this.metrics) return;

    const baseUrl =
      this.config.get<string>('RABBITMQ_MANAGEMENT_URL') ??
      'http://localhost:15672';
    const user = this.config.get<string>('RABBITMQ_USER', 'dev');
    const password = this.config.get<string>('RABBITMQ_PASSWORD', 'dev-pass');
    const auth = Buffer.from(`${user}:${password}`).toString('base64');

    try {
      const response = await fetch(
        `${baseUrl.replace(/\/$/, '')}/api/queues/%2F`,
        {
          headers: { Authorization: `Basic ${auth}` },
          signal: AbortSignal.timeout(5_000),
        },
      );
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const queues = (await response.json()) as ManagementQueue[];

      const messages = this.metrics.gauge(
        'trackland_rabbitmq_queue_messages',
        'Mensagens por fila/estado no RabbitMQ',
        ['queue', 'state'],
      );
      const consumers = this.metrics.gauge(
        'trackland_rabbitmq_queue_consumers',
        'Consumers conectados por fila',
        ['queue'],
      );
      const dlq = this.metrics.gauge(
        'trackland_rabbitmq_dlq_messages',
        'Mensagens atuais na DLQ',
      );

      messages.reset();
      consumers.reset();
      for (const queue of queues) {
        const ready = Number(queue.messages_ready ?? 0);
        const unacked = Number(queue.messages_unacknowledged ?? 0);
        messages.set({ queue: queue.name, state: 'ready' }, ready);
        messages.set({ queue: queue.name, state: 'unacked' }, unacked);
        consumers.set({ queue: queue.name }, Number(queue.consumers ?? 0));
        if (queue.name === 'trackland.dlq') {
          dlq.set(ready + unacked);
        }
      }
      this.lastError = undefined;
    } catch (error) {
      const message = (error as Error)?.message ?? String(error);
      if (message !== this.lastError) {
        this.lastError = message;
        this.logger.warn(
          `Não foi possível coletar métricas do RabbitMQ (${baseUrl}): ${message}`,
        );
      }
    }
  }
}
