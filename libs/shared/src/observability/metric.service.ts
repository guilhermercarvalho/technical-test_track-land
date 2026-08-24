import { Injectable } from '@nestjs/common';
import { Counter, Gauge, Histogram, register } from 'prom-client';

interface CounterOptions {
  description?: string;
  labelNames?: string[];
}

interface GaugeOptions {
  description?: string;
  labelNames?: string[];
}

interface HistogramOptions {
  description?: string;
  buckets?: number[];
  labelNames?: string[];
}

@Injectable()
export class MetricService {
  private counters = new Map<string, Counter>();
  private gauges = new Map<string, Gauge>();
  private histograms = new Map<string, Histogram>();

  getCounter(name: string, options?: CounterOptions): Counter {
    if (!this.counters.has(name)) {
      const counter = new Counter({
        name,
        help: options?.description || `Counter for ${name}`,
        labelNames: options?.labelNames || [],
        registers: [register],
      });
      this.counters.set(name, counter);
    }
    return this.counters.get(name)!;
  }

  getGauge(name: string, options?: GaugeOptions): Gauge {
    if (!this.gauges.has(name)) {
      const gauge = new Gauge({
        name,
        help: options?.description || `Gauge for ${name}`,
        labelNames: options?.labelNames || [],
        registers: [register],
      });
      this.gauges.set(name, gauge);
    }
    return this.gauges.get(name)!;
  }

  getHistogram(name: string, options?: HistogramOptions): Histogram {
    if (!this.histograms.has(name)) {
      const histogram = new Histogram({
        name,
        help: options?.description || `Histogram for ${name}`,
        buckets: options?.buckets || [0.1, 0.5, 1, 2, 5, 10, 30, 60],
        labelNames: options?.labelNames || [],
        registers: [register],
      });
      this.histograms.set(name, histogram);
    }
    return this.histograms.get(name)!;
  }
}
