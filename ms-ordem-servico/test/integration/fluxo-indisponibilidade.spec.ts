import request from 'supertest';
import { DataSource } from 'typeorm';
import { IntegrationTestContext, setupIntegrationTest, teardownIntegrationTest } from './setup';
import { OrdemServico } from '@domain/entities/ordem-servico.entity';
import { randomUUID } from 'crypto';

describe('Teste de Integração - Indisponibilidade (CRIADA → PENDENTE_ESTOQUE)', () => {
  let ctx: IntegrationTestContext;
  let dataSource: DataSource;

  beforeAll(async () => {
    ctx = await setupIntegrationTest({ alwaysFail: true });
    dataSource = ctx.dataSource;
  });

  afterAll(async () => {
    await teardownIntegrationTest(ctx);
  });

  it('deve criar uma OS e deixá-la pendente após resposta de indisponibilidade', async () => {
    const response = await request(ctx.app.getHttpServer())
      .post('/ordens-servico')
      .set('Authorization', `Bearer ${ctx.validToken}`)
      .send({
        veiculoId: randomUUID(),
        perfilMonitoramentoId: randomUUID(),
      })
      .expect(201);

    const osId = response.body.id;

    await waitForStatus(osId, dataSource, 'PENDENTE_ESTOQUE', 15000);

    const osRepository = dataSource.getRepository(OrdemServico);
    const os = await osRepository.findOne({ where: { id: osId } });
    expect(os?.status).toBe('PENDENTE_ESTOQUE');
  });
});

async function waitForStatus(
  osId: string,
  dataSource: DataSource,
  expectedStatus: string,
  timeoutMs: number,
): Promise<void> {
  const start = Date.now();
  const osRepository = dataSource.getRepository(OrdemServico);

  while (Date.now() - start < timeoutMs) {
    const os = await osRepository.findOne({ where: { id: osId } });
    if (os?.status === expectedStatus) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`Timeout: OS ${osId} não atingiu status ${expectedStatus}`);
}
