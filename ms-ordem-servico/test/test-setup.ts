import { PostgreSqlContainer, StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { RabbitMQContainer, StartedRabbitMQContainer } from "@testcontainers/rabbitmq";
import { RedisContainer, StartedRedisContainer } from "@testcontainers/redis";
import { execSync } from "child_process";
let postgresContainer: StartedPostgreSqlContainer;
let rabbitContainer: StartedRabbitMQContainer;
let redisContainer: StartedRedisContainer;

export async function setup() {
  // 1. Iniciar PostgreSQL
  postgresContainer = await new PostgreSqlContainer("postgres:16-alpine")
    .withDatabase("postgres")
    .withUsername("postgres")
    .withPassword("postgres")
    .start();

  // 2. Iniciar RabbitMQ
  rabbitContainer = await new RabbitMQContainer("rabbitmq:3-management-alpine").start();

  // 3. Iniciar Redis
  redisContainer = await new RedisContainer("redis:7-alpine").start();

  // 4. Expor dados de conexão
  process.env.DATABASE_URL = postgresContainer.getConnectionUri();
  process.env.RABBITMQ_URL = rabbitContainer.getAmqpUrl();
  // Redis retorna algo como redis://localhost:6379
  const redisUrl = redisContainer.getConnectionUrl();
  const redisHostPort = redisUrl.replace("redis://", "").split(":");
  process.env.REDIS_HOST = redisHostPort[0];
  process.env.REDIS_PORT = redisHostPort[1];

  process.env.JWT_SECRET = "test-secret";
  process.env.CORS_ORIGIN = "*";
  process.env.THROTTLER_TTL = "60";
  process.env.THROTTLER_LIMIT = "100";

  // 5. Rodar migrations
  // execSync(
  //   "npx ts-node -r tsconfig-paths/register ./node_modules/typeorm/cli.js migration:run -d src/infrastructure/data-source.ts",
  //   { env: { ...process.env }, stdio: "inherit" }
  // );
}

export async function teardown() {
  await postgresContainer?.stop();
  await rabbitContainer?.stop();
  await redisContainer?.stop();
}
