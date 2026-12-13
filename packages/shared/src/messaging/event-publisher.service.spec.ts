import { EXCHANGES, ROUTING_KEYS } from '@trackland/contracts';
import { EventPublisher } from './event-publisher.service';

describe('EventPublisher', () => {
  let publisher: EventPublisher;
  let publish: jest.Mock;

  beforeEach(() => {
    publish = jest.fn();
    publisher = new EventPublisher({ publish } as never);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('publica no exchange de eventos com envelope canônico', async () => {
    publish.mockResolvedValueOnce(undefined);

    await publisher.publish(ROUTING_KEYS.ORDEM_CRIADA, { id: 'os-1' });

    const [exchange, routingKey, envelope] = publish.mock.calls[0];
    expect(exchange).toBe(EXCHANGES.EVENTS);
    expect(routingKey).toBe(ROUTING_KEYS.ORDEM_CRIADA);
    expect(envelope).toMatchObject({
      eventType: ROUTING_KEYS.ORDEM_CRIADA,
      payload: { id: 'os-1' },
    });
    expect(envelope.eventId).toBeTruthy();
    expect(envelope.occurredAt).toBeTruthy();
  });

  it('tenta novamente e publica com sucesso após falha transitória', async () => {
    jest.useFakeTimers();
    publish
      .mockRejectedValueOnce(new Error('broker offline'))
      .mockResolvedValueOnce(undefined);

    const promise = publisher.publish(ROUTING_KEYS.ORDEM_CRIADA, {});
    await jest.advanceTimersByTimeAsync(1000);
    await promise;

    expect(publish).toHaveBeenCalledTimes(2);
  });

  it('encaminha para a DLQ quando esgota retries', async () => {
    jest.useFakeTimers();
    publish.mockRejectedValue(new Error('broker offline'));

    const promise = publisher.publish(ROUTING_KEYS.ORDEM_CRIADA, {});
    await jest.advanceTimersByTimeAsync(5000);
    await promise;

    // 3 tentativas no exchange de eventos + 1 publicação no DLX
    expect(publish).toHaveBeenCalledTimes(4);
    const [dlxExchange, dlxRoutingKey] = publish.mock.calls[3];
    expect(dlxExchange).toBe(EXCHANGES.DLX);
    expect(dlxRoutingKey).toBe(ROUTING_KEYS.DLQ);
  });

  it('não lança quando o próprio encaminhamento para a DLQ falha', async () => {
    jest.useFakeTimers();
    publish.mockRejectedValue(new Error('tudo offline'));

    const promise = publisher.publish(ROUTING_KEYS.ORDEM_CRIADA, {});
    await jest.advanceTimersByTimeAsync(5000);
    await expect(promise).resolves.toEqual({
      status: 'failed',
      error: 'tudo offline',
    });
  });
});
