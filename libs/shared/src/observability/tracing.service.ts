import { Injectable } from '@nestjs/common';
import { context, propagation, Span, SpanOptions, trace, Tracer } from '@opentelemetry/api';

/**
 * Serviço utilitário para criar spans manuais e propagar contexto.
 */
@Injectable()
export class TracingService {
  private readonly tracer: Tracer;

  constructor() {
    this.tracer = trace.getTracer(process.env.OTEL_SERVICE_NAME ?? 'trackland');
  }

  /**
   * Inicia um span manual e retorna o objeto span.
   * O chamador deve envolvê‑lo em `context.with` se desejar propagá‑lo.
   */
  startSpan(name: string, options: SpanOptions = {}): Span {
    return this.tracer.startSpan(name, options);
  }

  /**
   * Executa um callback dentro de um novo span, associando atributos de negócio.
   * O span é automaticamente finalizado ao término da execução.
   */
  async withActiveSpan<T>(
    name: string,
    attributes: Record<string, string | number | boolean>,
    fn: (span: Span) => Promise<T>,
  ): Promise<T> {
    const span = this.tracer.startSpan(name);
    span.setAttributes(attributes);
    return context.with(trace.setSpan(context.active(), span), async () => {
      try {
        return await fn(span);
      } catch (e) {
        span.recordException(e as Error);
        throw e;
      } finally {
        span.end();
      }
    });
  }

  /**
   * Injeta o contexto ativo (traceparent) nos headers de uma mensagem.
   */
  injectContext(headers: Record<string, any>): Record<string, any> {
    const carrier: Record<string, string> = {};
    propagation.inject(context.active(), carrier);
    return { ...headers, ...carrier };
  }

  /**
   * Extrai um contexto de tracing a partir dos headers de uma mensagem AMQP.
   */
  extractContext(headers: Record<string, any>): ReturnType<typeof propagation.extract> {
    return propagation.extract(context.active(), headers);
  }

  /**
   * Retorna o span ativo do contexto corrente (se houver).
   */
  getActiveSpan(): Span | undefined {
    return trace.getSpan(context.active());
  }
}
