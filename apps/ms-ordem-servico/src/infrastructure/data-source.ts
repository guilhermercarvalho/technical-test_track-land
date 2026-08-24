import * as dotenv from 'dotenv';
import * as path from 'path';
import { DataSource } from 'typeorm';

dotenv.config();

/**
 * Funciona em dois modos:
 * - CLI/dev (ts-node): globs .ts relativos ao código-fonte;
 * - runtime container (node dist): globs .js sob dist/apps/<app>/src.
 */
const TS = __filename.endsWith('.ts');
const ext = TS ? 'ts' : 'js';
const srcRoot = path.resolve(__dirname, '../..'); // src | dist/apps/ms-ordem-servico/src
const sharedEntities = TS
  ? [path.resolve(__dirname, '../../../..', 'libs/shared/src/**/*.entity.ts')]
  : [];

export default new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  entities: [
    `${srcRoot}/**/*.entity.${ext}`,
    ...sharedEntities,
  ],
  migrations: [`${path.resolve(__dirname, 'migrations')}/*.${ext}`],
  synchronize: false,
});
