import { StatusDispositivo, TipoDispositivo } from '@trackland/contracts';
import { Dispositivo } from './dispositivo.entity';

describe('Dispositivo', () => {
  it('cria disponível', () => {
    const d = Dispositivo.criar('S1', TipoDispositivo.GPS);
    expect(d.numeroSerie).toBe('S1');
    expect(d.tipo).toBe(TipoDispositivo.GPS);
    expect(d.status).toBe(StatusDispositivo.DISPONIVEL);
  });

  it('reserva um dispositivo disponível', () => {
    const d = Dispositivo.criar('S1', TipoDispositivo.GPS);
    d.reservar();
    expect(d.status).toBe(StatusDispositivo.RESERVADO);
  });

  it('não reserva dispositivo já reservado', () => {
    const d = Dispositivo.criar('S1', TipoDispositivo.GPS);
    d.reservar();
    expect(() => d.reservar()).toThrow(/não está disponível/);
  });

  it('libera dispositivo reservado', () => {
    const d = Dispositivo.criar('S1', TipoDispositivo.GPS);
    d.reservar();
    d.liberar();
    expect(d.status).toBe(StatusDispositivo.DISPONIVEL);
  });

  it('liberar é no-op para dispositivo já disponível', () => {
    const d = Dispositivo.criar('S1', TipoDispositivo.GPS);
    d.liberar();
    expect(d.status).toBe(StatusDispositivo.DISPONIVEL);
  });
});
