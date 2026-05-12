import { AmqpConnection, RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface EstoqueMockConfig {
  failureProbability: number; // 0-1
  failForOrdemServicoIds?: string[];
  alwaysFail?: boolean;
}

@Injectable()
export class EstoqueMockService implements OnModuleInit {
  private readonly logger = new Logger(EstoqueMockService.name);
  private config: EstoqueMockConfig = {
    failureProbability: 0,
    alwaysFail: false,
  };

  constructor(
    private readonly amqpConnection: AmqpConnection,
    private readonly configService: ConfigService,
  ) { }

  async onModuleInit() {
    this.logger.log('EstoqueMockService inicializado');
  }

  configure(config: Partial<EstoqueMockConfig>) {
    this.config = { ...this.config, ...config };
    this.logger.log(`Configuração atualizada: ${JSON.stringify(this.config)}`);
  }

  @RabbitSubscribe({
    exchange: 'ordem-servico.exchange',
    routingKey: 'os.criada',
    queue: 'estoque.mock.queue',
    queueOptions: {
      durable: false,
      autoDelete: true,
    },
    createQueueIfNotExists: true,
  })
  async handleOrdemServicoCriada(msg: any) {
    this.logger.log(`Recebida OS criada: ${JSON.stringify(msg)}`);

    const ordemServicoId = msg.aggregateId;
    const shouldFail = this.shouldFail(ordemServicoId);

    if (shouldFail) {
      this.logger.log(`Respondendo com ESTOQUE_INDISPONIVEL para OS ${ordemServicoId}`);
      await this.publishEstoqueIndisponivel(ordemServicoId);
    } else {
      this.logger.log(`Respondendo com ESTOQUE_RESERVADO para OS ${ordemServicoId}`);
      await this.publishEstoqueReservado(ordemServicoId);
    }
  }

  private shouldFail(ordemServicoId: string): boolean {
    if (this.config.alwaysFail) return true;
    if (this.config.failForOrdemServicoIds?.includes(ordemServicoId)) return true;
    if (this.config.failureProbability > 0) {
      return Math.random() < this.config.failureProbability;
    }
    return false;
  }

  private async publishEstoqueReservado(ordemServicoId: string) {
    await this.amqpConnection.publish(
      'ordem-servico.exchange',
      'estoque.reservado',
      {
        ordemServicoId,
        dispositivosReservados: ['GPS-001', 'TEMPERATURA-002'],
      },
      { persistent: true },
    );
  }

  private async publishEstoqueIndisponivel(ordemServicoId: string) {
    await this.amqpConnection.publish(
      'ordem-servico.exchange',
      'estoque.indisponivel',
      {
        ordemServicoId,
        dispositivosFaltantes: ['GPS-001'],
      },
      { persistent: true },
    );
  }
}
