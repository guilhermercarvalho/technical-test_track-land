import { LiberarReservasPorCancelamentoUseCase } from '@application/use-cases/liberar-reservas-por-cancelamento.use-case';
import { ProcessarOrdemServicoCriadaUseCase } from '@application/use-cases/processar-ordem-servico-criada.use-case';
import { IdempotencyService } from '@trackland/shared/messaging/idempotency/idempotency.service';
import { LiberarReservasPorOrdemServico } from '@domain/services/liberar-reservas.service';
import { PerfilToDispositivosService } from '@domain/services/perfil-to-dispositivos.service';
import { VerificarDisponibilidadeService } from '@domain/services/verificar-disponibilidade.service';
import { AdminGuard } from '@trackland/shared/auth/admin.guard';
import { JwtStrategy } from '@trackland/shared/auth/jwt.strategy';
import { ServiceGuard } from '@trackland/shared/auth/service.guard';
import { DispositivoController } from '@infrastructure/controllers/dispositivo.controller';
import { ReservaController } from '@infrastructure/controllers/reserva.controller';
import { DomainExceptionFilter } from '@infrastructure/filters/domain-exception.filter';
import { MetricsInterceptor } from '@trackland/shared/http/metrics.interceptor';
import { CleanIdempotencyJob } from '@infrastructure/jobs/clean-idempotency.job';
import { LiberarReservasExpiradasJob } from '@infrastructure/jobs/liberar-reservas-expiradas.job';
import { UpdateDevicesGaugeJob } from '@infrastructure/jobs/update-devices-gauge.job';
import { UpdateDlqGaugeJob } from '@infrastructure/jobs/update-dlq-gauge.job';
import { OrdemServicoCanceladaConsumer } from '@infrastructure/messaging/consumers/ordem-servico-cancelada.consumer';
import { OrdemServicoCriadaConsumer } from '@infrastructure/messaging/consumers/ordem-servico-criada.consumer';
import { MessagingModule } from '@infrastructure/messaging/messaging.module';
import { DispositivoEntity } from '@infrastructure/persistence/dispositivo.entity';
import { DispositivoRepository } from '@infrastructure/persistence/dispositivo.repository';
import { IdempotencyRecord } from '@trackland/shared/messaging/idempotency/idempotency-record.entity';
import { PerfilDispositivoEntity } from '@infrastructure/persistence/perfil-dispositivo.entity';
import { PerfilDispositivoRepository } from '@infrastructure/persistence/perfil-dispositivo.repository';
import { ReservaEntity } from '@infrastructure/persistence/reserva.entity';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      DispositivoEntity,
      ReservaEntity,
      PerfilDispositivoEntity,
      IdempotencyRecord
    ]),
    MessagingModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        secret: configService.get('JWT_SECRET'),
        signOptions: { expiresIn: '1d' },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [DispositivoController, ReservaController],
  providers: [
    {
      provide: 'IDispositivoRepository',
      useClass: DispositivoRepository
    },
    PerfilDispositivoRepository,
    VerificarDisponibilidadeService,
    PerfilToDispositivosService,
    IdempotencyService,
    ProcessarOrdemServicoCriadaUseCase,
    LiberarReservasExpiradasJob,
    LiberarReservasPorCancelamentoUseCase,
    LiberarReservasPorOrdemServico,
    OrdemServicoCriadaConsumer,
    OrdemServicoCanceladaConsumer,
    JwtStrategy,
    AdminGuard,
    ServiceGuard,
    CleanIdempotencyJob,
    UpdateDevicesGaugeJob,
    UpdateDlqGaugeJob,
    {
      provide: APP_FILTER,
      useClass: DomainExceptionFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: MetricsInterceptor,
    },
  ],
  exports: [
    'IDispositivoRepository',
    ProcessarOrdemServicoCriadaUseCase
  ]
})
export class EstoqueModule { }
