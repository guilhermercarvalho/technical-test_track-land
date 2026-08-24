import { MigrationInterface, QueryRunner } from "typeorm";

export class Init1779587742298 implements MigrationInterface {
    name = 'Init1779587742298'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."dispositivo_tipo_enum" AS ENUM('GPS', 'SENSOR_TEMPERATURA', 'CHIP_COMUNICACAO')`);
        await queryRunner.query(`CREATE TYPE "public"."dispositivo_status_enum" AS ENUM('DISPONIVEL', 'RESERVADO', 'INSTALADO', 'INATIVO')`);
        await queryRunner.query(`CREATE TABLE "dispositivo" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "tipo" "public"."dispositivo_tipo_enum" NOT NULL, "numeroSerie" character varying NOT NULL, "status" "public"."dispositivo_status_enum" NOT NULL DEFAULT 'DISPONIVEL', "especificacoes" jsonb, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_1c2c74594f33d19f6b4401e3fde" UNIQUE ("numeroSerie"), CONSTRAINT "PK_86bfbecafb42ad256f14c64e38c" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "reserva" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "dispositivoId" uuid NOT NULL, "ordemServicoId" uuid NOT NULL, "dataReserva" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "expiraEm" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_37909c9a3ea6a72ee6f21b16129" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TYPE "public"."perfil_dispositivo_tipodispositivo_enum" AS ENUM('GPS', 'SENSOR_TEMPERATURA', 'CHIP_COMUNICACAO')`);
        await queryRunner.query(`CREATE TABLE "perfil_dispositivo" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "perfil_monitoramento_id" uuid NOT NULL, "tipoDispositivo" "public"."perfil_dispositivo_tipodispositivo_enum" NOT NULL, CONSTRAINT "PK_47d42e4a6e7f4596253441cf421" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "idempotency_records" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "eventType" character varying NOT NULL, "aggregateId" character varying NOT NULL, "processedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_9ae4e93699362b0d4e3da3dd1c2" PRIMARY KEY ("id"))`);
        await queryRunner.query(`ALTER TABLE "reserva" ADD CONSTRAINT "FK_72bc5a36e6f5f2870b112b6c00b" FOREIGN KEY ("dispositivoId") REFERENCES "dispositivo"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "reserva" DROP CONSTRAINT "FK_72bc5a36e6f5f2870b112b6c00b"`);
        await queryRunner.query(`DROP TABLE "idempotency_records"`);
        await queryRunner.query(`DROP TABLE "perfil_dispositivo"`);
        await queryRunner.query(`DROP TYPE "public"."perfil_dispositivo_tipodispositivo_enum"`);
        await queryRunner.query(`DROP TABLE "reserva"`);
        await queryRunner.query(`DROP TABLE "dispositivo"`);
        await queryRunner.query(`DROP TYPE "public"."dispositivo_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."dispositivo_tipo_enum"`);
    }

}
