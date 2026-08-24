import { IsUUID } from 'class-validator';

export class ProcessarOsCriadaDto {
  @IsUUID()
  ordemServicoId!: string;

  @IsUUID()
  clienteId!: string;

  @IsUUID()
  veiculoId!: string;

  @IsUUID()
  perfilMonitoramentoId!: string;
}
