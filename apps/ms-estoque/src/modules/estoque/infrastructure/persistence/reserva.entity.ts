import { Column, CreateDateColumn, Entity, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { DispositivoEntity } from './dispositivo.entity';

@Entity('reserva')
export class ReservaEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  dispositivoId!: string;

  @ManyToOne(() => DispositivoEntity, { onDelete: 'CASCADE' })
  dispositivo!: DispositivoEntity;

  @Column({ type: 'uuid' })
  ordemServicoId!: string;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  dataReserva!: Date;

  @Column({ type: 'timestamp with time zone' })
  expiraEm!: Date;
}
