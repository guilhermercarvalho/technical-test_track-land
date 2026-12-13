import { MigrationInterface, QueryRunner } from 'typeorm';

export class UserRbac1780000000002 implements MigrationInterface {
  name = 'UserRbac1780000000002';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      DO $$ BEGIN
        CREATE TYPE "users_role_enum" AS ENUM ('ADMIN', 'CLIENTE');
      EXCEPTION WHEN duplicate_object THEN NULL;
      END $$;
    `);
    await queryRunner.query(
      `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "role" "users_role_enum" NOT NULL DEFAULT 'CLIENTE'`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "clienteId" varchar`,
    );
    await queryRunner.query(
      `UPDATE "users" SET "role" = 'ADMIN' WHERE "isAdmin" = true`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_users_clienteId" ON "users" ("clienteId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX IF EXISTS "IDX_users_clienteId"');
    await queryRunner.query(
      'ALTER TABLE "users" DROP COLUMN IF EXISTS "clienteId"',
    );
    await queryRunner.query('ALTER TABLE "users" DROP COLUMN IF EXISTS "role"');
    await queryRunner.query('DROP TYPE IF EXISTS "users_role_enum"');
  }
}
