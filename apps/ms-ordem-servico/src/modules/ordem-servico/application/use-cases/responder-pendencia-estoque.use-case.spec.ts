import 'reflect-metadata';
import { StatusInvalidoException } from '@domain/exceptions/ordem-servico.exception';
import { OrdemServico } from '@domain/entities/ordem-servico.entity';
import { ResponderPendenciaEstoqueUseCase } from './responder-pendencia-estoque.use-case';
import { DecisaoPendencia } from '../dto/responder-pendencia.dto';

const makeDeps = () => {
  const ordemServicoRepo = { findById: jest.fn(), save: jest.fn(async () => undefined) };
  const idempotencyService = {
    isDuplicate: jest.fn(async () => false),
    markAsProcessed: jest.fn(async () => undefined),
  };
  const tracingService = { getActiveSpan: jest.fn(() => null) };
  const gauge = { dec: jest.fn() };
  const metricService = {
    getCounter: jest.fn(() => ({ inc: jest.fn() })),
    getGauge: jest.fn(() => gauge),
  };
  const useCase = new ResponderPendenciaEstoqueUseCase(
    ordemServicoRepo as any,
    idempotencyService as any,
    tracingService as any,
    metricService as any,
  );
  return { useCase, ordemServicoRepo, idempotencyService, gauge };
};

const osComStatus = (status: string) => {
  const os = OrdemServico.criar(
    '550e8400-e29b-41d4-a716-446655440001',
    '877beb96-0a13-4274-9b76-78a0a7740f0a',
    '33d5ca9c-4ddc-427a-b796-4e52f04abbd7',
  );
  os.clearDomainEvents();
  (os as any).status = status;
  return os;
};

describe('ResponderPendenciaEstoqueUseCase — R31 (cancelamento amplo)', () => {
  it('CANCELAR a partir de ALOCADA é permitido e publica os.cancelada (Spec 6 §6.2 E2)', async () => {
    const { useCase, ordemServicoRepo } = makeDeps();
    const os = osComStatus('ALOCADA');
    ordemServicoRepo.findById.mockResolvedValue(os);

    await useCase.execute(os.id, { decisao: DecisaoPendencia.CANCELAR }, os.clienteId);

    expect(os.status).toBe('CANCELADA');
    expect(ordemServicoRepo.save).toHaveBeenCalledTimes(1);
    const [salva, evento, rk] = ordemServicoRepo.save.mock.calls[0];
    expect(rk).toBe('os.cancelada');
    expect(evento).toBeDefined();
    // Gauge NÃO decresce: OS não estava PENDENTE_ESTOQUE antes
    expect(salva).toBe(os);
  });

  it('CANCELAR a partir de CANCELADA é rejeitado', async () => {
    const { useCase, ordemServicoRepo } = makeDeps();
    const os = osComStatus('CANCELADA');
    ordemServicoRepo.findById.mockResolvedValue(os);

    await expect(
      useCase.execute(os.id, { decisao: DecisaoPendencia.CANCELAR }, os.clienteId),
    ).rejects.toBeInstanceOf(StatusInvalidoException);
    expect(ordemServicoRepo.save).not.toHaveBeenCalled();
  });

  it('AGUARDAR exige PENDENTE_ESTOQUE', async () => {
    const { useCase, ordemServicoRepo } = makeDeps();
    const os = osComStatus('ALOCADA');
    ordemServicoRepo.findById.mockResolvedValue(os);

    await expect(
      useCase.execute(os.id, { decisao: DecisaoPendencia.AGUARDAR }, os.clienteId),
    ).rejects.toBeInstanceOf(StatusInvalidoException);
  });

  it('AGUARDAR em PENDENTE_ESTOQUE persiste sem evento de cancelamento', async () => {
    const { useCase, ordemServicoRepo, gauge } = makeDeps();
    const os = osComStatus('PENDENTE_ESTOQUE');
    ordemServicoRepo.findById.mockResolvedValue(os);

    await useCase.execute(os.id, { decisao: DecisaoPendencia.AGUARDAR }, os.clienteId);

    const [salva, evento, rk] = ordemServicoRepo.save.mock.calls[0];
    expect(rk).toBeUndefined();
    expect(evento).toBeUndefined();
    expect(gauge.dec).not.toHaveBeenCalled();
  });

  it('CANCELAR PENDENTE_ESTOQUE decrementa o gauge pendente_estoque_ativa', async () => {
    const { useCase, ordemServicoRepo, gauge } = makeDeps();
    const os = osComStatus('PENDENTE_ESTOQUE');
    ordemServicoRepo.findById.mockResolvedValue(os);

    await useCase.execute(os.id, { decisao: DecisaoPendencia.CANCELAR }, os.clienteId);

    expect(gauge.dec).toHaveBeenCalledTimes(1);
  });
});
