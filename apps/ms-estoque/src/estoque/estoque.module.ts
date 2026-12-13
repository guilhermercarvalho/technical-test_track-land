import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DispositivosController } from './controllers/dispositivos.controller';
import { ReservasController } from './controllers/reservas.controller';
import { OrdemServicoCanceladaConsumer } from './consumers/ordem-servico-cancelada.consumer';
import { OrdemServicoCriadaConsumer } from './consumers/ordem-servico-criada.consumer';
import { Dispositivo } from './entities/dispositivo.entity';
import { PerfilDispositivo } from './entities/perfil-dispositivo.entity';
import { Reserva } from './entities/reserva.entity';
import { EstoqueService } from './estoque.service';
import { EstoqueSeeder } from './estoque.seeder';
import { EstoqueMetricsJob } from './jobs/estoque-metrics.job';
import { ReservaExpiradaJob } from './jobs/reserva-expirada.job';
import { DispositivoRepository } from './repositories/dispositivo.repository';
import { PerfilDispositivoRepository } from './repositories/perfil-dispositivo.repository';
import { ReservaRepository } from './repositories/reserva.repository';

@Module({
  imports: [
    TypeOrmModule.forFeature([Dispositivo, Reserva, PerfilDispositivo]),
  ],
  controllers: [
    DispositivosController,
    ReservasController,
    OrdemServicoCriadaConsumer,
    OrdemServicoCanceladaConsumer,
  ],
  providers: [
    EstoqueService,
    DispositivoRepository,
    ReservaRepository,
    PerfilDispositivoRepository,
    EstoqueSeeder,
    ReservaExpiradaJob,
    EstoqueMetricsJob,
  ],
  exports: [EstoqueService],
})
export class EstoqueModule {}
