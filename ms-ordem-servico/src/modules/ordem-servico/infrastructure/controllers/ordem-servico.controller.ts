// src/modules/ordem-servico/infrastructure/controllers/ordem-servico.controller.ts
import { CriarOrdemServicoDto } from '@application/dto/criar-ordem-servico.dto';
import { ResponderPendenciaDto } from '@application/dto/responder-pendencia.dto';
import { CriarOrdemServicoUseCase } from '@application/use-cases/criar-ordem-servico.use-case';
import { ResponderPendenciaEstoqueUseCase } from '@application/use-cases/responder-pendencia-estoque.use-case';
import {
  Body,
  Controller,
  HttpCode,
  Param,
  Patch,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

@ApiTags('ordens-servico')
@ApiBearerAuth()
@Controller('ordens-servico')
export class OrdemServicoController {
  constructor(
    private readonly criarOrdemServicoUseCase: CriarOrdemServicoUseCase,
    private readonly responderPendenciaEstoqueUseCase: ResponderPendenciaEstoqueUseCase,
  ) { }

  @Post()
  @UseGuards(AuthGuard('jwt'))
  @ApiOperation({ summary: 'Criar uma Ordem de Serviço' })
  @ApiBody({ type: CriarOrdemServicoDto })
  @ApiResponse({ status: 201, description: 'Ordem de serviço criada com sucesso.' })
  @ApiResponse({ status: 400, description: 'Dados inválidos.' })
  @ApiResponse({ status: 401, description: 'Não autenticado.' })
  @ApiResponse({ status: 404, description: 'Recurso não encontrado.' })
  @ApiResponse({ status: 422, description: 'Erro de validação de domínio.' })
  @ApiResponse({ status: 429, description: 'Muitas requisições.' })
  async criar(@Req() req: Request, @Body() dto: CriarOrdemServicoDto) {
    const clienteId = (req as any).user?.clienteId;
    if (!clienteId) {
      throw new UnauthorizedException('Token não fornecido ou inválido');
    }
    const os = await this.criarOrdemServicoUseCase.execute(clienteId, dto);
    return os;
  }

  @Patch(':id/decisao')
  @UseGuards(AuthGuard('jwt'))
  @HttpCode(200)
  @ApiOperation({ summary: 'Decidir sobre pendência de estoque' })
  @ApiBody({ type: ResponderPendenciaDto })
  @ApiResponse({ status: 200, description: 'Decisão processada.' })
  @ApiResponse({ status: 400, description: 'Decisão inválida.' })
  @ApiResponse({ status: 401, description: 'Não autenticado.' })
  @ApiResponse({ status: 403, description: 'Acesso proibido.' })
  @ApiResponse({ status: 404, description: 'OS não encontrada.' })
  @ApiResponse({ status: 409, description: 'Estado inválido para decisão.' })
  @ApiResponse({ status: 429, description: 'Muitas requisições.' })
  async decidir(
    @Param('id') id: string,
    @Body() dto: ResponderPendenciaDto,
    @Req() req: Request,
  ) {
    const clienteId = (req as any).user?.clienteId;
    if (!clienteId) {
      throw new UnauthorizedException('Token não fornecido ou inválido');
    }
    await this.responderPendenciaEstoqueUseCase.execute(id, dto, clienteId);
    return { message: 'Decisão aplicada com sucesso' };
  }
}
