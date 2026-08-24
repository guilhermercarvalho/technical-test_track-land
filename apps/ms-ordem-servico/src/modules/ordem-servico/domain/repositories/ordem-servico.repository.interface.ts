import { OrdemServico } from "@domain/entities/ordem-servico.entity";

export interface IOrdemServicoRepository {
  save(ordemServico: OrdemServico, eventoDominio?: any, routingKey?: string): Promise<OrdemServico>;
  findById(id: string): Promise<OrdemServico | null>;
  findByClienteId(clienteId: string, status?: string): Promise<OrdemServico[]>;
  /** Spec 4 §4.6: hard delete administrativo */
  remover(id: string): Promise<void>;
}
