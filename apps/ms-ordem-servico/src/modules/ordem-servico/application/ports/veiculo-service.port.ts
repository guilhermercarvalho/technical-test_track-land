export interface IVeiculoService {
  exists(veiculoId: string): Promise<boolean>;
}
