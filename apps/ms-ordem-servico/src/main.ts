// src/main.ts
import helmet from 'helmet';
import { bootstrapApp } from '@trackland/shared/bootstrap/bootstrap-app';
import { AppModule } from './app.module';
import { DomainExceptionFilter } from './modules/ordem-servico/infrastructure/filters/domain-exception.filter';

async function bootstrap() {
  await bootstrapApp(AppModule, {
    serviceName: 'ms-ordem-servico',
    title: 'ms-ordem-servico',
    description: 'API de Ordens de Serviço',
    configure: (app) => {
      app.use(helmet());
      app.useGlobalFilters(new DomainExceptionFilter());
    },
  });
}

bootstrap();
