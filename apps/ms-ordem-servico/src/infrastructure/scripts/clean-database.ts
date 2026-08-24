import dataSource from '../../infrastructure/data-source';

async function clean() {
  // Conecta ao banco
  await dataSource.initialize();
  console.log('📦 Banco conectado.');

  const queryRunner = dataSource.createQueryRunner();

  try {
    // Obtém todas as entidades registradas no DataSource
    const entities = dataSource.entityMetadatas;

    for (const entity of entities) {
      const tableName = entity.tableName;
      await queryRunner.query(
        `TRUNCATE TABLE "${tableName}" RESTART IDENTITY CASCADE;`,
      );
      console.log(`🗑️ Tabela "${tableName}" limpa.`);
    }

    console.log('✅ Banco de dados limpo com sucesso.');
  } catch (error) {
    console.error('❌ Erro ao limpar o banco:', error);
    throw error;
  } finally {
    // Libera o queryRunner e fecha a conexão
    await queryRunner.release();
    await dataSource.destroy();
    console.log('🔌 Conexão encerrada.');
  }
}

clean().catch((err) => {
  console.error('❌ Erro durante a limpeza:', err);
  process.exit(1);
});
