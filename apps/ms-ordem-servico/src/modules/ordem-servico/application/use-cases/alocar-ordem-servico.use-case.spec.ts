import 'reflect-metadata';
import { OrdemServico } from '@domain/entities/ordem-servico.entity';
import { AlocarOrdemServicoUseCase } from './alocar-ordem-servico.use-case';

const makeDeps = () => {
  const ordemServicoRepo = { findById: jest.fn(), save: jest.fn(async () => undefined) };
  const idempotencyService = {
    isDuplicate: jest.fn(async () => false),
    markAsProcessed: jest.fn(async () => undefined),
  };
  const tracingService = { getActiveSpan: jest.fn(() => null) };
  const metricService = {
    getCounter: jest.fn(() => ({ inc: jest.fn() })),
    getGauge: jest.fn(() => ({ dec: jest.fn() })),
    getHistogram: jest.fn(() => ({ observe: jest.fn() })),
  };
  const useCase = new AlocarOrdemServicoUseCase(
    ordemServicoRepo as any,
    idempotencyService as any,
    tracingService as any,
    metricService as any,
  );
  return { useCase, ordemServicoRepo, idempotencyService };
};

const osComStatus = (status: string) => {
  const os = OrdemServico.criar(
    '550e8400-e29b-41d4-a716-446655440001',
    '877beb96-0a13-4274-9b76-78a0a7740f0a',
    '21f03b20-63ad-4364-89af-7692aa013527',
  );
  os.clearDomainEvents();
  os.dataCriacao = new Date();
  (os as any).status = status;
  return os;
};

describe('AlocarOrdemServicoUseCase — R30 (guard de OS cancelada)', () => {
  it('reserva tardia de OS CANCELADA é ignorada sem persistir nada (evita nack→DLQ)', async () => {
    const { useCase, ordemServicoRepo, idempotencyService } = makeDeps();
    const os = osComStatus('CANCELADA');
    ordemServicoRepo.findById.mockResolvedValue(os);

    await useCase.execute({ ordemServicoId: os.id });

    expect(ordemServicoRepo.save).not.toHaveBeenCalled();
    // Guard vem ANTES da consulta de idempotência
    expect(idempotencyService.isDuplicate).not.toHaveBeenCalled();
    expect(os.status).toBe('CANCELADA');
  });

  it('OS CRIADA é alocada e persistida', async () => {
    const { useCase, ordemServicoRepo } = makeDeps();
    const os = osComStatus('CRIADA');
    ordemServicoRepo.findById.mockResolvedValue(os);

    await useCase.execute({ ordemServicoId: os.id });

    expect(os.status).toBe('ALOCADA');
    expect(ordemServicoRepo.save).toHaveBeenCalledTimes(1);
  });
});
