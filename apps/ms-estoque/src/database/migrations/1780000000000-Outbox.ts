import { MigrationInterface, QueryRunner } from 'typeorm';

/** Outbox transacional (compartilhado; mesmo schema nos dois bancos). */
export class Outbox1780000000000 implements MigrationInterface {
  name = 'Outbox1780000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "outbox_messages_status_enum" AS ENUM ('PENDING', 'PROCESSING', 'PUBLISHED', 'FAILED');
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "outbox_messages" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "eventId" uuid NOT NULL,
        "routingKey" varchar NOT NULL,
        "aggregateId" varchar,
        "payload" jsonb NOT NULL,
        "correlationId" varchar,
        "occurredAt" timestamptz NOT NULL,
        "status" "outbox_messages_status_enum" NOT NULL DEFAULT 'PENDING',
        "attempts" int NOT NULL DEFAULT 0,
        "lastError" text,
        "lockedAt" timestamptz,
        "publishedAt" timestamptz,
        "nextAttemptAt" timestamptz NOT NULL DEFAULT now(),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_outbox_messages" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_outbox_messages_eventId" UNIQUE ("eventId")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_outbox_status_next" ON "outbox_messages" ("status", "nextAttemptAt")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_outbox_aggregate" ON "outbox_messages" ("routingKey", "aggregateId", "status")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS "outbox_messages"');
    await queryRunner.query(
      'DROP TYPE IF EXISTS "outbox_messages_status_enum"',
    );
  }
}
