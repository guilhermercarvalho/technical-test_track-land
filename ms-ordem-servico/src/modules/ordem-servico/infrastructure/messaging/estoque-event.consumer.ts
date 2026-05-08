import { AmqpConnection, Nack, RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { Injectable, Logger } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { EstoqueIndisponivelHandler } from '../../application/handlers/estoque-indisponivel.handler';
import { EstoqueReservadoHandler } from '../../application/handlers/estoque-reservado.handler';
import {
  EstoqueIndisponivelEventDto,
  EstoqueReservadoEventDto,
} from '../../application/ports/estoque-event-dtos';
import { EstoqueEventType } from '../../domain/events/estoque-event-types.enum';
import { IdempotencyService } from '../../domain/services/idempotency.service';

@Injectable()
export class EstoqueEventConsumer {
  private readonly logger = new Logger(EstoqueEventConsumer.name);

  constructor(
    private readonly idempotencyService: IdempotencyService,
    private readonly amqpConnection: AmqpConnection,
    private readonly reservadoHandler: EstoqueReservadoHandler,
    private readonly indisponivelHandler: EstoqueIndisponivelHandler,
  ) { }

  @RabbitSubscribe({
    exchange: 'ordem-servico.exchange',
    routingKey: 'estoque.*',
    queue: 'os.estoque.events',
    queueOptions: {
      durable: true,
      deadLetterExchange: 'ordem-servico.dlx',
      messageTtl: 10000,
    },
    createQueueIfNotExists: true,
  })
  public async handleEstoqueEvent(msg: any, raw: any): Promise<void> {
    const eventType: EstoqueEventType = raw.fields.routingKey;

    // 1. Validar a estrutura da mensagem
    let dto: EstoqueReservadoEventDto | EstoqueIndisponivelEventDto;
    try {
      if (eventType === EstoqueEventType.ESTOQUE_RESERVADO) {
        dto = this.validateReservado(msg);
      } else {
        dto = this.validateIndisponivel(msg);
      }
    } catch (error) {
      this.logger.error(`Mensagem inválida para ${eventType}: ${(error as Error).message}`);
      throw new Nack(false);
    }

    const aggregateId = dto.ordemServicoId;

    // 2. Verificar idempotência
    const isDuplicate = await this.idempotencyService.isDuplicate(eventType, aggregateId);
    if (isDuplicate) {
      this.logger.warn(`Evento duplicado ignorado: ${eventType} - ${aggregateId}`);
      return;
    }

    try {
      // 3. Delegar ao handler correspondente
      if (dto instanceof EstoqueReservadoEventDto) {
        await this.reservadoHandler.handle(dto);
      } else {
        await this.indisponivelHandler.handle(dto);
      }

      // 4. Marcar como processado (idempotência)
      await this.idempotencyService.markAsProcessed(eventType, aggregateId);
    } catch (error) {
      this.logger.error(`Falha ao processar evento ${eventType}: ${(error as Error).message}`);

      // Tratamento de retry via x-death
      const deathHeader = raw.properties.headers?.['x-death'];
      let currentRetryCount = 0;
      if (Array.isArray(deathHeader)) {
        const relevantDeaths = deathHeader.filter((d: any) => d.queue === 'os.estoque.events');
        if (relevantDeaths.length > 0) {
          currentRetryCount = Math.max(...relevantDeaths.map((d: any) => d.count));
        }
      }

      const maxRetries = 3;
      if (currentRetryCount + 1 >= maxRetries) {
        this.logger.error(`Enviando para DLQ terminal`);
        await this.amqpConnection.publish(
          'ordem-servico.final-dlx',
          'os.dlq',
          { originalMessage: msg, error: (error as Error).message, routingKey: eventType },
          { persistent: true },
        );
        throw new Nack(false);
      } else {
        this.logger.warn(`Reencaminhando para retry (tentativa ${currentRetryCount + 1})`);
        throw new Nack(true);
      }
    }
  }

  private validateReservado(payload: any): EstoqueReservadoEventDto {
    const instance = plainToInstance(EstoqueReservadoEventDto, payload, {
      enableImplicitConversion: false,
    });
    const errors = validateSync(instance, { whitelist: true, forbidNonWhitelisted: true });
    if (errors.length > 0) {
      throw new Error(
        `Validação falhou (EstoqueReservado): ${errors.map(e => e.toString()).join('; ')}`,
      );
    }
    return instance;
  }

  private validateIndisponivel(payload: any): EstoqueIndisponivelEventDto {
    const instance = plainToInstance(EstoqueIndisponivelEventDto, payload, {
      enableImplicitConversion: false,
    });
    const errors = validateSync(instance, { whitelist: true, forbidNonWhitelisted: true });
    if (errors.length > 0) {
      throw new Error(
        `Validação falhou (EstoqueIndisponivel): ${errors.map(e => e.toString()).join('; ')}`,
      );
    }
    return instance;
  }
}
