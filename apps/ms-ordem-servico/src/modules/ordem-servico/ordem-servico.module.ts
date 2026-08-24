import { ResponderPendenciaEstoqueUseCase } from '@application/use-cases/responder-pendencia-estoque.use-case';
import { OrdemServicoController } from '@infrastructure/controllers/ordem-servico.controller';
import { EstoqueDisponivelNovamenteHandler } from '@infrastructure/messaging/handlers/estoque-disponivel-novamente.handler';
import { DisponibilidadeEstoqueRecord } from '@infrastructure/persistence/disponibilidade-estoque-record.entity';
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EstoqueIndisponivelHandler } from './application/handlers/estoque-indisponivel.handler';
import { EstoqueReservadoHandler } from './application/handlers/estoque-reservado.handler';
import { AlocarOrdemServicoUseCase } from './application/use-cases/alocar-ordem-servico.use-case';
import { CriarOrdemServicoUseCase } from './application/use-cases/criar-ordem-servico.use-case';
import { MarcarPendenteEstoqueUseCase } from './application/use-cases/marcar-pendente-estoque.use-case';
import { OrdemServico } from './domain/entities/ordem-servico.entity';
import { IdempotencyService } from '@trackland/shared/messaging/idempotency/idempotency.service';
import { EstoqueEventConsumer } from './infrastructure/messaging/estoque-event.consumer';
import { EstoqueReverificacaoJob } from './infrastructure/messaging/estoque-reverificacao.job';
import { IdempotencyRecord } from '@trackland/shared/messaging/idempotency/idempotency-record.entity';
import { OrdemServicoRepository } from './infrastructure/persistence/ordem-servico.repository';
import { OutboxMessage } from '@trackland/shared/messaging/outbox/outbox-message.entity';
import { StubClienteService } from './infrastructure/services/stub-cliente.service';
import { StubPerfilMonitoramentoService } from './infrastructure/services/stub-perfil-monitoramento.service';
import { StubVeiculoService } from './infrastructure/services/stub-veiculo.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      OrdemServico,
      OutboxMessage,
      IdempotencyRecord,
      DisponibilidadeEstoqueRecord
    ]),
  ],
  providers: [
    OrdemServicoRepository,
    { provide: 'IOrdemServicoRepository', useExisting: OrdemServicoRepository },
    CriarOrdemServicoUseCase,
    AlocarOrdemServicoUseCase,
    MarcarPendenteEstoqueUseCase,
    IdempotencyService,
    EstoqueReservadoHandler,
    EstoqueIndisponivelHandler,
    EstoqueDisponivelNovamenteHandler,
    EstoqueEventConsumer,
    EstoqueReverificacaoJob,
    ResponderPendenciaEstoqueUseCase,
    { provide: 'IClienteService', useClass: StubClienteService },
    { provide: 'IVeiculoService', useClass: StubVeiculoService },
    { provide: 'IPerfilMonitoramentoService', useClass: StubPerfilMonitoramentoService },
  ],
  controllers: [
    OrdemServicoController
  ],
  exports: [
    'IOrdemServicoRepository',
    CriarOrdemServicoUseCase,
    AlocarOrdemServicoUseCase,
    MarcarPendenteEstoqueUseCase,
  ],
})
export class OrdemServicoModule { }
