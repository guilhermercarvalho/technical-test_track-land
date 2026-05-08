import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { OrdemServico } from './domain/entities/ordem-servico.entity';
import { OutboxMessage } from './infrastructure/persistence/outbox-message.entity';
import { OrdemServicoRepository } from './infrastructure/persistence/ordem-servico.repository';

@Module({
  imports: [TypeOrmModule.forFeature([OrdemServico, OutboxMessage])],
  providers: [
    OrdemServicoRepository,
    {
      provide: 'IOrdemServicoRepository',
      useExisting: OrdemServicoRepository,
    },
  ],
  exports: ['IOrdemServicoRepository'],
})
export class OrdemServicoModule { }
