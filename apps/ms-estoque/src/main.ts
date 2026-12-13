import './tracing';
import { bootstrapService } from '@trackland/shared';
import { AppModule } from './app.module';

void bootstrapService(AppModule, {
  serviceName: 'ms-estoque',
  defaultPort: 3001,
  portEnv: 'ESTOQUE_PORT',
  docs: {
    title: 'Track Land — Estoque',
    description:
      'API de consulta e administração de dispositivos e reservas. ' +
      'A criação de dispositivos exige JWT de administrador. ' +
      'A reserva é disparada por eventos do ms-ordem-servico.',
    version: '0.1.0',
    path: 'docs',
  },
});
