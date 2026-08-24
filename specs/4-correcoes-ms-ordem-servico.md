# Spec 4 – Correções: ms-ordem-servico

> Resolve C1, C2 (lado OS), B1, B3, B4, E5/E6, M1–M5 do diagnóstico. Implementação após Fase F2 (libs extraídas).

## 4.1 Outbox com routing key obrigatória (C1)

**Arquivo:** `apps/ms-ordem-servico/src/modules/ordem-servico/infrastructure/persistence/ordem-servico.repository.ts`

- Assinatura nova: `save(os, evento?, routingKey?)` → **fail-fast**: se `evento` presente e `routingKey` ausente/`''`, lançar `IllegalArgumentError` **antes** de persistir (bug vira erro de teste, não silêncio em produção).
- `responder-pendencia-estoque.use-case.ts`: passar `RK.OS_CANCELADA`.
- Payload do outbox passa a ser o **envelope padrão** da Spec 3 §3.5 (`eventId`, `eventType`, `eventVersion`, `occurredAt`, `data`); coluna `payload jsonb` recebe objeto nativo (fim do double `JSON.stringify`).
- Teste novo: cancelar OS pendente gera outbox com `routingKey='os.cancelada'` e status `pending`.

## 4.2 Publisher do outbox (M1 + E6)

`shared/messaging/outbox/outbox.publisher.service.ts`:
- Cron **5s** (spec original §3.2.5).
- Estados: `PENDING → PROCESSING → PUBLISHED | FAILED`.
- **Reaper:** cron 30s — `PROCESSING` com `updatedAt < now()-120s` volta para `PENDING` (crash-safe).
- Publicação usa envelope já montado; publisher confirms habilitado.
- Testes: reaper recupera órfãs; falha transitória mantém pending com `attemptCount+1`; >5 → `FAILED`.

## 4.3 Consumidor de eventos de estoque

`shared/messaging/retry.helper.ts` aplica §3.4 da Spec 3 (x-death `entry.count`, sem publicação manual dupla). Específicos deste app:

| Caso | Comportamento |
|---|---|
| Validação de envelope inválida | DLQ terminal direta (`dlq.ordem-servico`) + ack |
| Falha transitória (< 3) | nack(false) → delay queue → retry com rk preservada |
| Falha transitória (≥ 3) | publica em `trackland.os.dlq` rk `os.#` + ack |
| OS inexistente | permanente → terminal (mantém comportamento) |

## 4.4 Rate limiting real (B3, E6)

- Registrar `ThrottlerGuard` como `APP_GUARD`; storage Redis compartilhado.
- Corrigir env: **`THROTTLER_LIMIT`** (código e `.env.example` consistentes).
- Limites: global `{ ttl: THROTTLER_TTL(60s), limit: THROTTLER_LIMIT(100) }`; rota específica `POST /ordens-servico` com `@Throttle({ default: { limit: 8, ttl: 60_000 } })` → k6 E6 (15 reqs) atinge 429 de forma determinística.
- `GET /ordens-servico*`, health e `/metrics` com `@Skip()`.
- Resposta 429 no formato NestJS padrão (`statusCode`, `message`).

## 4.5 Bootstrap resiliente (B1)

Via `shared/bootstrap/app.bootstrap.ts`:
- Waits obrigatórios apenas: Postgres, RabbitMQ (timeout configurável `BOOTSTRAP_WAIT_TIMEOUT`, default 30s).
- OTel Collector: tentativa única curta (3s); indisponível → log warn e segue (**observabilidade não bloqueia execução**).
- Env essenciais validadas fail-fast (`DATABASE_URL`, `RABBITMQ_URL`, `JWT_SECRET`, `REDIS_HOST/PORT`).

## 4.6 Novas rotas (teardown k6 + consulta)

| Rota | Auth | Semântica |
|---|---|---|
| `GET /ordens-servico/:id` | JWT dono ou admin | consulta direta (k6 polling O(1)); 404 fora do escopo do cliente |
| `DELETE /ordens-servico/:id` | **admin** | hard delete (ambiente de teste/administração); registra log de auditoria |

## 4.7 Reverificação de pendentes (E5)

- `EstoqueReverificacaoJob` registrado como provider; cron **5s**.
- Algoritmo: seleciona `disponibilidade_estoque_records.naoProcessados` → para cada OS `PENDENTE_ESTOQUE` cujo perfil tem chance real (ou todas pendentes há < 30 min), grava outbox `os.criada` com **envelope canônico** (`data.ordemServicoId` etc.) → fluxo feliz reusa tudo.
- Marca record como processado (idempotente). Máx. 1 reavaliação por OS/minuto (evita tempestade).

## 4.8 Limpeza de código morto (M5)

Remover: `rabbitmq.service.ts`, `OrdemServicoPublisher` (substituído pelo outbox), provider duplicado de `EstoqueDisponivelNovamenteHandler`. `error-classifier.util.ts` migra para shared.

## 4.9 Tabela de erros HTTP definitiva (resolve B2)

| Condição | HTTP |
|---|---|
| DTO inválido (class-validator) | 400 |
| Sem/inválido token | 401 |
| Recurso de outro cliente / role insuficiente | 403 |
| OS não encontrada no escopo | 404 |
| Transição de estado ilegal | 409 |
| Regra de negócio violada (demais DomainException) | 422 |
| Rate limit | 429 |

Swagger documenta todos.

## 4.10 Critérios de aceite

- [ ] Teste unitário: outbox sem rk com evento → lança erro (C1)
- [ ] Teste integração: cancelamento → fila `estoque.os-cancelada` recebe mensagem (rk correta)
- [ ] Teste integração: envelope `indisponivel` que falhe 2× volta com MESMA rk; na 3ª vai à `dlq.ordem-servico`
- [ ] E6-like: 15 POSTs rápidos ⇒ ≥1 resposta 429
- [ ] App sobe com OTel collector desligado
- [ ] Reaper: linha PROCESSING órfã volta a publicar

---

## 4.11 Status de implementação (F3 ✅)

- **C1** repository: fail-fast (`evento sem routingKey → erro`) + payload outbox = envelope nativo; `responder-pendencia` passa `RK.OS_CANCELADA`. Coberto por `ordem-servico.repository.spec`.
- **E5** job registrado como provider, cron 5s, grava outbox `os.criada` c/ envelope; flag `processado` em `disponibilidade_estoque_records` (+ migration); interação com claim resolvida via R17 (Spec 2).
- **B3** ThrottlerGuard global (APP_GUARD) + Redis storage existente + `@Throttle` 8/min no POST; `@SkipThrottle` em GETs/health. `.env.example` atualizado.
- **§4.6** rotas novas: `GET /ordens-servico/:id` (dono/admin, fora do escopo→404) e `DELETE /:id` (admin, hard delete + log de auditoria).
- **M5** `OrdemServicoPublisher` removido (outbox é o caminho) + provider duplicado do handler eliminado.
- **D** bootstrap compartilhado (`bootstrapApp`): env fail-fast, waits Postgres/RabbitMQ/Redis, OTel **não-bloqueante** (criterio §4.10 atendido).
- Pendências pós-F3 (integração/E2E ficam p/ F5): teste de cancelamento→fila, envelope falhando 2×→mesma rk→DLQ na 3ª, 429 real sob k6.
