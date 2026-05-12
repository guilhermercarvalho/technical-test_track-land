import { CriarOrdemServicoDto } from '@application/dto/criar-ordem-servico.dto';
import { ResponderPendenciaDto } from '@application/dto/responder-pendencia.dto';
import { CriarOrdemServicoUseCase } from '@application/use-cases/criar-ordem-servico.use-case';
import { ResponderPendenciaEstoqueUseCase } from '@application/use-cases/responder-pendencia-estoque.use-case';
import type { IOrdemServicoRepository } from '@domain/repositories/ordem-servico.repository.interface';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

@ApiTags('ordens-servico')
@ApiBearerAuth()
@Controller('ordens-servico')
export class OrdemServicoController {
  constructor(
    private readonly criarOrdemServicoUseCase: CriarOrdemServicoUseCase,
    private readonly responderPendenciaEstoqueUseCase: ResponderPendenciaEstoqueUseCase,
    @Inject('IOrdemServicoRepository')
    private readonly ordemServicoRepo: IOrdemServicoRepository,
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
    // CORREÇÃO: usar `clientId` (conforme retornado pelo JwtStrategy)
    const clientId = (req as any).user?.clientId;
    if (!clientId) {
      throw new UnauthorizedException('Token não fornecido ou inválido');
    }
    const os = await this.criarOrdemServicoUseCase.execute(dto, clientId);
    return os;
  }

  @Get()
  @UseGuards(AuthGuard('jwt'))
  @ApiOperation({ summary: 'Listar Ordens de Serviço do cliente' })
  @ApiQuery({ name: 'status', required: false, description: 'Filtrar por status (CRIADA, ALOCADA, PENDENTE_ESTOQUE, CANCELADA)' })
  @ApiResponse({ status: 200, description: 'Lista de ordens de serviço.' })
  @ApiResponse({ status: 401, description: 'Não autenticado.' })
  async listar(@Req() req: Request, @Query('status') status?: string) {
    const clientId = (req as any).user?.clientId;
    if (!clientId) {
      throw new UnauthorizedException('Token não fornecido ou inválido');
    }
    return this.ordemServicoRepo.findByClienteId(clientId, status);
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
    const clientId = (req as any).user?.clientId;
    if (!clientId) {
      throw new UnauthorizedException('Token não fornecido ou inválido');
    }
    await this.responderPendenciaEstoqueUseCase.execute(id, dto, clientId);
    return { message: 'Decisão aplicada com sucesso' };
  }
}
