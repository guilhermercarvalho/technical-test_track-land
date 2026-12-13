import { Controller, Get } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { HealthService } from './health.service';

@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  /** Healthcheck agregado (usado pelo docker-compose). */
  @Get()
  @SkipThrottle()
  check() {
    return this.health.liveness();
  }

  /** Liveness probe: processo vivo, sem dependências. */
  @Get('live')
  @SkipThrottle()
  live() {
    return this.health.liveness();
  }

  /** Readiness probe: banco + broker acessíveis. */
  @Get('ready')
  @SkipThrottle()
  ready() {
    return this.health.readiness();
  }
}
