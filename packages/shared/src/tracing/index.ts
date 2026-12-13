import { Injectable, Logger, OnApplicationShutdown } from '@nestjs/common';
import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { ATTR_SERVICE_NAME } from '@opentelemetry/semantic-conventions';

let sdk: NodeSDK | undefined;

/**
 * Inicializa o OpenTelemetry. Deve ser chamado no primeiro import do processo
 * (antes de Nest/HTTP/pg/amqplib serem carregados) para o auto-instrumentation
 * funcionar. Use `OTEL_ENABLED=true` e `OTEL_EXPORTER_OTLP_ENDPOINT`.
 */
export function startTracing(serviceName: string): void {
  if (process.env.OTEL_ENABLED !== 'true' || sdk) {
    return;
  }

  const endpoint =
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT ?? 'http://localhost:4318';
  const exporter = new OTLPTraceExporter({
    url: `${endpoint.replace(/\/$/, '')}/v1/traces`,
  });

  sdk = new NodeSDK({
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: serviceName,
      'deployment.environment': process.env.NODE_ENV ?? 'development',
    }),
    traceExporter: exporter,
    instrumentations: [
      getNodeAutoInstrumentations({
        '@opentelemetry/instrumentation-fs': { enabled: false },
      }),
    ],
  });

  sdk.start();

  console.log(`[tracing] ${serviceName} -> ${endpoint}`);
}

export async function shutdownTracing(): Promise<void> {
  if (!sdk) return;
  try {
    await sdk.shutdown();
  } finally {
    sdk = undefined;
  }
}

@Injectable()
export class TracingShutdownService implements OnApplicationShutdown {
  private readonly logger = new Logger(TracingShutdownService.name);

  async onApplicationShutdown(): Promise<void> {
    try {
      await shutdownTracing();
    } catch (error) {
      this.logger.warn(
        `Falha ao encerrar tracing: ${(error as Error)?.message ?? error}`,
      );
    }
  }
}
