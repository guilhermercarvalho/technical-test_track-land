import { Role } from '@trackland/contracts';

export interface JwtPayload {
  sub: string;
  username: string;
  role: Role;
  clienteId?: string;
  /** Compatibilidade com tokens antigos. */
  isAdmin: boolean;
}
