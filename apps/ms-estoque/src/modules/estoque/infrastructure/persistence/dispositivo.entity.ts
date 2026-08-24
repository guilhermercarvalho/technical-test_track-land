import { StatusDispositivo } from '@domain/value-objects/status-dispositivo.enum';
import { TipoDispositivo } from '@domain/value-objects/tipo-dispositivo.enum';
import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

@Entity('dispositivo')
export class DispositivoEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'enum', enum: TipoDispositivo })
  tipo!: TipoDispositivo;

  @Column({ unique: true })
  numeroSerie!: string;

  @Column({ type: 'enum', enum: StatusDispositivo, default: StatusDispositivo.DISPONIVEL })
  status!: StatusDispositivo;

  @Column({ type: 'jsonb', nullable: true })
  especificacoes?: Record<string, any>;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamp with time zone' })
  updatedAt!: Date;
}
