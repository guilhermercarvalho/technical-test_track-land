import { IsUUID } from 'class-validator';

export class CriarOrdemServicoDto {
  @IsUUID()
  veiculoId!: string;

  @IsUUID()
  perfilMonitoramentoId!: string;
}
