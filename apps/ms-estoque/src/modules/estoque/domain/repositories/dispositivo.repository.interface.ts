import { Dispositivo } from "@domain/entities/dispositivo.entity";
import { TipoDispositivo } from "@domain/value-objects/tipo-dispositivo.enum";

export interface IDispositivoRepository {
  save(dispositivo: Dispositivo): Promise<Dispositivo>;
  findById(id: string): Promise<Dispositivo | null>;
  findDisponiveisPorTipo(tipos: TipoDispositivo[], limit?: number): Promise<Dispositivo[]>;
  reservarMultiplos(dispositivosIds: string[], ordemServicoId: string, expiracaoEm: Date): Promise<Dispositivo[]>;
  /**
   * Spec 5 §5.4: reserva ATÔMICA por tipos — um dispositivo disponível de cada
   * tipo é selecionado e bloqueado (FOR UPDATE SKIP LOCKED) dentro da MESMA
   * transação que grava as reservas. Lança EstoqueInsuficienteException com os
   * tipos faltantes se algum tipo não tiver estoque.
   */
  reservarPorTipos(
    tipos: TipoDispositivo[],
    ordemServicoId: string,
    expiracaoEm: Date,
  ): Promise<Dispositivo[]>;
  liberar(dispositivoId: string): Promise<void>;
  /** Spec 5 §5.8: remoção definitiva do dispositivo (admin) */
  remover(id: string): Promise<void>;
}
