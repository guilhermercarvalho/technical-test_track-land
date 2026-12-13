# Decisões de arquitetura (ADRs)

## ADR-001 — Monorepo com Turborepo + pnpm workspaces

**Contexto:** dois serviços NestJS, biblioteca compartilhada e contratos comuns.

**Decisão:** monorepo com pnpm workspaces e Turborepo; `packages/contracts` e
`packages/shared` são pacotes de workspace consumidos via `workspace:*`.

**Consequências:** build/testes orquestrados, cache e versionamento único.
Docker precisa buildar os pacotes antes dos apps (`pnpm deploy`).

## ADR-002 — Banco de dados por serviço

**Contexto:** microsserviços com fronteiras claras.

**Decisão:** `ms_ordem_servico_db` e `ms_estoque_db` separados; sem JOIN ou
acesso cruzado.

**Consequências:** autonomia e evolução independente; consistência entre bancos é
eventual, via eventos e reconciliação.

## ADR-003 — Integração assíncrona por eventos

**Contexto:** criação de OS depende de reserva de estoque, que pode falhar ou
demorar.

**Decisão:** RabbitMQ (exchange topic) com envelope canônico; escrita
cross-service somente por eventos. HTTP é usado para leitura/administração local.

**Consequências:** desacoplamento e resiliência; necessidade de idempotência,
DLQ, reconciliação e observabilidade de mensageria.

## ADR-004 — Idempotência transacional + entrega at-least-once

**Contexto:** RabbitMQ garante entrega pelo menos uma vez.

**Decisão:** `message_idempotency` com `eventId` PK; `INSERT ... ON CONFLICT DO
NOTHING RETURNING` no mesmo `EntityManager` do efeito. Para a mesma OS, advisory
lock evita reservas duplicadas.

**Consequências:** efeitos não duplicam; DLQ/reconciliação cobrem falhas.
A janela entre commit e publish foi eliminada pelo outbox transacional
(ADR-010).

## ADR-005 — Reserva concorrente com locks

**Contexto:** múltiplos consumidores e eventos duplicados/reconciliados.

**Decisão:** `pg_advisory_xact_lock(hashtext(osId))` por OS e
`SELECT ... FOR UPDATE SKIP LOCKED LIMIT 1` por tipo de dispositivo. Índice único
parcial em reserva ativa por dispositivo.

**Consequências:** concorrência segura e sem overselling; teste de integração
cobre o cenário.

## ADR-006 — Módulos compartilhados em `@trackland/shared`

**Contexto:** configuração, mensageria, auth, health e métricas eram duplicados.

**Decisão:** pacote NestJS com módulos globais reutilizáveis e bootstrap comum.

**Consequências:** menos divergência e onboarding mais rápido; exige disciplina de
versionamento e build antes dos apps.

## ADR-007 — Migrations como fonte de verdade

**Contexto:** `synchronize` criava schema apenas em dev e não funcionava em
produção.

**Decisão:** migrations idempotentes executadas no boot (`DB_MIGRATIONS_RUN`);
`synchronize=false` por default.

**Consequências:** schema reproduzível; migrations forward-only e cuidado com
rollback.

## ADR-008 — Compose para dev e single-host de produção

**Contexto:** escopo de teste técnico, sem cloud provisionada.

**Decisão:** `docker-compose.yml` para dev e `docker-compose.prod.yml` para
produção single-host, com portas em `127.0.0.1`, restart policies e observabilidade
opcional.

**Consequências:** execução simples e reproduzível. Para HA, migrar para
Kubernetes/ECS com secrets gerenciados.

## ADR-009 — OpenAPI na borda

**Contexto:** documentação direcionada e testabilidade manual.

**Decisão:** Swagger/OpenAPI em `/docs` e `/docs-json`, com bearer auth.

**Consequências:** contrato visível e testável; em produção, restringir/desligar.

## ADR-010 — Outbox transacional

**Contexto:** commit do agregado e publish no broker não são atômicos; falhas
podem deixar estado sem evento.

**Decisão:** gravar `outbox_messages` na mesma transação e publicar via job com
`FOR UPDATE SKIP LOCKED`, `eventId` estável e retry/backoff. Estados
`PENDING/PROCESSING/PUBLISHED/FAILED`, recuperação de `PROCESSING` travado.

**Consequências:** commit e evento ficam atômicos; entrega é at-least-once e a
idempotência do consumidor cobre duplicatas. Adiciona latência de poucos segundos
e tabela de retenção.

## ADR-011 — RBAC e refresh token com rotação

**Contexto:** JWT de 8h sem revogação e sem escopo por cliente.

**Decisão:** access token curto (15m); refresh opaco com hash SHA-256,
expiração, revogação e rotação. Reuse detection revoga a família. Roles
`ADMIN`/`CLIENTE`; `clienteId` no JWT e escopo nas consultas/cancelamentos.

**Consequências:** menor janela de token roubado e isolamento entre clientes;
mais uma tabela e fluxo de refresh nos clientes.

## ADR-012 — Auditoria persistente

**Contexto:** logs não são trilha auditável.

**Decisão:** `audit_logs` com ator, ação, recurso, metadados, IP e correlação,
gravada na mesma transação dos efeitos de negócio quando possível.

**Consequências:** rastreabilidade; em produção real, exportar para storage
imutável/WORM.

## ADR-013 — API versionada, paginação e idempotência HTTP

**Contexto:** evolução de contrato e retries de clientes.

**Decisão:** versionamento URI (`/v1`), paginação `page/limit`, filtros por
status e `Idempotency-Key` no POST de OS com replay da resposta.

**Consequências:** evolução segura; clientes devem enviar a chave para retries
seguros. Health/metrics permanecem sem versão.

## ADR-014 — Testcontainers e Pact

**Contexto:** integração dependia de infra local e não havia contrato formal
entre os serviços.

**Decisão:** Testcontainers para PostgreSQL real nos testes de integração; Pact
(message consumer/provider) para os eventos de resposta do estoque.

**Consequências:** testes reproduzíveis e contrato versionado; requer Docker no
CI (já disponível) e gera artefato de pacto.

## ADR-015 — OpenTelemetry, Loki, Tempo, Alertmanager e SLO

**Contexto:** métricas sozinhas não explicam latência/erro ponta a ponta.

**Decisão:** OTel SDK + collector + Tempo para traces; Promtail + Loki para logs;
Alertmanager para notificações; gravação de regras SLO no Prometheus.

**Consequências:** correlação `x-request-id`/trace/log; mais containers no stack
de observabilidade. Sampling/retenção ficam configuráveis para escala.
