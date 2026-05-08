import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateDisponibilidadeEstoqueRecord1778258066274 implements MigrationInterface {
  name = 'CreateDisponibilidadeEstoqueRecord1778258066274'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "disponibilidade_estoque_records" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "ordemServicoId" uuid NOT NULL,
        "dataHora" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_d743fd281fd26c640fb322f1c60" PRIMARY KEY ("id")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "disponibilidade_estoque_records"`);
  }

}
