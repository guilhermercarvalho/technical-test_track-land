import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Injectable, Logger } from '@nestjs/common';
import { isPermanentProcessingError, isRetryableError } from './error-classifier.util';
import { EXCHANGES, RETRY, terminalDlqRoutingKey } from './topology';

export type RetryDecision = 'ack-terminal' | 'nack-retry';

/**
 * Contador de retries lendo `x-death[].count` da entrada da fila principal.
 *
 * ⭐ C4 corrigido: usa `entry.count` (número de dead-letters daquela fila),
 * nunca `x-death.length` (que é o número de filas no histórico).
 */
export function getXDeathCount(headers: Record<string, any> | undefined, mainQueue: string): number {
  const xDeath = headers?.['x-death'];
  if (!Array.isArray(xDeath)) return 0;
  const entry = xDeath.find((e: any) => e.queue === mainQueue);
  if (!entry) return 0;
  return typeof entry.count === 'number' ? entry.count : 0;
}

@Injectable()
export class RetryHelper {
  private readonly logger = new Logger(RetryHelper.name);

  /**
   * Publica a mensagem na DLQ terminal — UMA única cópia, com contexto do erro.
   * A routing key preservada garante o roteamento para a DLQ correta
   * (`estoque.#` → dlq.estoque / `os.#` → dlq.ordem-servico).
   */
  async sendToTerminalDlq(
    amqpConnection: AmqpConnection,
    originalMessage: unknown,
    error: Error,
    routingKey: string,
  ): Promise<void> {
    const rk = terminalDlqRoutingKey(routingKey);
    this.logger.warn(`Enviando mensagem para DLQ terminal (${rk}): ${error.message}`);
    await amqpConnection.publish(
      EXCHANGES.OS_DLQ,
      rk,
      {
        originalMessage,
        error: error.message,
        routingKey,
        timestamp: new Date().toISOString(),
      },
      { persistent: true },
    );
  }

  /**
   * Protocolo de falha (Spec 3 §3.4). O consumidor NUNCA publica cópia manual
   * na DLX — apenas aplica a decisão retornada:
   *
   * - 'ack-terminal': erro permanente OU retries esgotados → já foi publicado
   *   na DLQ terminal quando aplicável; consumidor deve ack().
   * - 'nack-retry': consumidor deve nack(false) → DLX → fila .delay → volta
   *   com a MESMA routing key após o TTL (C2 corrigido pela topologia).
   */
  async handleFailure(
    amqpConnection: AmqpConnection,
    rawMessage: any,
    error: Error,
    options: { mainQueue: string; routingKey: string },
  ): Promise<RetryDecision> {
    // Falha permanente (validação/negócio) → terminal direto + ack
    if (!isRetryableError(error) || isPermanentProcessingError(error)) {
      this.logger.warn(`Erro permanente: ${error.message}`);
      await this.sendToTerminalDlq(amqpConnection, rawMessage, error, options.routingKey);
      return 'ack-terminal';
    }

    const tentativas = getXDeathCount(rawMessage?.properties?.headers, options.mainQueue);
    this.logger.warn(
      `Falha transitória (tentativa ${tentativas + 1}/${RETRY.MAX_RETRIES}): ${error.message}`,
    );

    if (tentativas + 1 >= RETRY.MAX_RETRIES) {
      this.logger.error(`Esgotadas ${RETRY.MAX_RETRIES} tentativas; movendo para DLQ terminal`);
      await this.sendToTerminalDlq(amqpConnection, rawMessage, error, options.routingKey);
      return 'ack-terminal';
    }

    return 'nack-retry';
  }
}
