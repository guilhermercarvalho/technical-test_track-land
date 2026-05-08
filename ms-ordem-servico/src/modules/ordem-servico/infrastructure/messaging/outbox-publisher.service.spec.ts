// src/modules/ordem-servico/infrastructure/messaging/outbox-publisher.service.spec.ts

import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { OutboxMessage, OutboxStatus } from '../persistence/outbox-message.entity';
import { isRetryableError } from './error-classifier.util';
import { OutboxPublisherService } from './outbox-publisher.service';

// Mock do classificador de erros para controle total dos testes
jest.mock('./error-classifier.util', () => ({
  isRetryableError: jest.fn(),
}));

describe('OutboxPublisherService', () => {
  let service: OutboxPublisherService;
  let entityManager: jest.Mocked<any>;
  let amqpConnection: jest.Mocked<AmqpConnection>;
  let fakeManager: any;

  beforeEach(() => {
    jest.useFakeTimers();

    amqpConnection = {
      publish: jest.fn(),
    } as any;

    entityManager = {
      transaction: jest.fn(),
    };

    fakeManager = {
      createQueryBuilder: jest.fn(),
      save: jest.fn().mockResolvedValue(undefined),
    };

    fakeManager.createQueryBuilder.mockReturnValue({
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      setLock: jest.fn().mockReturnThis(),
      setOnLocked: jest.fn().mockReturnThis(),
      take: jest.fn().mockReturnThis(),
      getMany: jest.fn(),
    });

    service = new OutboxPublisherService(entityManager, amqpConnection);

    (isRetryableError as jest.Mock).mockReturnValue(true);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.clearAllMocks();
  });

  const createPendingMessage = (overrides = {}): OutboxMessage => ({
    id: 'msg-1',
    type: 'OrdemServicoCriada',
    payload: { aggregateId: 'abc' },
    status: OutboxStatus.PENDING,
    attemptCount: 0,
    createdAt: new Date(),
    ...overrides,
  } as OutboxMessage);

  const mockTransactionWithMessages = (messages: OutboxMessage[]) => {
    (entityManager.transaction as jest.Mock).mockImplementation(
      async (cb: Function) => cb(fakeManager),
    );
    fakeManager.createQueryBuilder().getMany.mockResolvedValue(messages);
  };

  // Cenário 1: sucesso imediato
  it('deve publicar mensagens pendentes e marcar como published (sucesso imediato)', async () => {
    const msg = createPendingMessage();
    mockTransactionWithMessages([msg]);

    (amqpConnection.publish as jest.Mock).mockResolvedValue(undefined);

    await service.publishPendingMessages();

    expect(amqpConnection.publish).toHaveBeenCalledTimes(1);
    expect(amqpConnection.publish).toHaveBeenCalledWith(
      'ordem-servico.exchange',
      'OrdemServicoCriada',
      { aggregateId: 'abc' },
      { persistent: true },
    );

    expect(msg.status).toBe(OutboxStatus.PUBLISHED);
    expect(msg.attemptCount).toBe(0);
    expect(fakeManager.save).toHaveBeenCalledWith(msg);
  });

  // Cenário 2: falha transitória, sucesso no retry
  it('deve aplicar retry com backoff e publicar na segunda tentativa', async () => {
    const msg = createPendingMessage();
    mockTransactionWithMessages([msg]);

    (amqpConnection.publish as jest.Mock)
      .mockRejectedValueOnce(new Error('ECONNREFUSED'))
      .mockResolvedValueOnce(undefined);

    const publishPromise = service.publishPendingMessages();

    // Avança todos os timers pendentes (o setTimeout do backoff)
    await jest.runAllTimersAsync();
    await publishPromise;

    expect(amqpConnection.publish).toHaveBeenCalledTimes(2);
    expect(msg.attemptCount).toBe(1);
    expect(msg.status).toBe(OutboxStatus.PUBLISHED);
    expect(fakeManager.save).toHaveBeenCalledWith(msg);
  });

  // Cenário 3: esgota tentativas e marca FAILED
  it('deve esgotar as tentativas e marcar como failed', async () => {
    const msg = createPendingMessage();
    mockTransactionWithMessages([msg]);

    (amqpConnection.publish as jest.Mock).mockRejectedValue(new Error('timeout'));

    const publishPromise = service.publishPendingMessages();
    await jest.runAllTimersAsync();
    await publishPromise;

    expect(amqpConnection.publish).toHaveBeenCalledTimes(5);
    expect(msg.attemptCount).toBe(5);
    expect(msg.status).toBe(OutboxStatus.FAILED);
    expect(fakeManager.save).toHaveBeenCalledWith(msg);
  });

  // Cenário 4: erro permanente → falha imediata
  it('deve falhar imediatamente se o erro for permanente', async () => {
    const msg = createPendingMessage();
    mockTransactionWithMessages([msg]);

    (isRetryableError as jest.Mock).mockReturnValue(false);
    (amqpConnection.publish as jest.Mock).mockRejectedValue(new Error('ACCESS_REFUSED'));

    await service.publishPendingMessages();

    expect(amqpConnection.publish).toHaveBeenCalledTimes(1);
    expect(msg.attemptCount).toBe(1);
    expect(msg.status).toBe(OutboxStatus.FAILED);
    expect(fakeManager.save).toHaveBeenCalledWith(msg);
  });

  // Cenário 5: múltiplas mensagens
  it('deve processar múltiplas mensagens, com sucesso e falha', async () => {
    const msg1 = createPendingMessage({ id: 'msg-1' });
    const msg2 = createPendingMessage({ id: 'msg-2' });
    mockTransactionWithMessages([msg1, msg2]);

    (amqpConnection.publish as jest.Mock)
      .mockResolvedValueOnce(undefined)            // msg1 OK
      .mockRejectedValueOnce(new Error('timeout'))  // msg2 tentativa 1
      .mockRejectedValueOnce(new Error('timeout'))  // msg2 tentativa 2
      .mockRejectedValueOnce(new Error('timeout'))  // msg2 tentativa 3
      .mockRejectedValueOnce(new Error('timeout'))  // msg2 tentativa 4
      .mockRejectedValueOnce(new Error('timeout')); // msg2 tentativa 5 → falha

    const publishPromise = service.publishPendingMessages();
    await jest.runAllTimersAsync();
    await publishPromise;

    expect(amqpConnection.publish).toHaveBeenCalledTimes(6);
    expect(msg1.status).toBe(OutboxStatus.PUBLISHED);
    expect(msg1.attemptCount).toBe(0);
    expect(msg2.status).toBe(OutboxStatus.FAILED);
    expect(msg2.attemptCount).toBe(5);
    expect(fakeManager.save).toHaveBeenCalledWith(msg1);
    expect(fakeManager.save).toHaveBeenCalledWith(msg2);
  });

  // Cenário 6: falha ao salvar após publicação
  it('deve logar erro mas não interromper o lote se save falhar', async () => {
    const msg = createPendingMessage();
    mockTransactionWithMessages([msg]);

    (amqpConnection.publish as jest.Mock).mockResolvedValue(undefined);
    fakeManager.save.mockRejectedValueOnce(new Error('DB down'));

    await service.publishPendingMessages();

    expect(amqpConnection.publish).toHaveBeenCalledTimes(1);
    expect(msg.status).toBe(OutboxStatus.PUBLISHED);
  });
});
