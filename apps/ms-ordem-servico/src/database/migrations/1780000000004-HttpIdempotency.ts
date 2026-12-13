import { MigrationInterface, QueryRunner } from 'typeorm';

export class HttpIdempotency1780000000004 implements MigrationInterface {
  name = 'HttpIdempotency1780000000004';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "http_idempotency_status_enum" AS ENUM ('PENDING', 'COMPLETED');
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "http_idempotency" (
        "key" varchar NOT NULL,
        "requestHash" varchar NOT NULL,
        "status" "http_idempotency_status_enum" NOT NULL DEFAULT 'PENDING',
        "responseStatus" int,
        "responseBody" jsonb,
        "expiresAt" timestamptz NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_http_idempotency" PRIMARY KEY ("key")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_http_idempotency_expires" ON "http_idempotency" ("expiresAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS "http_idempotency"');
    await queryRunner.query(
      'DROP TYPE IF EXISTS "http_idempotency_status_enum"',
    );
  }
}
