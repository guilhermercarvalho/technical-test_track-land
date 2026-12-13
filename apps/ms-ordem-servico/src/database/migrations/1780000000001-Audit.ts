import { MigrationInterface, QueryRunner } from 'typeorm';

export class Audit1780000000001 implements MigrationInterface {
  name = 'Audit1780000000001';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "audit_logs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "actorId" varchar,
        "actorUsername" varchar,
        "action" varchar NOT NULL,
        "resourceType" varchar NOT NULL,
        "resourceId" varchar,
        "metadata" jsonb,
        "ip" varchar,
        "correlationId" varchar,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_audit_logs" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_audit_created" ON "audit_logs" ("createdAt")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_audit_resource" ON "audit_logs" ("resourceType", "resourceId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS "audit_logs"');
  }
}
