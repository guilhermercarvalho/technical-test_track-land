# Track Land

**Ordens de serviço e estoque em dois microsserviços independentes** — cada um com
seu próprio banco, integrados apenas por eventos. Criar OS, reservar estoque, alocar
ou deixar pendente, cancelar: o fluxo inteiro continua correto quando a mensagem é
entregue duas vezes, o broker reinicia ou a reserva expira.

> O objetivo é provar o que costuma ficar só no discurso: idempotência de verdade,
> outbox transacional, DLQ com reconciliação e observabilidade de produção.

**Stack:** NestJS · Turborepo · pnpm workspaces · PostgreSQL · RabbitMQ · Redis ·
Docker Compose · OpenTelemetry · Prometheus/Grafana · Pact · Testcontainers · k6

---

## Resultados

- **40 arquivos de teste unitário** e **contratos Pact** nos dois serviços;
- **4 pipelines** no GitHub Actions: CI, E2E, performance noturna e CD para o GHCR;
- reservas com **três estados** (reservado, pendente, expirado) e concorrência
  segura sob carga (`FOR UPDATE SKIP LOCKED` + advisory lock por OS);
- **SLOs e alertas** no Grafana/Alertmanager, traces no Tempo e logs no Loki.

---

## O que o projeto demonstra

- dois microsserviços com **banco próprio** e integração **assíncrona** por eventos;
- fluxo completo: criar OS → reservar estoque → alocar/pendência → cancelar;
- **outbox transacional** (OS e estoque) + idempotência, DLQ, reconciliação e
  expiração de reservas;
- **concorrência segura** (`FOR UPDATE SKIP LOCKED LIMIT 1` + advisory lock por OS);
- **RBAC com escopo por cliente**, refresh token com rotação/reuse detection e
  **auditoria persistente**;
- API **versionada (`/v1`)**, paginação/filtros e `Idempotency-Key` no POST;
- biblioteca compartilhada (`@trackland/shared`) para config, mensageria, auth,
  health, métricas, rate limit, outbox, auditoria e correlação;
- testes unitários, **integração com Testcontainers**, **contratos Pact** e E2E/k6;
- **OpenTelemetry** (traces no Tempo), **Loki** (logs) e correlação `x-request-id`;
- **OpenAPI/Swagger** em cada serviço;
- modo **desenvolvimento** e **produção** documentados e executáveis;
- monitoramento em tempo real com Prometheus/Grafana, **Alertmanager e SLOs**;
- **CI** (lint/build/unit/integração/Pact/Docker), **E2E**, **performance gate**
  noturno e **CD** (GHCR).

## Arquitetura

```mermaid
flowchart LR
  C[Cliente] -->|HTTP + JWT| OS[ms-ordem-servico]
  OS -->|ordem.criada / ordem.cancelada| MQ[(RabbitMQ)]
  MQ -->|eventos| ES[ms-estoque]
  ES -->|estoque.reservado / indisponivel| MQ
  MQ -->|respostas| OS
  OS --- DB1[(Postgres OS)]
  ES --- DB2[(Postgres Estoque)]
  OS -.-> REDIS[(Redis)]
  P[Prometheus] -->|scrape| OS
  P -->|scrape| ES
  G[Grafana] --> P
  K6[k6] -.->|remote write| P
```

Cada serviço tem banco próprio (`ms_ordem_servico_db`, `ms_estoque_db`) e não
acessa o banco do outro. A integração de escrita é exclusivamente por eventos.

```
apps/
  ms-ordem-servico/     API HTTP + consumer das respostas do estoque
  ms-estoque/           consumers de OS + domínio de dispositivos/reservas
packages/
  contracts/            eventos, filas, routing keys, enums
  shared/               módulos NestJS reutilizáveis (@trackland/shared)
  typescript-config/    tsconfig base/Nest
  eslint-config/        ESLint flat config
docker/                 Postgres init, Prometheus (scrape + alertas), Grafana
k6/                     cenários funcionais e de carga
docs/                   documentação direcionada + wiki
.github/workflows/      CI, E2E, CD
```

Detalhes: [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md) e
[`docs/EVENTOS.md`](docs/EVENTOS.md).

## Como executar

| Requisito | Como executar | Documento |
| --- | --- | --- |
| Desenvolvimento | `pnpm stack:up` ou `pnpm dev` | [`docs/DESENVOLVIMENTO.md`](docs/DESENVOLVIMENTO.md) |
| Produção | `pnpm prod:up` | [`docs/PRODUCAO.md`](docs/PRODUCAO.md) |
| Monitoramento real | Grafana + `pnpm k6:dev:load` | [`docs/MONITORAMENTO.md`](docs/MONITORAMENTO.md) |
| Documentação direcionada | `docs/README.md` | este repositório |
| Wiki | GitHub Wiki | [Home](https://github.com/guilhermercarvalho/technical-test_track-land/wiki) |
| Testes | `pnpm test`, `pnpm test:integration`, `pnpm test:pact`, `pnpm e2e`, `pnpm perf` | [`docs/TESTES.md`](docs/TESTES.md) |
| Build | `pnpm build` | `dist/main.js` em cada app |
| CI/CD | GitHub Actions (CI, E2E, Pact, Performance, CD/GHCR) | [`docs/CI-CD.md`](docs/CI-CD.md) |
| API | `/docs` (Swagger) e `/docs-json` | [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md) |

## Quick start — desenvolvimento

Pré-requisitos: Docker + Compose, Node.js 22+ e pnpm 11+ (`jq` opcional para
os exemplos de curl).

```bash
pnpm install
pnpm stack:up
```

O `.env` é opcional no Docker (defaults de dev embutidos). Para customizar:

```bash
cp .env.example .env
```

| Serviço | URL |
| --- | --- |
| API OS / Swagger | http://localhost:3000 / http://localhost:3000/docs |
| API Estoque / Swagger | http://localhost:3001 / http://localhost:3001/docs |
| Grafana | http://localhost:3002 (`dev` / `dev-pass`) |
| Prometheus | http://localhost:9090 |
| RabbitMQ | http://localhost:15672 (`dev` / `dev-pass`) |

Credenciais de aplicação: `dev` / `dev-pass`; clientes k6: `cliente1..3`.

Fluxo feliz:

```bash
TOKEN=$(curl -s -X POST localhost:3000/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"dev","password":"dev-pass"}' | jq -r .accessToken)

OS=$(curl -s -X POST localhost:3000/v1/ordens \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"clienteId":"11111111-1111-4111-8111-111111111111","veiculoId":"22222222-2222-4222-8222-222222222222","perfilMonitoramentoId":"33333333-3333-4333-8333-333333333333"}')

ID=$(echo "$OS" | jq -r .id)
sleep 2
curl -s localhost:3000/v1/ordens/$ID -H "Authorization: Bearer $TOKEN" | jq
```

Esperado: `status: "ALOCADA"` e `dispositivosReservados` preenchido.
O perfil `44444444-4444-4444-8444-444444444444` (FROTA_PESADA) resulta em
`PENDENTE` porque `SENSOR_PRESSAO` não é semeado de propósito.

### Desenvolvimento host (watch)

```bash
docker compose up -d postgres rabbitmq redis
pnpm dev            # contracts + shared + apps em watch
# ou:
pnpm dev:os
pnpm dev:estoque
```

## Quick start — produção

```bash
cp .env.production.example .env.production
# edite TODOS os CHANGE_ME (openssl rand -hex 32)
pnpm prod:up
```

Produção usa `NODE_ENV=production`, migrations automáticas, `synchronize=false`,
seeds de demo desligados, portas em `127.0.0.1` e readiness validando banco +
broker. Observabilidade opcional:

```bash
docker compose --env-file .env.production -f docker-compose.prod.yml \
  --profile monitoring up -d
```

Detalhes, TLS, backup, upgrade e rollback:
[`docs/PRODUCAO.md`](docs/PRODUCAO.md).

## Monitoramento em tempo real

Com o stack no ar:

```bash
pnpm k6:dev:load
```

Abra o Grafana (dashboard **Track Land — Visão Geral**). Você verá k6
(req/s, VUs, falhas), OS por status, dispositivos por status e reservas/min.

Alertas Prometheus: `docker/prometheus/alerts.yml` (serviço down, 5xx, DLQ,
latência p95). Catálogo de métricas e PromQL: [`docs/MONITORAMENTO.md`](docs/MONITORAMENTO.md).

## Testes, build e qualidade

```bash
pnpm lint
pnpm build
pnpm test                 # unitários (todos os pacotes)
pnpm test:integration     # Testcontainers (Postgres real, sem infra local)
pnpm test:pact           # contratos Pact consumidor + provider
pnpm perf                # gate de performance/SLO com k6
pnpm e2e                  # stack completa + k6 (recria volumes)
```

- Unitários: **187** testes; cobertura OS ~94%, estoque ~95%.
- Integração: concorrência de reservas e advisory lock
  (`apps/ms-estoque/test/reserva-concorrencia.integ.spec.ts`).
- E2E: fluxo feliz, pendência, cancelamento, rate limit e carga.
- Detalhes: [`docs/TESTES.md`](docs/TESTES.md).

Exemplo de integração local:

```bash
# Testcontainers sobe e descarta o Postgres automaticamente (Docker necessário)
pnpm test:integration
```

## CI/CD

| Workflow | O que faz |
| --- | --- |
| `.github/workflows/ci.yml` | lint, build, unitários, integração com Postgres, build das imagens e validação dos compose |
| `.github/workflows/e2e.yml` | stack completa + k6 (manual e diário), com artefato de logs |
| `.github/workflows/performance.yml` | gate noturno/manual de latência/erro com k6 |
| `.github/workflows/cd.yml` | publica imagens no GHCR em tags `v*` e cria a release |

Dependabot semanal para npm, Actions e Docker. Detalhes:
[`docs/CI-CD.md`](docs/CI-CD.md).

## Módulos compartilhados (`@trackland/shared`)

| Módulo | Responsabilidade |
| --- | --- |
| `TracklandConfigModule` | `.env` da raiz do workspace, validação de produção |
| `bootstrapService` | helmet, CORS, ValidationPipe, shutdown hooks e OpenAPI |
| `MessagingModule` | AMQP global, exchanges, DLQ e publisher |
| `EventPublisher` | envelope canônico, retry, DLQ, mensagens persistentes |
| `IdempotencyModule` | `eventId` transacional (`ON CONFLICT DO NOTHING`) + limpeza |
| `JwtAuthModule` | strategy, guards, `AdminGuard`, `CurrentUser` |
| `HealthModule` | liveness/readiness (Postgres + RabbitMQ) |
| `MetricsModule` | `/metrics`, métricas HTTP/processo/eventos/domínio |
| `RateLimitModule` | throttler Redis + tracker por `JWT sub` |

## Eventos

| Evento | Produtor → Consumidor |
| --- | --- |
| `ordem.criada` | OS → Estoque |
| `ordem.cancelada` | OS → Estoque |
| `estoque.reservado` | Estoque → OS |
| `estoque.indisponivel` | Estoque → OS |

Garantias: idempotência por `eventId`, entrega at-least-once, retry + DLQ,
reconciliação de OS não alocadas, expiração de reservas (30 min), advisory lock
por OS e `SKIP LOCKED` por dispositivo. Ver [`docs/EVENTOS.md`](docs/EVENTOS.md).

## Problemas encontrados e corrigidos

O diagnóstico completo está em [`docs/DIAGNOSTICO.md`](docs/DIAGNOSTICO.md).
Destaques:

1. build gerava `dist/apps/.../main.js`; runtime esperava `dist/main.js`;
2. Dockerfile sem dependências pnpm de runtime e sem `.dockerignore`;
3. `ms-estoque` era um placeholder (nenhum consumer/entidade/reserva);
4. infraestrutura duplicada (Rabbit/idempotência/auth/health/bootstrap);
5. `.env` não era encontrado via Turborepo;
6. `pnpm test` e `test:integration` quebrados;
7. sem migrations e `synchronize` como único schema;
8. k6 sem remote write e dashboard com métricas inexistentes;
9. rate limit por IP e login sem proteção;
10. consumers frágeis a duplicatas;
11. `getOne()` + `FOR UPDATE` sem `LIMIT 1` bloqueava todas as linhas;
12. rate limit caía no IP porque `APP_GUARD` roda antes do `JwtAuthGuard`.

## Trade-offs e próximos passos

- **Kubernetes/ECS** para HA, autoscaling e secrets gerenciados.
- **Deploy automatizado** (o CD publica imagens; não há target de deploy).
- **Sampling/retenção** de traces no Tempo e logs no Loki em escala.
- **WAF/mTLS** e gestão de segredos em Vault/Secrets Manager.
- **Frontend** e **webhooks** de notificação (Alertmanager já suporta plugar).

## Documentação

| Documento | Conteúdo |
| --- | --- |
| [`docs/README.md`](docs/README.md) | índice por perfil |
| [Guia do Avaliador](https://github.com/guilhermercarvalho/technical-test_track-land/wiki/Guia-do-Avaliador) | checklist requisito → evidência |
| [Fluxo Completo](https://github.com/guilhermercarvalho/technical-test_track-land/wiki/Fluxo-Completo) | explicação íntegra do ciclo de vida da OS |
| [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md) | componentes, sequências, dados |
| [`docs/API.md`](docs/API.md) | endpoints, exemplos e códigos de erro |
| [`docs/EVENTOS.md`](docs/EVENTOS.md) | topologia, idempotência, DLQ, reconciliação |
| [`docs/DESENVOLVIMENTO.md`](docs/DESENVOLVIMENTO.md) | dev local, migrations, debug |
| [`docs/PRODUCAO.md`](docs/PRODUCAO.md) | deploy, segredos, backup, upgrade |
| [`docs/MONITORAMENTO.md`](docs/MONITORAMENTO.md) | métricas, dashboard, logs, traces, SLO e alertas |
| [`docs/TESTES.md`](docs/TESTES.md) | unit, Testcontainers, Pact, E2E, k6 e performance |
| [`docs/CI-CD.md`](docs/CI-CD.md) | workflows e deploy |
| [`docs/OPERACAO.md`](docs/OPERACAO.md) | runbook e troubleshooting |
| [`docs/SEGURANCA.md`](docs/SEGURANCA.md) | controles e checklist |
| [`docs/DECISOES.md`](docs/DECISOES.md) | ADRs |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | fluxo de contribuição |
| [`CHANGELOG.md`](CHANGELOG.md) | versão 0.2.0 |

---

## Guia do avaliador

Este projeto nasceu de um teste técnico. Se você está avaliando o processo, o roteiro
completo (requisito → comando → evidência → arquivo) está na
[wiki](https://github.com/guilhermercarvalho/technical-test_track-land/wiki/Guia-do-Avaliador);
o índice local fica em [`docs/README.md`](docs/README.md).
