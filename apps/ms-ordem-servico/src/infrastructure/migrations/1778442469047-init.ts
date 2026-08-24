import { MigrationInterface, QueryRunner } from "typeorm";

export class Init1778442469047 implements MigrationInterface {
    name = 'Init1778442469047'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "users" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "username" character varying NOT NULL, "passwordHash" character varying NOT NULL, "clientId" uuid NOT NULL, CONSTRAINT "UQ_fe0bb3f6520ee0469504521e710" UNIQUE ("username"), CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."outbox_message_status_enum" AS ENUM('pending', 'processing', 'published', 'failed')`);
        await queryRunner.query(`CREATE TABLE "outbox_message" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "type" character varying NOT NULL, "payload" jsonb NOT NULL, "status" "public"."outbox_message_status_enum" NOT NULL DEFAULT 'pending', "attemptCount" integer NOT NULL DEFAULT '0', "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_2f36ee5236f2793f3e7bd554589" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "idempotency_records" ("id" uuid NOT NULL, "eventType" character varying NOT NULL, "aggregateId" character varying NOT NULL, "processedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_2d27902d275c38cf5cbd0b90f73" UNIQUE ("eventType", "aggregateId"), CONSTRAINT "PK_9ae4e93699362b0d4e3da3dd1c2" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "disponibilidade_estoque_records" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "ordemServicoId" uuid NOT NULL, "dataHora" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_d743fd281fd26c640fb322f1c60" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."ordem_servico_status_enum" AS ENUM('CRIADA', 'ALOCADA', 'PENDENTE_ESTOQUE', 'CANCELADA')`);
        await queryRunner.query(`CREATE TABLE "ordem_servico" ("id" uuid NOT NULL, "clienteId" uuid NOT NULL, "veiculoId" uuid NOT NULL, "perfilMonitoramentoId" uuid NOT NULL, "status" "public"."ordem_servico_status_enum" NOT NULL DEFAULT 'CRIADA', "dataCriacao" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_dccd3809fd45d6946c6a999318c" PRIMARY KEY ("id"))`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE "ordem_servico"`);
        await queryRunner.query(`DROP TYPE "public"."ordem_servico_status_enum"`);
        await queryRunner.query(`DROP TABLE "disponibilidade_estoque_records"`);
        await queryRunner.query(`DROP TABLE "idempotency_records"`);
        await queryRunner.query(`DROP TABLE "outbox_message"`);
        await queryRunner.query(`DROP TYPE "public"."outbox_message_status_enum"`);
        await queryRunner.query(`DROP TABLE "users"`);
    }

}
