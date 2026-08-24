/**
 * Determina se um erro ocorrido durante a publicação de uma mensagem
 * deve ser considerado temporário (retryable) ou permanente.
 *
 * Erros de rede, conexão recusada e timeouts são considerados transitórios.
 * Erros de autorização ou validação são permanentes e não justificam novas tentativas.
 *
 * @param error Objeto de erro capturado (geralmente do tipo Error com propriedade `code`)
 * @returns `true` se o erro for transitório e a operação puder ser repetida.
 */
export function isRetryableError(error: any): boolean {
  const code = error?.code;
  const message = error?.message?.toLowerCase?.() ?? '';

  // Erros de conexão e rede (amqplib e Node.js)
  if (['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND'].includes(code)) {
    return true;
  }

  // Timeout genérico
  if (message.includes('timeout') || message.includes('timed out')) {
    return true;
  }

  // Conexão perdida
  if (message.includes('connection') && message.includes('lost')) {
    return true;
  }

  // Erros de autorização e condição prévia não atendida são permanentes
  if (['ACCESS_REFUSED', 'PRECONDITION_FAILED', 'NOT_FOUND'].includes(code)) {
    return false;
  }

  // Padrão: assumir retentável para segurança
  return true;
}

/**
 * Erros de PROCESSAMENTO que são permanentes: violações de negócio ou de
 * contrato. Retentar nunca resolverá — vão direto para a DLQ terminal.
 */
export function isPermanentProcessingError(error: any): boolean {
  const name = error?.name ?? '';
  const code = error?.code;

  // Exceções de domínio (qualquer microsserviço)
  if (typeof name === 'string' && name.endsWith('Exception') && name !== 'Error') {
    return true;
  }

  // Códigos de negócio acordados
  if (code === 'ORDEM_SERVICO_NAO_ENCONTRADA') {
    return true;
  }

  return false;
}
