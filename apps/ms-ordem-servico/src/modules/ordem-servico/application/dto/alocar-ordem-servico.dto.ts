import { IsUUID, IsArray, IsString, IsOptional } from 'class-validator';

export class AlocarOrdemServicoDto {
  @IsUUID()
  ordemServicoId!: string;

  @IsArray()
  @IsString({ each: true })
  @IsOptional()
  dispositivosReservados?: { numeroSerie: string; tipo: string }[];
}
