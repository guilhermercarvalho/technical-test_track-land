import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * F3:
 * - updatedAt em outbox_message (Spec 4 §4.2, reaper de mensagens órfãs);
 * - flag processado em disponibilidade_estoque_records (Spec 4 §4.7, E5).
 */
export class F3OsFixes1780000000000 implements MigrationInterface {
  name = 'F3OsFixes1780000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "outbox_message" ADD "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()`,
    );
    await queryRunner.query(
      `ALTER TABLE "disponibilidade_estoque_records" ADD IF NOT EXISTS "processado" boolean NOT NULL DEFAULT false`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "disponibilidade_estoque_records" DROP COLUMN IF EXISTS "processado"`,
    );
    await queryRunner.query(`ALTER TABLE "outbox_message" DROP COLUMN "updatedAt"`);
  }
}
