import { NotFoundException } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  EstoqueIndisponivelEvent,
  EstoqueReservadoEvent,
  ROUTING_KEYS,
} from '@trackland/contracts';
import { EstoqueEventConsumer } from './estoque-event.consumer';
import { OrdensService } from './ordens.service';
import { IdempotencyService } from '@trackland/shared';

describe('EstoqueEventConsumer', () => {
  let consumer: EstoqueEventConsumer;
  let dataSource: { transaction: jest.Mock };
  let ordens: { alocarIn: jest.Mock; marcarPendenteIn: jest.Mock };
  let idempotency: { markProcessed: jest.Mock };

  const manager = {} as EntityManager;

  const envelopeReservado = {
    eventId: 'ev-1',
    eventType: ROUTING_KEYS.ESTOQUE_RESERVADO,
    occurredAt: new Date().toISOString(),
    payload: {
      ordemServicoId: 'os-1',
      dispositivosReservados: [{ numeroSerie: 'S1', tipo: 'GPS' }],
    },
  };

  const envelopeIndisponivel = {
    eventId: 'ev-2',
    eventType: ROUTING_KEYS.ESTOQUE_INDISPONIVEL,
    occurredAt: new Date().toISOString(),
    payload: {
      ordemServicoId: 'os-1',
      motivo: 'ESTOQUE_INSUFICIENTE' as const,
      dispositivosFaltantes: [],
    },
  };

  beforeEach(() => {
    dataSource = {
      transaction: jest.fn(async (cb: (m: EntityManager) => Promise<unknown>) =>
        cb(manager),
      ),
    };
    ordens = { alocarIn: jest.fn(), marcarPendenteIn: jest.fn() };
    idempotency = { markProcessed: jest.fn() };
    consumer = new EstoqueEventConsumer(
      dataSource as unknown as DataSource,
      ordens as unknown as OrdensService,
      idempotency as unknown as IdempotencyService,
    );
  });

  describe('onReservado', () => {
    it('aplica ALOCADA de forma idempotente dentro da mesma transação', async () => {
      idempotency.markProcessed.mockResolvedValueOnce(true);

      await consumer.onReservado(envelopeReservado);

      expect(dataSource.transaction).toHaveBeenCalledTimes(1);
      expect(idempotency.markProcessed).toHaveBeenCalledWith(
        manager,
        'ev-1',
        ROUTING_KEYS.ESTOQUE_RESERVADO,
      );
      expect(ordens.alocarIn).toHaveBeenCalledWith(
        manager,
        'os-1',
        envelopeReservado.payload.dispositivosReservados,
      );
    });

    it('ignora evento duplicado sem aplicar efeito', async () => {
      idempotency.markProcessed.mockResolvedValueOnce(false);

      await consumer.onReservado(envelopeReservado);

      expect(ordens.alocarIn).not.toHaveBeenCalled();
    });

    it('ignora envelope sem ordemServicoId', async () => {
      await consumer.onReservado({
        ...envelopeReservado,
        payload: {} as EstoqueReservadoEvent,
      });
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('ignora envelope com eventType inesperado', async () => {
      await consumer.onReservado({
        ...envelopeReservado,
        eventType: ROUTING_KEYS.ORDEM_CRIADA,
      });
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('não propaga NotFoundException (OS inexistente é descartada)', async () => {
      idempotency.markProcessed.mockResolvedValueOnce(true);
      ordens.alocarIn.mockRejectedValueOnce(new NotFoundException('sumiu'));

      await expect(
        consumer.onReservado(envelopeReservado),
      ).resolves.toBeUndefined();
    });

    it('propaga erro transitório para o broker', async () => {
      idempotency.markProcessed.mockResolvedValueOnce(true);
      ordens.alocarIn.mockRejectedValueOnce(new Error('db down'));

      await expect(consumer.onReservado(envelopeReservado)).rejects.toThrow(
        'db down',
      );
    });
  });

  describe('onIndisponivel', () => {
    it('aplica PENDENTE de forma idempotente dentro da mesma transação', async () => {
      idempotency.markProcessed.mockResolvedValueOnce(true);

      await consumer.onIndisponivel(envelopeIndisponivel);

      expect(idempotency.markProcessed).toHaveBeenCalledWith(
        manager,
        'ev-2',
        ROUTING_KEYS.ESTOQUE_INDISPONIVEL,
      );
      expect(ordens.marcarPendenteIn).toHaveBeenCalledWith(
        manager,
        'os-1',
        'ESTOQUE_INSUFICIENTE',
      );
    });

    it('ignora evento duplicado sem aplicar efeito', async () => {
      idempotency.markProcessed.mockResolvedValueOnce(false);

      await consumer.onIndisponivel(envelopeIndisponivel);

      expect(ordens.marcarPendenteIn).not.toHaveBeenCalled();
    });

    it('ignora envelope sem ordemServicoId', async () => {
      await consumer.onIndisponivel({
        ...envelopeIndisponivel,
        payload: {} as EstoqueIndisponivelEvent,
      });
      expect(dataSource.transaction).not.toHaveBeenCalled();
    });

    it('encaminha motivo RESERVA_EXPIRADA ao service', async () => {
      idempotency.markProcessed.mockResolvedValueOnce(true);

      await consumer.onIndisponivel({
        ...envelopeIndisponivel,
        payload: {
          ordemServicoId: 'os-1',
          motivo: 'RESERVA_EXPIRADA',
          dispositivosFaltantes: [],
        },
      });

      expect(ordens.marcarPendenteIn).toHaveBeenCalledWith(
        manager,
        'os-1',
        'RESERVA_EXPIRADA',
      );
    });

    it('propaga erro transitório para o broker', async () => {
      idempotency.markProcessed.mockResolvedValueOnce(true);
      ordens.marcarPendenteIn.mockRejectedValueOnce(new Error('db down'));

      await expect(
        consumer.onIndisponivel(envelopeIndisponivel),
      ).rejects.toThrow('db down');
    });
  });
});
