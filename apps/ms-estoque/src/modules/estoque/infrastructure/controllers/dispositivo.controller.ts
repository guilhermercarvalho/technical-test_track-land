import { AdminGuard } from '@trackland/shared/auth/admin.guard';
import { ServiceGuard } from '@trackland/shared/auth/service.guard';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Logger,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { MetricService } from '@trackland/shared/observability/metric.service';
import { CriarDispositivoDto } from '../../application/dto/criar-dispositivo.dto';
import { FiltroDispositivoDto } from '../../application/dto/filtro-dispositivo.dto';
import { Dispositivo } from '../../domain/entities/dispositivo.entity';
import {
  DispositivoNaoEncontradoException,
  DomainException,
  InvalidStateTransitionException,
  NumeroSerieDuplicadoException,
} from '../../domain/exceptions/estoque.exception';
import { VerificarDisponibilidadeService } from '../../domain/services/verificar-disponibilidade.service';
import { Especificacoes } from '../../domain/value-objects/especificacoes.vo';
import { NumeroSerie } from '../../domain/value-objects/numero-serie.vo';
import { TipoDispositivo } from '../../domain/value-objects/tipo-dispositivo.enum';
import { EstoqueDisponivelNovamentePublisher } from '../messaging/estoque-disponivel.publisher';
import { DispositivoRepository } from '../persistence/dispositivo.repository';

@ApiTags('dispositivos')
@Controller('dispositivos')
@UseGuards(AuthGuard('jwt'))
@ApiBearerAuth()
export class DispositivoController {
  private readonly logger = new Logger(DispositivoController.name);

  constructor(
    @Inject('IDispositivoRepository') private readonly dispositivoRepo: DispositivoRepository,
    private readonly verificarDisponibilidade: VerificarDisponibilidadeService,
    private readonly disponivelPublisher: EstoqueDisponivelNovamentePublisher,
    private readonly metricService: MetricService,
  ) { }

  @Get()
  @ApiOperation({ summary: 'Listar dispositivos com filtros e paginação' })
  @ApiResponse({ status: 200, description: 'Lista de dispositivos' })
  async listar(@Query() filtros: FiltroDispositivoDto) {
    const { tipos, status, offset, limit } = filtros;

    // Construir query
    const queryBuilder = this.dispositivoRepo['entityManager']
      .createQueryBuilder('dispositivo', 'd')
      .skip(offset)
      .take(limit);

    if (tipos && tipos.length) {
      queryBuilder.andWhere('d.tipo IN (:...tipos)', { tipos });
    }
    if (status && status.length) {
      queryBuilder.andWhere('d.status IN (:...status)', { status });
    }

    const [data, total] = await queryBuilder.getManyAndCount();
    return { data, total, offset, limit };
  }

  @Get('disponiveis')
  @UseGuards(ServiceGuard)
  @ApiOperation({
    summary: 'Consultar disponibilidade de dispositivos (uso interno do ms-ordem-servico)',
  })
  @ApiResponse({ status: 200, description: 'Disponibilidade' })
  @ApiResponse({ status: 403, description: 'Acesso negado' })
  async disponiveis(@Query('tipos') tipos: string | string[]) {
    const tiposArray = Array.isArray(tipos) ? tipos : [tipos];

    // Spec 5 §5.8: tipo inválido → 400 (não 500)
    const validos = Object.values(TipoDispositivo) as string[];
    const invalidos = tiposArray.filter((t) => !validos.includes(t));
    if (invalidos.length > 0 || tiposArray.length === 0) {
      throw new BadRequestException(
        `Tipos inválidos: ${[...invalidos, ...(tiposArray.length === 0 ? ['(vazio)'] : [])].join(', ')}. ` +
          `Valores aceitos: ${validos.join(', ')}`,
      );
    }

    const tiposEnum = tiposArray.map((t) => t as TipoDispositivo);
    const result = await this.verificarDisponibilidade.verificar(tiposEnum);
    return {
      disponivel: result.disponivel,
      dispositivos: result.dispositivos?.map((d) => ({
        id: d.id,
        tipo: d.tipo,
        numeroSerie: d.numeroSerie.getValue(),
        status: d.status,
      })),
      faltantes: result.faltantes?.map((t) => t.toString()),
    };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Obter detalhe de um dispositivo' })
  @ApiResponse({ status: 200, description: 'Dispositivo encontrado' })
  @ApiResponse({ status: 404, description: 'Dispositivo não encontrado' })
  async buscarPorId(@Param('id') id: string) {
    const dispositivo = await this.dispositivoRepo.findById(id);
    if (!dispositivo) {
      throw new DispositivoNaoEncontradoException(id);
    }
    return this.toResponse(dispositivo);
  }

  @Post()
  @UseGuards(AdminGuard)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Adicionar novo dispositivo (admin)' })
  @ApiResponse({ status: 201, description: 'Dispositivo criado' })
  @ApiResponse({ status: 400, description: 'Dados inválidos' })
  @ApiResponse({ status: 403, description: 'Acesso negado' })
  @ApiResponse({ status: 409, description: 'Número de série já existe' })
  async criar(@Body() dto: CriarDispositivoDto) {
    // Verificar duplicidade
    const existing = await this.dispositivoRepo['entityManager'].findOne('dispositivo', {
      where: { numeroSerie: dto.numeroSerie },
    });
    if (existing) {
      throw new NumeroSerieDuplicadoException(dto.numeroSerie);
    }

    const numeroSerie = NumeroSerie.criar(dto.numeroSerie);
    const especificacoes = dto.especificacoes ? Especificacoes.criar(dto.especificacoes) : undefined;
    const dispositivo = Dispositivo.criar(dto.tipo, numeroSerie, especificacoes);

    const saved = await this.dispositivoRepo.save(dispositivo);
    // Publicar evento de disponibilidade
    await this.disponivelPublisher.publish(null, [saved.numeroSerie.getValue()]);

    return this.toResponse(saved);
  }

  @Patch(':id/instalar')
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'Instalar dispositivo (admin) - transição RESERVADO → INSTALADO' })
  @ApiResponse({ status: 200, description: 'Dispositivo instalado' })
  @ApiResponse({ status: 404, description: 'Dispositivo não encontrado' })
  @ApiResponse({ status: 409, description: 'Estado inválido para instalação' })
  async instalar(@Param('id') id: string) {
    const dispositivo = await this.dispositivoRepo.findById(id);
    if (!dispositivo) {
      throw new DispositivoNaoEncontradoException(id);
    }
    dispositivo.instalar();
    await this.dispositivoRepo.save(dispositivo);
    return this.toResponse(dispositivo);
  }

  @Patch(':id/inativar')
  @UseGuards(AdminGuard)
  @ApiOperation({ summary: 'Inativar dispositivo (admin) - não pode estar RESERVADO' })
  @ApiResponse({ status: 200, description: 'Dispositivo inativado' })
  @ApiResponse({ status: 404, description: 'Dispositivo não encontrado' })
  @ApiResponse({ status: 409, description: 'Estado inválido para inativação' })
  async inativar(@Param('id') id: string) {
    const dispositivo = await this.dispositivoRepo.findById(id);
    if (!dispositivo) {
      throw new DispositivoNaoEncontradoException(id);
    }
    dispositivo.inativar();
    await this.dispositivoRepo.save(dispositivo);
    return this.toResponse(dispositivo);
  }

  /**
   * Spec 5 §5.8: remoção de dispositivo (admin). Hard delete com auditoria em
   * log; bloqueado se o dispositivo estiver RESERVADO (409).
   */
  @Delete(':id')
  @UseGuards(AdminGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remover dispositivo do estoque (admin)' })
  @ApiResponse({ status: 204, description: 'Dispositivo removido' })
  @ApiResponse({ status: 404, description: 'Dispositivo não encontrado' })
  @ApiResponse({ status: 409, description: 'Dispositivo está reservado' })
  async remover(@Param('id') id: string) {
    const dispositivo = await this.dispositivoRepo.findById(id);
    if (!dispositivo) {
      throw new DispositivoNaoEncontradoException(id);
    }
    if (dispositivo.status === 'RESERVADO') {
      throw new InvalidStateTransitionException(dispositivo.status, 'REMOVIDO');
    }

    await this.dispositivoRepo.remover(id);

    // Auditoria (Spec 5 §5.8): log estruturado da remoção
    this.logger.log(
      `DISPOSITIVO_REMOVIDO id=${id} tipo=${dispositivo.tipo} serial=${dispositivo.numeroSerie.getValue()} status_anterior=${dispositivo.status}`,
    );
  }

  private toResponse(dispositivo: Dispositivo) {
    return {
      id: dispositivo.id,
      tipo: dispositivo.tipo,
      numeroSerie: dispositivo.numeroSerie.getValue(),
      status: dispositivo.status,
      especificacoes: dispositivo.especificacoes?.getValue(),
      createdAt: dispositivo.createdAt,
      updatedAt: dispositivo.updatedAt,
    };
  }
}
