import { resolve } from 'node:path';
import { MessageProviderPact, providerWithMetadata } from '@pact-foundation/pact';
import { ROUTING_KEYS } from '@trackland/contracts';

const pactFile = resolve(
  __dirname,
  '../../ms-ordem-servico/pacts/ms-ordem-servico-ms-estoque.json',
);

const reservado = {
  eventId: '11111111-2222-4333-8444-555555555555',
  eventType: ROUTING_KEYS.ESTOQUE_RESERVADO,
  occurredAt: '2026-01-01T00:00:00.000Z',
  correlationId: 'corr-1',
  payload: {
    ordemServicoId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    dispositivosReservados: [{ numeroSerie: 'GPS-001', tipo: 'GPS' }],
  },
};

const indisponivel = {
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

/**
 * Verificação do provider: o ms-estoque consegue produzir mensagens que
 * satisfazem o contrato gerado pelo ms-ordem-servico.
 */
describe('Pact — provider ms-estoque', () => {
  it('verifica o pact gerado pelo consumidor', async () => {
    const provider = new MessageProviderPact({
      provider: 'ms-estoque',
      providerVersion: '0.1.0',
      pactUrls: [pactFile],
      logLevel: 'warn',
      messageProviders: {
        'estoque.reservado': providerWithMetadata(() => reservado, {
          contentType: 'application/json',
        }),
        'estoque.indisponivel': providerWithMetadata(() => indisponivel, {
          contentType: 'application/json',
        }),
      },
      stateHandlers: {
        'OS criada e estoque disponível': async () => undefined,
        'OS criada e estoque insuficiente': async () => undefined,
      },
    });

    await expect(provider.verify()).resolves.toBeDefined();
  });
});
