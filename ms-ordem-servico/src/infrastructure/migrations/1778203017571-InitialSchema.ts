import { MigrationInterface, QueryRunner } from "typeorm";

export class InitialSchema1778203017571 implements MigrationInterface {
    name = 'InitialSchema1778203017571'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."outbox_message_status_enum" AS ENUM('pending', 'published', 'failed')`);
        await queryRunner.query(`CREATE TABLE "outbox_message" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "type" character varying NOT NULL, "payload" jsonb NOT NULL, "status" "public"."outbox_message_status_enum" NOT NULL DEFAULT 'pending', "attemptCount" integer NOT NULL DEFAULT '0', "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_2f36ee5236f2793f3e7bd554589" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."ordem_servico_status_enum" AS ENUM('CRIADA', 'ALOCADA', 'PENDENTE_ESTOQUE', 'CANCELADA')`);
        await queryRunner.query(`CREATE TABLE "ordem_servico" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "clienteId" uuid NOT NULL, "veiculoId" uuid NOT NULL, "perfilMonitoramentoId" uuid NOT NULL, "status" "public"."ordem_servico_status_enum" NOT NULL DEFAULT 'CRIADA', "dataCriacao" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_dccd3809fd45d6946c6a999318c" PRIMARY KEY ("id"))`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "ordem_servico"`);
        await queryRunner.query(`DROP TYPE "public"."ordem_servico_status_enum"`);
        await queryRunner.query(`DROP TABLE "outbox_message"`);
        await queryRunner.query(`DROP TYPE "public"."outbox_message_status_enum"`);
    }

}
