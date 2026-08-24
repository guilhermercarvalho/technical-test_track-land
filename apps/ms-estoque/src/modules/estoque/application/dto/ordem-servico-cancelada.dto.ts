import { IsUUID } from 'class-validator';

export class OrdemServicoCanceladaEventDto {
  @IsUUID()
  ordemServicoId!: string;
}
