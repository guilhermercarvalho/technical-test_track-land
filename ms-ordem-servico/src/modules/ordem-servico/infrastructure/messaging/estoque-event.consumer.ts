import { EstoqueIndisponivelHandler } from '@application/handlers/estoque-indisponivel.handler';
import { EstoqueReservadoHandler } from '@application/handlers/estoque-reservado.handler';
import { EstoqueIndisponivelEventDto, EstoqueReservadoEventDto } from '@application/ports/estoque-event-dtos';
import { EstoqueEventType } from '@domain/events/estoque-event-types.enum';
import { IdempotencyService } from '@domain/services/idempotency.service';
import { AmqpConnection, Nack, RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import { Injectable, Logger } from '@nestjs/common';
import { context, SpanKind, trace } from '@opentelemetry/api';
import { TracingService } from '@shared/tracing/tracing.service';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

@Injectable()
export class EstoqueEventConsumer {
  private readonly logger = new Logger(EstoqueEventConsumer.name);

  constructor(
    private readonly idempotencyService: IdempotencyService,
    private readonly amqpConnection: AmqpConnection,
    private readonly reservadoHandler: EstoqueReservadoHandler,
    private readonly indisponivelHandler: EstoqueIndisponivelHandler,
    private readonly tracingService: TracingService,
  ) { }

  @RabbitSubscribe({
    exchange: 'ordem-servico.exchange',
    routingKey: 'estoque.*',
    queue: 'os.estoque.events',
    queueOptions: {
      durable: true,
      deadLetterExchange: 'ordem-servico.dlx',
      // messageTtl removido – a fila não expira mensagens automaticamente
    },
    createQueueIfNotExists: true,
  })
  public async handleEstoqueEvent(msg: any, raw: any): Promise<void> {
    const eventType: EstoqueEventType = raw.fields.routingKey;

    const extractedContext = this.tracingService.extractContext(raw.properties.headers ?? {});

    const span = this.tracingService.startSpan(`${eventType} process`, {
      kind: SpanKind.CONSUMER,
      attributes: {
        'messaging.system': 'rabbitmq',
        'messaging.destination.name': 'os.estoque.events',
        'messaging.operation': 'process',
      },
    });

    return context.with(trace.setSpan(extractedContext, span), async () => {
      try {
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
        span.setAttribute('ordem_servico.id', aggregateId);

        // 2. Verificar idempotência
        const isDuplicate = await this.idempotencyService.isDuplicate(eventType, aggregateId);
        if (isDuplicate) {
          this.logger.warn(`Evento duplicado ignorado: ${eventType} - ${aggregateId}`);
          span.setAttribute('idempotent_skip', true);
          span.setAttribute('idempotent_key', `${eventType}:${aggregateId}`);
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

          // Erros de negócio permanentes → descartar imediatamente
          if ((error as any)?.code === 'ORDEM_SERVICO_NAO_ENCONTRADA') {
            this.logger.warn(`OS inexistente (código ${(error as any).code}), descartando mensagem: ${aggregateId}`);
            throw new Nack(false);
          }

          // Contador de retry via header customizado
          const retryCountHeader = raw.properties.headers?.['x-retry-count'];
          const currentRetry = typeof retryCountHeader === 'number' ? retryCountHeader : 0;
          const nextRetry = currentRetry + 1;
          const maxRetries = 3;

          if (nextRetry >= maxRetries) {
            // Envia para DLQ terminal
            this.logger.error(`Enviando para DLQ terminal após ${nextRetry} tentativas`);
            await this.amqpConnection.publish(
              'ordem-servico.final-dlx',
              'os.dlq',
              {
                originalMessage: msg,
                error: (error as Error).message,
                routingKey: eventType,
              },
              { persistent: true },
            );
            throw new Nack(false);
          }

          // Retry com delay: publicar na exchange de DLX, que roteará para a fila de delay
          const updatedHeaders = {
            ...(raw.properties.headers || {}),
            'x-retry-count': nextRetry,
          };

          this.logger.warn(`Republicando na DLX para retry com delay (tentativa ${nextRetry})`);
          await this.amqpConnection.publish(
            'ordem-servico.dlx',          // <-- publica na DLX
            raw.fields.routingKey,        // mantém a routing key original (estoque.*)
            msg,
            {
              persistent: true,
              headers: updatedHeaders,
            },
          );

          // Remove a mensagem original da fila principal
          throw new Nack(false);
        }
      } finally {
        span.end();
      }
    });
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
