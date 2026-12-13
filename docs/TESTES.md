# Testes

## Pirâmide adotada

| Camada | Ferramenta | O que cobre | Comando |
| --- | --- | --- | --- |
| Unitário | Jest + ts-jest | domínio, serviços, consumers, guards, repositórios (mocks) | `pnpm test` |
| Integração | Jest + **Testcontainers** | PostgreSQL real, concorrência, outbox, auditoria, RBAC | `pnpm test:integration` |
| Contratos | **Pact** | mensagens `estoque.reservado`/`estoque.indisponivel` | `pnpm test:pact` |
| E2E | Docker Compose + k6 | fluxo completo entre serviços | `pnpm e2e` |
| Performance/SLO | k6 | latência p95, erro, checks | `pnpm perf` |

## Unitários

```bash
pnpm test
pnpm --filter ms-estoque test:unit
pnpm --filter @trackland/shared test
```

Cobertura mínima configurada:

- `ms-ordem-servico`: 80% statements/lines/functions, 75% branches.
- `ms-estoque`: 75% statements/lines/functions, 65% branches.

Os testes ficam ao lado do código (`*.spec.ts`). O coverage exclui `main.ts`,
módulos, migrations e mocks.

## Integração com Testcontainers

Não depende de banco local: o Testcontainers sobe e descarta um PostgreSQL.

```bash
pnpm test:integration
```

Suítes:

- `apps/ms-estoque/test/reserva-concorrencia.integ.spec.ts`:
  1. duas OS concorrentes não recebem o mesmo dispositivo;
  2. eventos concorrentes para a mesma OS não duplicam reservas (advisory lock).
- `apps/ms-ordem-servico/test/ordens-consumer.integ.spec.ts`:
  1. OS + outbox + auditoria na mesma transação e publicação pelo
     `OutboxPublisherJob`;
  2. `estoque.reservado` idempotente → `ALOCADA`;
  3. `estoque.indisponivel` → `PENDENTE`;
  4. escopo por cliente (404 para outro cliente) e visão do admin.

Requisito: Docker acessível. O CI (`ubuntu-latest`) já tem Docker.

## Contratos Pact

```bash
pnpm test:pact
```

- Consumidor `ms-ordem-servico` gera
  `apps/ms-ordem-servico/pacts/ms-ordem-servico-ms-estoque.json`.
- Provider `ms-estoque` verifica o mesmo arquivo.
- O script raiz roda consumidor e depois provider (ordem importa).

O CI publica os pactos como artefato. Para publicar em Pact Broker, adicione
`publish`/`pactBrokerUrl` conforme a documentação do Pact.

## E2E

```bash
pnpm e2e
```

O script:

1. `docker compose down -v` (reset determinístico);
2. `docker compose up -d --build --wait`;
3. roda `k6-fluxo`, `k6-pendencia`, `k6-cancelamento`, `k6-rate`;
4. derruba o stack no final (a menos que `KEEP=1`).

Cenários e expectativas:

| Cenário | Verifica |
| --- | --- |
| `fluxo-feliz.js` | POST 201, OS converge para `ALOCADA`, dispositivos preenchidos |
| `pendencia.js` | OS converge para `PENDENTE` (perfil sem `SENSOR_PRESSAO`) |
| `cancelamento.js` | OS alocada → `CANCELADA` |
| `rate-limit.js` | 2xx e 429 no POST `/v1/ordens` |
| `load.js` | carga contínua + cancelamento para o dashboard |

## Performance / SLO

```bash
pnpm perf
```

Sobe o stack, roda 2 minutos de carga e falha o processo se:

- `http_req_duration p95 >= 500ms`;
- `http_req_failed >= 1%`;
- `checks < 99%`.

O workflow `.github/workflows/performance.yml` roda manualmente e no noturno.
As regras de SLO também estão no Prometheus (`trackland:http_error_ratio5m`,
`trackland:http_latency_p95_5m`) e disparam alertas no Alertmanager.

## k6 avulso

```bash
pnpm k6:dev:fluxo
pnpm k6:dev:pendencia
pnpm k6:dev:cancelamento
pnpm k6:dev:rate
pnpm k6:dev:load
```

Se repetir cenários sem reset, o estoque pode esgotar e o rate limit pode
acumular. Solução:

```bash
pnpm stack:reset
# ou, para limpar só o throttler:
docker compose exec redis redis-cli FLUSHALL
```

## Como adicionar testes

### Unitário de consumer

- Mockar `DataSource.transaction` para executar o callback com um `manager` fake.
- Mockar `IdempotencyService`, repositórios e outbox.
- Testar: sucesso, duplicado, payload inválido, erro transitório.

### Integração

- Adicionar `*.integ.spec.ts` em `apps/*/test`.
- Usar `PostgreSqlContainer` (padrão dos testes existentes).
- Isolar dados por teste (`beforeEach` limpa tabelas).

### Pact

- Adicionar a interação no consumidor (`MessageConsumerPact`) e o handler no
  provider (`MessageProviderPact`).
- Rodar `pnpm test:pact`.

## CI

- `.github/workflows/ci.yml`: lint, build, unitários, integração
  (Testcontainers), Pact, build Docker e validação de compose/alertas.
- `.github/workflows/e2e.yml`: E2E manual/agendado com artefato de logs.
- `.github/workflows/performance.yml`: gate de performance/SLO.
- `.github/workflows/cd.yml`: publicação no GHCR em tags.

Detalhes em [`CI-CD.md`](CI-CD.md).
