import { StatusReserva } from '@trackland/contracts';
import { ReservaRepository } from './reserva.repository';
import { Reserva } from '../entities/reserva.entity';

describe('ReservaRepository', () => {
  let repository: ReservaRepository;
  let typeormRepo: {
    find: jest.Mock;
    createQueryBuilder: jest.Mock;
  };

  const reserva = (): Reserva => {
    const r = Reserva.criar('d1', 'os1', new Date(Date.now() + 1000));
    Object.assign(r, { id: 'r1' });
    return r;
  };

  const qb = (rows: unknown[]) => ({
    setLock: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    getMany: jest.fn().mockResolvedValueOnce(rows),
  });

  beforeEach(() => {
    typeormRepo = { find: jest.fn(), createQueryBuilder: jest.fn() };
    repository = new ReservaRepository(typeormRepo as never);
  });

  it('saveIn salva pelo manager', async () => {
    const r = reserva();
    const save = jest.fn().mockResolvedValueOnce(r);
    const manager = { getRepository: () => ({ save }) };
    await expect(repository.saveIn(manager as never, r)).resolves.toBe(r);
  });

  it('findAtivasPorOrdemIn usa lock e filtra status ATIVA', async () => {
    const query = qb([reserva()]);
    const manager = { createQueryBuilder: jest.fn().mockReturnValue(query) };

    await repository.findAtivasPorOrdemIn(manager as never, 'os1');

    expect(query.setLock).toHaveBeenCalledWith('pessimistic_write');
    expect(query.andWhere).toHaveBeenCalledWith('r.status = :status', {
      status: StatusReserva.ATIVA,
    });
  });

  it('findAtivasExpiradasIn filtra expiraEm', async () => {
    const query = qb([]);
    const manager = { createQueryBuilder: jest.fn().mockReturnValue(query) };

    await repository.findAtivasExpiradasIn(manager as never, new Date());

    expect(query.andWhere).toHaveBeenCalledWith(
      'r.expiraEm <= :now',
      expect.any(Object),
    );
  });

  it('findByOrdem e list delegam ao repository', async () => {
    typeormRepo.find.mockResolvedValue([]);
    await repository.findByOrdem('os1');
    expect(typeormRepo.find).toHaveBeenCalledWith({
      where: { ordemServicoId: 'os1' },
      order: { criadoEm: 'DESC' },
    });

    await repository.list();
    expect(typeormRepo.find).toHaveBeenCalledWith({
      order: { criadoEm: 'DESC' },
    });
  });
});
