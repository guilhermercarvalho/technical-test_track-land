import { OrdemServicoAlocada } from '../events/ordem-servico-alocada.event';
import { OrdemServicoCancelada } from '../events/ordem-servico-cancelada.event';
import { OrdemServicoCriada } from '../events/ordem-servico-criada.event';
import { StatusInvalidoException } from '../exceptions/ordem-servico.exception';
import { OrdemServico } from './ordem-servico.entity';

describe('OrdemServico Entity', () => {
  it('deve criar uma OS com evento OrdemServicoCriada', () => {
    const os = OrdemServico.criar('cli1', 'veic1', 'perf1');
    expect(os.status).toBe('CRIADA');
    expect(os.domainEvents).toHaveLength(1);
    expect(os.domainEvents[0]).toBeInstanceOf(OrdemServicoCriada);
    expect((os.domainEvents[0] as OrdemServicoCriada).clienteId).toBe('cli1');
  });

  it('deve alocar a OS e gerar evento de alocação', () => {
    const os = OrdemServico.criar('cli1', 'veic1', 'perf1');
    os.clearDomainEvents(); // limpa evento de criação para testar alocação isoladamente

    os.alocar();
    expect(os.status).toBe('ALOCADA');
    expect(os.domainEvents).toHaveLength(1);
    expect(os.domainEvents[0]).toBeInstanceOf(OrdemServicoAlocada);
  });

  it('não deve permitir alocar OS já alocada', () => {
    const os = OrdemServico.criar('cli1', 'veic1', 'perf1');
    os.alocar();
    expect(() => os.alocar()).toThrow(StatusInvalidoException);
  });

  it('deve cancelar OS e gerar evento de cancelamento', () => {
    const os = OrdemServico.criar('cli1', 'veic1', 'perf1');
    os.cancelar();
    expect(os.status).toBe('CANCELADA');
    expect(os.domainEvents).toHaveLength(2); // Criada + Cancelada
    expect(os.domainEvents[1]).toBeInstanceOf(OrdemServicoCancelada);
  });

  it('não deve gerar evento ao cancelar OS já cancelada', () => {
    const os = OrdemServico.criar('cli1', 'veic1', 'perf1');
    os.cancelar();
    os.clearDomainEvents();
    os.cancelar(); // não deve lançar erro nem gerar evento
    expect(os.domainEvents).toHaveLength(0);
  });
});
