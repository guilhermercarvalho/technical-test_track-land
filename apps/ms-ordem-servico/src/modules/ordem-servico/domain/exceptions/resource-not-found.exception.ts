import { OrdemServicoException } from "@domain/exceptions/ordem-servico.exception";

export class ResourceNotFoundException extends OrdemServicoException {
  constructor(resource: string, id: string) {
    super(`${resource} com id ${id} não encontrado`, 'RESOURCE_NOT_FOUND');
    this.name = 'ResourceNotFoundException';
  }
}
