import { IDispositivoRepository } from '@domain/repositories/dispositivo.repository.interface';
import { Injectable } from '@nestjs/common';
import { InjectEntityManager } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';
import { DispositivoEntity } from './dispositivo.entity';
import { Dispositivo } from '@domain/entities/dispositivo.entity';
import { TipoDispositivo } from '@domain/value-objects/tipo-dispositivo.enum';
import { StatusDispositivo } from '@domain/value-objects/status-dispositivo.enum';
import { DomainException, EstoqueInsuficienteException } from '@domain/exceptions/estoque.exception';
import { ReservaEntity } from './reserva.entity';
import { NumeroSerie } from '@domain/value-objects/numero-serie.vo';
import { Especificacoes } from '@domain/value-objects/especificacoes.vo';

@Injectable()
export class DispositivoRepository implements IDispositivoRepository {
  constructor(@InjectEntityManager() private readonly entityManager: EntityManager) { }

  // ---------- Mapeamento: Domínio → Persistência ----------
  private toPersistence(domain: Dispositivo): DispositivoEntity {
    const entity = new DispositivoEntity();
    entity.id = domain.id;
    entity.tipo = domain.tipo;
    entity.numeroSerie = domain.numeroSerie.getValue();
    entity.status = domain.status;
    entity.especificacoes = domain.especificacoes?.getValue();
    entity.createdAt = domain.createdAt;
    entity.updatedAt = domain.updatedAt;
    return entity;
  }

  // ---------- Mapeamento: Persistência → Domínio ----------
  private toDomain(entity: DispositivoEntity): Dispositivo {
    const numeroSerie = NumeroSerie.criar(entity.numeroSerie);
    const especificacoes = entity.especificacoes ? Especificacoes.criar(entity.especificacoes) : undefined;
    return Dispositivo.restaurar(
      entity.id,
      entity.tipo,
      numeroSerie,
      entity.status,
      especificacoes,
      entity.createdAt,
      entity.updatedAt,
    );
  }

  // ---------- Implementação dos métodos da interface ----------
  async save(dispositivo: Dispositivo): Promise<Dispositivo> {
    const entity = this.toPersistence(dispositivo);
    const saved = await this.entityManager.save(entity);
    return this.toDomain(saved);
  }

  async findById(id: string): Promise<Dispositivo | null> {
    const entity = await this.entityManager.findOne(DispositivoEntity, { where: { id } });
    return entity ? this.toDomain(entity) : null;
  }

  async findDisponiveisPorTipo(tipos: TipoDispositivo[], limit?: number): Promise<Dispositivo[]> {
    const entities = await this.entityManager
      .createQueryBuilder(DispositivoEntity, 'd')
      .where('d.status = :status', { status: StatusDispositivo.DISPONIVEL })
      .andWhere('d.tipo IN (:...tipos)', { tipos })
      .take(limit)
      .getMany();
    return entities.map(e => this.toDomain(e));
  }

  async reservarMultiplos(
    dispositivosIds: string[],
    ordemServicoId: string,
    expiracaoEm: Date,
  ): Promise<Dispositivo[]> {
    return this.entityManager.transaction(async (manager) => {
      // 1. Buscar e bloquear os dispositivos
      const entities = await manager
        .createQueryBuilder(DispositivoEntity, 'd')
        .setLock('pessimistic_write')
        .where('d.id IN (:...ids)', { ids: dispositivosIds })
        .andWhere('d.status = :status', { status: StatusDispositivo.DISPONIVEL })
        .getMany();

      if (entities.length !== dispositivosIds.length) {
        throw new DomainException('Um ou mais dispositivos não estão disponíveis');
      }

      // 2. Converter para domínio e executar a reserva
      const dispositivos = entities.map(e => this.toDomain(e));
      for (const d of dispositivos) {
        d.reservar(ordemServicoId);
      }

      // 3. Persistir as alterações e criar as reservas
      for (let i = 0; i < dispositivos.length; i++) {
        const d = dispositivos[i];
        const entity = entities[i];
        entity.status = d.status;
        entity.updatedAt = d.updatedAt;
        await manager.save(entity);

        const reserva = new ReservaEntity();
        reserva.dispositivoId = d.id;
        reserva.ordemServicoId = ordemServicoId;
        reserva.expiraEm = expiracaoEm;
        await manager.save(reserva);
      }

      return dispositivos;
    });
  }

  /**
   * Spec 5 §5.4: transação única — seleção com FOR UPDATE SKIP LOCKED por tipo
   * + gravação das reservas. Sem janela entre "verificar" e "reservar" (M4).
   */
  async reservarPorTipos(
    tipos: TipoDispositivo[],
    ordemServicoId: string,
    expiracaoEm: Date,
  ): Promise<Dispositivo[]> {
    return this.entityManager.transaction(async (manager) => {
      const selecionadas: { entity: DispositivoEntity; domain: Dispositivo }[] = [];
      const faltantes: string[] = [];

      for (const tipo of tipos) {
        const entity = await manager
          .createQueryBuilder(DispositivoEntity, 'd')
          .where('d.tipo = :tipo', { tipo })
          .andWhere('d.status = :status', { status: StatusDispositivo.DISPONIVEL })
          .orderBy('d.id', 'ASC')
          .setLock('pessimistic_write')
          .setOnLocked('skip_locked')
          .take(1)
          .getOne();

        if (!entity) {
          faltantes.push(tipo);
        } else {
          selecionadas.push({ entity, domain: this.toDomain(entity) });
        }
      }

      if (faltantes.length > 0) {
        // throw dentro da transação → rollback automático de tudo
        throw new EstoqueInsuficienteException(faltantes);
      }

      for (const { entity, domain } of selecionadas) {
        domain.reservar(ordemServicoId);

        entity.status = domain.status;
        entity.updatedAt = domain.updatedAt;
        await manager.save(entity);

        const reserva = new ReservaEntity();
        reserva.dispositivoId = domain.id;
        reserva.ordemServicoId = ordemServicoId;
        reserva.expiraEm = expiracaoEm;
        await manager.save(reserva);
      }

      return selecionadas.map((s) => s.domain);
    });
  }

  async liberar(dispositivoId: string): Promise<void> {
    await this.entityManager.transaction(async (manager) => {
      const entity = await manager.findOne(DispositivoEntity, { where: { id: dispositivoId } });
      if (!entity) {
        throw new DomainException(`Dispositivo ${dispositivoId} não encontrado`);
      }

      const dispositivo = this.toDomain(entity);
      dispositivo.liberar();

      entity.status = dispositivo.status;
      entity.updatedAt = dispositivo.updatedAt;
      await manager.save(entity);

      await manager.delete(ReservaEntity, { dispositivoId });
    });
  }

  async remover(id: string): Promise<void> {
    await this.entityManager.delete(DispositivoEntity, id);
  }
}
