import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsArray, IsEnum, IsInt, IsOptional, Min } from 'class-validator';
import { StatusDispositivo } from '../../domain/value-objects/status-dispositivo.enum';
import { TipoDispositivo } from '../../domain/value-objects/tipo-dispositivo.enum';

export class FiltroDispositivoDto {
  @ApiPropertyOptional({ enum: TipoDispositivo, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(TipoDispositivo, { each: true })
  @Transform(({ value }) => (Array.isArray(value) ? value : [value]))
  tipos?: TipoDispositivo[];

  @ApiPropertyOptional({ enum: StatusDispositivo, isArray: true })
  @IsOptional()
  @IsArray()
  @IsEnum(StatusDispositivo, { each: true })
  @Transform(({ value }) => (Array.isArray(value) ? value : [value]))
  status?: StatusDispositivo[];

  @ApiPropertyOptional({ default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number = 0;

  @ApiPropertyOptional({ default: 10 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  limit?: number = 10;
}
