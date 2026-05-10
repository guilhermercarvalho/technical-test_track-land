import { diag, DiagConsoleLogger, DiagLogLevel } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-grpc';
import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { PinoInstrumentation } from '@opentelemetry/instrumentation-pino'; // <-- novo
import { TypeormInstrumentation } from '@opentelemetry/instrumentation-typeorm';
import { NodeSDK } from '@opentelemetry/sdk-node';

export function startTracing(serviceName: string): NodeSDK {
  diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.WARN);

  const traceExporter = new OTLPTraceExporter({
    url: process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://localhost:4317',
  });

  const sdk = new NodeSDK({
    serviceName,
    traceExporter,
    instrumentations: [
      new HttpInstrumentation(),
      new ExpressInstrumentation(),
      new TypeormInstrumentation(),
      new PinoInstrumentation(),
    ],
    textMapPropagator: new W3CTraceContextPropagator(),
    contextManager: new AsyncLocalStorageContextManager(),
  });

  sdk.start();
  console.log('OpenTelemetry tracing e logging inicializados');

  process.on('SIGTERM', () => {
    sdk.shutdown()
      .then(() => console.log('Tracing finalizado'))
      .catch((err) => console.error('Erro ao finalizar tracing', err))
      .finally(() => process.exit(0));
  });

  return sdk;
}
