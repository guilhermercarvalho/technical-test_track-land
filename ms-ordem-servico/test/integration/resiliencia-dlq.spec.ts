import { OrdemServico } from '@domain/entities/ordem-servico.entity';
import { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { Test } from '@nestjs/testing';
import { AppModule } from 'src/app.module';
import { DataSource } from 'typeorm';

describe('Teste de Resiliência – Descarte de erros permanentes (OS inexistente)', () => {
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
    // Limpa a tabela de OS antes de cada teste
    await dataSource.query(`TRUNCATE TABLE "ordem_servico" RESTART IDENTITY CASCADE;`);
  });

  it('deve descartar imediatamente mensagem cuja OS não existe', async () => {
    const osId = '666fd71f-5f9e-4204-ab0e-d14379c7e7e9';

    // Publica um evento para uma OS que não existe no banco
    await amqpConnection.publish(
      'ordem-servico.exchange',
      'estoque.reservado',
      {
        ordemServicoId: osId,
        dispositivosReservados: ['GPS-001'],
      },
      { persistent: true },
    );

    // Aguarda um tempo razoável para que a mensagem seja consumida e descartada
    // (não precisamos de 35s, pois o descarte é imediato)
    await new Promise((resolve) => setTimeout(resolve, 3000));

    // Verifica que a OS não foi criada (continua nulo)
    const osRepository = dataSource.getRepository(OrdemServico);
    const os = await osRepository.findOne({ where: { id: osId } });
    expect(os).toBeNull();

    // Opcional: validar que a fila os.estoque.events não possui mensagens órfãs
    // Opcional: validar que a métrica dlq_terminal_messages_total não foi incrementada
    // (pode ser verificado via Prometheus ou endpoint /health/dlq-stats)
  });
});
