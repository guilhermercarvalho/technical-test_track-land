import 'reflect-metadata';
import { EstoqueDisponivelNovamenteHandler } from './estoque-disponivel-novamente.handler';

const makeEm = (pendentes: string[], recordsAbertos: string[] = []) => {
  const salvos: any[] = [];
  return {
    em: {
      find: jest.fn(async (entity: any, options?: any) => {
        if (options?.where?.status === 'PENDENTE_ESTOQUE') {
          return pendentes.map((id) => ({ id, status: 'PENDENTE_ESTOQUE' }));
        }
        return recordsAbertos.map((ordemServicoId) => ({ ordemServicoId, processado: false }));
      }),
      save: jest.fn(async (record: any) => {
        salvos.push(record);
        return record;
      }),
    },
    salvos,
  };
};

const evento = (ordemServicoId?: string) => ({ ordemServicoId }) as any;

describe('EstoqueDisponivelNovamenteHandler — R29 (evento genérico)', () => {
  it('evento GENÉRICO registra record para TODAS as OS PENDENTE_ESTOQUE', async () => {
    const { em, salvos } = makeEm(['os-a', 'os-b', 'os-c']);
    const handler = new EstoqueDisponivelNovamenteHandler(em as any);

    await handler.handle(evento(undefined));

    expect(salvos.map((r) => r.ordemServicoId).sort()).toEqual(['os-a', 'os-b', 'os-c']);
  });

  it('dedup: OS com record aberto não recebe novo record', async () => {
    const { em, salvos } = makeEm(['os-a', 'os-b'], ['os-a']);
    const handler = new EstoqueDisponivelNovamenteHandler(em as any);

    await handler.handle(evento(undefined));

    expect(salvos.map((r) => r.ordemServicoId)).toEqual(['os-b']);
  });

  it('evento ESPECÍFICO registra apenas a OS indicada', async () => {
    const { em, salvos } = makeEm(['os-a', 'os-b']);
    const handler = new EstoqueDisponivelNovamenteHandler(em as any);

    await handler.handle(evento('os-b'));

    expect(em.find).toHaveBeenCalledTimes(1);
    expect(salvos.map((r) => r.ordemServicoId)).toEqual(['os-b']);
  });

  it('sem pendentes, nada é registrado', async () => {
    const { em, salvos } = makeEm([]);
    const handler = new EstoqueDisponivelNovamenteHandler(em as any);

    await handler.handle(evento(undefined));

    expect(salvos).toHaveLength(0);
  });
});
