import { MetricService } from './metric.service';

describe('MetricService', () => {
  it('expõe contador, gauge e histograma no registry', async () => {
    const service = new MetricService({ serviceName: 'ms-test' });

    service.counter('test_total', 'help').inc();
    service.gauge('test_gauge', 'help', ['status']).set({ status: 'ok' }, 1);
    service.histogram('test_duration', 'help').observe(0.2);

    const body = await service.render();
    expect(body).toContain('test_total{service="ms-test"} 1');
    expect(body).toContain('test_gauge{status="ok",service="ms-test"} 1');
    expect(body).toContain('test_duration');
    expect(body).toContain('service="ms-test"');
  });
});
