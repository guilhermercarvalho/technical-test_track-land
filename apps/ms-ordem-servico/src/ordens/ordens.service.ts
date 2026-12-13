import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  AuditService,
  JwtPayload,
  MetricService,
  OutboxService,
} from '@trackland/shared';
import {
  EstoqueReservadoEvent,
  Paginated,
  ROUTING_KEYS,
  StatusOS,
} from '@trackland/contracts';
import { OrdemServico } from './ordem.entity';
import { OrdensRepository } from './ordens.repository';
import { CriarOrdemServicoDto } from './dto/criar-ordem.dto';
import { ListarOrdensDto } from './dto/listar-ordens.dto';

@Injectable()
export class OrdensService {
  private readonly logger = new Logger(OrdensService.name);

  constructor(
    private readonly repository: OrdensRepository,
    private readonly dataSource: DataSource,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    @Optional() private readonly metrics?: MetricService,
  ) {}

  async criar(
    dto: CriarOrdemServicoDto,
    actor?: JwtPayload,
  ): Promise<OrdemServico> {
    return this.dataSource.transaction((manager) =>
      this.criarIn(manager, dto, actor),
    );
  }

  /**
   * Variante transacional usada também pelo Idempotency-Key HTTP.
   * OS + outbox + auditoria são gravados atomicamente.
   */
  async criarIn(
    manager: EntityManager,
    dto: CriarOrdemServicoDto,
    actor?: JwtPayload,
  ): Promise<OrdemServico> {
    const clienteId = this.resolveClienteId(dto, actor);
    const os = this.repository.create({
      clienteId,
      veiculoId: dto.veiculoId,
      perfilMonitoramentoId: dto.perfilMonitoramentoId,
    });
    const saved = await this.repository.saveIn(manager, os);

    await this.outbox.enqueue(manager, {
      routingKey: ROUTING_KEYS.ORDEM_CRIADA,
      aggregateId: saved.id,
      payload: {
        ordemServicoId: saved.id,
        clienteId: saved.clienteId,
        veiculoId: saved.veiculoId,
        perfilMonitoramentoId: saved.perfilMonitoramentoId,
      },
    });

    await this.audit.record(manager, {
      action: 'OS_CRIADA',
      resourceType: 'ORDEM_SERVICO',
      resourceId: saved.id,
      actorId: actor?.sub,
      actorUsername: actor?.username,
      metadata: {
        clienteId: saved.clienteId,
        veiculoId: saved.veiculoId,
        perfilMonitoramentoId: saved.perfilMonitoramentoId,
        status: saved.status,
      },
    });

    this.metrics
      ?.counter(
        'trackland_ordens_criadas_total',
        'Total de ordens de serviço criadas',
      )
      .inc();
    this.logger.log(`OS ${saved.id} criada; ordem.criada no outbox`);
    return saved;
  }

  async cancelar(id: string, actor?: JwtPayload): Promise<OrdemServico> {
    const salva = await this.dataSource.transaction(async (manager) => {
      const os = await this.repository.findByIdOrThrowIn(manager, id);
      this.assertAccess(os, actor);

      const statusAnterior = os.status;
      const jaCancelada = os.status === StatusOS.CANCELADA;
      os.cancelar();
      const saved = await this.repository.saveIn(manager, os);

      if (!jaCancelada) {
        await this.outbox.enqueue(manager, {
          routingKey: ROUTING_KEYS.ORDEM_CANCELADA,
          aggregateId: saved.id,
          payload: {
            ordemServicoId: saved.id,
            clienteId: saved.clienteId,
          },
        });
        await this.audit.record(manager, {
          action: 'OS_CANCELADA',
          resourceType: 'ORDEM_SERVICO',
          resourceId: saved.id,
          actorId: actor?.sub,
          actorUsername: actor?.username,
          metadata: { statusAnterior, status: saved.status },
        });
      }
      return saved;
    });

    this.logger.log(`OS ${salva.id} cancelada; ordem.cancelada no outbox`);
    return salva;
  }

  async consultar(id: string, actor?: JwtPayload): Promise<OrdemServico> {
    const os = await this.repository.findByIdOrThrow(id);
    this.assertAccess(os, actor);
    return os;
  }

  async listar(
    filtro: ListarOrdensDto,
    actor?: JwtPayload,
  ): Promise<Paginated<OrdemServico>> {
    let clienteId = filtro.clienteId;
    if (!actor?.isAdmin) {
      clienteId = actor?.clienteId ?? undefined;
      if (!clienteId) {
        throw new ForbiddenException('Usuário sem cliente vinculado');
      }
    }
    return this.repository.listPaginated({
      clienteId,
      status: filtro.status,
      page: filtro.page,
      limit: filtro.limit,
    });
  }

  /**
   * Aplica estoque.reservado dentro de uma transação (idempotência atômica).
   * Repetição para OS já alocada ou cancelada é um no-op (entrega at-least-once).
   */
  async alocarIn(
    manager: EntityManager,
    id: string,
    dispositivosReservados: EstoqueReservadoEvent['dispositivosReservados'],
  ): Promise<OrdemServico> {
    const os = await this.repository.findByIdOrThrowIn(manager, id);

    if (os.status === StatusOS.ALOCADA || os.status === StatusOS.CANCELADA) {
      return os;
    }

    os.alocar(dispositivosReservados);
    const salva = await this.repository.saveIn(manager, os);
    this.logger.log(
      `OS ${salva.id} alocada (${dispositivosReservados.length} dispositivos)`,
    );
    return salva;
  }

  /**
   * Aplica estoque.indisponivel dentro de uma transação.
   * Nunca rebaixa uma OS já ALOCADA, exceto quando a própria reserva expirou
   * (`motivo = RESERVA_EXPIRADA`). CANCELADA é terminal.
   */
  async marcarPendenteIn(
    manager: EntityManager,
    id: string,
    motivo?: string,
  ): Promise<OrdemServico> {
    const os = await this.repository.findByIdOrThrowIn(manager, id);

    if (os.status === StatusOS.PENDENTE || os.status === StatusOS.CANCELADA) {
      return os;
    }

    if (os.status === StatusOS.ALOCADA) {
      if (motivo !== 'RESERVA_EXPIRADA') {
        return os;
      }
      os.marcarPendentePorExpiracao();
      return this.repository.saveIn(manager, os);
    }

    os.marcarPendente();
    const salva = await this.repository.saveIn(manager, os);
    this.logger.log(`OS ${salva.id} marcada como PENDENTE`);
    return salva;
  }

  /**
   * Reconciliação: enfileira 'ordem.criada' no outbox para OS não alocadas.
   * Cobre publish original falho e nova tentativa após indisponibilidade.
   */
  async reconciliarNaoAlocadas(): Promise<number> {
    const pendentes = await this.repository.findByStatuses([
      StatusOS.CRIADA,
      StatusOS.PENDENTE,
    ]);

    if (pendentes.length === 0) return 0;

    const enfileiradas = await this.dataSource.transaction(async (manager) => {
      let total = 0;
      for (const os of pendentes) {
        if (
          await this.outbox.hasPending(
            manager,
            ROUTING_KEYS.ORDEM_CRIADA,
            os.id,
          )
        ) {
          continue;
        }
        await this.outbox.enqueue(manager, {
          routingKey: ROUTING_KEYS.ORDEM_CRIADA,
          aggregateId: os.id,
          payload: {
            ordemServicoId: os.id,
            clienteId: os.clienteId,
            veiculoId: os.veiculoId,
            perfilMonitoramentoId: os.perfilMonitoramentoId,
          },
        });
        total++;
      }
      return total;
    });

    if (enfileiradas > 0) {
      this.logger.log(
        `Reconciliação enfileirou ${enfileiradas} OS não alocadas`,
      );
    }
    return enfileiradas;
  }

  /** Atualiza o gauge de OS por status para o dashboard. */
  async atualizarMetricas(): Promise<void> {
    if (!this.metrics) return;
    const counts = await this.repository.countByStatus();
    const gauge = this.metrics.gauge(
      'trackland_ordens_servico',
      'Ordens de serviço por status',
      ['status'],
    );
    gauge.reset();
    for (const { status, total } of counts) {
      gauge.set({ status }, Number(total));
    }
  }

  private resolveClienteId(
    dto: CriarOrdemServicoDto,
    actor?: JwtPayload,
  ): string {
    if (!actor || actor.isAdmin) {
      return dto.clienteId;
    }
    if (!actor.clienteId) {
      throw new ForbiddenException('Usuário sem cliente vinculado');
    }
    return actor.clienteId;
  }

  private assertAccess(os: OrdemServico, actor?: JwtPayload): void {
    if (!actor || actor.isAdmin) return;
    if (!actor.clienteId || os.clienteId !== actor.clienteId) {
      // 404 evita vazar a existência de OS de outro cliente.
      throw new NotFoundException(`Ordem de serviço ${os.id} não encontrada`);
    }
  }
}
