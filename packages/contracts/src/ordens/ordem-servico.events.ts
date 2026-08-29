export interface OrdemServicoCriadaEvent {
  ordemServicoId: string;
  clienteId: string;
  veiculoId: string;
  perfilMonitoramentoId: string;
}

export interface OrdemServicoCanceladaEvent {
  ordemServicoId: string;
  clienteId: string;
}

export interface EstoqueReservadoEvent {
  ordemServicoId: string;
  dispositivosReservados: {
    numeroSerie: string;
    tipo: string;
  }[];
}

export interface EstoqueIndisponivelEvent {
  ordemServicoId: string;
  motivo: string;
  dispositivosFaltantes?: string[];
}
