import { OrdemServico } from '@domain/entities/ordem-servico.entity';
import { OutboxMessage, OutboxStatus } from '@infrastructure/persistence/outbox-message.entity';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { IntegrationTestContext, setupIntegrationTest, teardownIntegrationTest } from './setup';
import { randomUUID } from 'crypto';

describe('Teste de Integração - Fluxo Feliz (CRIADA → ALOCADA)', () => {
  let ctx: IntegrationTestContext;
  let dataSource: DataSource;

  beforeAll(async () => {
    ctx = await setupIntegrationTest({ alwaysFail: false });
    dataSource = ctx.dataSource;
  });

  afterAll(async () => {
    await teardownIntegrationTest(ctx);
  });

  it('deve criar uma OS e alocá-la após resposta do estoque', async () => {
    const response = await request(ctx.app.getHttpServer())
      .post('/ordens-servico')
      .set('Authorization', `Bearer ${ctx.validToken}`)
      .send({
        veiculoId: randomUUID(),
        perfilMonitoramentoId: randomUUID(),
      })
      .expect(201);

    const osId = response.body.id;
    expect(osId).toBeDefined();

    // Aguardar processamento assíncrono (polling)
    await waitForStatus(osId, dataSource, 'ALOCADA', 15000);

    // Verificar status no banco
    const osRepository = dataSource.getRepository(OrdemServico);
    const os = await osRepository.findOne({ where: { id: osId } });
    expect(os?.status).toBe('ALOCADA');

    // Verificar outbox
    const outboxRepository = dataSource.getRepository(OutboxMessage);
    const outboxMessages = await outboxRepository.find();
    expect(outboxMessages.length).toBeGreaterThan(0);
    expect(outboxMessages[0].status).toBe(OutboxStatus.PUBLISHED);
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
