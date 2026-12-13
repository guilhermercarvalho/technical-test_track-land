import { StatusOS } from '@trackland/contracts';
import { OrdemServico } from './ordem.entity';

describe('OrdemServico (máquina de estados)', () => {
  const criar = (): OrdemServico =>
    OrdemServico.criar('cliente-1', 'veiculo-1', 'perfil-1');

  const dispositivos = [{ numeroSerie: 'S1', tipo: 'GPS' }];

  describe('criar', () => {
    it('cria uma OS com status CRIADA e sem dispositivos', () => {
      const os = criar();
      expect(os.clienteId).toBe('cliente-1');
      expect(os.veiculoId).toBe('veiculo-1');
      expect(os.perfilMonitoramentoId).toBe('perfil-1');
      expect(os.status).toBe(StatusOS.CRIADA);
      expect(os.dispositivosReservados).toEqual([]);
    });
  });

  describe('transições válidas', () => {
    it('CRIADA → PENDENTE', () => {
      const os = criar();
      os.marcarPendente();
      expect(os.status).toBe(StatusOS.PENDENTE);
    });

    it('CRIADA → ALOCADA guardando os dispositivos', () => {
      const os = criar();
      os.alocar(dispositivos);
      expect(os.status).toBe(StatusOS.ALOCADA);
      expect(os.dispositivosReservados).toEqual(dispositivos);
    });

    it('PENDENTE → ALOCADA', () => {
      const os = criar();
      os.marcarPendente();
      os.alocar(dispositivos);
      expect(os.status).toBe(StatusOS.ALOCADA);
    });

    it('ALOCADA → CANCELADA', () => {
      const os = criar();
      os.alocar(dispositivos);
      os.cancelar();
      expect(os.status).toBe(StatusOS.CANCELADA);
    });
  });

  describe('idempotência', () => {
    it('marcarPendente é no-op quando já PENDENTE', () => {
      const os = criar();
      os.marcarPendente();
      expect(() => os.marcarPendente()).not.toThrow();
      expect(os.status).toBe(StatusOS.PENDENTE);
    });

    it('alocar é no-op quando já ALOCADA', () => {
      const os = criar();
      os.alocar(dispositivos);
      expect(() => os.alocar([])).not.toThrow();
      expect(os.status).toBe(StatusOS.ALOCADA);
      expect(os.dispositivosReservados).toEqual(dispositivos);
    });

    it('cancelar é no-op quando já CANCELADA', () => {
      const os = criar();
      os.cancelar();
      expect(() => os.cancelar()).not.toThrow();
    });
  });

  describe('expiração de reserva', () => {
    it('ALOCADA → PENDENTE e limpa os dispositivos', () => {
      const os = criar();
      os.alocar(dispositivos);
      os.marcarPendentePorExpiracao();
      expect(os.status).toBe(StatusOS.PENDENTE);
      expect(os.dispositivosReservados).toEqual([]);
    });
  });

  describe('transições inválidas', () => {
    it('ALOCADA não pode ser marcada como PENDENTE por indisponibilidade comum', () => {
      const os = criar();
      os.alocar(dispositivos);
      expect(() => os.marcarPendente()).toThrow(/já alocada/);
    });

    it('CANCELADA não pode ser alocada', () => {
      const os = criar();
      os.cancelar();
      expect(() => os.alocar([])).toThrow(/Transição inválida/);
    });

    it('status fora da matriz é rejeitado', () => {
      const os = criar();
      Object.assign(os, { status: 'INEXISTENTE' });
      expect(() => os.transitar(StatusOS.ALOCADA)).toThrow(
        /Transição inválida/,
      );
    });
  });
});
