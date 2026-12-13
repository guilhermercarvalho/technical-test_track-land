import {
  createEventEnvelope,
  InvalidEventEnvelopeError,
  unwrapEventEnvelope,
} from './event-envelope';

describe('event-envelope', () => {
  it('cria envelope com eventId, eventType, occurredAt e payload', () => {
    const envelope = createEventEnvelope('ordem.criada', { id: 'os-1' });
    expect(envelope.eventId).toBeTruthy();
    expect(envelope.eventType).toBe('ordem.criada');
    expect(envelope.occurredAt).toBeTruthy();
    expect(envelope.payload).toEqual({ id: 'os-1' });
  });

  it('desembrulha um envelope válido', () => {
    const original = createEventEnvelope('estoque.reservado', { x: 1 });
    expect(unwrapEventEnvelope(original, 'estoque.reservado')).toEqual(
      original,
    );
  });

  it('rejeita mensagem que não é objeto', () => {
    expect(() => unwrapEventEnvelope('nope')).toThrow(
      InvalidEventEnvelopeError,
    );
  });

  it('rejeita envelope sem eventId', () => {
    expect(() => unwrapEventEnvelope({ payload: {} })).toThrow(/sem eventId/);
  });

  it('rejeita envelope sem payload', () => {
    expect(() => unwrapEventEnvelope({ eventId: 'e1' })).toThrow(/sem payload/);
  });

  it('rejeita eventType diferente do esperado', () => {
    const original = createEventEnvelope('ordem.criada', {});
    expect(() => unwrapEventEnvelope(original, 'ordem.cancelada')).toThrow(
      /eventType inesperado/,
    );
  });
});
