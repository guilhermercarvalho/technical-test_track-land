import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { StatusDispositivo, TipoDispositivo } from '@trackland/contracts';

export class FiltroDispositivoDto {
  @ApiPropertyOptional({ enum: StatusDispositivo })
  @IsOptional()
  @IsEnum(StatusDispositivo)
  status?: StatusDispositivo;

  @ApiPropertyOptional({ enum: TipoDispositivo })
  @IsOptional()
  @IsEnum(TipoDispositivo)
  tipo?: TipoDispositivo;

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
