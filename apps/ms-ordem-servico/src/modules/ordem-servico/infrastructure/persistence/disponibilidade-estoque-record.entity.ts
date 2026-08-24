import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('disponibilidade_estoque_records')
export class DisponibilidadeEstoqueRecord {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  ordemServicoId!: string;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  dataHora!: Date;

  /** Spec 4 §4.7: marcação idempotente de reavaliação */
  @Column({ type: 'boolean', default: false })
  processado!: boolean;
}
