import { AdminGuard } from '@trackland/shared/auth/admin.guard';
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { InjectEntityManager } from '@nestjs/typeorm';
import { EntityManager } from 'typeorm';
import { FiltroReservaDto } from '../../application/dto/filtro-reserva.dto';
import { DomainException } from '../../domain/exceptions/estoque.exception';
import { EstoqueDisponivelNovamentePublisher } from '../messaging/estoque-disponivel.publisher';
import { DispositivoRepository } from '../persistence/dispositivo.repository';
import { ReservaEntity } from '../persistence/reserva.entity';

@ApiTags('reservas')
@Controller('reservas')
@UseGuards(AuthGuard('jwt'), AdminGuard)
@ApiBearerAuth()
export class ReservaController {
  constructor(
    @InjectEntityManager() private readonly em: EntityManager,
    @Inject('IDispositivoRepository') private readonly dispositivoRepo: DispositivoRepository,
    private readonly disponivelPublisher: EstoqueDisponivelNovamentePublisher,
  ) { }

  @Get()
  @ApiOperation({ summary: 'Listar reservas (admin) – opcionalmente filtrar por OS' })
  @ApiResponse({ status: 200, description: 'Lista de reservas' })
  async listar(@Query() filtros: FiltroReservaDto) {
    const query = this.em
      .createQueryBuilder(ReservaEntity, 'r')
      .leftJoinAndSelect('r.dispositivo', 'd');

    if (filtros.ordemServicoId) {
      query.andWhere('r.ordemServicoId = :osId', { osId: filtros.ordemServicoId });
    }

    const reservas = await query.getMany();
    return reservas.map((r) => ({
      id: r.id,
      dispositivoId: r.dispositivoId,
      ordemServicoId: r.ordemServicoId,
      dataReserva: r.dataReserva,
      expiraEm: r.expiraEm,
      dispositivo: {
        id: r.dispositivo.id,
        tipo: r.dispositivo.tipo,
        numeroSerie: r.dispositivo.numeroSerie,
        status: r.dispositivo.status,
      },
    }));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Cancelar reserva manualmente (admin) – libera o dispositivo' })
  @ApiResponse({ status: 204, description: 'Reserva cancelada' })
  @ApiResponse({ status: 404, description: 'Reserva não encontrada' })
  async cancelar(@Param('id') id: string) {
    // M7 (Spec 5 §5.6): publica DEPOIS do commit — sem evento fantasma em rollback
    let publicarAposCommit: { ordemServicoId: string; serial: string } | null = null;

    await this.em.transaction(async (manager) => {
      const reserva = await manager.findOne(ReservaEntity, {
        where: { id },
        relations: ['dispositivo'],
      });
      if (!reserva) {
        throw new DomainException('Reserva não encontrada');
      }

      // Liberar dispositivo
      const dispositivo = await this.dispositivoRepo.findById(reserva.dispositivoId);
      if (!dispositivo) {
        throw new DomainException('Dispositivo associado não encontrado');
      }
      dispositivo.liberar();

      // Persistir alterações
      const dispositivoEntity = reserva.dispositivo;
      dispositivoEntity.status = dispositivo.status;
      dispositivoEntity.updatedAt = dispositivo.updatedAt;
      await manager.save(dispositivoEntity);

      // Remover reserva
      await manager.delete(ReservaEntity, { id });

      publicarAposCommit = {
        ordemServicoId: reserva.ordemServicoId,
        serial: dispositivo.numeroSerie.getValue(),
      };
    });

    if (publicarAposCommit) {
      const { ordemServicoId, serial } = publicarAposCommit;
      await this.disponivelPublisher.publish(ordemServicoId, [serial]);
    }
  }
}
