import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Schema inicial do ms-ordem-servico.
 *
 * Idempotente por design: além de bancos novos, também converge bancos que
 * foram criados por `synchronize` em versões anteriores do projeto (evita
 * "type already exists" ao subir o stack com volume existente).
 */
export class Init1760000000000 implements MigrationInterface {
  name = 'Init1760000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE EXTENSION IF NOT EXISTS "pgcrypto"');

    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "ordens_servico_status_enum" AS ENUM ('CRIADA', 'PENDENTE', 'ALOCADA', 'CANCELADA');
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "ordens_servico" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "clienteId" varchar NOT NULL,
        "veiculoId" varchar NOT NULL,
        "perfilMonitoramentoId" varchar NOT NULL,
        "status" "ordens_servico_status_enum" NOT NULL DEFAULT 'CRIADA',
        "dispositivosReservados" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "criadoEm" timestamptz NOT NULL DEFAULT now(),
        "atualizadoEm" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_ordens_servico" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `ALTER TABLE "ordens_servico" ADD COLUMN IF NOT EXISTS "dispositivosReservados" jsonb NOT NULL DEFAULT '[]'::jsonb`,
    );
    await queryRunner.query(
      `ALTER TABLE "ordens_servico" ALTER COLUMN "criadoEm" TYPE timestamptz USING "criadoEm" AT TIME ZONE 'UTC'`,
    );
    await queryRunner.query(
      `ALTER TABLE "ordens_servico" ALTER COLUMN "atualizadoEm" TYPE timestamptz USING "atualizadoEm" AT TIME ZONE 'UTC'`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_ordens_servico_status" ON "ordens_servico" ("status")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "users" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "username" varchar NOT NULL,
        "passwordHash" varchar NOT NULL,
        "isAdmin" boolean NOT NULL DEFAULT false,
        CONSTRAINT "PK_users" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_users_username" UNIQUE ("username")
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
    await queryRunner.query('DROP TABLE IF EXISTS "users"');
    await queryRunner.query('DROP TABLE IF EXISTS "ordens_servico"');
    await queryRunner.query('DROP TYPE IF EXISTS "ordens_servico_status_enum"');
  }
}
