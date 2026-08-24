import { CriarOrdemServicoDto } from '@application/dto/criar-ordem-servico.dto';
import { ResponderPendenciaDto } from '@application/dto/responder-pendencia.dto';
import { CriarOrdemServicoUseCase } from '@application/use-cases/criar-ordem-servico.use-case';
import { ResponderPendenciaEstoqueUseCase } from '@application/use-cases/responder-pendencia-estoque.use-case';
import type { IOrdemServicoRepository } from '@domain/repositories/ordem-servico.repository.interface';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Logger,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiQuery, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle, Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AdminGuard } from '@trackland/shared/auth/admin.guard';

@ApiTags('ordens-servico')
@ApiBearerAuth()
@Controller('ordens-servico')
export class OrdemServicoController {
  private readonly auditLogger = new Logger('AuditOS');

  constructor(
    private readonly criarOrdemServicoUseCase: CriarOrdemServicoUseCase,
    private readonly responderPendenciaEstoqueUseCase: ResponderPendenciaEstoqueUseCase,
    @Inject('IOrdemServicoRepository')
    private readonly ordemServicoRepo: IOrdemServicoRepository,
  ) { }

  @Post()
  @UseGuards(AuthGuard('jwt'))
  // ⭐ B3 (Spec 4 §4.5): burst protection — 8 criações/minuto por cliente
  @Throttle({ default: { limit: 8, ttl: 60_000 } })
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
  @SkipThrottle()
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
    @Param('id', ParseUUIDPipe) id: string,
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

  /**
   * Spec 4 §4.6: consulta direta (k6 polling O(1)).
   * Dono ou admin; fora do escopo do cliente → 404 (sem vazar existência).
   */
  @Get(':id')
  @UseGuards(AuthGuard('jwt'))
  @SkipThrottle()
  @ApiOperation({ summary: 'Obter detalhe de uma OS (dono ou admin)' })
  @ApiResponse({ status: 200, description: 'Ordem de serviço encontrada.' })
  @ApiResponse({ status: 401, description: 'Não autenticado.' })
  @ApiResponse({ status: 404, description: 'OS não encontrada no escopo do cliente.' })
  async buscarPorId(@Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    const user = (req as any).user;
    if (!user?.clientId) {
      throw new UnauthorizedException('Token não fornecido ou inválido');
    }
    const os = await this.ordemServicoRepo.findById(id);
    if (!os) {
      throw new NotFoundException('Ordem de serviço não encontrada');
    }
    const isAdmin = user.role === 'admin';
    if (!isAdmin && os.clienteId !== user.clientId) {
      throw new NotFoundException('Ordem de serviço não encontrada no escopo do cliente');
    }
    return os;
  }

  /**
   * Spec 4 §4.6: hard delete administrativo (teardown k6/administração)
   * com log de auditoria.
   */
  @Delete(':id')
  @UseGuards(AuthGuard('jwt'), AdminGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @SkipThrottle()
  @ApiOperation({ summary: 'Remover OS definitivamente (admin)' })
  @ApiResponse({ status: 204, description: 'OS removida.' })
  @ApiResponse({ status: 403, description: 'Acesso restrito a admin.' })
  @ApiResponse({ status: 404, description: 'OS não encontrada.' })
  async remover(@Param('id', ParseUUIDPipe) id: string) {
    const os = await this.ordemServicoRepo.findById(id);
    if (!os) {
      throw new NotFoundException('Ordem de serviço não encontrada');
    }
    await this.ordemServicoRepo.remover(id);
    this.auditLogger.log(
      `OS_REMOVIDA id=${id} clienteId=${os.clienteId} status_anterior=${os.status} perfil=${os.perfilMonitoramentoId}`,
    );
  }
}
