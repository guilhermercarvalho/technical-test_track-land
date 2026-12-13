const REQUIRED_IN_PRODUCTION = ['DATABASE_URL', 'RABBITMQ_URL', 'JWT_SECRET'];

/**
 * Validação/normalização de variáveis de ambiente executada pelo
 * `ConfigModule.forRoot`. Em desenvolvimento aplica defaults seguros;
 * em produção exige explicitamente as variáveis críticas.
 */
export function validateEnv(
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const env = { ...raw };
  env.NODE_ENV = env.NODE_ENV ?? 'development';

  if (env.NODE_ENV === 'production') {
    const missing = REQUIRED_IN_PRODUCTION.filter((key) => !env[key]);
    if (missing.length > 0) {
      throw new Error(
        `Variáveis de ambiente obrigatórias ausentes em produção: ${missing.join(', ')}`,
      );
    }
  }

  return env;
}
