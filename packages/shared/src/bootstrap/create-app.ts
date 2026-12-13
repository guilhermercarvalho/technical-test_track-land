import {
  INestApplication,
  Type,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { correlationMiddleware } from '../correlation/correlation.middleware';

export interface SwaggerDocsOptions {
  title: string;
  description?: string;
  version?: string;
  /** Rota da UI (default: docs). */
  path?: string;
  /** Permite desabilitar em produção via env/código. */
  enabled?: boolean;
}

export interface ServiceOptions {
  serviceName: string;
  defaultPort: number;
  /** Env com a porta do serviço (ex.: OS_PORT). `PORT` tem prioridade. */
  portEnv: string;
  docs?: SwaggerDocsOptions;
}

/**
 * Bootstrap HTTP comum: helmet, validação global, CORS, shutdown hooks e
 * OpenAPI. Evita que cada serviço repita (e divirja em) a configuração.
 */
export async function createServiceApp(
  appModule: Type<unknown>,
  options: Pick<ServiceOptions, 'docs'> = {},
): Promise<INestApplication> {
  const app = await NestFactory.create(appModule);

  app.use(helmet());
  app.use(correlationMiddleware);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.enableCors({
    origin: process.env.CORS_ORIGIN ?? true,
    credentials: true,
  });
  app.enableVersioning({ type: VersioningType.URI });
  app.enableShutdownHooks();

  if (
    options.docs &&
    options.docs.enabled !== false &&
    process.env.ENABLE_SWAGGER !== 'false'
  ) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle(options.docs.title)
      .setDescription(options.docs.description ?? '')
      .setVersion(options.docs.version ?? '0.1.0')
      .addBearerAuth(
        { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        'bearer',
      )
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup(options.docs.path ?? 'docs', app, document, {
      swaggerOptions: { persistAuthorization: true },
    });
  }

  return app;
}

export async function bootstrapService(
  appModule: Type<unknown>,
  options: ServiceOptions,
): Promise<INestApplication> {
  const app = await createServiceApp(appModule, { docs: options.docs });
  const config = app.get(ConfigService);
  const port = Number(
    config.get('PORT') ?? config.get(options.portEnv) ?? options.defaultPort,
  );

  await app.listen(port);

  console.log(
    `[${options.serviceName}] ouvindo em http://localhost:${port} (${config.get('NODE_ENV', 'development')})`,
  );
  return app;
}
