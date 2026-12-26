# Changelog

## [0.2.2] — 2026-12-26

### Segurança

- Overrides para `semver@6` (6.3.2) e `semver@7` (7.8.6), corrigindo a
  vulnerabilidade de ReDoS em parsing de range (GHSA-rfgr-cjwv-66j6).
- Resultado local: **0 advisories** no `pnpm audit`.

### Dependências

- Atualizações Dependabot: `@types/node` 26, `globals` 17, `testcontainers`
  12.2.3, `ioredis` 6.2.0 e pacotes OpenTelemetry (`sdk-node`/exporter 0.303.0,
  `resources` 3.2.0, `auto-instrumentations-node` 0.85.0).
- GitHub Actions: `actions/checkout` 7, `docker/login-action` 4 e
  `docker/metadata-action` 6.
- Mantidos NestJS 11 e TypeScript 5.9/ESLint 9 (combinações incompatíveis com
  NestJS 12 ESM-only e TypeScript 7/typescript-eslint 8).

## [0.2.1] — 2026-12-13

### Segurança

- Atualização de dependências vulneráveis via lockfile e overrides
  (`multer`, `glob`, `minimatch`, `qs`, `body-parser`, `fast-uri`,
  `handlebars`, `proxy-addr`, `cross-spawn`, `terser`).
- Jest atualizado para 30 para permitir `glob` corrigido sem quebrar o coverage.
- Gate `pnpm audit --audit-level high` no CI.
- Resultado local: **0 advisories** no `pnpm audit`.

### CI/CD

- Jobs de integração, contratos e Docker passam a rodar em paralelo com o job
  de qualidade (tempo de parede ~3 min → ~1,5 min com cache quente).
- Cache do Turborepo persistido entre execuções com `actions/cache`.
- Builds Docker compartilham as camadas comuns entre as duas imagens.
- `cancel-in-progress` restrito a PRs; pushes em `main` sempre concluem.

## [0.2.0] — 2026-12-13

### Adicionado

- Outbox transacional nos dois serviços (publisher com retry/backoff, métricas e
  retenção).
- OpenTelemetry (traces no Tempo), correlação `x-request-id`/`x-trace-id`,
  Loki/Promtail para logs e dashboards de traces/logs.
- RBAC (`ADMIN`/`CLIENTE`) com escopo por cliente, refresh token com rotação e
  reuse detection, auditoria persistente (`audit_logs`).
- API `/v1`, paginação/filtros e `Idempotency-Key` no POST de OS.
- Testcontainers para testes de integração (Postgres real) e testes Pact
  consumidor/provider.
- Alertmanager, regras de SLO, métricas de fila/DLQ/outbox e gate de performance
  noturno no CI.


## [0.1.0] — 2026-12-12

### Adicionado

- Monorepo Turborepo + pnpm com `ms-ordem-servico` e `ms-estoque`.
- Biblioteca compartilhada `@trackland/shared` (config, messaging, idempotência,
  JWT, health, métricas, rate limit, Swagger).
- Contratos de eventos em `@trackland/contracts`.
- Fluxo assíncrono completo de criação/alocação/cancelamento de OS.
- Reserva concorrente com `FOR UPDATE SKIP LOCKED LIMIT 1` + advisory lock por OS.
- Idempotência transacional, DLQ, reconciliação e expiração de reservas.
- Migrations idempotentes para os dois bancos.
- Seeds de dev (perfis e dispositivos) e usuários de demonstração.
- Observabilidade: `/metrics`, Prometheus, Grafana, alertas e remote write do k6.
- Swagger/OpenAPI em ambos os serviços.
- Testes unitários, integração com PostgreSQL real, E2E e carga com k6.
- Docker Compose de desenvolvimento e de produção single-host.
- CI (lint/build/unit/integração/Docker), E2E agendado e CD para GHCR.
- Documentação direcionada e wiki em `docs/`.
