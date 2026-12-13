# Operação e troubleshooting

## Comandos básicos

```bash
# dev
pnpm stack:up
pnpm stack:down
pnpm stack:reset
docker compose ps
docker compose logs -f --tail=100 ms-ordem-servico ms-estoque

# produção
pnpm prod:up
pnpm prod:down
pnpm prod:logs
docker compose --env-file .env.production -f docker-compose.prod.yml ps
```

## Health

| Endpoint | Significado |
| --- | --- |
| `/health` | liveness (processo vivo) |
| `/health/live` | liveness explícito |
| `/health/ready` | readiness: Postgres `SELECT 1` + RabbitMQ conectado |

```bash
curl -fsS localhost:3000/health/ready
curl -fsS localhost:3001/health/ready
```

Em produção, use readiness no load balancer e liveness para restart.

## Logs

```bash
docker compose logs -f ms-ordem-servico
docker compose logs -f ms-estoque
docker compose logs --since=15m ms-estoque | grep -E 'ERROR|WARN|reservado|indispon'
```

Mensagens importantes:

- `OS <id> alocada (N dispositivos)`
- `OS <id> marcada como PENDENTE`
- `estoque.reservado <eventId> aplicado à OS ...`
- `Publicação de '<evento>' esgotou retries; encaminhando para DLQ`
- `indisponível (tipos=..., faltantes=...)`

## RabbitMQ

UI: http://localhost:15672 (`dev`/`dev-pass` em dev).

```bash
docker compose exec rabbitmq rabbitmqctl list_queues name messages_ready messages_unacknowledged
docker compose exec rabbitmq rabbitmqctl list_exchanges name type
```

Filas:

- `estoque.ordem.criada`
- `estoque.ordem.cancelada`
- `ordem.estoque.reservado`
- `ordem.estoque.indisponivel`
- `trackland.dlq`

### DLQ

1. Abra **Queues → trackland.dlq**.
2. Inspecione payloads (`Get messages`).
3. Corrija a causa (bug, banco, contrato).
4. Reencaminhe para o exchange/fila original via management UI, shovel plugin ou
   script. Exemplo conceitual: publicar de volta no `trackland.events` com a
   routing key original.
5. Se for lixo permanente, descarte com registro.

Métricas relacionadas: `trackland_eventos_publicados_total{resultado="dlq"}` e
alertas em `/alerts`.

## Banco

```bash
# OS
docker compose exec postgres psql -U dev -d ms_ordem_servico_db
select status, count(*) from ordens_servico group by status;
select id, status, "criadoEm", "atualizadoEm" from ordens_servico order by "criadoEm" desc limit 10;
select * from message_idempotency order by "processadoEm" desc limit 10;
select action, "resourceType", "resourceId", "actorUsername", "correlationId" from audit_logs order by "createdAt" desc limit 10;
select "routingKey", status, attempts, "lastError" from outbox_messages order by "createdAt" desc limit 10;
select * from refresh_tokens order by "createdAt" desc limit 5;

# Estoque
docker compose exec postgres psql -U dev -d ms_estoque_db
select tipo, status, count(*) from dispositivos group by tipo, status;
select status, count(*) from reservas group by status;
select * from reservas where "ordemServicoId" = '<uuid>';
```

## Incidentes comuns

| Sintoma | Diagnóstico | Ação |
| --- | --- | --- |
| OS presa em `CRIADA` | outbox/consumer/estoque | ver `outbox_messages`, logs, `GET /v1/dispositivos`; aguardar reconciliação (30s) |
| OS `PENDENTE` eterna | perfil exige tipo sem estoque | cadastrar dispositivo admin ou mudar perfil |
| Estoque “insuficiente” com dispositivos disponíveis | versão antiga com bug do `LIMIT 1` | atualizar imagem; teste de integração cobre |
| `429` no POST /v1/ordens | rate limit 8/min por usuário | usar outro cliente/aguardar janela; `FLUSHALL` em dev |
| Login `429` | 20/min por IP | aguardar |
| Mensagens paradas na fila | consumer down / erro | `docker compose ps`, logs, `health/ready` |
| DLQ crescendo | falha definitiva de publicação/consumo | inspecionar DLQ e corrigir causa raiz |
| Grafana sem dados | Prometheus sem scrape ou stack recém-subida | `/targets`, `/metrics`, aguardar 10–15s |
| Outbox com backlog | broker/consumer/publisher | `trackland_outbox_pending`, logs `OutboxPublisherJob`, DLQ |
| Sem traces | collector/Tempo/OTEL_ENABLED | `docker compose ps otel-collector tempo`; logs `[tracing]` |
| Sem logs no Loki | Promtail/Docker socket | `docker compose ps promtail loki`; `/loki/api/v1/labels` |
| Alerta não notifica | Alertmanager sem receiver | `/api/v2/alerts`; config em `docker/alertmanager` |
| Migration `type already exists` | volume legado | migrations idempotentes já cobrem; se persistir, `stack:reset` |
| Redis indisponível | rate limit quebrado | `docker compose ps redis`; logs do OS |

## Outbox, filas e idempotência

```bash
# outbox (OS/estoque)
docker compose exec -T postgres psql -U dev -d ms_ordem_servico_db   -c "select status, count(*) from outbox_messages group by status"

# filas/DLQ
docker compose exec rabbitmq rabbitmqctl list_queues name messages_ready messages_unacknowledged

# idempotência HTTP
docker compose exec -T postgres psql -U dev -d ms_ordem_servico_db   -c 'select * from http_idempotency order by "createdAt" desc limit 5'
```

## Reconciliação e expiração

- `ReconciliaNaoAlocadasJob`: a cada **30s**, reanuncia `ordem.criada` para
  `CRIADA`/`PENDENTE`.
- `ReservaExpiradaJob`: a cada **1 min**, libera reservas vencidas (TTL 30 min) e
  publica `estoque.indisponivel` com `RESERVA_EXPIRADA`.
- `IdempotencyCleanupJob`: diário às 03:00, retenção
  `IDEMPOTENCY_RETENTION_DAYS` (default 7).

Não há endpoint administrativo para forçar jobs; reinicie o serviço ou aguarde o
intervalo. (Evolução possível: endpoint admin protegido.)

## Rate limit

```bash
# limpar contadores em dev
docker compose exec redis redis-cli FLUSHALL
```

Chaves de tracker: `user:<jwt-sub>` ou `ip:<ip>` (login).

## Reset de ambiente

```bash
pnpm stack:reset
```

Isso apaga Postgres, RabbitMQ e Redis. Use apenas em dev.

## Checklist de incidente

1. Qual serviço está unhealthy? (`docker compose ps`, `/health/ready`)
2. O broker está conectado? (logs `AmqpConnection`, `/health/ready`)
3. As filas estão crescendo? (`rabbitmqctl list_queues`)
4. Há mensagens na DLQ? (UI)
5. O banco responde? (`SELECT 1`, locks em `pg_stat_activity`)
6. O rate limit está bloqueando? (429, Redis)
7. A reconciliação/expiração está rodando? (logs dos jobs)
8. Qual a mudança mais recente? (imagem/tag, migration, config)
9. Rollback de imagem se necessário; migration de correção se schema.
10. Registrar timeline e causa raiz.
