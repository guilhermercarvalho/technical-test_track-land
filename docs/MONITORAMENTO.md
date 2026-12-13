# Monitoramento em tempo real

## URLs

| Ferramenta | URL | Credenciais (dev) |
| --- | --- | --- |
| Grafana | http://localhost:3002 | `dev` / `dev-pass` |
| Prometheus | http://localhost:9090 | — |
| Alertas (Prometheus) | http://localhost:9090/alerts | — |
| Alertmanager | http://localhost:9093 | — |
| Targets | http://localhost:9090/targets | — |
| Loki (API) | http://localhost:3100 | — |
| Tempo (API) | http://localhost:3200 | — |
| RabbitMQ | http://localhost:15672 | `dev` / `dev-pass` |
| Métricas OS | http://localhost:3000/metrics | — |
| Métricas Estoque | http://localhost:3001/metrics | — |

Dashboard provisionado: **Track Land — Visão Geral**
(`docker/grafana/dashboards/trackland-overview.json`).

## Como ver o monitoramento em tempo real

1. Suba o stack:

   ```bash
   pnpm stack:up
   ```

2. Abra o Grafana em http://localhost:3002.
3. Gere tráfego contínuo (3 VUs, ~2 min, sem estourar o rate limit):

   ```bash
   pnpm k6:dev:load
   ```

4. Observe os painéis:

   - **k6 — requisições/s e VUs**: `sum(rate(k6_http_reqs_total[1m]))`
   - **k6 — falhas HTTP (%)**: `avg(k6_http_req_failed_rate) * 100`
   - **OS por status (atual)**: `sum by (status) (trackland_ordens_servico)`
   - **Dispositivos por status**: `sum by (status) (trackland_estoque_dispositivos)`
   - **Reservas de dispositivos /min**:
     `rate(trackland_estoque_reservas_total[1m]) * 60`
   - **Outbox pendente**: `sum(trackland_outbox_pending)`
   - **DLQ**: `max(trackland_rabbitmq_dlq_messages)`
   - **Backlog por fila**: `trackland_rabbitmq_queue_messages{state="ready"}`
   - **SLO**: `trackland:http_error_ratio5m` e `trackland:http_latency_p95_5m`

6. **Traces**: Grafana → Explore → Tempo → serviço `ms-ordem-servico` ou
   `ms-estoque`. Use `correlation.id`/`x-request-id` para correlacionar com logs.
7. **Logs**: Grafana → Explore → Loki →
   `{service="ms-ordem-servico"} |~ "ERROR|WARN"` (ou `container`).

5. Para um cenário pontual:

   ```bash
   pnpm k6:dev:fluxo        # ALOCADA
   pnpm k6:dev:pendencia    # PENDENTE
   pnpm k6:dev:cancelamento # CANCELADA
   pnpm k6:dev:rate         # 429
   ```

## Catálogo de métricas

Todas as métricas de aplicação têm o label `service` (`ms-ordem-servico` ou
`ms-estoque`). Métricas default do processo têm prefixo `trackland_`.

### HTTP (ambos)

| Métrica | Tipo | Labels |
| --- | --- | --- |
| `trackland_http_requests_total` | counter | `method`, `route`, `status` |
| `trackland_http_request_duration_seconds` | histogram | `method`, `route` |
| `trackland_process_cpu_seconds_total` | counter | — |
| `trackland_nodejs_*` | vários | — |

### Mensageria (ambos)

| Métrica | Tipo | Labels |
| --- | --- | --- |
| `trackland_eventos_publicados_total` | counter | `evento`, `resultado` (`sucesso`/`dlq`/`falha`) |
| `trackland_eventos_processados_total` | counter | `evento`, `resultado` |
| `trackland_outbox_pending` | gauge | — |
| `trackland_outbox_failed_total` | counter | `evento` |
| `trackland_rabbitmq_queue_messages` | gauge | `queue`, `state` (`ready`/`unacked`) |
| `trackland_rabbitmq_queue_consumers` | gauge | `queue` |
| `trackland_rabbitmq_dlq_messages` | gauge | — |

### OS

| Métrica | Tipo | Labels |
| --- | --- | --- |
| `trackland_ordens_servico` | gauge | `status` |
| `trackland_ordens_criadas_total` | counter | — |

### Estoque

| Métrica | Tipo | Labels |
| --- | --- | --- |
| `trackland_estoque_dispositivos` | gauge | `status` |
| `trackland_estoque_reservas_total` | counter | — |

## PromQL úteis

```promql
# requisições por segundo por serviço
sum by (service) (rate(trackland_http_requests_total[1m]))

# p95 de latência por rota
histogram_quantile(0.95,
  sum by (le, route) (rate(trackland_http_request_duration_seconds_bucket[5m])))

# taxa de 5xx
sum(rate(trackland_http_requests_total{status=~"5.."}[5m]))

# OS por status
sum by (status) (trackland_ordens_servico)

# estoque disponível
sum(trackland_estoque_dispositivos{status="DISPONIVEL"})

# reservas por minuto
rate(trackland_estoque_reservas_total[1m]) * 60

# eventos com falha definitiva
sum by (evento) (increase(trackland_eventos_publicados_total{resultado="dlq"}[10m]))

# outbox e filas
sum(trackland_outbox_pending)
max(trackland_rabbitmq_dlq_messages)
sum by (queue) (trackland_rabbitmq_queue_messages{state="ready"})

# SLOs gravados
trackland:http_error_ratio5m
trackland:http_latency_p95_5m
```

## Alertas

`docker/prometheus/alerts.yml` define:

- disponibilidade (`TracklandServiceDown`), 5xx, latência p95;
- eventos publicados na DLQ;
- backlog do outbox e filas;
- DLQ não vazia;
- burn rate de SLO de disponibilidade (fast/slow) e latência.

O Prometheus envia alertas ao **Alertmanager** (`http://localhost:9093`). Plugue
Slack/webhook/PagerDuty em `docker/alertmanager/alertmanager.yml`.

## Logs e traces

- **Loki/Promtail** coleta stdout dos containers; consulte no Grafana → Explore
  ou via API:
  ```bash
  curl -sG http://localhost:3100/loki/api/v1/query_range \
    --data-urlencode 'query={service="ms-ordem-servico"}' --data-urlencode 'limit=5'
  ```
- **Tempo** recebe traces OTLP via collector:
  ```bash
  curl -s 'http://localhost:3200/api/search?tags=service.name%3Dms-ordem-servico&limit=5'
  ```
- **Correlação**: middleware aceita/gera `x-request-id`, adiciona ao span e
  devolve `x-trace-id`. Logs HTTP incluem `correlationId`.
- Em produção, o driver de logs do Docker tem rotação configurada; Promtail
  coleta os arquivos. Logs estruturados (JSON) são próximos passos.

## k6 e remote write

Os cenários k6 rodam com `--out experimental-prometheus-rw` e enviam para
`http://prometheus:9090/api/v1/write` (receiver habilitado no Prometheus).
Por isso as métricas `k6_*` aparecem no Grafana mesmo sem scrape do k6.

## Troubleshooting

| Sintoma | Verificação |
| --- | --- |
| Grafana sem dados | `docker compose ps`; targets em `/targets`; aguardar 10–15s |
| Target `ms-estoque` down | `curl localhost:3001/metrics`; logs do container |
| k6 sem métricas | rodar com profile `loadtest`; conferir `K6_PROMETHEUS_RW_SERVER_URL` |
| Sem OS no dashboard | gerar tráfego (`pnpm k6:dev:load`) |
| Alertas em `pending` | aguardar `for:`; verificar expressão em `/alerts` |
| Alerta não notifica | revisar `docker/alertmanager/alertmanager.yml` e `/api/v2/alerts` |
| Sem traces | `OTEL_ENABLED=true`; collector/Tempo up; ver logs `[tracing]` |
| Sem logs no Loki | `promtail` com acesso a `/var/run/docker.sock` e containers |
| Latência alta | ver pool de conexões, Rabbit, locks (`pg_stat_activity`) |

Mais em [`OPERACAO.md`](OPERACAO.md).
