import { IsEnum } from 'class-validator';

export enum DecisaoPendencia {
  AGUARDAR = 'AGUARDAR',
  CANCELAR = 'CANCELAR',
}

export class ResponderPendenciaDto {
  @IsEnum(DecisaoPendencia)
  decisao!: DecisaoPendencia;
}
