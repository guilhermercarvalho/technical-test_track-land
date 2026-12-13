import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { finalize } from 'rxjs/operators';
import { MetricService } from './metric.service';

/** Instrumenta requisições HTTP com contador e histograma de duração. */
@Injectable()
export class HttpMetricsInterceptor implements NestInterceptor {
  constructor(private readonly metrics: MetricService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const http = context.switchToHttp();
    const request = http.getRequest<{
      method?: string;
      route?: { path?: string };
      url?: string;
    }>();
    const response = http.getResponse<{ statusCode?: number }>();

    const method = request.method ?? 'UNKNOWN';
    const route =
      request.route?.path ?? request.url?.split('?')[0] ?? 'unknown';
    const stopTimer = this.metrics
      .histogram(
        'trackland_http_request_duration_seconds',
        'Duração das requisições HTTP em segundos',
        ['method', 'route'],
      )
      .startTimer({ method, route });

    return next.handle().pipe(
      finalize(() => {
        stopTimer();
        this.metrics
          .counter(
            'trackland_http_requests_total',
            'Total de requisições HTTP',
            ['method', 'route', 'status'],
          )
          .inc({
            method,
            route,
            status: String(response.statusCode ?? 500),
          });
      }),
    );
  }
}
