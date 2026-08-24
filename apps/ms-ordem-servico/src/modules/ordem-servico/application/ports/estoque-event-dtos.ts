import { IsArray, IsOptional, IsString, IsUUID } from 'class-validator';

export class EstoqueReservadoEventDto {
  @IsUUID()
  ordemServicoId!: string;

  /** Spec 3 §3.6: objetos DispositivoResumido */
  @IsArray()
  dispositivosReservados!: { numeroSerie: string; tipo: string }[];
}

export class EstoqueIndisponivelEventDto {
  @IsUUID()
  ordemServicoId!: string;

  @IsArray()
  @IsString({ each: true })
  dispositivosFaltantes!: string[];
}

export class EstoqueDisponivelNovamenteEventDto {
  @IsOptional()
  @IsUUID()
  ordemServicoId?: string;

  @IsArray()
  @IsString({ each: true })
  dispositivosDisponiveis!: string[];
}
