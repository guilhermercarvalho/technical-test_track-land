import {
  Column,
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { StatusDispositivo, TipoDispositivo } from '@trackland/contracts';

@Entity('dispositivos')
export class Dispositivo {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  numeroSerie: string;

  @Column({ type: 'enum', enum: TipoDispositivo })
  tipo: TipoDispositivo;

  @Column({
    type: 'enum',
    enum: StatusDispositivo,
    default: StatusDispositivo.DISPONIVEL,
  })
  status: StatusDispositivo;

  @Column({ type: 'jsonb', nullable: true })
  especificacoes: Record<string, unknown> | null;

  @CreateDateColumn({ type: 'timestamptz' })
  criadoEm: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  atualizadoEm: Date;

  static criar(
    numeroSerie: string,
    tipo: TipoDispositivo,
    especificacoes: Record<string, unknown> | null = null,
  ): Dispositivo {
    const dispositivo = new Dispositivo();
    dispositivo.numeroSerie = numeroSerie;
    dispositivo.tipo = tipo;
    dispositivo.status = StatusDispositivo.DISPONIVEL;
    dispositivo.especificacoes = especificacoes;
    return dispositivo;
  }

  reservar(): void {
    if (this.status !== StatusDispositivo.DISPONIVEL) {
      throw new Error(
        `Dispositivo ${this.numeroSerie} não está disponível (status ${this.status})`,
      );
    }
    this.status = StatusDispositivo.RESERVADO;
  }

  liberar(): void {
    if (
      this.status !== StatusDispositivo.RESERVADO &&
      this.status !== StatusDispositivo.INSTALADO
    ) {
      return;
    }
    this.status = StatusDispositivo.DISPONIVEL;
  }
}
