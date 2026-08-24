import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron } from '@nestjs/schedule';
import { MetricService } from '@trackland/shared/observability/metric.service';

// Interface para a resposta da API do RabbitMQ (fila)
interface RabbitMQQueueResponse {
  messages: number;
  // outros campos existem, mas só precisamos deste
}

@Injectable()
export class UpdateDlqGaugeJob {
  private readonly logger = new Logger(UpdateDlqGaugeJob.name);
  private readonly managementUrl: string;
  private readonly username: string;
  private readonly password: string;

  constructor(
    private readonly configService: ConfigService,
    private readonly metricService: MetricService,
  ) {
    this.managementUrl = this.configService.get<string>('RABBITMQ_MANAGEMENT_URL', 'http://queue:15672');
    this.username = this.configService.get<string>('RABBITMQ_USER', 'guest');
    this.password = this.configService.get<string>('RABBITMQ_PASSWORD', 'guest');
  }

  @Cron('*/30 * * * * *') // a cada 30 segundos
  async updateDlqGauge() {
    try {
      const url = `${this.managementUrl}/api/queues/%2F/estoque.dlq`; // vhost padrão '/'
      const auth = Buffer.from(`${this.username}:${this.password}`).toString('base64');

      const response = await fetch(url, {
        headers: { Authorization: `Basic ${auth}` },
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = (await response.json()) as RabbitMQQueueResponse;
      const messages = data.messages ?? 0;

      const gauge = this.metricService.getGauge('ms_estoque_dlq_terminal_messages_total', {
        description: 'Número de mensagens na DLQ terminal (estoque.dlq)',
      });
      gauge.set(messages);

      this.logger.debug(`DLQ gauge updated: ${messages} messages`);
    } catch (error) {
      this.logger.error(`Failed to update DLQ gauge: ${(error as Error).message}`);
    }
  }
}
