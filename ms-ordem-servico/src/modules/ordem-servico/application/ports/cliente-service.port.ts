export interface IClienteService {
  exists(clienteId: string): Promise<boolean>;
}
