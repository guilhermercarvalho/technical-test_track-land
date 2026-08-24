import { ArgumentsHost, ExceptionFilter } from '@nestjs/common';

/**
 * Base compartilhada para filtros de exceções de domínio.
 *
 * Cada app mantém sua subclasse com o mapeamento específico
 * exceção → HTTP status, e a forma da resposta JSON é única aqui.
 */
export abstract class DomainExceptionFilterBase<T extends Error> implements ExceptionFilter {
  abstract catch(exception: T, host: ArgumentsHost): void;

  protected send(
    response: { status(code: number): { json(body: unknown): unknown } },
    status: number,
    exception: T & { code?: string },
  ): void {
    response.status(status).json({
      statusCode: status,
      message: exception.message,
      error: exception.name,
      ...(exception.code ? { code: exception.code } : {}),
    });
  }
}
