/** Estados da Ordem de Serviço (máquina de estados do ms-ordem-servico). */
export enum StatusOS {
  CRIADA = 'CRIADA',
  PENDENTE = 'PENDENTE',
  ALOCADA = 'ALOCADA',
  CANCELADA = 'CANCELADA',
}

/** Tipos de dispositivo controlados pelo ms-estoque. */
export enum TipoDispositivo {
  GPS = 'GPS',
  SENSOR_TEMPERATURA = 'SENSOR_TEMPERATURA',
  CHIP_COMUNICACAO = 'CHIP_COMUNICACAO',
  SENSOR_PRESSAO = 'SENSOR_PRESSAO',
}

/** Status possíveis de um dispositivo no estoque. */
export enum StatusDispositivo {
  DISPONIVEL = 'DISPONIVEL',
  RESERVADO = 'RESERVADO',
  INSTALADO = 'INSTALADO',
  INATIVO = 'INATIVO',
}

/** Status de uma reserva de dispositivo. */
export enum StatusReserva {
  ATIVA = 'ATIVA',
  LIBERADA = 'LIBERADA',
  EXPIRADA = 'EXPIRADA',
}
