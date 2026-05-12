import { EstoqueIndisponivelEventDto } from '@application/ports/estoque-event-dtos';
import { MatchersV3, PactV3 } from '@pact-foundation/pact';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

const { eachLike, string } = MatchersV3;

describe('Pact Contract - EstoqueIndisponivelEvent', () => {
  const provider = new PactV3({
    consumer: 'ms-ordem-servico',
    provider: 'ms-estoque',
    dir: './pacts',
    logLevel: 'warn',
  });

  const expectedEvent = {
    ordemServicoId: string('123e4567-e89b-12d3-a456-426614174000'),
    dispositivosFaltantes: eachLike(string('GPS-001')),
  };

  provider
    .given('uma ordem de serviço aguardando reserva')
    .uponReceiving('um evento de estoque indisponível')
    .withRequest({
      method: 'POST',
      path: '/events/estoque-indisponivel',
      body: expectedEvent,
    })
    .willRespondWith({
      status: 202,
    });

  it('deve validar o schema do evento EstoqueIndisponivel', () => {
    const dto = plainToInstance(EstoqueIndisponivelEventDto, {
      ordemServicoId: '123e4567-e89b-12d3-a456-426614174000',
      dispositivosFaltantes: ['GPS-001'],
    });

    const errors = validateSync(dto, { whitelist: true });
    expect(errors).toHaveLength(0);
  });
});
