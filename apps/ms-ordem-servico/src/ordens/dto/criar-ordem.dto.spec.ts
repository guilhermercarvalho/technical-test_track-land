import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CriarOrdemServicoDto } from './criar-ordem.dto';

describe('CriarOrdemServicoDto', () => {
  const valido = {
    clienteId: 'c0000000-0000-4000-8000-000000000000',
    veiculoId: 'c0000000-0000-4000-8000-000000000001',
    perfilMonitoramentoId: 'c0000000-0000-4000-8000-000000000002',
  };

  it('aceita um payload com UUIDs válidos', async () => {
    const dto = plainToInstance(CriarOrdemServicoDto, valido);
    const erros = await validate(dto);
    expect(erros).toHaveLength(0);
  });

  it('rejeita payload com ids que não são UUID', async () => {
    const dto = plainToInstance(CriarOrdemServicoDto, {
      ...valido,
      veiculoId: 'nao-eh-uuid',
    });
    const erros = await validate(dto);
    expect(erros).toHaveLength(1);
    expect(erros[0].property).toBe('veiculoId');
  });
});
