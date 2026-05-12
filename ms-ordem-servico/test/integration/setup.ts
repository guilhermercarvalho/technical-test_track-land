// test/integration/setup.ts
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import { createEstoqueMockModule, EstoqueMockService } from '../mock-ms-estoque';
import { AppModule } from 'src/app.module';

export interface IntegrationTestContext {
  app: INestApplication;
  dataSource: DataSource;
  jwtService: JwtService;
  estoqueMock: EstoqueMockService;
  validToken: string;
}

export async function setupIntegrationTest(
  estoqueMockConfig?: { alwaysFail?: boolean; failureProbability?: number },
): Promise<IntegrationTestContext> {
  // Inicia o mock do estoque
  const mockModule = await createEstoqueMockModule(estoqueMockConfig);
  const estoqueMock = mockModule.get<EstoqueMockService>(EstoqueMockService);

  // Inicia a aplicação principal
  const moduleFixture: TestingModule = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleFixture.createNestApplication();
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
  await app.init();

  const dataSource = app.get(DataSource);
  const jwtService = app.get(JwtService);

  // Gerar token para testes
  const validToken = jwtService.sign({
    sub: '1',
    username: 'cliente1',
    clientId: '550e8400-e29b-41d4-a716-446655440001',
  });

  // Limpar tabelas antes de cada teste
  await cleanDatabase(dataSource);

  return { app, dataSource, jwtService, estoqueMock, validToken };
}

export async function teardownIntegrationTest(context: IntegrationTestContext) {
  await context.app.close();
}

async function cleanDatabase(dataSource: DataSource) {
  const entities = dataSource.entityMetadatas;
  for (const entity of entities) {
    await dataSource.query(`TRUNCATE TABLE "${entity.tableName}" RESTART IDENTITY CASCADE;`);
  }
}
