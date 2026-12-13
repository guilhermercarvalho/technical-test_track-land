import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { EntityManager } from 'typeorm';
import {
  MotivoIndisponibilidade,
  Paginated,
  StatusDispositivo,
  StatusReserva,
  TipoDispositivo,
} from '@trackland/contracts';
import { AuditService, JwtPayload, MetricService } from '@trackland/shared';
import { Dispositivo } from './entities/dispositivo.entity';
import { Reserva } from './entities/reserva.entity';
import {
  DispositivoRepository,
  FiltroDispositivo,
} from './repositories/dispositivo.repository';
import { PerfilDispositivoRepository } from './repositories/perfil-dispositivo.repository';
import { ReservaRepository } from './repositories/reserva.repository';
import { FiltroReserva } from './repositories/reserva.repository';

export const RESERVA_TTL_MINUTES = 30;

export type ResultadoReserva =
  | {
      tipo: 'reservado';
      dispositivos: { numeroSerie: string; tipo: string }[];
    }
  | {
      tipo: 'indisponivel';
      motivo: MotivoIndisponibilidade;
      faltantes: TipoDispositivo[];
    };

export interface ResultadoExpiracao {
  total: number;
  ordemServicoIds: string[];
}

@Injectable()
export class EstoqueService {
  private readonly logger = new Logger(EstoqueService.name);

  constructor(
    private readonly dispositivos: DispositivoRepository,
    private readonly reservas: ReservaRepository,
    private readonly perfis: PerfilDispositivoRepository,
    @Optional() private readonly metrics?: MetricService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  /**
   * Resolve o perfil, bloqueia um dispositivo disponível por tipo exigido e
   * cria as reservas — tudo no EntityManager/transação recebida.
   *
   * Se faltar qualquer tipo, NENHUM dispositivo é mutado (apenas locks),
   * permitindo registrar a indisponibilidade e commitar a idempotência.
   */
  async reservar(
    manager: EntityManager,
    ordemServicoId: string,
    perfilMonitoramentoId: string,
  ): Promise<ResultadoReserva> {
    // Serializa tentativas concorrentes para a MESMA OS (evento original +
    // reconciliação). Sem isso, duas transações poderiam não ver as reservas
    // uma da outra e reservar dispositivos em duplicidade.
    await manager.query('SELECT pg_advisory_xact_lock(hashtext($1)::bigint)', [
      ordemServicoId,
    ]);

    const existentes = await this.reservas.findAtivasPorOrdemIn(
      manager,
      ordemServicoId,
    );
    if (existentes.length > 0) {
      const dispositivos = await this.dispositivos.findByIdsIn(
        manager,
        existentes.map((reserva) => reserva.dispositivoId),
      );
      return {
        tipo: 'reservado',
        dispositivos: dispositivos.map((d) => ({
          numeroSerie: d.numeroSerie,
          tipo: d.tipo,
        })),
      };
    }

    const tipos = await this.perfis.findTiposIn(manager, perfilMonitoramentoId);
    if (tipos.length === 0) {
      return {
        tipo: 'indisponivel',
        motivo: 'PERFIL_NAO_MAPEADO',
        faltantes: [],
      };
    }

    const selecionados: Dispositivo[] = [];
    const faltantes: TipoDispositivo[] = [];
    for (const tipo of tipos) {
      const dispositivo = await this.dispositivos.lockDisponivelIn(
        manager,
        tipo,
      );
      if (!dispositivo) {
        faltantes.push(tipo);
        const disponiveis = await manager.getRepository(Dispositivo).count({
          where: {
            tipo,
            status: StatusDispositivo.DISPONIVEL,
          },
        });
        this.logger.warn(
          `OS ${ordemServicoId}: sem dispositivo ${tipo} (disponiveis=${disponiveis})`,
        );
      } else {
        selecionados.push(dispositivo);
      }
    }

    if (faltantes.length > 0) {
      this.logger.warn(
        `OS ${ordemServicoId}: indisponível (tipos=${tipos.join(',')}, faltantes=${faltantes.join(',')})`,
      );
      return {
        tipo: 'indisponivel',
        motivo: 'ESTOQUE_INSUFICIENTE',
        faltantes,
      };
    }

    const expiraEm = new Date(Date.now() + RESERVA_TTL_MINUTES * 60_000);
    for (const dispositivo of selecionados) {
      dispositivo.reservar();
      await this.dispositivos.saveIn(manager, dispositivo);
      await this.reservas.saveIn(
        manager,
        Reserva.criar(dispositivo.id, ordemServicoId, expiraEm),
      );
    }

    this.metrics
      ?.counter(
        'trackland_estoque_reservas_total',
        'Dispositivos reservados pelo estoque',
      )
      .inc(selecionados.length);

    await this.audit?.record(manager, {
      action: 'RESERVA_CRIADA',
      resourceType: 'RESERVA',
      resourceId: ordemServicoId,
      actorUsername: 'system',
      metadata: {
        ordemServicoId,
        dispositivos: selecionados.map((d) => d.numeroSerie),
      },
    });

    this.logger.log(
      `OS ${ordemServicoId}: ${selecionados.length} dispositivo(s) reservado(s)`,
    );
    return {
      tipo: 'reservado',
      dispositivos: selecionados.map((d) => ({
        numeroSerie: d.numeroSerie,
        tipo: d.tipo,
      })),
    };
  }

  /** Libera as reservas ativas de uma OS (cancelamento). */
  async liberarPorOrdem(
    manager: EntityManager,
    ordemServicoId: string,
  ): Promise<number> {
    const reservas = await this.reservas.findAtivasPorOrdemIn(
      manager,
      ordemServicoId,
    );
    if (reservas.length === 0) return 0;

    const dispositivos = await this.dispositivos.findByIdsIn(
      manager,
      reservas.map((reserva) => reserva.dispositivoId),
    );
    for (const dispositivo of dispositivos) {
      dispositivo.liberar();
      await this.dispositivos.saveIn(manager, dispositivo);
    }
    for (const reserva of reservas) {
      reserva.liberar(StatusReserva.LIBERADA);
      await this.reservas.saveIn(manager, reserva);
    }

    await this.audit?.record(manager, {
      action: 'RESERVA_LIBERADA',
      resourceType: 'RESERVA',
      resourceId: ordemServicoId,
      actorUsername: 'system',
      metadata: { total: reservas.length },
    });

    this.logger.log(
      `OS ${ordemServicoId}: ${reservas.length} reserva(s) liberada(s)`,
    );
    return reservas.length;
  }

  /**
   * Expira reservas vencidas em uma transação própria.
   * Retorna as OS afetadas para que o job publique os eventos.
   */
  async expirarReservas(
    manager: EntityManager,
    now = new Date(),
  ): Promise<ResultadoExpiracao> {
    const expiradas = await this.reservas.findAtivasExpiradasIn(manager, now);
    if (expiradas.length === 0) {
      return { total: 0, ordemServicoIds: [] };
    }

    const dispositivos = await this.dispositivos.findByIdsIn(
      manager,
      expiradas.map((reserva) => reserva.dispositivoId),
    );
    for (const dispositivo of dispositivos) {
      dispositivo.liberar();
      await this.dispositivos.saveIn(manager, dispositivo);
    }
    for (const reserva of expiradas) {
      reserva.liberar(StatusReserva.EXPIRADA);
      await this.reservas.saveIn(manager, reserva);
    }

    const ordemServicoIds = [
      ...new Set(expiradas.map((reserva) => reserva.ordemServicoId)),
    ];
    await this.audit?.record(manager, {
      action: 'RESERVA_EXPIRADA',
      resourceType: 'RESERVA',
      actorUsername: 'system',
      metadata: {
        total: expiradas.length,
        ordemServicoIds,
      },
    });

    this.logger.log(
      `Expiração: ${expiradas.length} reserva(s) em ${ordemServicoIds.length} OS`,
    );
    return { total: expiradas.length, ordemServicoIds };
  }

  async criarDispositivo(
    numeroSerie: string,
    tipo: TipoDispositivo,
    especificacoes: Record<string, unknown> | null = null,
    actor?: JwtPayload,
  ): Promise<Dispositivo> {
    const existente = await this.dispositivos.findByNumeroSerie(numeroSerie);
    if (existente) {
      throw new ConflictException(
        `Já existe dispositivo com numeroSerie '${numeroSerie}'`,
      );
    }
    const dispositivo = this.dispositivos.create(
      numeroSerie,
      tipo,
      especificacoes,
    );
    const salvo = await this.dispositivos.save(dispositivo);
    await this.audit?.recordStandalone({
      action: 'DISPOSITIVO_CRIADO',
      resourceType: 'DISPOSITIVO',
      resourceId: salvo.id,
      actorId: actor?.sub,
      actorUsername: actor?.username,
      metadata: { numeroSerie: salvo.numeroSerie, tipo: salvo.tipo },
    });
    await this.atualizarMetricas();
    return salvo;
  }

  listarDispositivos(
    filtro: FiltroDispositivo,
  ): Promise<Paginated<Dispositivo>> {
    return this.dispositivos.listPaginated(filtro);
  }

  async consultarDispositivo(id: string): Promise<Dispositivo> {
    const dispositivo = await this.dispositivos.findById(id);
    if (!dispositivo) {
      throw new NotFoundException(`Dispositivo ${id} não encontrado`);
    }
    return dispositivo;
  }

  listarReservas(filtro: FiltroReserva): Promise<Paginated<Reserva>> {
    return this.reservas.listPaginated(filtro);
  }

  /** Atualiza o gauge de dispositivos por status no Prometheus. */
  async atualizarMetricas(): Promise<void> {
    if (!this.metrics) return;
    const counts = await this.dispositivos.countByStatus();
    const gauge = this.metrics.gauge(
      'trackland_estoque_dispositivos',
      'Dispositivos do estoque por status',
      ['status'],
    );
    gauge.reset();
    for (const status of Object.values(StatusDispositivo)) {
      gauge.set({ status }, 0);
    }
    for (const { status, total } of counts) {
      gauge.set({ status }, Number(total));
    }
  }
}
