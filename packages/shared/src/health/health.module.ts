import { DynamicModule, Global, Module } from '@nestjs/common';
import { HEALTH_OPTIONS, HealthOptions, HealthService } from './health.service';
import { HealthController } from './health.controller';

@Global()
@Module({})
export class HealthModule {
  static forRoot(options: HealthOptions): DynamicModule {
    return {
      global: true,
      module: HealthModule,
      controllers: [HealthController],
      providers: [
        { provide: HEALTH_OPTIONS, useValue: options },
        HealthService,
      ],
      exports: [HealthService],
    };
  }
}
