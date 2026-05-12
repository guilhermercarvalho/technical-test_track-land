import { OrdemServico } from "@domain/entities/ordem-servico.entity";
import { AmqpConnection } from "@golevelup/nestjs-rabbitmq";
import { IdempotencyRecord } from "@infrastructure/persistence/idempotency-record.entity";
import { Test } from "@nestjs/testing";
import { randomUUID } from "crypto";
import { AppModule } from "src/app.module";
import { DataSource } from "typeorm";

describe('Teste de Idempotência', () => {
  let app: any;
  let dataSource: DataSource;
  let amqpConnection: AmqpConnection;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    dataSource = app.get(DataSource);
    amqpConnection = app.get(AmqpConnection);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    // Limpar dados antes de cada teste
    await dataSource.query(`TRUNCATE TABLE "ordem_servico" RESTART IDENTITY CASCADE;`);
    await dataSource.query(`TRUNCATE TABLE "idempotency_records" RESTART IDENTITY CASCADE;`);
  });

  it('deve ignorar mensagem duplicada', async () => {
    const osId = '7542f724-c8b1-4f2e-b5a1-deedeef6deea';

    // Criar OS via repositório diretamente para teste
    const osRepository = dataSource.getRepository(OrdemServico);
    const os = new OrdemServico();
    os.id = osId;
    os.clienteId = randomUUID();
    os.veiculoId = randomUUID();
    os.perfilMonitoramentoId = randomUUID();
    os.status = 'CRIADA' as any;
    await osRepository.save(os);

    // Publicar mesma mensagem duas vezes
    for (let i = 0; i < 2; i++) {
      await amqpConnection.publish(
        'ordem-servico.exchange',
        'estoque.reservado',
        {
          ordemServicoId: osId,
          dispositivosReservados: ['GPS-001'],
        },
        { persistent: true },
      );
    }

    // Aguardar processamento
    await new Promise((resolve) => setTimeout(resolve, 3000));

    // Verificar que foi processada apenas uma vez
    const osAtualizada = await osRepository.findOne({ where: { id: osId } });
    expect(osAtualizada?.status).toBe('ALOCADA');

    // Verificar idempotency record - deve ter apenas 1
    const idempotencyRepository = dataSource.getRepository(IdempotencyRecord);
    const records = await idempotencyRepository.find({
      where: { eventType: 'estoque.reservado', aggregateId: osId },
    });
    expect(records.length).toBe(1);
  });
});
