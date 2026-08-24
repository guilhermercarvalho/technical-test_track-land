import { IsArray, IsOptional, IsUUID } from 'class-validator';

export class EstoqueDisponivelNovamenteEventDto {
  @IsOptional()
  @IsUUID()
  ordemServicoId?: string;

  @IsArray()
  dispositivosDisponiveis!: string[];
}
