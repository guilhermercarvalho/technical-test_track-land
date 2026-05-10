import { ValidationPipe } from '@nestjs/common'; // removemos Logger daqui
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino'; // import correto para substituir o logger nativo
import { AppModule } from './app.module';
import { startTracing } from './infrastructure/tracing/tracing';
import { DomainExceptionFilter } from './modules/ordem-servico/infrastructure/filters/domain-exception.filter';

startTracing('ms-ordem-servico');

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,            // importante: bufferiza logs até o Logger ser configurado
  });

  const logger =app.get(Logger);
  app.useLogger(logger)

  const configService = app.get(ConfigService);
  const port = configService.get<number>('PORT', 3000);

  app.use(helmet());
  app.enableCors({
    origin: (configService.get<string>('CORS_ORIGIN') || '*').split(','),
    methods: 'GET,POST,PATCH,DELETE',
  });

  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
  );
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
  logger.log(`ms-ordem-servico rodando na porta ${port}`);   // usa o logger do nestjs-pino
}
bootstrap();
