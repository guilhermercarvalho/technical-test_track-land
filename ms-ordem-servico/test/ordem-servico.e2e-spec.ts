import { INestApplication } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Test, TestingModule } from "@nestjs/testing";
import { ThrottlerStorage } from "@nestjs/throttler";
import request from "supertest";
import { App } from "supertest/types";
import { DataSource } from "typeorm";
import { AppModule } from "../src/app.module";

// ---------------------------------------------------------------------------
// Mock do ThrottlerStorage (para teste de 429)
// ---------------------------------------------------------------------------
class MockThrottlerStorage implements ThrottlerStorage {
  async increment() {
    return {
      totalHits: 101,
      timeToExpire: 60,
      isBlocked: true,
      timeToBlockExpire: 60,
    };
  }
}

// ---------------------------------------------------------------------------
// Suite de testes E2E
// ---------------------------------------------------------------------------
describe("OrdemServicoController (e2e)", () => {
  let app: INestApplication<App>;
  let jwtService: JwtService;

  const VALID_BODY = {
    veiculoId: "123e4567-e89b-12d3-a456-426614174000",
    perfilMonitoramentoId: "123e4567-e89b-12d3-a456-426614174001",
  };

  const CLIENT_ID_A = "550e8400-e29b-41d4-a716-446655440001";
  const CLIENT_ID_B = "11111111-1111-1111-1111-111111111111";

  // Gera tokens de teste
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
  });

  afterAll(async () => {
    await app?.close();
  });

  // -------------------------------------------------------------------
  // 5.1.7 – Criação válida (201)
  // -------------------------------------------------------------------
  it("deve retornar 201 e a OS criada", async () => {
    const token = tokenPara({ sub: 1, clientId: CLIENT_ID_A });

    const res = await request(app.getHttpServer())
      .post("/ordens-servico")
      .set("Authorization", `Bearer ${token}`)
      .send(VALID_BODY)
      .expect(201);

    expect(res.body).toHaveProperty("id");
    expect(res.body.clienteId).toBe(CLIENT_ID_A);
    expect(res.body.status).toBe("CRIADA");
  });

  // -------------------------------------------------------------------
  // 5.1.9 – Validação de entrada (400)
  // -------------------------------------------------------------------
  it("deve retornar 400 quando campo obrigatório está ausente", async () => {
    const token = tokenPara({ sub: 1, clientId: CLIENT_ID_A });

    await request(app.getHttpServer())
      .post("/ordens-servico")
      .set("Authorization", `Bearer ${token}`)
      .send({ veiculoId: VALID_BODY.veiculoId }) // falta perfilMonitoramentoId
      .expect(400);
  });

  it("deve retornar 400 para UUID inválido", async () => {
    const token = tokenPara({ sub: 1, clientId: CLIENT_ID_A });

    await request(app.getHttpServer())
      .post("/ordens-servico")
      .set("Authorization", `Bearer ${token}`)
      .send({
        veiculoId: "não-é-uuid",
        perfilMonitoramentoId: VALID_BODY.perfilMonitoramentoId,
      })
      .expect(400);
  });

  // -------------------------------------------------------------------
  // 5.2.7 – Segurança (401, 403, 429)
  // -------------------------------------------------------------------
  it("deve retornar 401 quando o token não contém clientId", async () => {
    const token = tokenPara({ sub: 1 }); // sem clientId

    await request(app.getHttpServer())
      .post("/ordens-servico")
      .set("Authorization", `Bearer ${token}`)
      .send(VALID_BODY)
      .expect(401);
  });

  it("deve retornar 429 quando o limite de requisições é excedido (mockado)", async () => {
    const token = tokenPara({ sub: 1, clientId: CLIENT_ID_A });

    await request(app.getHttpServer())
      .post("/ordens-servico")
      .set("Authorization", `Bearer ${token}`)
      .send(VALID_BODY)
      .expect(429);
  });

  it("deve retornar 403 quando o cliente do token não é o dono da OS", async () => {
    // Cria OS com CLIENT_ID_A
    const tokenA = tokenPara({ sub: 1, clientId: CLIENT_ID_A });
    const createRes = await request(app.getHttpServer())
      .post("/ordens-servico")
      .set("Authorization", `Bearer ${tokenA}`)
      .send(VALID_BODY)
      .expect(201);
    const osId = createRes.body.id;

    // Tenta cancelar com token de CLIENT_ID_B
    const tokenB = tokenPara({ sub: 2, clientId: CLIENT_ID_B });
    await request(app.getHttpServer())
      .patch(`/ordens-servico/${osId}/decisao`)
      .set("Authorization", `Bearer ${tokenB}`)
      .send({ decisao: "CANCELAR" })
      .expect(403);
  });

  // -------------------------------------------------------------------
  // 5.1.8 – Decisão de pendência
  // -------------------------------------------------------------------
  it("deve retornar 200 ao cancelar uma OS pendente", async () => {
    const token = tokenPara({ sub: 1, clientId: CLIENT_ID_A });

    // 1. Cria OS
    const createRes = await request(app.getHttpServer())
      .post("/ordens-servico")
      .set("Authorization", `Bearer ${token}`)
      .send(VALID_BODY)
      .expect(201);
    const osId = createRes.body.id;

    // 2. Força estado PENDENTE_ESTOQUE via banco
    const dataSource = app.get(DataSource);
    await dataSource.query(
      `UPDATE ordem_servico SET status = 'PENDENTE_ESTOQUE' WHERE id = $1`,
      [osId],
    );

    // 3. Cancela
    await request(app.getHttpServer())
      .patch(`/ordens-servico/${osId}/decisao`)
      .set("Authorization", `Bearer ${token}`)
      .send({ decisao: "CANCELAR" })
      .expect(200);
  });

  it("deve retornar 409 quando OS não está PENDENTE_ESTOQUE", async () => {
    const token = tokenPara({ sub: 1, clientId: CLIENT_ID_A });

    const createRes = await request(app.getHttpServer())
      .post("/ordens-servico")
      .set("Authorization", `Bearer ${token}`)
      .send(VALID_BODY)
      .expect(201);
    const osId = createRes.body.id; // status CRIADA

    await request(app.getHttpServer())
      .patch(`/ordens-servico/${osId}/decisao`)
      .set("Authorization", `Bearer ${token}`)
      .send({ decisao: "CANCELAR" })
      .expect(409);
  });

  it("deve retornar 400 para UUID inválido no parâmetro de rota", async () => {
    const token = tokenPara({ sub: 1, clientId: CLIENT_ID_A });

    await request(app.getHttpServer())
      .patch("/ordens-servico/id-invalido/decisao")
      .set("Authorization", `Bearer ${token}`)
      .send({ decisao: "CANCELAR" })
      .expect(400);
  });
});
