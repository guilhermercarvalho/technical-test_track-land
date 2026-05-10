import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerStorage } from '@nestjs/throttler';
import { MeterProvider } from '@opentelemetry/sdk-metrics';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';

class MockThrottlerStorage implements ThrottlerStorage {
  async increment() {
    return {
      totalHits: 1,
      timeToExpire: 60,
      isBlocked: false,
      timeToBlockExpire: 0,
    };
  }
}

describe('Métricas de negócio (e2e)', () => {
  let app: INestApplication<App>;
  let jwtService: JwtService;
  let dataSource: DataSource;
  let meterProvider: MeterProvider;

  const CLIENT_ID_A = '550e8400-e29b-41d4-a716-446655440001';
  const VALID_BODY = {
    veiculoId: '123e4567-e89b-12d3-a456-426614174000',
    perfilMonitoramentoId: '123e4567-e89b-12d3-a456-426614174001',
  };

  function tokenPara(payload: object) {
    return jwtService.sign(payload);
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ThrottlerStorage)
      .useClass(MockThrottlerStorage)
      .compile();

    app = moduleFixture.createNestApplication();
    await app.init();
    jwtService = app.get(JwtService);
    dataSource = app.get(DataSource);

    // Obter o MeterProvider da aplicação para ler métricas depois
    meterProvider = app.get('METER_PROVIDER');
  });

  afterAll(async () => {
    await app?.close();
  });

  async function getMetricValue(metricName: string, labels: Record<string, string>) {
    // O PrometheusExporter fica em http://localhost:9464/metrics
    const res = await fetch('http://localhost:9464/metrics');
    const text = await res.text();
    const regex = new RegExp(
      `^${metricName}{(.*?)}\\s+([0-9.e+]+)$`,
      'm'
    );
    for (const line of text.split('\n')) {
      const match = line.match(regex);
      if (match) {
        const labelStr = match[1];
        const value = parseFloat(match[2]);
        // Verifica se todos os labels esperados estão presentes
        const actualLabels = Object.fromEntries(
          labelStr.split(',').map(l => l.split('=').map(s => s.replace(/"/g, '')))
        );
        if (Object.entries(labels).every(([k, v]) => actualLabels[k] === v)) {
          return value;
        }
      }
    }
    return undefined;
  }

  it('6.3.2/6.3.3: deve incrementar contadores e gauge ao criar e pender OS', async () => {
    const token = tokenPara({ sub: 1, clientId: CLIENT_ID_A });

    // Cria uma OS -> contador de criadas deve subir
    const res = await request(app.getHttpServer())
      .post('/ordens-servico')
      .set('Authorization', `Bearer ${token}`)
      .send(VALID_BODY)
      .expect(201);
    const osId = res.body.id;

    // Verifica contador "criada.total"
    const criadas = await getMetricValue('ms_ordem_servico_ordem_servico_criada_total', {
      perfil_id: VALID_BODY.perfilMonitoramentoId,
      status: 'CRIADA',
    });
    expect(criadas).toBeGreaterThanOrEqual(1);

    // Força pendência via banco (estado não deveria mudar métrica, mas para testar gauge precisamos da transição real)
    // Podemos simular a chamada de marcarPendenteEstoque via consumer.
    // Para simplificar, vamos invocar diretamente o endpoint de decisão? Não, precisamos do estado PENDENTE_ESTOQUE.
    // Vamos usar o banco para mudar o estado e depois o use-case de marcar pendente?
    // Melhor: criamos uma nova OS e publicamos uma mensagem de estoque indisponível para que o consumer a coloque em pendência.
    // Mas o consumer exige RabbitMQ real. Nosso ambiente de teste já tem RabbitMQ?
    // O test-setup atual inicia RabbitMQ, mas o AppModule pode não esperar a conexão. Pode ser que falhe.
    // Alternativa: usar o use-case diretamente. No entanto, o use-case não está disponível via HTTP.
    // Podemos injetar o MarcarPendenteEstoqueUseCase no teste e chamar manualmente.
    // Vamos fazer isso para manter o teste focado:

    const marcarPendenteUseCase = app.get('MarcarPendenteEstoqueUseCase');
    await marcarPendenteUseCase.execute({
      ordemServicoId: osId,
      dispositivosFaltantes: ['GPS'],
    });

    // Verifica gauge de pendentes ativas
    const pendentesAtivas = await getMetricValue('ms_ordem_servico_ordem_servico_pendente_estoque_ativa', {
      perfil_id: VALID_BODY.perfilMonitoramentoId,
    });
    expect(pendentesAtivas).toBeGreaterThanOrEqual(1);

    // Verifica contador de pendentes total
    const pendentesTotal = await getMetricValue('ms_ordem_servico_ordem_servico_pendente_total', {
      perfil_id: VALID_BODY.perfilMonitoramentoId,
      status: 'PENDENTE_ESTOQUE',
    });
    expect(pendentesTotal).toBeGreaterThanOrEqual(1);

    // Agora alocamos a OS para ver o gauge decrementar
    const alocarUseCase = app.get('AlocarOrdemServicoUseCase');
    await alocarUseCase.execute({ ordemServicoId: osId });

    const pendentesAtivasDepois = await getMetricValue('ms_ordem_servico_ordem_servico_pendente_estoque_ativa', {
      perfil_id: VALID_BODY.perfilMonitoramentoId,
    });
    expect(pendentesAtivasDepois).toBeLessThanOrEqual(pendentesAtivas! - 1); // decrementou

    // Verifica histograma de tempo de alocação
    const histogramLine = (await fetch('http://localhost:9464/metrics')).text();
    expect(histogramLine).toMatch(/ms_ordem_servico_ordem_servico_tempo_ate_alocacao_seconds_bucket/);
  });

  it('6.3.3: deve decrementar gauge ao cancelar OS pendente', async () => {
    const token = tokenPara({ sub: 1, clientId: CLIENT_ID_A });

    // Cria OS
    const createRes = await request(app.getHttpServer())
      .post('/ordens-servico')
      .set('Authorization', `Bearer ${token}`)
      .send(VALID_BODY)
      .expect(201);
    const osId = createRes.body.id;

    // Coloca em pendência via use-case
    const marcarPendenteUseCase = app.get('MarcarPendenteEstoqueUseCase');
    await marcarPendenteUseCase.execute({
      ordemServicoId: osId,
      dispositivosFaltantes: ['GPS'],
    });

    const pendentesAtivasAntes = await getMetricValue('ms_ordem_servico_ordem_servico_pendente_estoque_ativa', {
      perfil_id: VALID_BODY.perfilMonitoramentoId,
    });

    // Força o estado PENDENTE_ESTOQUE no banco (já está, só confirmar) e cancela via endpoint
    await request(app.getHttpServer())
      .patch(`/ordens-servico/${osId}/decisao`)
      .set('Authorization', `Bearer ${token}`)
      .send({ decisao: 'CANCELAR' })
      .expect(200);

    const pendentesAtivasDepois = await getMetricValue('ms_ordem_servico_ordem_servico_pendente_estoque_ativa', {
      perfil_id: VALID_BODY.perfilMonitoramentoId,
    });
    expect(pendentesAtivasDepois).toBeLessThanOrEqual(pendentesAtivasAntes! - 1);

    // Verifica contador de canceladas
    const canceladas = await getMetricValue('ms_ordem_servico_ordem_servico_cancelada_total', {
      perfil_id: VALID_BODY.perfilMonitoramentoId,
      status: 'CANCELADA',
    });
    expect(canceladas).toBeGreaterThanOrEqual(1);
  });
});
