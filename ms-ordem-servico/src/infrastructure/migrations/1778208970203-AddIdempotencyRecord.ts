import { MigrationInterface, QueryRunner } from "typeorm";

export class AddIdempotencyRecord1778208970203 implements MigrationInterface {
    name = 'AddIdempotencyRecord1778208970203'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "idempotency_records" ("id" uuid NOT NULL, "eventType" character varying NOT NULL, "aggregateId" character varying NOT NULL, "processedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_9ae4e93699362b0d4e3da3dd1c2" PRIMARY KEY ("id"))`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "idempotency_records"`);
    }

}
