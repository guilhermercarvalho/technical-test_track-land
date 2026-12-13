import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Schema inicial do ms-estoque.
 * Idempotente para permitir reexecução em volumes criados por versões
 * anteriores (synchronize) sem quebrar o boot do serviço.
 */
export class Init1760000000000 implements MigrationInterface {
  name = 'Init1760000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE EXTENSION IF NOT EXISTS "pgcrypto"');

    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "dispositivos_tipo_enum" AS ENUM ('GPS', 'SENSOR_TEMPERATURA', 'CHIP_COMUNICACAO', 'SENSOR_PRESSAO');
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "dispositivos_status_enum" AS ENUM ('DISPONIVEL', 'RESERVADO', 'INSTALADO', 'INATIVO');
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "reservas_status_enum" AS ENUM ('ATIVA', 'LIBERADA', 'EXPIRADA');
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "perfil_dispositivo_tipoDispositivo_enum" AS ENUM ('GPS', 'SENSOR_TEMPERATURA', 'CHIP_COMUNICACAO', 'SENSOR_PRESSAO');
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "dispositivos" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "numeroSerie" varchar NOT NULL,
        "tipo" "dispositivos_tipo_enum" NOT NULL,
        "status" "dispositivos_status_enum" NOT NULL DEFAULT 'DISPONIVEL',
        "especificacoes" jsonb,
        "criadoEm" timestamptz NOT NULL DEFAULT now(),
        "atualizadoEm" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_dispositivos" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_dispositivos_numeroSerie" UNIQUE ("numeroSerie")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_dispositivos_status_tipo" ON "dispositivos" ("status", "tipo")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "reservas" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "dispositivoId" uuid NOT NULL,
        "ordemServicoId" uuid NOT NULL,
        "status" "reservas_status_enum" NOT NULL DEFAULT 'ATIVA',
        "expiraEm" timestamptz NOT NULL,
        "liberadoEm" timestamptz,
        "criadoEm" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_reservas" PRIMARY KEY ("id"),
        CONSTRAINT "FK_reservas_dispositivo" FOREIGN KEY ("dispositivoId")
          REFERENCES "dispositivos" ("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_reservas_ordemServicoId" ON "reservas" ("ordemServicoId")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_reservas_dispositivo_ativa" ON "reservas" ("dispositivoId") WHERE "status" = 'ATIVA'`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "perfil_dispositivo" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "perfilMonitoramentoId" uuid NOT NULL,
        "tipoDispositivo" "perfil_dispositivo_tipoDispositivo_enum" NOT NULL,
        CONSTRAINT "PK_perfil_dispositivo" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_perfil_dispositivo" UNIQUE ("perfilMonitoramentoId", "tipoDispositivo")
      )
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "message_idempotency" (
        "eventId" varchar NOT NULL,
        "eventType" varchar NOT NULL,
        "processadoEm" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_message_idempotency" PRIMARY KEY ("eventId")
      )
    `);
    await queryRunner.query(
      `ALTER TABLE "message_idempotency" ALTER COLUMN "processadoEm" TYPE timestamptz USING "processadoEm" AT TIME ZONE 'UTC'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS "message_idempotency"');
    await queryRunner.query('DROP TABLE IF EXISTS "perfil_dispositivo"');
    await queryRunner.query('DROP TABLE IF EXISTS "reservas"');
    await queryRunner.query('DROP TABLE IF EXISTS "dispositivos"');
    await queryRunner.query(
      'DROP TYPE IF EXISTS "perfil_dispositivo_tipoDispositivo_enum"',
    );
    await queryRunner.query('DROP TYPE IF EXISTS "reservas_status_enum"');
    await queryRunner.query('DROP TYPE IF EXISTS "dispositivos_status_enum"');
    await queryRunner.query('DROP TYPE IF EXISTS "dispositivos_tipo_enum"');
  }
}
