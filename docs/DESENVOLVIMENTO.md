# Desenvolvimento

## Pré-requisitos

- Node.js 22+
- pnpm 11+ (`corepack enable && corepack prepare pnpm@11.0.0 --activate`)
- Docker + Docker Compose v2

## Instalação

```bash
git clone <repo>
cd track-land
cp .env.example .env   # opcional (defaults de dev existem no compose)
pnpm install
```

O `.env` da raiz é carregado automaticamente mesmo quando o processo é iniciado
com cwd em `apps/*` (ver `TracklandConfigModule`).

## Modo Docker (mais próximo de produção)

```bash
pnpm stack:up      # infra + apps + monitoring
pnpm stack:down
pnpm stack:reset   # apaga volumes (Postgres/Rabbit/Redis) e sobe limpo
```

Serviços:

| URL | Uso |
| --- | --- |
| http://localhost:3000/docs | Swagger OS |
| http://localhost:3001/docs | Swagger Estoque |
| http://localhost:3000/health/ready | Readiness OS |
| http://localhost:3001/health/ready | Readiness Estoque |
| http://localhost:3002 | Grafana (`dev`/`dev-pass`) |
| http://localhost:9090 | Prometheus |
| http://localhost:9093 | Alertmanager |
| http://localhost:3100 | Loki (logs) |
| http://localhost:3200 | Tempo (traces) |
| http://localhost:15672 | RabbitMQ (`dev`/`dev-pass`) |

## Modo host (watch, debugging)

Suba a infraestrutura e deixe os apps fora do Docker:

```bash
docker compose up -d postgres rabbitmq redis
pnpm dev
```

Para ter logs/traces no host, suba o collector/observabilidade:

```bash
docker compose up -d otel-collector tempo loki promtail alertmanager prometheus grafana
export OTEL_ENABLED=true OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
```

`pnpm dev` usa Turbo para compilar `@trackland/contracts` e
`@trackland/shared` e iniciar os dois apps em watch (`nest start --watch`).
Para um app específico:

```bash
pnpm dev:os
pnpm dev:estoque
```

Observação: o compose de dev também sobe os apps. Se já tiver rodado
`pnpm stack:up`, pare-os antes de usar `pnpm dev`:

```bash
docker compose stop ms-ordem-servico ms-estoque
```

## Variáveis de ambiente

Defaults de desenvolvimento estão em `.env.example` e no próprio compose.

| Variável | Descrição |
| --- | --- |
| `POSTGRES_*` | conexão e nomes dos bancos |
| `RABBITMQ_*` | credenciais do broker |
| `REDIS_HOST` / `REDIS_PORT` | rate limit distribuído |
| `JWT_SECRET` / `JWT_EXPIRES_IN` | assinatura do access token (15m default) |
| `REFRESH_TOKEN_TTL_DAYS` | validade do refresh token |
| `ADMIN_USER` / `ADMIN_PASS` | admin semeado no boot |
| `SEED_DEMO_USERS` / `DEMO_USERS` | clientes de demonstração |
| `ESTOQUE_SEED` / `ESTOQUE_SEED_POR_TIPO` | seed de dispositivos/perfis |
| `DB_SYNCHRONIZE` | **não use em produção**; default `false` |
| `DB_MIGRATIONS_RUN` | roda migrations no boot; default `true` |
| `THROTTLER_*` | limite global |
| `IDEMPOTENCY_RETENTION_DAYS` | retenção da idempotência de mensagens |
| `OUTBOX_RETENTION_DAYS` | retenção de mensagens publicadas no outbox |
| `RABBITMQ_MANAGEMENT_URL` | coleta de profundidade de filas/DLQ |
| `OTEL_ENABLED` / `OTEL_EXPORTER_OTLP_ENDPOINT` | traces OpenTelemetry |
| `CORS_ORIGIN` | origem permitida; vazio reflete a origem |
| `ENABLE_SWAGGER` | `false` desabilita `/docs` |

## Banco de dados e migrations

Cada serviço tem seu banco. As migrations rodam automaticamente quando
`DB_MIGRATIONS_RUN=true` (default), antes do app começar a ouvir. Além do schema
de domínio, existem tabelas de outbox, auditoria, refresh tokens e idempotência
HTTP.

Para criar uma migration:

1. Crie a classe em `apps/<serviço>/src/database/migrations/`.
2. Implemente `up`/`down` com SQL idempotente (`IF NOT EXISTS`,
   `DO $$ ... duplicate_object`).
3. Rode `pnpm build` e reinicie o serviço; o TypeORM aplica e registra na tabela
   `migrations`.

Inspeção:

```bash
docker compose exec postgres psql -U dev -d ms_ordem_servico_db -c '\dt'
docker compose exec postgres psql -U dev -d ms_estoque_db -c '\dt'
docker compose exec postgres psql -U dev -d ms_ordem_servico_db -c 'select * from migrations'
```

> Em produção, `synchronize` fica desligado. Nunca altere tabelas manualmente sem
> migration correspondente.

## Seeds

- `AuthSeeder`: cria admin e clientes `cliente1..3` (desligado em produção por
  default; `SEED_DEMO_USERS=false`).
- `EstoqueSeeder`: cria mapeamentos de perfil e `ESTOQUE_SEED_POR_TIPO`
  dispositivos por tipo (default 50). `FROTA_PESADA` exige `SENSOR_PRESSAO`, que
  não é semeado de propósito para demonstrar `PENDENTE`.

Perfis:

| Perfil | UUID | Resultado esperado |
| --- | --- | --- |
| FROTA_LEVE | `33333333-3333-4333-8333-333333333333` | `ALOCADA` |
| FROTA_PESADA | `44444444-4444-4444-8444-444444444444` | `PENDENTE` |

## API (Swagger)

- OS: http://localhost:3000/docs
- Estoque: http://localhost:3001/docs
- OpenAPI JSON: `/docs-json`
- Rotas de negócio: `/v1/...`; health e métricas sem versão.
- `Idempotency-Key` no POST `/v1/ordens`; paginação `page`/`limit`.

Autentique em `POST /v1/auth/login` e use **Authorize** com o token. Há também
`/v1/auth/refresh` e `/v1/auth/logout`.

## Fluxo de desenvolvimento de uma feature

1. Crie/ajuste o contrato em `packages/contracts`.
2. Implemente domínio e persistência no serviço dono.
3. Se houver integração, publique/consuma evento com `EventPublisher` +
   `IdempotencyService`.
4. Adicione/atualize testes unitários.
5. Rode `pnpm lint && pnpm build && pnpm test`; para runtime, `pnpm test:integration`,
   `pnpm test:pact` e `pnpm e2e`.
6. Atualize a documentação (`docs/` e/ou Swagger).
7. Abra PR (ver [`../CONTRIBUTING.md`](../CONTRIBUTING.md)).

## Debug

- `docker compose logs -f ms-ordem-servico ms-estoque`
- `pnpm --filter ms-ordem-servico test -- --watch`
- `DB_LOGGING=true` para ver SQL (não deixar em produção).
- `docker compose exec postgres psql ...` para inspecionar estado.
- RabbitMQ UI para filas/DLQ.

## Problemas comuns

| Sintoma | Causa provável | Ação |
| --- | --- | --- |
| `Validation failed` em migration `type already exists` | volume velho | `pnpm stack:reset` ou migrations idempotentes já cobrem |
| OS fica `CRIADA` | outbox/consumer/estoque sem dispositivos | ver `outbox_messages`, logs, `GET /v1/dispositivos`, seed |
| `429` ao criar OS | rate limit 8/min por usuário | usar outro cliente, aguardar 1 min ou `docker compose exec redis redis-cli FLUSHALL` |
| Sem traces/logs | `OTEL_ENABLED=false` ou Promtail sem Docker socket | compose de dev liga OTEL; ver `docker compose ps` |
| Login `429` | 20/min por IP | aguardar a janela |
| Estoque não aloca | `SENSOR_PRESSAO` não semeado (FROTA_PESADA) | comportamento esperado |
| Prometheus sem dados | stack recém-subida | aguardar scrape (10s) e verificar `/metrics` |

Mais em [`OPERACAO.md`](OPERACAO.md).
