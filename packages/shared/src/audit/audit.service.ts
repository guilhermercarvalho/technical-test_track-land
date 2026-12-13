import { Injectable, Logger, Optional } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { currentCorrelationId } from '../correlation/context';
import { AuditLog } from './audit.entity';

export interface AuditEntry {
  action: string;
  resourceType: string;
  resourceId?: string;
  actorId?: string;
  actorUsername?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
  correlationId?: string;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(@Optional() private readonly dataSource?: DataSource) {}

  /** Registra na transação atual (recomendado para efeitos de negócio). */
  record(manager: EntityManager, entry: AuditEntry): Promise<AuditLog> {
    return manager.getRepository(AuditLog).save(
      manager.getRepository(AuditLog).create({
        actorId: entry.actorId ?? null,
        actorUsername: entry.actorUsername ?? null,
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId ?? null,
        metadata: entry.metadata ?? null,
        ip: entry.ip ?? null,
        correlationId: entry.correlationId ?? currentCorrelationId() ?? null,
      }),
    );
  }

  /** Registra fora de uma transação (login, refresh, logout). */
  async recordStandalone(entry: AuditEntry): Promise<void> {
    if (!this.dataSource) return;
    try {
      await this.record(this.dataSource.manager, entry);
    } catch (error) {
      // Auditoria não deve derrubar o fluxo principal.
      this.logger.error(
        `Falha ao registrar auditoria '${entry.action}': ${(error as Error)?.message ?? error}`,
      );
    }
  }
}
