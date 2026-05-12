import * as bcrypt from 'bcrypt';
import dataSource from '../../infrastructure/data-source';
import { User } from '../../modules/auth/user.entity';

async function seed() {
  // 1. Conecta ao banco
  await dataSource.initialize();
  console.log('📦 Banco conectado.');

  // 2. Executa migrations (garante tabelas atualizadas)
  await dataSource.runMigrations();
  console.log('✅ Migrations executadas.');

  const userRepo = dataSource.getRepository(User);
  const defaultUsername = 'cliente1';
  const defaultPassword = '123456';
  const defaultClientId = '550e8400-e29b-41d4-a716-446655440001';

  // 3. Remove usuário existente (se houver)
  const existing = await userRepo.findOne({ where: { username: defaultUsername } });
  if (existing) {
    await userRepo.remove(existing);
    console.log(`🗑️ Usuário "${defaultUsername}" removido.`);
  }

  // 4. Cria novo usuário com senha hash
  const salt = await bcrypt.genSalt(10);
  const passwordHash = await bcrypt.hash(defaultPassword, salt);
  const newUser = userRepo.create({
    username: defaultUsername,
    passwordHash,
    clientId: defaultClientId,
  });
  await userRepo.save(newUser);
  console.log(`👤 Usuário "${defaultUsername}" criado com sucesso.`);
  console.log(`   ID: ${newUser.id}`);

  // 5. Desconecta
  await dataSource.destroy();
  console.log('🔌 Conexão encerrada.');
}

seed().catch((err) => {
  console.error('❌ Erro durante o seed:', err);
  process.exit(1);
});
