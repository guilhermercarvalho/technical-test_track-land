import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { TipoDispositivo } from '@trackland/contracts';

/** Mapeia um perfil de monitoramento para os tipos de dispositivo exigidos. */
@Entity('perfil_dispositivo')
export class PerfilDispositivo {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  perfilMonitoramentoId: string;

  @Column({ type: 'enum', enum: TipoDispositivo })
  tipoDispositivo: TipoDispositivo;
}
