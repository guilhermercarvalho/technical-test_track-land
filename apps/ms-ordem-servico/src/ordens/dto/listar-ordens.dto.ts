import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { StatusOS } from '@trackland/contracts';

export class ListarOrdensDto {
  @ApiPropertyOptional({ enum: StatusOS })
  @IsOptional()
  @IsEnum(StatusOS)
  status?: StatusOS;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Somente admin pode filtrar por outro cliente',
  })
  @IsOptional()
  @IsUUID()
  clienteId?: string;

  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}
