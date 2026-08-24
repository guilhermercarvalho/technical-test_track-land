import "reflect-metadata";
import { Nack } from '@golevelup/nestjs-rabbitmq';

jest.mock('@opentelemetry/api', () => ({
  SpanKind: { CONSUMER: 'CONSUMER' },
  context: { with: (_ctx: unknown, cb: () => Promise<void>) => cb() },
  trace: { setSpan: () => undefined },
}));

import { RK } from '@trackland/shared/messaging';
import { PerfilNaoMapeadoException } from '../../../domain/exceptions/estoque.exception';
import { EstoquePublisher } from '../estoque.publisher';
import { OrdemServicoCriadaConsumer } from './ordem-servico-criada.consumer';

const OS_ID = 'd3b07384-d9a0-4b87-8f2c-1a2b3c4d5e6f';

const makeDeps = () => {
  const amqpConnection = { publish: jest.fn() };
  const entityManager = { count: jest.fn().mockResolvedValue(0) };
  const processarUseCase = { execute: jest.fn().mockResolvedValue(undefined) };
  const estoquePublisher = {
    publishIndisponivel: jest.fn().mockResolvedValue(undefined),
    publishReservado: jest.fn(),
  };
  const idempotencyService = {
    claim: jest.fn().mockResolvedValue(true),
    delete: jest.fn().mockResolvedValue(undefined),
  };
  const retryHelper = {
    handleFailure: jest.fn().mockResolvedValue('ack-terminal'),
    sendToTerminalDlq: jest.fn().mockResolvedValue(undefined),
  };
  const tracingService = {
    extractContext: jest.fn().mockReturnValue(undefined),
    startSpan: jest.fn().mockReturnValue({
      setAttribute: jest.fn(),
      recordException: jest.fn(),
      end: jest.fn(),
    }),
  };
  const metricService = {
    getCounter: jest.fn().mockReturnValue({ inc: jest.fn() }),
    getHistogram: jest.fn().mockReturnValue({ observe: jest.fn() }),
  };

  const consumer = new OrdemServicoCriadaConsumer(
    amqpConnection as any,
    entityManager as any,
    processarUseCase as any,
    estoquePublisher as any,
    idempotencyService as any,
    retryHelper as any,
    tracingService as any,
    metricService as any,
  );

  const raw = { properties: { headers: {} }, fields: { routingKey: RK.OS_CRIADA } };
  const validEnvelope = () => ({
    eventId: '11111111-1111-4111-8111-111111111111',
    eventType: RK.OS_CRIADA,
    eventVersion: 1,
    occurredAt: new Date().toISOString(),
    data: {
      ordemServicoId: OS_ID,
      clienteId: 'd3b07384-d9a0-4b87-8f2c-1a2b3c4d5e60',
      veiculoId: 'd3b07384-d9a0-4b87-8f2c-1a2b3c4d5e61',
      perfilMonitoramentoId: PERFIL_ID,
    },
  });

  return {
    consumer, raw, validEnvelope, amqpConnection, entityManager,
    processarUseCase, estoquePublisher, idempotencyService, retryHelper,
  };
};

const PERFIL_ID = '33d5ca9c-4ddc-427a-b796-4e52f04abbd7';

describe('OrdemServicoCriadaConsumer (C3/M3/R17)', () => {
  it('payload inválido → DLQ terminal + ack (sem Nack)', async () => {
    const d = makeDeps();
    await d.consumer.handle({ garbage: true }, d.raw);
    expect(d.retryHelper.sendToTerminalDlq).toHaveBeenCalledTimes(1);
  });

  it('claim duplicado COM reservas existentes → ack silencioso', async () => {
    const d = makeDeps();
    d.idempotencyService.claim.mockResolvedValue(false);
    d.entityManager.count.mockResolvedValue(2); // há reservas

    await d.consumer.handle(d.validEnvelope(), d.raw);

    expect(d.processarUseCase.execute).not.toHaveBeenCalled();
  });

  it('⭐ R17: claim duplicado SEM reservas → reprocessa (reverificação)', async () => {
    const d = makeDeps();
    d.idempotencyService.claim
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true); // reclaim após delete
    d.entityManager.count.mockResolvedValue(0);

    await d.consumer.handle(d.validEnvelope(), d.raw);

    expect(d.idempotencyService.delete).toHaveBeenCalledWith(RK.OS_CRIADA, OS_ID);
    expect(d.processarUseCase.execute).toHaveBeenCalledWith(OS_ID, PERFIL_ID);
  });

  it('⭐ C3: PerfilNaoMapeado → publica indisponivel PERFIL_NAO_MAPEADO e ACK', async () => {
    const d = makeDeps();
    d.processarUseCase.execute.mockRejectedValue(
      new PerfilNaoMapeadoException('perfil-sem-mapa'),
    );

    const result = await d.consumer.handle(d.validEnvelope(), d.raw);

    expect(result).toBeUndefined(); // sem Nack → ack
    expect(d.estoquePublisher.publishIndisponivel).toHaveBeenCalledWith(
      OS_ID,
      [],
      'PERFIL_NAO_MAPEADO',
    );
  });

  it('erro transitório → lança Nack(false) para o ciclo delay', async () => {
    const d = makeDeps();
    d.processarUseCase.execute.mockRejectedValue(new Error('boom'));
    d.retryHelper.handleFailure.mockResolvedValue('nack-retry');

    await expect(d.consumer.handle(d.validEnvelope(), d.raw)).rejects.toMatchObject({
      constructor: Nack,
      requeue: false,
    });
    // golevelu: throw new Nack(false) → mensagem vai à DLX
    try {
      await d.consumer.handle(d.validEnvelope(), d.raw);
    } catch (err) {
      expect(err).toBeInstanceOf(Nack);
      expect((err as Nack).requeue).toBe(false);
    }
  });
});
