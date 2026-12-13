import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { StatusReserva } from '@trackland/contracts';

@Entity('reservas')
export class Reserva {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  dispositivoId: string;

  @Column({ type: 'uuid' })
  ordemServicoId: string;

  @Column({
    type: 'enum',
    enum: StatusReserva,
    default: StatusReserva.ATIVA,
  })
  status: StatusReserva;

  @Column({ type: 'timestamptz' })
  expiraEm: Date;

  @Column({ type: 'timestamptz', nullable: true })
  liberadoEm: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  criadoEm: Date;

  static criar(
    dispositivoId: string,
    ordemServicoId: string,
    expiraEm: Date,
  ): Reserva {
    const reserva = new Reserva();
    reserva.dispositivoId = dispositivoId;
    reserva.ordemServicoId = ordemServicoId;
    reserva.status = StatusReserva.ATIVA;
    reserva.expiraEm = expiraEm;
    reserva.liberadoEm = null;
    return reserva;
  }

  isExpirada(now = new Date()): boolean {
    return this.status === StatusReserva.ATIVA && this.expiraEm <= now;
  }

  liberar(status: StatusReserva.LIBERADA | StatusReserva.EXPIRADA): void {
    if (this.status !== StatusReserva.ATIVA) return;
    this.status = status;
    this.liberadoEm = new Date();
  }
}
