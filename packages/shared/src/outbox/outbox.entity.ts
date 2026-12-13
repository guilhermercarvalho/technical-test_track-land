import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

export enum OutboxStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  PUBLISHED = 'PUBLISHED',
  FAILED = 'FAILED',
}

/**
 * Outbox transacional: a mensagem é gravada na MESMA transação do efeito de
 * negócio. Um job posterior publica no broker com o `eventId` estável,
 * permitindo entrega pelo menos uma vez sem perder eventos no commit.
 */
@Entity('outbox_messages')
@Index('IDX_outbox_status_next', ['status', 'nextAttemptAt'])
@Index('IDX_outbox_aggregate', ['routingKey', 'aggregateId', 'status'])
export class OutboxMessage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** Estável entre tentativas; usado no envelope e na idempotência do consumidor. */
  @Column({ type: 'uuid', unique: true })
  eventId: string;

  @Column({ type: 'varchar' })
  routingKey: string;

  @Column({ type: 'varchar', nullable: true })
  aggregateId: string | null;

  @Column({ type: 'jsonb' })
  payload: Record<string, unknown>;

  @Column({ type: 'varchar', nullable: true })
  correlationId: string | null;

  @Column({ type: 'timestamptz' })
  occurredAt: Date;

  @Column({
    type: 'enum',
    enum: OutboxStatus,
    default: OutboxStatus.PENDING,
  })
  status: OutboxStatus;

  @Column({ type: 'int', default: 0 })
  attempts: number;

  @Column({ type: 'text', nullable: true })
  lastError: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  lockedAt: Date | null;

  @Column({ type: 'timestamptz', nullable: true })
  publishedAt: Date | null;

  @Column({ type: 'timestamptz', default: () => 'now()' })
  nextAttemptAt: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
