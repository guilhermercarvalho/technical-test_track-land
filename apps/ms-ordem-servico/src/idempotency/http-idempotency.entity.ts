import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
} from 'typeorm';

export enum HttpIdempotencyStatus {
  PENDING = 'PENDING',
  COMPLETED = 'COMPLETED',
}

@Entity('http_idempotency')
@Index('IDX_http_idempotency_expires', ['expiresAt'])
export class HttpIdempotencyRecord {
  @PrimaryColumn({ type: 'varchar' })
  key: string;

  @Column({ type: 'varchar' })
  requestHash: string;

  @Column({
    type: 'enum',
    enum: HttpIdempotencyStatus,
    default: HttpIdempotencyStatus.PENDING,
  })
  status: HttpIdempotencyStatus;

  @Column({ type: 'int', nullable: true })
  responseStatus: number | null;

  @Column({ type: 'jsonb', nullable: true })
  responseBody: Record<string, unknown> | null;

  @Column({ type: 'timestamptz' })
  expiresAt: Date;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;
}
