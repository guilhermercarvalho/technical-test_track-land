import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { MetricService } from '@trackland/shared/observability/metric.service';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  private options?: { counterName?: string; description?: string };

  /** Parametrização opcional (R16) sem quebrar o DI do Nest */
  withOptions(options: { counterName?: string; description?: string }): this {
    this.options = options;
    return this;
  }

  constructor(private readonly metricService: MetricService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const req = context.switchToHttp().getRequest();
    const method = req.method;
    const endpoint = req.route?.path || req.url;
    const counterName = this.options?.counterName ?? 'ms_estoque_api_requests_total';
    const description = this.options?.description ?? 'Total de requisições à API';

    return next.handle().pipe(
      tap({
        next: () => {
          const counter = this.metricService.getCounter(counterName, {
            description,
            labelNames: ['method', 'endpoint', 'status'],
          });
          counter.inc({ method, endpoint, status: 'success' });
        },
        error: (err) => {
          const counter = this.metricService.getCounter(counterName, {
            description,
            labelNames: ['method', 'endpoint', 'status'],
          });
          const status = err?.getStatus?.() || 500;
          counter.inc({ method, endpoint, status: String(status) });
        },
      }),
    );
  }
}
