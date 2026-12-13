import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { Role, StatusReserva } from '@trackland/contracts';
import { JwtAuthGuard, Roles, RolesGuard } from '@trackland/shared';
import { EstoqueService } from '../estoque.service';

export class FiltroReservaDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Filtra por OS' })
  @IsOptional()
  @IsUUID()
  ordemServicoId?: string;

  @ApiPropertyOptional({ enum: StatusReserva })
  @IsOptional()
  @IsEnum(StatusReserva)
  status?: StatusReserva;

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

@ApiTags('reservas')
@ApiBearerAuth()
@Controller({ path: 'reservas', version: '1' })
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class ReservasController {
  constructor(private readonly estoque: EstoqueService) {}

  @Get()
  @ApiOperation({ summary: 'Listar reservas (paginado, opcionalmente por OS)' })
  @ApiOkResponse({ description: 'Reservas ATIVA/LIBERADA/EXPIRADA' })
  listar(@Query() filtro: FiltroReservaDto) {
    return this.estoque.listarReservas(filtro);
  }
}
