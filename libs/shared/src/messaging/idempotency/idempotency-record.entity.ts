import { Column, CreateDateColumn, Entity, PrimaryColumn, Unique } from 'typeorm';

@Entity('idempotency_records')
@Unique(['eventType', 'aggregateId'])
export class IdempotencyRecord {
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @Column({ type: 'varchar' })
  eventType!: string;

  @Column({ type: 'varchar' })
  aggregateId!: string;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  processedAt!: Date;
}
