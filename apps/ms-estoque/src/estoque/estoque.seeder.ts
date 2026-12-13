import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TipoDispositivo } from '@trackland/contracts';
import { DispositivoRepository } from './repositories/dispositivo.repository';
import { PerfilDispositivoRepository } from './repositories/perfil-dispositivo.repository';

/**
 * Perfis de demonstração usados pelos cenários k6/e2e.
 * Manter em sincronia com `k6/lib/helpers.js`.
 */
const PERFIL_FROTA_LEVE = '33333333-3333-4333-8333-333333333333';
const PERFIL_FROTA_PESADA = '44444444-4444-4444-8444-444444444444';

const TIPOS_SEMEADOS: TipoDispositivo[] = [
  TipoDispositivo.GPS,
  TipoDispositivo.SENSOR_TEMPERATURA,
  TipoDispositivo.CHIP_COMUNICACAO,
];

/**
 * Seed idempotente de desenvolvimento: perfis de monitoramento + dispositivos.
 * FROTA_PESADA exige SENSOR_PRESSAO, que não é semeado de propósito para
 * demonstrar o fluxo de indisponibilidade (OS → PENDENTE).
 */
@Injectable()
export class EstoqueSeeder implements OnApplicationBootstrap {
  private readonly logger = new Logger(EstoqueSeeder.name);

  constructor(
    private readonly config: ConfigService,
    private readonly dispositivos: DispositivoRepository,
    private readonly perfis: PerfilDispositivoRepository,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const isProduction = this.config.get('NODE_ENV') === 'production';
    if (
      this.config.get('ESTOQUE_SEED', isProduction ? 'false' : 'true') !==
      'true'
    ) {
      return;
    }

    await this.perfis.seed(PERFIL_FROTA_LEVE, [
      TipoDispositivo.GPS,
      TipoDispositivo.SENSOR_TEMPERATURA,
      TipoDispositivo.CHIP_COMUNICACAO,
    ]);
    await this.perfis.seed(PERFIL_FROTA_PESADA, [
      TipoDispositivo.GPS,
      TipoDispositivo.SENSOR_PRESSAO,
    ]);

    const porTipo = Number(this.config.get('ESTOQUE_SEED_POR_TIPO', 50));
    let criados = 0;
    for (const tipo of TIPOS_SEMEADOS) {
      for (let index = 1; index <= porTipo; index++) {
        const numeroSerie = `SEED-${tipo}-${String(index).padStart(4, '0')}`;
        const existente =
          await this.dispositivos.findByNumeroSerie(numeroSerie);
        if (existente) continue;
        await this.dispositivos.save(
          this.dispositivos.create(numeroSerie, tipo),
        );
        criados++;
      }
    }

    this.logger.log(
      `Seed de estoque concluído (${criados} dispositivo(s) criado(s), perfis ${PERFIL_FROTA_LEVE} e ${PERFIL_FROTA_PESADA})`,
    );
  }
}
