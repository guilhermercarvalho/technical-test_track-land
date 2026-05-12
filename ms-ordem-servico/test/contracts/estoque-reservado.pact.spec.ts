import { EstoqueReservadoEventDto } from '@application/ports/estoque-event-dtos';
import { MatchersV3, PactV3 } from '@pact-foundation/pact';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';

const { eachLike, string } = MatchersV3;

describe('Pact Contract - EstoqueReservadoEvent', () => {
  const provider = new PactV3({
    consumer: 'ms-ordem-servico',
    provider: 'ms-estoque',
    dir: './pacts',
    logLevel: 'warn',
  });

  const expectedEvent = {
    ordemServicoId: string('123e4567-e89b-12d3-a456-426614174000'),
    dispositivosReservados: eachLike(string('GPS-001')),
  };

  provider
    .given('uma ordem de serviço aguardando reserva')
    .uponReceiving('um evento de estoque reservado')
    .withRequest({
      method: 'POST',
      path: '/events/estoque-reservado',
      body: expectedEvent,
    })
    .willRespondWith({
      status: 202,
    });

  it('deve validar o schema do evento EstoqueReservado', () => {
    const dto = plainToInstance(EstoqueReservadoEventDto, {
      ordemServicoId: '123e4567-e89b-12d3-a456-426614174000',
      dispositivosReservados: ['GPS-001', 'TEMPERATURA-002'],
    });

    const errors = validateSync(dto, { whitelist: true });
    expect(errors).toHaveLength(0);
  });
});
