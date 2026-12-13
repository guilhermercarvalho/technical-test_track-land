import { randomUUID } from 'node:crypto';
import {
  PostgreSqlContainer,
  StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { DataSource } from 'typeorm';
import {
  StatusDispositivo,
  StatusReserva,
  TipoDispositivo,
} from '@trackland/contracts';
import { Dispositivo } from '../src/estoque/entities/dispositivo.entity';
import { PerfilDispositivo } from '../src/estoque/entities/perfil-dispositivo.entity';
import { Reserva } from '../src/estoque/entities/reserva.entity';
import { EstoqueService } from '../src/estoque/estoque.service';
import { DispositivoRepository } from '../src/estoque/repositories/dispositivo.repository';
import { PerfilDispositivoRepository } from '../src/estoque/repositories/perfil-dispositivo.repository';
import { ReservaRepository } from '../src/estoque/repositories/reserva.repository';

/**
 * Teste de integração real com PostgreSQL via Testcontainers.
 * O container é descartado ao final; não depende de infraestrutura local.
 */
describe('Reserva de estoque (integração com Testcontainers)', () => {
  const perfilMonitoramentoId = randomUUID();
  let container: StartedPostgreSqlContainer;
  let dataSource: DataSource;
  let service: EstoqueService;

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:16-alpine')
      .withDatabase('trackland_test')
      .withUsername('dev')
      .withPassword('dev-pass')
      .start();

    dataSource = new DataSource({
      type: 'postgres',
      url: container.getConnectionUri(),
      entities: [Dispositivo, Reserva, PerfilDispositivo],
      synchronize: true,
      dropSchema: true,
    });
    await dataSource.initialize();

    service = new EstoqueService(
      new DispositivoRepository(dataSource.getRepository(Dispositivo)),
      new ReservaRepository(dataSource.getRepository(Reserva)),
      new PerfilDispositivoRepository(
        dataSource.getRepository(PerfilDispositivo),
      ),
    );
  }, 120_000);

  beforeEach(async () => {
    await dataSource.getRepository(Reserva).createQueryBuilder().delete().execute();
    await dataSource
      .getRepository(Dispositivo)
      .createQueryBuilder()
      .delete()
      .execute();

    await new PerfilDispositivoRepository(
      dataSource.getRepository(PerfilDispositivo),
    ).seed(perfilMonitoramentoId, [TipoDispositivo.GPS]);

    const dispositivos = Array.from({ length: 4 }, (_, index) =>
      Dispositivo.criar(`IT-GPS-${index + 1}`, TipoDispositivo.GPS),
    );
    await dataSource.getRepository(Dispositivo).save(dispositivos);
  });

  afterAll(async () => {
    await dataSource?.destroy();
    await container?.stop();
  }, 60_000);

  it('duas OS concorrentes não recebem o mesmo dispositivo', async () => {
    const os1 = randomUUID();
    const os2 = randomUUID();

    const [r1, r2] = await Promise.all([
      dataSource.transaction((manager) =>
        service.reservar(manager, os1, perfilMonitoramentoId),
      ),
      dataSource.transaction((manager) =>
        service.reservar(manager, os2, perfilMonitoramentoId),
      ),
    ]);

    expect(r1.tipo).toBe('reservado');
    expect(r2.tipo).toBe('reservado');
    if (r1.tipo === 'reservado' && r2.tipo === 'reservado') {
      const seriais1 = r1.dispositivos.map((d) => d.numeroSerie);
      const seriais2 = r2.dispositivos.map((d) => d.numeroSerie);
      expect(seriais1).toHaveLength(1);
      expect(seriais2).toHaveLength(1);
      expect(seriais1).not.toEqual(seriais2);
    }

    const ativas = await dataSource.getRepository(Reserva).count({
      where: { status: StatusReserva.ATIVA },
    });
    expect(ativas).toBe(2);
  });

  it('eventos concorrentes para a MESMA OS não duplicam reservas', async () => {
    const os = randomUUID();

    const [r1, r2] = await Promise.all([
      dataSource.transaction((manager) =>
        service.reservar(manager, os, perfilMonitoramentoId),
      ),
      dataSource.transaction((manager) =>
        service.reservar(manager, os, perfilMonitoramentoId),
      ),
    ]);

    expect(r1.tipo).toBe('reservado');
    expect(r2.tipo).toBe('reservado');

    const reservas = await dataSource.getRepository(Reserva).find({
      where: { ordemServicoId: os, status: StatusReserva.ATIVA },
    });
    expect(reservas).toHaveLength(1);

    const dispositivo = await dataSource
      .getRepository(Dispositivo)
      .findOneByOrFail({
        id: reservas[0].dispositivoId,
      });
    expect(dispositivo.status).toBe(StatusDispositivo.RESERVADO);
  });
});
