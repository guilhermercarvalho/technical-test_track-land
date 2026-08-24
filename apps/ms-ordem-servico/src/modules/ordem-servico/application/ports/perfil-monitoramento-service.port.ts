export interface IPerfilMonitoramentoService {
  exists(perfilId: string): Promise<boolean>;
}
