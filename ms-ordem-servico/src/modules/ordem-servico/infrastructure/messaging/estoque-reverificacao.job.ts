import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { InjectEntityManager } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';
import { OrdemServico } from '../../domain/entities/ordem-servico.entity';
import { StatusOS } from '../../domain/value-objects/status-os.enum';
import { DisponibilidadeEstoqueRecord } from '../persistence/disponibilidade-estoque-record.entity';

@Injectable()
export class EstoqueReverificacaoJob {
  private readonly logger = new Logger(EstoqueReverificacaoJob.name);

  constructor(
    @InjectEntityManager()
    private readonly entityManager: EntityManager,
    private readonly amqpConnection: AmqpConnection,
  ) { }

  @Cron('*/10 * * * *')
  async verificarPendentes() {
    const dezMinAtras = new Date(Date.now() - 10 * 60 * 1000);

    // Busca OS pendentes que tiveram registro de disponibilidade nos últimos 10 minutos
    const pendentes = await this.entityManager
      .createQueryBuilder(OrdemServico, 'os')
      .innerJoin(
        DisponibilidadeEstoqueRecord,
        'disp',
        'disp.ordemServicoId = os.id',
      )
      .where('os.status = :status', { status: StatusOS.PENDENTE_ESTOQUE })
      .andWhere('disp.dataHora >= :dezMinAtras', { dezMinAtras })
      .getMany();

    for (const os of pendentes) {
      try {
        await this.amqpConnection.publish(
          'ordem-servico.exchange',
          'os.criada',
          {
            aggregateId: os.id,
            clienteId: os.clienteId,
            veiculoId: os.veiculoId,
            perfilMonitoramentoId: os.perfilMonitoramentoId,
            reprocess: true,
          },
          { persistent: true },
        );
        this.logger.log(`Re‑verificação disparada para OS ${os.id}`);
      } catch (error) {
        this.logger.error(`Falha ao publicar reprocessamento para OS ${os.id}: ${(error as Error).message}`);
      }
    }
  }
}
