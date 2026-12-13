import { resolve } from 'node:path';
import {
  MessageConsumerPact,
  asynchronousBodyHandler,
} from '@pact-foundation/pact';
import { ROUTING_KEYS } from '@trackland/contracts';
import { EstoqueEventConsumer } from '../src/ordens/estoque-event.consumer';
import { OrdensService } from '../src/ordens/ordens.service';
import { IdempotencyService } from '@trackland/shared';

/**
 * Contrato consumidor (ms-ordem-servico) × provedor (ms-estoque) para os
 * eventos de resposta. Gera pacts/ms-ordem-servico-ms-estoque.json, verificado
 * pelo teste de provider do ms-estoque.
 */
describe('Pact — mensagens estoque.* consumidas pela OS', () => {
  const pact = new MessageConsumerPact({
    consumer: 'ms-ordem-servico',
    provider: 'ms-estoque',
    dir: resolve(__dirname, '../pacts'),
    logLevel: 'warn',
  });

  const buildConsumer = () => {
    const alocarIn = jest.fn().mockResolvedValue(undefined);
    const marcarPendenteIn = jest.fn().mockResolvedValue(undefined);
    const markProcessed = jest.fn().mockResolvedValue(true);
    const consumer = new EstoqueEventConsumer(
      {
        transaction: async (
          cb: (manager: unknown) => Promise<unknown>,
        ) => cb({}),
      } as never,
      { alocarIn, marcarPendenteIn } as unknown as OrdensService,
      { markProcessed } as unknown as IdempotencyService,
    );
    return { consumer, alocarIn, marcarPendenteIn };
  };

  it('consome estoque.reservado', async () => {
    const { consumer, alocarIn } = buildConsumer();
    const envelope = {
      eventId: '11111111-2222-4333-8444-555555555555',
      eventType: ROUTING_KEYS.ESTOQUE_RESERVADO,
      occurredAt: '2026-01-01T00:00:00.000Z',
      correlationId: 'corr-1',
      payload: {
        ordemServicoId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
        dispositivosReservados: [
          { numeroSerie: 'GPS-001', tipo: 'GPS' },
        ],
      },
    };

    await pact
      .given('OS criada e estoque disponível')
      .expectsToReceive('estoque.reservado')
      .withContent(envelope)
      .withMetadata({ contentType: 'application/json' })
      .verify(
        asynchronousBodyHandler(async (body) => {
          await consumer.onReservado(body);
          expect(alocarIn).toHaveBeenCalledWith(
            {},
            envelope.payload.ordemServicoId,
            envelope.payload.dispositivosReservados,
          );
        }),
      );
  });

  it('consome estoque.indisponivel', async () => {
    const { consumer, marcarPendenteIn } = buildConsumer();
    const envelope = {
      eventId: '22222222-3333-4444-8555-666666666666',
      eventType: ROUTING_KEYS.ESTOQUE_INDISPONIVEL,
      occurredAt: '2026-01-01T00:00:00.000Z',
      correlationId: 'corr-2',
      payload: {
        ordemServicoId: 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff',
        motivo: 'ESTOQUE_INSUFICIENTE',
        dispositivosFaltantes: ['GPS'],
      },
    };

    await pact
      .given('OS criada e estoque insuficiente')
      .expectsToReceive('estoque.indisponivel')
      .withContent(envelope)
      .withMetadata({ contentType: 'application/json' })
      .verify(
        asynchronousBodyHandler(async (body) => {
          await consumer.onIndisponivel(body);
          expect(marcarPendenteIn).toHaveBeenCalledWith(
            {},
            envelope.payload.ordemServicoId,
            envelope.payload.motivo,
          );
        }),
      );
  });
});
