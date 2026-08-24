// domain/services/liberar-reservas.service.ts
import { Injectable } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';
import { ReservaEntity } from '../../infrastructure/persistence/reserva.entity';
import { Dispositivo } from '../entities/dispositivo.entity';
import { Especificacoes } from '../value-objects/especificacoes.vo';
import { NumeroSerie } from '../value-objects/numero-serie.vo';

@Injectable()
export class LiberarReservasPorOrdemServico {
  constructor(@InjectEntityManager() private readonly em: EntityManager) { }

  async liberar(ordemServicoId: string): Promise<Dispositivo[]> {
    return this.em.transaction(async (manager) => {
      // Buscar reservas com os dispositivos relacionados
      const reservas = await manager.find(ReservaEntity, {
        where: { ordemServicoId },
        relations: ['dispositivo'],
      });

      if (reservas.length === 0) return [];

      const dispositivosDomain: Dispositivo[] = [];

      for (const reserva of reservas) {
        const dispositivoEntity = reserva.dispositivo;
        // Converter para domínio
        const numeroSerie = NumeroSerie.criar(dispositivoEntity.numeroSerie);
        const especificacoes = dispositivoEntity.especificacoes
          ? Especificacoes.criar(dispositivoEntity.especificacoes)
          : undefined;
        const dispositivo = Dispositivo.restaurar(
          dispositivoEntity.id,
          dispositivoEntity.tipo,
          numeroSerie,
          dispositivoEntity.status,
          especificacoes,
          dispositivoEntity.createdAt,
          dispositivoEntity.updatedAt,
        );
        // Liberar (altera status)
        dispositivo.liberar();
        dispositivosDomain.push(dispositivo);

        // Atualizar a entidade
        dispositivoEntity.status = dispositivo.status;
        dispositivoEntity.updatedAt = dispositivo.updatedAt;
        await manager.save(dispositivoEntity);
      }

      // Remover todas as reservas da OS
      await manager.delete(ReservaEntity, { ordemServicoId });

      return dispositivosDomain;
    });
  }
}
