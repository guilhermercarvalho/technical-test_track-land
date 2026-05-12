// src/main.ts
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as amqplib from 'amqplib';
import helmet from 'helmet';
import Redis from 'ioredis';
import { Logger } from 'nestjs-pino';
import * as net from 'net';
import { URL } from 'url';
import { AppModule } from './app.module';
import { startTracing } from './infrastructure/tracing/tracing';
import { DomainExceptionFilter } from './modules/ordem-servico/infrastructure/filters/domain-exception.filter';

startTracing('ms-ordem-servico');

// -----------------------------------------------------------------
// Funções de verificação de serviços
// -----------------------------------------------------------------
async function waitForService(
  name: string,
  check: () => Promise<void>,
  maxAttempts = 30,
  delayMs = 1000
) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await check();
      console.log(`${name} está pronto.`);
      return;
    } catch (err) {
      console.warn(`${name} não está pronto (tentativa ${attempt}/${maxAttempts}): ${(err as Error).message}`);
      if (attempt === maxAttempts) throw err;
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }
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

async function bootstrap() {
  // ---------------------------------------------------------------
  // Verifica serviços essenciais antes de subir o NestJS
  // ---------------------------------------------------------------
  // 1. PostgreSQL
  await waitForService('PostgreSQL', async () => {
    const { Client } = require('pg');
    const client = new Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    await client.query('SELECT 1');
    await client.end();
  });

  // 2. RabbitMQ
  await waitForService('RabbitMQ', async () => {
    const url = process.env.RABBITMQ_URL || 'amqp://guest:guest@db:5672';
    const conn = await amqplib.connect(url);
    await conn.close();
  });

  // 3. Redis
  await waitForService('Redis', async () => {
    const redis = new Redis({
      host: process.env.REDIS_HOST || 'redis',
      port: Number(process.env.REDIS_PORT) || 6379,
    });
    await redis.ping();
    redis.disconnect();
  });

  // 4. OpenTelemetry Collector (gRPC na porta 4317)
  const otelEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://otel-collector:4317';
  const otelUrl = new URL(otelEndpoint);
  const otelHost = otelUrl.hostname;
  const otelPort = Number(otelUrl.port) || 4317;

  await waitForService('OTel Collector', async () => {
    await waitForTcpPort(otelHost, otelPort, 5000);
  });

  // ---------------------------------------------------------------
  // Aplicação NestJS
  // ---------------------------------------------------------------
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const logger = app.get(Logger);
  app.useLogger(logger);

  const configService = app.get(ConfigService);
  const port = configService.get<number>('PORT', 3000);

  app.use(helmet());
  app.enableCors({
    origin: (configService.get<string>('CORS_ORIGIN') || '*').split(','),
    methods: 'GET,POST,PATCH,DELETE',
  });

  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new DomainExceptionFilter());

  const config = new DocumentBuilder()
    .setTitle('ms-ordem-servico')
    .setDescription('API de Ordens de Serviço')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api', app, document);

  app.enableShutdownHooks();

  await app.listen(port);
  logger.log(`ms-ordem-servico rodando na porta ${port}`);
}

bootstrap();
