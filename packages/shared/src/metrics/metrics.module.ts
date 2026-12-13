import { DynamicModule, Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { TracingShutdownService } from '../tracing';
import { HttpMetricsInterceptor } from './http-metrics.interceptor';
import { RabbitQueueMetricsJob } from './rabbit-queue-metrics.job';
import { MetricService, MetricsOptions } from './metric.service';
import { MetricsController } from './metrics.controller';

export const METRICS_OPTIONS = Symbol('METRICS_OPTIONS');

/**
 * Módulo de métricas Prometheus compartilhado.
 * Expõe `GET /metrics` (scrape do Prometheus) e instrumenta HTTP.
 */
@Global()
@Module({})
export class MetricsModule {
  static forRoot(options: MetricsOptions): DynamicModule {
    return {
      global: true,
      module: MetricsModule,
      controllers: [MetricsController],
      providers: [
        { provide: METRICS_OPTIONS, useValue: options },
        {
          provide: MetricService,
          useFactory: (opts: MetricsOptions) => new MetricService(opts),
          inject: [METRICS_OPTIONS],
        },
        { provide: APP_INTERCEPTOR, useClass: HttpMetricsInterceptor },
        TracingShutdownService,
        RabbitQueueMetricsJob,
      ],
      exports: [MetricService],
    };
  }
}
