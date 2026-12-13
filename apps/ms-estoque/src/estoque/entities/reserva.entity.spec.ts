import { StatusReserva } from '@trackland/contracts';
import { Reserva } from './reserva.entity';

describe('Reserva', () => {
  it('cria ativa com expiração futura', () => {
    const expiraEm = new Date(Date.now() + 60_000);
    const reserva = Reserva.criar('d1', 'os1', expiraEm);
    expect(reserva.status).toBe(StatusReserva.ATIVA);
    expect(reserva.dispositivoId).toBe('d1');
    expect(reserva.ordemServicoId).toBe('os1');
    expect(reserva.expiraEm).toEqual(expiraEm);
  });

  it('detecta expiração', () => {
    const reserva = Reserva.criar('d1', 'os1', new Date(Date.now() - 1000));
    expect(reserva.isExpirada()).toBe(true);
  });

  it('não expira reserva já liberada', () => {
    const reserva = Reserva.criar('d1', 'os1', new Date(Date.now() - 1000));
    reserva.liberar(StatusReserva.LIBERADA);
    expect(reserva.isExpirada()).toBe(false);
  });

  it('libera uma vez e registra data', () => {
    const reserva = Reserva.criar('d1', 'os1', new Date(Date.now() + 60_000));
    reserva.liberar(StatusReserva.EXPIRADA);
    expect(reserva.status).toBe(StatusReserva.EXPIRADA);
    expect(reserva.liberadoEm).toBeInstanceOf(Date);

    reserva.liberar(StatusReserva.LIBERADA);
    expect(reserva.status).toBe(StatusReserva.EXPIRADA);
  });
});
