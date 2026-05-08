import { OrdemServicoNaoEncontradaException, StatusInvalidoException } from '@domain/exceptions/ordem-servico.exception';
import type { IOrdemServicoRepository } from '@domain/repositories/ordem-servico.repository.interface';
import { IdempotencyService } from '@domain/services/idempotency.service';
import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { DecisaoPendencia, ResponderPendenciaDto } from '../dto/responder-pendencia.dto';

@Injectable()
export class ResponderPendenciaEstoqueUseCase {
  constructor(
    @Inject('IOrdemServicoRepository')
    private readonly ordemServicoRepo: IOrdemServicoRepository,
    private readonly idempotencyService: IdempotencyService,
  ) { }

  async execute(ordemServicoId: string, dto: ResponderPendenciaDto, clienteId: string): Promise<void> {
    // 1. Bloquear acesso a OS que não pertence ao cliente
    const os = await this.ordemServicoRepo.findById(ordemServicoId);
    if (!os) {
      throw new OrdemServicoNaoEncontradaException(ordemServicoId);
    }
    if (os.clienteId !== clienteId) {
      throw new ForbiddenException('Esta Ordem de Serviço pertence a outro cliente');
    }

    // 2. Validar estado atual
    if (os.status !== 'PENDENTE_ESTOQUE') {
      throw new StatusInvalidoException(os.status, 'decisão de pendência');
    }

    // 3. Verificar idempotência
    const idempotencyKey = `DECISAO_CLIENTE:${ordemServicoId}`;
    const jaProcessado = await this.idempotencyService.isDuplicate('DECISAO_CLIENTE', ordemServicoId);
    if (jaProcessado) {
      return;
    }

    // 4. Aplicar a decisão
    if (dto.decisao === DecisaoPendencia.CANCELAR) {
      os.cancelar();
      const eventoCancelamento = os.domainEvents[0];            // OrdemServicoCancelada
      await this.ordemServicoRepo.save(os, eventoCancelamento);
    } else {
      // AGUARDAR → mantém estado PENDENTE_ESTOQUE (a re‑verificação já está ativa)
      await this.ordemServicoRepo.save(os);
    }

    // 5. Marcar como processada
    await this.idempotencyService.markAsProcessed('DECISAO_CLIENTE', ordemServicoId);
  }
}
