import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * F3 (Spec 5 §5.3/§5.7):
 * - SENSOR_PRESSAO nos enums de dispositivo e de perfil;
 * - UNIQUE (eventType, aggregateId) em idempotency_records — o claim atômico
 *   depende da violação 23505;
 * - índice único de mapeamento perfil→tipo (dedupe do seed + lookup).
 */
export class F3EstoqueFixes1780000000000 implements MigrationInterface {
  name = 'F3EstoqueFixes1780000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."dispositivo_tipo_enum" ADD VALUE IF NOT EXISTS 'SENSOR_PRESSAO' AFTER 'CHIP_COMUNICACAO'`,
    );
    await queryRunner.query(
      `ALTER TYPE "public"."perfil_dispositivo_tipodispositivo_enum" ADD VALUE IF NOT EXISTS 'SENSOR_PRESSAO' AFTER 'CHIP_COMUNICACAO'`,
    );
    // M3: sem essa constraint, claim() nunca detecta duplicidade no ms-estoque
    await queryRunner.query(
      `ALTER TABLE "idempotency_records" ADD CONSTRAINT "UQ_idempotency_event_aggregate" UNIQUE ("eventType", "aggregateId")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_perfil_dispositivo_perfil_tipo" ON "perfil_dispositivo" ("perfil_monitoramento_id", "tipoDispositivo")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // DROP VALUE não existe no Postgres; recriação completa dos tipos seria
    // destrutiva — down é no-op para os enums.
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_perfil_dispositivo_perfil_tipo"`,
    );
    await queryRunner.query(
      `ALTER TABLE "idempotency_records" DROP CONSTRAINT IF EXISTS "UQ_idempotency_event_aggregate"`,
    );
  }
}
