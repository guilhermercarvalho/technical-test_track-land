import { TipoDispositivo } from '@domain/value-objects/tipo-dispositivo.enum';
import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';

@Entity('perfil_dispositivo')
export class PerfilDispositivoEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', name: 'perfil_monitoramento_id' })
  perfilMonitoramentoId!: string;

  @Column({ type: 'enum', enum: TipoDispositivo })
  tipoDispositivo!: TipoDispositivo;
}
