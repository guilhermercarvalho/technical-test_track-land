import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import { TipoDispositivo } from '@trackland/contracts';

export class CriarDispositivoDto {
  @ApiProperty({ example: 'SEED-GPS-0001' })
  @IsString()
  @MinLength(1)
  numeroSerie!: string;

  @ApiProperty({ enum: TipoDispositivo, example: TipoDispositivo.GPS })
  @IsEnum(TipoDispositivo)
  tipo!: TipoDispositivo;

  @ApiPropertyOptional({
    description: 'Metadados livres do dispositivo',
    example: { modelo: 'TL-100' },
  })
  @IsOptional()
  @IsObject()
  especificacoes?: Record<string, unknown>;
}
