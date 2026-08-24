import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsObject, IsOptional, IsString, Matches } from 'class-validator';
import { TipoDispositivo } from '../../domain/value-objects/tipo-dispositivo.enum';

export class CriarDispositivoDto {
  @ApiProperty({ enum: TipoDispositivo })
  @IsEnum(TipoDispositivo)
  tipo!: TipoDispositivo;

  @ApiProperty({ example: 'ABC123456789' })
  @IsString()
  @Matches(/^[A-Za-z0-9]{10,20}$/, {
    message: 'Número de série deve ter entre 10 e 20 caracteres alfanuméricos',
  })
  numeroSerie!: string;

  @ApiProperty({ required: false, example: { fabricante: 'X', modelo: 'Y' } })
  @IsOptional()
  @IsObject()
  especificacoes?: Record<string, any>;
}
