import { ServiceUnavailableException } from '@nestjs/common';
import { HealthService } from './health.service';

describe('HealthService', () => {
  const options = { serviceName: 'ms-test' };

  it('liveness retorna status ok e uptime', () => {
    const service = new HealthService(options);
    expect(service.liveness()).toMatchObject({
      status: 'ok',
      service: 'ms-test',
    });
  });

  it('readiness valida banco e broker quando disponíveis', async () => {
    const dataSource = { query: jest.fn().mockResolvedValue([]) };
    const amqp = { connected: true };
    const service = new HealthService(
      options,
      dataSource as never,
      amqp as never,
    );

    await expect(service.readiness()).resolves.toMatchObject({
      status: 'ok',
      checks: { database: true, rabbitmq: true },
    });
  });

  it('readiness falha quando o banco está indisponível', async () => {
    const dataSource = {
      query: jest.fn().mockRejectedValue(new Error('down')),
    };
    const service = new HealthService(options, dataSource as never);

    await expect(service.readiness()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });

  it('readiness falha quando o broker está desconectado', async () => {
    const amqp = { connected: false };
    const service = new HealthService(options, undefined, amqp as never);

    await expect(service.readiness()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
