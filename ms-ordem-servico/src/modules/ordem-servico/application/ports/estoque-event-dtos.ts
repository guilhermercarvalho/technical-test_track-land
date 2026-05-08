import { IsUUID, IsArray, IsString } from 'class-validator';

export class EstoqueReservadoEventDto {
  @IsUUID()
  ordemServicoId!: string;

  @IsArray()
  @IsString({ each: true })
  dispositivosReservados!: string[];
}

export class EstoqueIndisponivelEventDto {
  @IsUUID()
  ordemServicoId!: string;

  @IsArray()
  @IsString({ each: true })
  dispositivosFaltantes!: string[];
}
