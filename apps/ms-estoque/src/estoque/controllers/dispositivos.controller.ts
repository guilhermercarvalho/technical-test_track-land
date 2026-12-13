import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Role } from '@trackland/contracts';
import {
  AdminGuard,
  CurrentUser,
  JwtAuthGuard,
  JwtPayload,
  Roles,
  RolesGuard,
} from '@trackland/shared';
import { EstoqueService } from '../estoque.service';
import { CriarDispositivoDto } from '../dto/criar-dispositivo.dto';
import { FiltroDispositivoDto } from '../dto/filtro-dispositivo.dto';

@ApiTags('dispositivos')
@Controller({ path: 'dispositivos', version: '1' })
export class DispositivosController {
  constructor(private readonly estoque: EstoqueService) {}

  @Get()
  @ApiOperation({ summary: 'Listar dispositivos (filtros opcionais)' })
  @ApiOkResponse({ description: 'Lista de dispositivos' })
  listar(@Query() filtro: FiltroDispositivoDto) {
    return this.estoque.listarDispositivos(filtro);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consultar um dispositivo por id' })
  consultar(@Param('id', ParseUUIDPipe) id: string) {
    return this.estoque.consultarDispositivo(id);
  }

  @Post()
  @UseGuards(JwtAuthGuard, AdminGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cadastrar dispositivo (somente admin)' })
  @ApiCreatedResponse({ description: 'Dispositivo criado como DISPONIVEL' })
  criar(@Body() dto: CriarDispositivoDto, @CurrentUser() user: JwtPayload) {
    return this.estoque.criarDispositivo(
      dto.numeroSerie,
      dto.tipo,
      dto.especificacoes ?? null,
      user,
    );
  }
}
