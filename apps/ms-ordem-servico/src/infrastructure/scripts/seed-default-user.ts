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

  // Após a criação do cliente1, adicione:

  const cliente2Username = 'cliente2';
  const cliente2Password = '123456';
  const cliente2ClientId = '550e8400-e29b-41d4-a716-446655440002'; // UUID diferente

  const existingCliente2 = await userRepo.findOne({ where: { username: cliente2Username } });
  if (existingCliente2) {
    await userRepo.remove(existingCliente2);
    console.log(`🗑️ Usuário "${cliente2Username}" removido.`);
  }

  const salt2 = await bcrypt.genSalt(10);
  const passwordHash2 = await bcrypt.hash(cliente2Password, salt2);
  const newUser2 = userRepo.create({
    username: cliente2Username,
    passwordHash: passwordHash2,
    clientId: cliente2ClientId,
  });
  await userRepo.save(newUser2);
  console.log(`👤 Usuário "${cliente2Username}" criado com sucesso.`);

  // Dentro da mesma função seed(), após criar o cliente1

  const adminUsername = 'admin';
  const adminPassword = 'admin';
  const adminClientId = '00000000-0000-0000-0000-000000000001';

  const existingAdmin = await userRepo.findOne({ where: { username: adminUsername } });
  if (existingAdmin) {
    await userRepo.remove(existingAdmin);
    console.log(`🗑️ Usuário "${adminUsername}" removido.`);
  }

  const adminSalt = await bcrypt.genSalt(10);
  const adminPasswordHash = await bcrypt.hash(adminPassword, adminSalt);
  const adminUser = userRepo.create({
    username: adminUsername,
    passwordHash: adminPasswordHash,
    clientId: adminClientId,
  });
  await userRepo.save(adminUser);
  console.log(`👤 Usuário "${adminUsername}" criado com sucesso.`);

  // 5. Desconecta
  await dataSource.destroy();
  console.log('🔌 Conexão encerrada.');
}

seed().catch((err) => {
  console.error('❌ Erro durante o seed:', err);
  process.exit(1);
});
