import { IsUUID } from 'class-validator';

export class CriarOrdemServicoDto {
  @IsUUID()
  clienteId!: string;

  @IsUUID()
  veiculoId!: string;

  @IsUUID()
  perfilMonitoramentoId!: string;
}
