import { Injectable } from '@nestjs/common';
import {
  collectDefaultMetrics,
  Counter,
  Gauge,
  Histogram,
  Registry,
} from 'prom-client';

export interface MetricsOptions {
  serviceName: string;
  /** Prefixo das métricas padrão do processo (CPU, memória, etc.). */
  prefix?: string;
}

/**
 * Fachada fina sobre o prom-client com um Registry próprio por processo.
 * Um Registry isolado evita colisão de métricas em testes e entre apps.
 */
@Injectable()
export class MetricService {
  private readonly registry = new Registry();
  private readonly counters = new Map<string, Counter>();
  private readonly gauges = new Map<string, Gauge>();
  private readonly histograms = new Map<string, Histogram>();

  constructor(options: MetricsOptions) {
    this.registry.setDefaultLabels({ service: options.serviceName });
    collectDefaultMetrics({
      register: this.registry,
      prefix: options.prefix ?? 'trackland_',
    });
  }

  counter(name: string, help: string, labelNames: string[] = []): Counter {
    let metric = this.counters.get(name);
    if (!metric) {
      metric = new Counter({
        name,
        help,
        labelNames,
        registers: [this.registry],
      });
      this.counters.set(name, metric);
    }
    return metric;
  }

  gauge(name: string, help: string, labelNames: string[] = []): Gauge {
    let metric = this.gauges.get(name);
    if (!metric) {
      metric = new Gauge({
        name,
        help,
        labelNames,
        registers: [this.registry],
      });
      this.gauges.set(name, metric);
    }
    return metric;
  }

  histogram(
    name: string,
    help: string,
    labelNames: string[] = [],
    buckets: number[] = [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
  ): Histogram {
    let metric = this.histograms.get(name);
    if (!metric) {
      metric = new Histogram({
        name,
        help,
        labelNames,
        buckets,
        registers: [this.registry],
      });
      this.histograms.set(name, metric);
    }
    return metric;
  }

  render(): Promise<string> {
    return this.registry.metrics();
  }
}
