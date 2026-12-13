import { Column, Entity, PrimaryGeneratedColumn } from 'typeorm';
import { Role } from '@trackland/contracts';

@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ unique: true })
  username: string;

  @Column()
  passwordHash: string;

  @Column({ default: false })
  isAdmin: boolean;

  @Column({ type: 'enum', enum: Role, default: Role.CLIENTE })
  role: Role;

  /** Cliente dono do usuário (nulo para admin). */
  @Column({ type: 'varchar', nullable: true })
  clienteId: string | null;
}
