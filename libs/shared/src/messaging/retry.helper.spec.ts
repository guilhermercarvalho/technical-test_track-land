import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { getXDeathCount, RetryHelper } from './retry.helper';
import { EXCHANGES, QUEUES, RETRY, RK, terminalDlqRoutingKey } from './topology';

const makeConnection = () =>
  ({ publish: jest.fn().mockResolvedValue(undefined) }) as unknown as AmqpConnection;

const makeHelper = () => new RetryHelper();

describe('getXDeathCount (C4)', () => {
  it('lê entry.count da fila principal — não o tamanho do histórico', () => {
    const headers = {
      'x-death': [
        { queue: QUEUES.ESTOQUE_OS_CRIADA, count: 2 },
        { queue: 'outra.fila', count: 9 },
      ],
    };
    expect(getXDeathCount(headers, QUEUES.ESTOQUE_OS_CRIADA)).toBe(2);
  });

  it('retorna 0 sem x-death ou sem entrada da fila', () => {
    expect(getXDeathCount(undefined, QUEUES.ESTOQUE_OS_CRIADA)).toBe(0);
    expect(getXDeathCount({ 'x-death': [{ queue: 'outra', count: 5 }] }, 'fila.main')).toBe(0);
  });
});

describe('RetryHelper.handleFailure (C5/§3.4)', () => {
  const transient = Object.assign(new Error('ECONNREFUSED'), { code: 'ECONNREFUSED' });
  const permanent = Object.assign(new Error('negócio'), { name: 'DomainException' });
  const opts = { mainQueue: QUEUES.ESTOQUE_OS_CRIADA, routingKey: RK.OS_CRIADA };

  it('erro permanente → publica na DLQ terminal UMA vez e manda ack-terminal', async () => {
    const conn = makeConnection();
    const helper = makeHelper();

    const decision = await helper.handleFailure(conn, { foo: 1 }, permanent, opts);

    expect(decision).toBe('ack-terminal');
    expect(conn.publish).toHaveBeenCalledTimes(1);
    expect(conn.publish).toHaveBeenCalledWith(
      EXCHANGES.OS_DLQ,
      RK.OS_CRIADA,
      expect.objectContaining({ error: 'negócio' }),
      expect.anything(),
    );
  });

  it('transitória abaixo do limite → nack-retry, SEM publicar cópia', async () => {
    const conn = makeConnection();
    const helper = makeHelper();
    const raw = { properties: { headers: { 'x-death': [{ queue: opts.mainQueue, count: 0 }] } } };

    const decision = await helper.handleFailure(conn, raw, transient, opts);

    expect(decision).toBe('nack-retry');
    expect(conn.publish).not.toHaveBeenCalled();
  });

  it('x-death count=2 → terceira tentativa esgota → terminal + ack', async () => {
    const conn = makeConnection();
    const helper = makeHelper();
    const raw = { properties: { headers: { 'x-death': [{ queue: opts.mainQueue, count: 2 }] } } };

    const decision = await helper.handleFailure(conn, raw, transient, opts);

    expect(decision).toBe('ack-terminal');
    expect(conn.publish).toHaveBeenCalledTimes(1);
  });
});

describe('terminalDlqRoutingKey (C5)', () => {
  it('preserva rk de estoque e de os para o binding curinga correto', () => {
    expect(terminalDlqRoutingKey('estoque.reservado')).toBe('estoque.reservado');
    expect(terminalDlqRoutingKey(RK.OS_CRIADA)).toBe(RK.OS_CRIADA);
    expect(terminalDlqRoutingKey('desconhecida')).toBe(RETRY.RK_TERMINAL_FALLBACK);
  });
});
