import 'reflect-metadata';
import { createEnvelope, validateEnvelope } from './event-envelope';
import { RK } from './topology';

async function capture(fn: () => unknown): Promise<Error | undefined> {
  try {
    await fn();
    return undefined;
  } catch (e) {
    return e as Error;
  }
}

describe('EventEnvelope (Spec 3 §3.5)', () => {
  it('envelope os.criada válido passa na validação', async () => {
    const envelope = createEnvelope(RK.OS_CRIADA, {
      ordemServicoId: 'd3b07384-d9a0-4b87-8f2c-1a2b3c4d5e6f',
      clienteId: 'd3b07384-d9a0-4b87-8f2c-1a2b3c4d5e60',
      veiculoId: 'd3b07384-d9a0-4b87-8f2c-1a2b3c4d5e61',
      perfilMonitoramentoId: '33d5ca9c-4ddc-427a-b796-4e52f04abbd7',
    });

    const parsed = await validateEnvelope(JSON.parse(JSON.stringify(envelope)), RK.OS_CRIADA);
    expect(parsed.ordemServicoId).toBe('d3b07384-d9a0-4b87-8f2c-1a2b3c4d5e6f');
    expect(parsed.perfilMonitoramentoId).toBe('33d5ca9c-4ddc-427a-b796-4e52f04abbd7');
  });

  it('eventType sem schema registrado → erro', async () => {
    const err = await capture(() =>
      validateEnvelope(
        { eventId: 'x', eventType: 'foo.bar', eventVersion: 1, occurredAt: new Date().toISOString(), data: {} },
        'foo.bar',
      ),
    );
    expect(err).toBeDefined();
    expect(err!.message).toMatch(/schema registrado/i);
  });

  it('payload sem data → erro', async () => {
    const err = await capture(() =>
      validateEnvelope(
        { eventId: 'x', eventType: RK.OS_CRIADA, eventVersion: 1, occurredAt: new Date().toISOString() },
        RK.OS_CRIADA,
      ),
    );
    expect(err).toBeDefined();
  });

  it('data com campo obrigatório ausente → erro', async () => {
    const bad = createEnvelope(RK.OS_CRIADA, {
      ordemServicoId: 'd3b07384-d9a0-4b87-8f2c-1a2b3c4d5e6f',
      clienteId: '',
      veiculoId: '',
      perfilMonitoramentoId: '',
    });
    const err = await capture(() => validateEnvelope(JSON.parse(JSON.stringify(bad)), RK.OS_CRIADA));
    expect(err).toBeDefined();
  });
});
