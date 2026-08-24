import { MigrationInterface, QueryRunner } from "typeorm";

export class AddRoutingKey1779398548868 implements MigrationInterface {
    name = 'AddRoutingKey1779398548868'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "outbox_message" ADD "routingKey" character varying NOT NULL DEFAULT ''`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "outbox_message" DROP COLUMN "routingKey"`);
    }

}
