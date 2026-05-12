import { OrdemServico } from "@domain/entities/ordem-servico.entity";

export interface IOrdemServicoRepository {
  save(ordemServico: OrdemServico, eventoDominio?: any): Promise<OrdemServico>;
  findById(id: string): Promise<OrdemServico | null>;
  findByClienteId(clienteId: string, status?: string): Promise<OrdemServico[]>;
}
