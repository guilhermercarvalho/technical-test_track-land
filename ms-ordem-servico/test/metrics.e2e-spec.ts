import { INestApplication } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Test, TestingModule } from "@nestjs/testing";
import { ThrottlerStorage } from "@nestjs/throttler";
import { AppModule } from "src/app.module";
import request from "supertest";
import { App } from "supertest/types";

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

describe("Métricas de negócio (e2e)", () => {
  let app: INestApplication<App>;
  let jwtService: JwtService;

  const CLIENT_ID_A = "550e8400-e29b-41d4-a716-446655440001";
  const VALID_BODY = {
    veiculoId: "123e4567-e89b-12d3-a456-426614174000",
    perfilMonitoramentoId: "123e4567-e89b-12d3-a456-426614174001",
  };

  function tokenPara(payload: object) {
    return jwtService.sign(payload);
  }

  async function getMetricValue(metricName: string, labels: Record<string, string>) {
    const res = await request(app.getHttpServer()).get("/metrics").expect(200);
    const text = res.text;
    const regex = new RegExp(
      `^${metricName}{(.*?)}\\s+([0-9.e+]+)$`, "m"
    );
    for (const line of text.split("\n")) {
      const match = line.match(regex);
      if (match) {
        const labelStr = match[1];
        const value = parseFloat(match[2]);
        const actualLabels = Object.fromEntries(
          labelStr.split(",").map(l => l.split("=").map(s => s.replace(/"/g, "")))
        );
        if (Object.entries(labels).every(([k, v]) => actualLabels[k] === v)) {
          return value;
        }
      }
    }
    return undefined;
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
  });

  afterAll(async () => {
    await app?.close();
  });

  it("6.3.2/6.3.3: deve incrementar contadores e gauge ao criar e pender OS", async () => {
    const token = tokenPara({ sub: 1, clientId: CLIENT_ID_A });

    const res = await request(app.getHttpServer())
      .post("/ordens-servico")
      .set("Authorization", `Bearer ${token}`)
      .send(VALID_BODY)
      .expect(201);
    const osId = res.body.id;

    // Verifica contador "criada_total"
    const criadas = await getMetricValue(
      "ms_ordem_servico_ordem_servico_criada_total",
      { perfil_id: VALID_BODY.perfilMonitoramentoId, status: "CRIADA" }
    );
    expect(criadas).toBeGreaterThanOrEqual(1);

    // Força pendência via use-case
    const marcarPendenteUseCase = app.get("MarcarPendenteEstoqueUseCase");
    await marcarPendenteUseCase.execute({
      ordemServicoId: osId,
      dispositivosFaltantes: ["GPS"],
    });

    const pendentesAtivas = await getMetricValue(
      "ms_ordem_servico_ordem_servico_pendente_estoque_ativa",
      { perfil_id: VALID_BODY.perfilMonitoramentoId }
    );
    expect(pendentesAtivas).toBeGreaterThanOrEqual(1);

    const pendentesTotal = await getMetricValue(
      "ms_ordem_servico_ordem_servico_pendente_total",
      { perfil_id: VALID_BODY.perfilMonitoramentoId, status: "PENDENTE_ESTOQUE" }
    );
    expect(pendentesTotal).toBeGreaterThanOrEqual(1);

    // Aloca a OS para verificar decremento do gauge
    const alocarUseCase = app.get("AlocarOrdemServicoUseCase");
    await alocarUseCase.execute({ ordemServicoId: osId });

    const pendentesAtivasDepois = await getMetricValue(
      "ms_ordem_servico_ordem_servico_pendente_estoque_ativa",
      { perfil_id: VALID_BODY.perfilMonitoramentoId }
    );
    expect(pendentesAtivasDepois).toBeLessThanOrEqual((pendentesAtivas ?? 1) - 1);

    // Verifica que o histograma de tempo de alocação existe
    const metricsRes = await request(app.getHttpServer()).get("/metrics").expect(200);
    expect(metricsRes.text).toContain(
      "ms_ordem_servico_ordem_servico_tempo_ate_alocacao_seconds_bucket"
    );
  });

  it("6.3.3: deve decrementar gauge ao cancelar OS pendente", async () => {
    const token = tokenPara({ sub: 1, clientId: CLIENT_ID_A });

    const createRes = await request(app.getHttpServer())
      .post("/ordens-servico")
      .set("Authorization", `Bearer ${token}`)
      .send(VALID_BODY)
      .expect(201);
    const osId = createRes.body.id;

    const marcarPendenteUseCase = app.get("MarcarPendenteEstoqueUseCase");
    await marcarPendenteUseCase.execute({
      ordemServicoId: osId,
      dispositivosFaltantes: ["GPS"],
    });

    const pendentesAtivasAntes = await getMetricValue(
      "ms_ordem_servico_ordem_servico_pendente_estoque_ativa",
      { perfil_id: VALID_BODY.perfilMonitoramentoId }
    );

    await request(app.getHttpServer())
      .patch(`/ordens-servico/${osId}/decisao`)
      .set("Authorization", `Bearer ${token}`)
      .send({ decisao: "CANCELAR" })
      .expect(200);

    const pendentesAtivasDepois = await getMetricValue(
      "ms_ordem_servico_ordem_servico_pendente_estoque_ativa",
      { perfil_id: VALID_BODY.perfilMonitoramentoId }
    );
    expect(pendentesAtivasDepois).toBeLessThanOrEqual((pendentesAtivasAntes ?? 1) - 1);

    const canceladas = await getMetricValue(
      "ms_ordem_servico_ordem_servico_cancelada_total",
      { perfil_id: VALID_BODY.perfilMonitoramentoId, status: "CANCELADA" }
    );
    expect(canceladas).toBeGreaterThanOrEqual(1);
  });
});
