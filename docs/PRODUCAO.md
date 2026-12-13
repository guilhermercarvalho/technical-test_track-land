# Produção

O projeto tem dois perfis Compose:

| Arquivo | Uso | Seeds | NODE_ENV |
| --- | --- | --- | --- |
| `docker-compose.yml` | desenvolvimento local | ligados | `development` |
| `docker-compose.prod.yml` | produção single-host | desligados | `production` |

> Para HA real (múltiplos nós, autoscaling, secrets gerenciados), o próximo passo
> é Kubernetes/ECS. O compose de produção é uma referência executável, não um
> substituto de orquestrador.

## Pré-requisitos

- Docker + Docker Compose v2
- Um domínio e reverse proxy com TLS (Caddy/Traefik/Nginx) na frente
- Segredos fortes (não reutilize os de dev)

## 1. Configurar ambiente

```bash
cp .env.production.example .env.production
```

Edite `/.env.production` e troque **todos** os `CHANGE_ME`. Sugestão:

```bash
printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 24)"
printf 'RABBITMQ_PASSWORD=%s\n' "$(openssl rand -hex 24)"
printf 'REDIS_PASSWORD=%s\n' "$(openssl rand -hex 24)"
printf 'JWT_SECRET=%s\n' "$(openssl rand -hex 32)"
printf 'ADMIN_PASS=%s\n' "$(openssl rand -base64 24)"
```

Variáveis obrigatórias (o Compose falha se faltarem): `POSTGRES_USER`,
`POSTGRES_PASSWORD`, `RABBITMQ_USER`, `RABBITMQ_PASSWORD`, `REDIS_PASSWORD`,
`JWT_SECRET`, `ADMIN_USER`, `ADMIN_PASS`, `CORS_ORIGIN`,
`GRAFANA_ADMIN_USER`, `GRAFANA_ADMIN_PASSWORD`.

> `.env.production` está no `.gitignore` e no `.dockerignore`. Nunca versione.

> Os nomes `ms_ordem_servico_db` e `ms_estoque_db` são criados por
> `docker/postgres/init.sql`. Se você alterar `POSTGRES_OS_DB`/`POSTGRES_ESTOQUE_DB`,
> crie os bancos manualmente antes do primeiro boot.

Para usar as variáveis nos comandos abaixo:

```bash
set -a; source .env.production; set +a
```

## 2. Build e subida

```bash
pnpm prod:up
# equivale a:
# docker compose --env-file .env.production -f docker-compose.prod.yml up -d --build --wait
```

O boot executa:

1. healthchecks de Postgres/RabbitMQ/Redis;
2. migrations (`DB_MIGRATIONS_RUN=true`, `synchronize=false`), incluindo outbox,
   auditoria, refresh tokens e idempotência HTTP;
3. criação do admin (`ADMIN_USER`/`ADMIN_PASS`) — **sem** usuários de demo;
4. `ms-estoque` sem seed de dispositivos (`ESTOQUE_SEED=false`);
5. readiness (`/health/ready`) validando banco + broker;
6. tracing OTLP para o collector (se `OTEL_ENABLED=true`).

## 3. Verificar

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml ps
curl -fsS http://localhost:3000/health/ready
curl -fsS http://localhost:3001/health/ready

# login do admin de produção
curl -s -X POST http://localhost:3000/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d "{\"username\":\"${ADMIN_USER}\",\"password\":\"${ADMIN_PASS}\"}"
```

Swagger (se `ENABLE_SWAGGER=true`):

- http://localhost:3000/docs
- http://localhost:3001/docs

> Em produção real, mantenha o Swagger atrás de VPN/reverse proxy autenticado ou
> defina `ENABLE_SWAGGER=false`.

## 4. Monitoramento em produção

O profile `monitoring` não sobe junto por default:

```bash
pnpm prod:monitoring
# equivale a:
# docker compose --env-file .env.production -f docker-compose.prod.yml \
#   --profile monitoring up -d
```

- Prometheus: `http://127.0.0.1:9090`
- Grafana: `http://127.0.0.1:3002`
- Alertmanager: `http://127.0.0.1:9093`
- Tempo: `http://127.0.0.1:3200`
- Loki: `http://127.0.0.1:3100`
- Alertas em `http://127.0.0.1:9090/alerts` (`docker/prometheus/alerts.yml`)
- Logs/traces no Grafana (Explore → Loki/Tempo)

As portas são publicadas apenas em `127.0.0.1`; use SSH tunnel/VPN/reverse proxy.

## 5. Imagens e CD

As imagens locais são `${REGISTRY:-trackland}/<serviço>:${TAG:-latest}`.
O workflow `.github/workflows/cd.yml` publica no GHCR em tags `v*`:

```
ghcr.io/<owner>/<repo>/ms-ordem-servico:<tag>
ghcr.io/<owner>/<repo>/ms-estoque:<tag>
```

Para usar uma imagem publicada:

```bash
REGISTRY=ghcr.io/<owner>/<repo> TAG=v0.1.0 pnpm prod:up
```

Para deploy em outro host:

```bash
docker login ghcr.io
export REGISTRY=ghcr.io/<owner>/<repo> TAG=v0.1.0
docker compose --env-file .env.production -f docker-compose.prod.yml pull
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --wait
```

## 6. Upgrade e rollback

```bash
# backup antes
docker compose --env-file .env.production -f docker-compose.prod.yml \
  exec -T postgres pg_dump -U "${POSTGRES_USER}" -d ms_ordem_servico_db > os.sql
docker compose --env-file .env.production -f docker-compose.prod.yml \
  exec -T postgres pg_dump -U "${POSTGRES_USER}" -d ms_estoque_db > estoque.sql

# upgrade
TAG=v0.1.1 pnpm prod:up

# rollback de imagem
TAG=v0.1.0 pnpm prod:up
```

As migrations são forward-only e idempotentes. Evite rollback de schema; prefira
uma migration de correção.

## 7. Backup e restauração

- Volume Postgres: `pgdata-prod`.
- Volume RabbitMQ: `rabbitmq-prod` (mensagens persistentes).
- Redis: cache de rate limit; pode ser perdido.
- Faça `pg_dump` agendado; teste a restauração periodicamente.

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml \
  exec -T postgres pg_restore -U "${POSTGRES_USER}" -d ms_estoque_db < estoque.sql
```

## 8. TLS, CORS e proxy

- Coloque Caddy/Traefik/Nginx na frente dos apps (portas 3000/3001).
- Redirecione HTTP → HTTPS e configure HSTS.
- Defina `CORS_ORIGIN` com a origem exata do frontend.
- Não exponha Postgres/RabbitMQ/Redis publicamente (o compose não publica).
- Rotacione `JWT_SECRET` com plano de invalidação de tokens.
- Restrinja `/docs` e `/metrics` na borda, se necessário.

## 9. Limitações conhecidas e próximos passos

- Single host; sem HA/autoscaling.
- Outbox/RBAC/refresh/auditoria/OTel implementados; em escala, configurar
  sampling de traces e retenção de Tempo/Loki.
- Sem secrets manager; use Vault/Secrets Manager em produção real.
- Sem WAF, mTLS ou rotação automática de credenciais.
- Sem backups automatizados no compose; use cron/serviço gerenciado.
- CD publica imagens no GHCR; deploy no host é manual (ou plugue SSH/K8s).
