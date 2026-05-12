import { diag, DiagConsoleLogger, DiagLogLevel } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { W3CTraceContextPropagator } from '@opentelemetry/core';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-grpc'; // <-- instalado
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-grpc';
import { ExpressInstrumentation } from '@opentelemetry/instrumentation-express';
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http';
import { PinoInstrumentation } from '@opentelemetry/instrumentation-pino';
import { TypeormInstrumentation } from '@opentelemetry/instrumentation-typeorm';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { NodeSDK } from '@opentelemetry/sdk-node';

export function startTracing(serviceName: string): NodeSDK {
  diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.WARN);

  const collectorUrl = process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://otel-collector:4317';

  const traceExporter = new OTLPTraceExporter({ url: collectorUrl });

  // Exportador de métricas via gRPC
  const metricReader = new PeriodicExportingMetricReader({
    exporter: new OTLPMetricExporter({ url: collectorUrl }),
    exportIntervalMillis: 30_000, // opcional, padrão 60s
  });

  const sdk = new NodeSDK({
    serviceName,
    traceExporter,
    metricReader,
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
  console.log('OpenTelemetry tracing e métricas inicializados');

  process.on('SIGTERM', () => {
    sdk.shutdown()
      .then(() => console.log('Tracing e métricas finalizados'))
      .catch((err) => console.error('Erro ao finalizar', err))
      .finally(() => process.exit(0));
  });

  return sdk;
}
