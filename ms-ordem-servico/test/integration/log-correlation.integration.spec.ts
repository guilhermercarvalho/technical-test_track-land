import { INestApplication, ValidationPipe } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { Test, TestingModule } from "@nestjs/testing";
import { ThrottlerStorage } from "@nestjs/throttler";
import { Logger } from "nestjs-pino";
import { AppModule } from "src/app.module";
import { Writable } from "stream";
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

describe("Correlação de logs com tracing (integração)", () => {
  let app: INestApplication<App>;
  let logs: any[] = [];

  const CLIENT_ID_A = "550e8400-e29b-41d4-a716-446655440001";
  const VALID_BODY = {
    veiculoId: "123e4567-e89b-12d3-a456-426614174000",
    perfilMonitoramentoId: "123e4567-e89b-12d3-a456-426614174001",
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ThrottlerStorage)
      .useClass(MockThrottlerStorage)
      .compile();

    app = moduleFixture.createNestApplication();
    // Substitui o stream do logger para capturar logs
    const captureStream = new Writable({
      write(chunk: any, _encoding: string, callback: () => void) {
        try {
          const line = typeof chunk === "string" ? chunk : chunk.toString();
          logs.push(JSON.parse(line));
        } catch {
          // ignora linhas que não são JSON
        }
        callback();
      },
    });

    // Acessa o logger do NestJS configurado com Pino e substitui o stream
    const logger = app.get(Logger) as any;
    if (logger && logger.logger && logger.logger.pino) {
      logger.logger.pino.pino.stream = captureStream;
    }

    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it("deve gerar logs com trace_id e span_id durante uma requisição", async () => {
    const jwtService = app.get(JwtService);
    const token = jwtService.sign({
      sub: "1",
      username: "cliente1",
      clientId: CLIENT_ID_A,
    });

    await request(app.getHttpServer())
      .post("/ordens-servico")
      .set("Authorization", `Bearer ${token}`)
      .send(VALID_BODY)
      .expect(201);

    // Aguarda um curto período para garantir que todos os logs sejam escritos
    await new Promise((resolve) => setTimeout(resolve, 500));

    // Filtra logs que contêm trace_id e span_id
    const correlatedLogs = logs.filter(
      (log) => log.trace_id && log.span_id
    );

    expect(correlatedLogs.length).toBeGreaterThan(0);
    // Verifica que os campos são strings não vazias
    correlatedLogs.forEach((log) => {
      expect(typeof log.trace_id).toBe("string");
      expect(log.trace_id.length).toBeGreaterThan(0);
      expect(typeof log.span_id).toBe("string");
      expect(log.span_id.length).toBeGreaterThan(0);
    });
  });
});
