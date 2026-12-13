import { TipoDispositivo } from './ordem-servico.types';

/** Payload de `ordem.criada` (ms-ordem-servico → ms-estoque). */
export interface OrdemServicoCriadaEvent {
  ordemServicoId: string;
  clienteId: string;
  veiculoId: string;
  perfilMonitoramentoId: string;
}

/** Payload de `ordem.cancelada` (ms-ordem-servico → ms-estoque). */
export interface OrdemServicoCanceladaEvent {
  ordemServicoId: string;
  clienteId: string;
}

/** Payload de `estoque.reservado` (ms-estoque → ms-ordem-servico). */
export interface EstoqueReservadoEvent {
  ordemServicoId: string;
  dispositivosReservados: {
    numeroSerie: string;
    tipo: string;
  }[];
}

/** Motivos de indisponibilidade devolvidos pelo estoque. */
export type MotivoIndisponibilidade =
  'ESTOQUE_INSUFICIENTE' | 'PERFIL_NAO_MAPEADO' | 'RESERVA_EXPIRADA';

/** Payload de `estoque.indisponivel` (ms-estoque → ms-ordem-servico). */
export interface EstoqueIndisponivelEvent {
  ordemServicoId: string;
  motivo: MotivoIndisponibilidade;
  dispositivosFaltantes?: TipoDispositivo[];
}
