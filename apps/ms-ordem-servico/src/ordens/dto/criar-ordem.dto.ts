import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class CriarOrdemServicoDto {
  @ApiProperty({
    format: 'uuid',
    example: '11111111-1111-4111-8111-111111111111',
    description: 'Identificador do cliente (validação de formato apenas)',
  })
  @IsUUID()
  clienteId!: string;

  @ApiProperty({
    format: 'uuid',
    example: '22222222-2222-4222-8222-222222222222',
    description: 'Identificador do veículo',
  })
  @IsUUID()
  veiculoId!: string;

  @ApiProperty({
    format: 'uuid',
    example: '33333333-3333-4333-8333-333333333333',
    description:
      'Perfil de monitoramento; define os tipos de dispositivo exigidos',
  })
  @IsUUID()
  perfilMonitoramentoId!: string;
}
