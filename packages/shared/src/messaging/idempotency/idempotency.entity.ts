import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

/**
 * Registro de idempotência por `eventId`.
 * Compartilhado por todos os consumidores; cada banco tem sua própria tabela.
 */
@Entity('message_idempotency')
export class IdempotencyRecord {
  @PrimaryColumn({ type: 'varchar' })
  eventId: string;

  @Column({ type: 'varchar' })
  eventType: string;

  @CreateDateColumn({ type: 'timestamptz' })
  processadoEm: Date;
}
