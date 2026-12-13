/**
 * Contrato do corpo de `POST /ordens`.
 * A validação HTTP fica na borda (class-validator) em cada serviço.
 */
export interface CriarOrdemServicoDto {
  clienteId: string;
  veiculoId: string;
  perfilMonitoramentoId: string;
}
