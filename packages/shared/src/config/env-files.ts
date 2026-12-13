import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/**
 * Sobe a árvore de diretórios até encontrar a raiz do workspace pnpm.
 * Necessário porque o Turborepo/npm scripts executam cada app com cwd na
 * pasta do app, enquanto o `.env` único do projeto fica na raiz.
 */
export function findWorkspaceRoot(start: string = process.cwd()): string {
  let current = resolve(start);
  for (let depth = 0; depth < 10; depth++) {
    if (existsSync(join(current, 'pnpm-workspace.yaml'))) {
      return current;
    }
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return resolve(start);
}

/**
 * Candidatos de arquivos .env, em ordem de prioridade.
 * O ConfigModule carrega todos e o primeiro valor encontrado vence.
 */
export function envFilePaths(): string[] {
  const workspaceRoot = findWorkspaceRoot();
  const candidates = [
    join(process.cwd(), '.env'),
    join(workspaceRoot, '.env'),
    join(process.cwd(), '..', '..', '.env'),
  ];
  return [...new Set(candidates)];
}
