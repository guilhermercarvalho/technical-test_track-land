import { IsUUID, IsArray, IsString } from 'class-validator';

export class MarcarPendenteEstoqueDto {
  @IsUUID()
  ordemServicoId!: string;

  @IsArray()
  @IsString({ each: true })
  dispositivosFaltantes!: string[];
}
