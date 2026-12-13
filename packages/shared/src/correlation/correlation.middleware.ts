import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { context, trace } from '@opentelemetry/api';
import { CorrelationStore } from './context';

const logger = new Logger('HTTP');

/**
 * Middleware de correlação: aceita/propaga `x-request-id`, adiciona ao span
 * ativo e registra um access log com duração.
 */
export function correlationMiddleware(
  req: {
    headers: Record<string, unknown>;
    method?: string;
    originalUrl?: string;
    url?: string;
  },
  res: {
    setHeader(name: string, value: string): void;
    statusCode: number;
    on(event: 'finish', listener: () => void): void;
  },
  next: () => void,
): void {
  const incoming = req.headers['x-request-id'];
  const correlationId =
    (Array.isArray(incoming) ? incoming[0] : incoming) || randomUUID();

  CorrelationStore.run({ correlationId }, () => {
    res.setHeader('x-request-id', correlationId);

    const span = trace.getSpan(context.active());
    if (span) {
      span.setAttribute('correlation.id', correlationId);
      const traceId = span.spanContext().traceId;
      if (traceId && !/^0+$/.test(traceId)) {
        res.setHeader('x-trace-id', traceId);
      }
    }

    const startedAt = process.hrtime.bigint();
    res.on('finish', () => {
      const durationMs =
        Number(process.hrtime.bigint() - startedAt) / 1_000_000;
      logger.log(
        `${req.method ?? 'HTTP'} ${req.originalUrl ?? req.url ?? ''} ${res.statusCode} ${durationMs.toFixed(1)}ms correlationId=${correlationId}`,
      );
    });

    next();
  });
}
