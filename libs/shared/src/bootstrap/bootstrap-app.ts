import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import * as net from 'net';
import { URL } from 'url';
import { startTracing } from '../observability/tracing';

// ------------------------------------------------------------------
// Espera por serviços de infraestrutura (Spec 2 §2.6 / Spec 7)
// ------------------------------------------------------------------
async function waitForService(
  name: string,
  check: () => Promise<void>,
  maxAttempts = 30,
  delayMs = 1000,
): Promise<boolean> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await check();
      console.log(`${name} está pronto.`);
      return true;
    } catch (err) {
      console.warn(
        `${name} não está pronto (tentativa ${attempt}/${maxAttempts}): ${(err as Error).message}`,
      );
      if (attempt === maxAttempts) return false;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  return false;
}

function waitForTcpPort(host: string, port: number, timeoutMs = 5000): Promise<void> {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    socket.setTimeout(timeoutMs);
    socket.on('connect', () => {
      socket.destroy();
      resolve();
    });
    socket.on('timeout', () => {
      socket.destroy();
      reject(new Error(`Timeout ao conectar em ${host}:${port}`));
    });
    socket.on('error', (err) => {
      socket.destroy();
      reject(err);
    });
    socket.connect(port, host);
  });
}

/**
 * Espera essenciais (Postgres/RabbitMQ/Redis). Falha rápido se ausentes.
 */
async function waitForEssentials(): Promise<void> {
  const required = ['DATABASE_URL', 'RABBITMQ_URL', 'JWT_SECRET'];
  const missing = required.filter((k) => !process.env[k]);
  if (missing.length > 0) {
    throw new Error(`Env obrigatória ausente: ${missing.join(', ')}`);
  }

  await waitForService('PostgreSQL', async () => {
    const { Client } = require('pg');
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    await client.query('SELECT 1');
    await client.end();
  });

  await waitForService('RabbitMQ', async () => {
    const rabbitUrl = new URL(process.env.RABBITMQ_URL as string);
    await waitForTcpPort(rabbitUrl.hostname, Number(rabbitUrl.port) || 5672);
  });

  const redisHost = process.env.REDIS_HOST || 'localhost';
  const redisPort = Number(process.env.REDIS_PORT) || 6379;
  await waitForService('Redis', async () => {
    await waitForTcpPort(redisHost, redisPort);
  });
}

/**
 * ⭐ D2.6: OTel é NÃO-BLOQUEANTE — probe curto; collector ausente só gera
 * warning e a aplicação sobe mesmo assim (criterio de aceite Spec 4 §4.10).
 */
async function waitForOtelNonBlocking(): Promise<void> {
  const otelEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://otel-collector:4317';
  try {
    const otelUrl = new URL(otelEndpoint);
    await waitForTcpPort(otelUrl.hostname, Number(otelUrl.port) || 4317, 3000);
  } catch {
    console.warn(
      `[bootstrap] OTel Collector indisponível em ${otelEndpoint}; subindo sem telemetria.`,
    );
  }
}

export interface BootstrapOptions {
  serviceName: string;
  title: string;
  description: string;
  /** Hooks específicos do serviço (ex.: helmet, filtros globais) */
  configure?: (app: INestApplication) => void;
}

/**
 * Bootstrap comum aos dois microsserviços (Spec 2 §2.6):
 * env fail-fast → waits essenciais → OTel não-bloqueante → Nest app padrão
 * (pino, ValidationPipe whitelist+transform, Swagger em /api, shutdown hooks).
 */
export async function bootstrapApp(appModule: unknown, options: BootstrapOptions): Promise<void> {
  startTracing(options.serviceName);

  await waitForEssentials();
  await waitForOtelNonBlocking();

  const app = await NestFactory.create(appModule as any, { bufferLogs: true });
  const logger = app.get(Logger);
  app.useLogger(logger);

  const configService = app.get(ConfigService);
  const port = configService.get<number>('PORT', 3000);

  app.enableCors({
    origin: (configService.get<string>('CORS_ORIGIN') || '*').split(','),
    methods: 'GET,POST,PATCH,DELETE',
  });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) => {
        logger.error(JSON.stringify(errors, null, 2));
        return new BadRequestException(errors);
      },
    }),
  );

  options.configure?.(app);

  const config = new DocumentBuilder()
    .setTitle(options.title)
    .setDescription(options.description)
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api', app, document);

  app.enableShutdownHooks();

  await app.listen(port);
  logger.log(`${options.serviceName} rodando na porta ${port}`);
}
