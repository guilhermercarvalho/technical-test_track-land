import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { StatusOS } from '@trackland/contracts';

export interface DispositivoReservado {
  numeroSerie: string;
  tipo: string;
}

export type TransicaoValida = {
  [K in StatusOS]?: StatusOS[];
};

/**
 * Máquina de estados da Ordem de Serviço (matriz de transições válidas).
 * - CRIADA: aguardando decisão do estoque
 * - PENDENTE: estoque indisponível, aguarda nova tentativa/reconciliação
 * - ALOCADA: estoque reservado
 * - CANCELADA: terminal
 */
const TRANSICOES: TransicaoValida = {
  [StatusOS.CRIADA]: [StatusOS.PENDENTE, StatusOS.ALOCADA, StatusOS.CANCELADA],
  [StatusOS.PENDENTE]: [StatusOS.ALOCADA, StatusOS.CANCELADA],
  [StatusOS.ALOCADA]: [StatusOS.PENDENTE, StatusOS.CANCELADA],
  [StatusOS.CANCELADA]: [],
};

@Entity('ordens_servico')
export class OrdemServico {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  clienteId: string;

  @Column()
  veiculoId: string;

  @Column()
  perfilMonitoramentoId: string;

  @Column({
    type: 'enum',
    enum: StatusOS,
    default: StatusOS.CRIADA,
  })
  status: StatusOS;

  /** Dispositivos efetivamente reservados pelo ms-estoque. */
  @Column({ type: 'jsonb', default: () => "'[]'::jsonb" })
  dispositivosReservados: DispositivoReservado[];

  @CreateDateColumn({ type: 'timestamptz' })
  criadoEm: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  atualizadoEm: Date;

  static criar(
    clienteId: string,
    veiculoId: string,
    perfilMonitoramentoId: string,
  ): OrdemServico {
    const os = new OrdemServico();
    os.clienteId = clienteId;
    os.veiculoId = veiculoId;
    os.perfilMonitoramentoId = perfilMonitoramentoId;
    os.status = StatusOS.CRIADA;
    os.dispositivosReservados = [];
    return os;
  }

  /** Transita a OS para um novo status se a transição for válida. */
  transitar(proximo: StatusOS): void {
    const permitidos = TRANSICOES[this.status] ?? [];
    if (!permitidos.includes(proximo)) {
      throw new Error(
        `Transição inválida de '${this.status}' para '${proximo}'`,
      );
    }
    this.status = proximo;
  }

  /** CRIADA → PENDENTE; idempotente se já estiver PENDENTE. */
  marcarPendente(): void {
    if (this.status === StatusOS.PENDENTE) {
      return;
    }
    if (this.status === StatusOS.ALOCADA) {
      throw new Error('OS já alocada não pode voltar para PENDENTE');
    }
    this.transitar(StatusOS.PENDENTE);
  }

  /** CRIADA/PENDENTE → ALOCADA; idempotente se já alocada. */
  alocar(dispositivosReservados: DispositivoReservado[]): void {
    if (this.status === StatusOS.ALOCADA) {
      return;
    }
    this.transitar(StatusOS.ALOCADA);
    this.dispositivosReservados = dispositivosReservados;
  }

  /**
   * ALOCADA → PENDENTE por expiração da reserva no estoque.
   * Libera a informação de dispositivos para uma nova tentativa.
   */
  marcarPendentePorExpiracao(): void {
    if (this.status === StatusOS.CANCELADA) {
      return;
    }
    this.transitar(StatusOS.PENDENTE);
    this.dispositivosReservados = [];
  }

  /** Qualquer estado não-terminal → CANCELADA; idempotente. */
  cancelar(): void {
    if (this.status === StatusOS.CANCELADA) {
      return;
    }
    this.transitar(StatusOS.CANCELADA);
  }
}
