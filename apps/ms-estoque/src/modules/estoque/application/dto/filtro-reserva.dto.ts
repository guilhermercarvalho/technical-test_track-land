import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class FiltroReservaDto {
  @ApiPropertyOptional({ description: 'Filtrar por ordem de serviço' })
  @IsOptional()
  @IsUUID()
  ordemServicoId?: string;
}
