// src/main.ts
import { bootstrapApp } from '@trackland/shared/bootstrap/bootstrap-app';
import { AppModule } from './app.module';

async function bootstrap() {
  await bootstrapApp(AppModule, {
    serviceName: 'ms-estoque',
    title: 'MS Estoque API',
    description: 'API de gerenciamento de estoque de dispositivos',
  });
}

bootstrap();
