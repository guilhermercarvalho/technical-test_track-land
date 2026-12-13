import './tracing';
import { bootstrapService } from '@trackland/shared';
import { AppModule } from './app.module';

void bootstrapService(AppModule, {
  serviceName: 'ms-ordem-servico',
  defaultPort: 3000,
  portEnv: 'OS_PORT',
  docs: {
    title: 'Track Land — Ordens de Serviço',
    description:
      'API de criação, consulta e cancelamento de ordens de serviço. ' +
      'Autentique em POST /auth/login e use o token em Authorize (bearer). ' +
      'A alocação é assíncrona via eventos com o ms-estoque.',
    version: '0.1.0',
    path: 'docs',
  },
});
