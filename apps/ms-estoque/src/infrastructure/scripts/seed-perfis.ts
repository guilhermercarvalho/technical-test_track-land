import dataSource from '../data-source';
import { PerfilDispositivoEntity } from '../../modules/estoque/infrastructure/persistence/perfil-dispositivo.entity';
import { TipoDispositivo } from '../../modules/estoque/domain/value-objects/tipo-dispositivo.enum';
import { randomUUID } from 'crypto';

const PERFIS = {
  FROTA_LEVE: '33d5ca9c-4ddc-427a-b796-4e52f04abbd7',
  FROTA_PESADA: '21f03b20-63ad-4364-89af-7692aa013527',
};

async function seed() {
  await dataSource.initialize();
  console.log('Conectado ao banco');

  // Spec 7 §7.3: entrypoint roda migrations+seed a cada start
  await dataSource.runMigrations();
  console.log('Migrations executadas');

  const repo = dataSource.getRepository(PerfilDispositivoEntity);

  const perfis = [
    { perfilMonitoramentoId: PERFIS.FROTA_LEVE, tipoDispositivo: TipoDispositivo.GPS },
    { perfilMonitoramentoId: PERFIS.FROTA_LEVE, tipoDispositivo: TipoDispositivo.SENSOR_TEMPERATURA },
    { perfilMonitoramentoId: PERFIS.FROTA_LEVE, tipoDispositivo: TipoDispositivo.CHIP_COMUNICACAO },
    // Spec 5 §5.7: FROTA_PESADA nunca foi semeada — causa PERFIL_NAO_MAPEADO
    { perfilMonitoramentoId: PERFIS.FROTA_PESADA, tipoDispositivo: TipoDispositivo.SENSOR_PRESSAO },
    { perfilMonitoramentoId: PERFIS.FROTA_PESADA, tipoDispositivo: TipoDispositivo.GPS },
  ];

  for (const p of perfis) {
    const exists = await repo.findOne({ where: { perfilMonitoramentoId: p.perfilMonitoramentoId, tipoDispositivo: p.tipoDispositivo } });
    if (!exists) {
      await repo.save(p);
      console.log(`Inserido: ${p.perfilMonitoramentoId} -> ${p.tipoDispositivo}`);
    }
  }

  await dataSource.destroy();
  console.log('Seed concluído');
}

seed().catch(console.error);
