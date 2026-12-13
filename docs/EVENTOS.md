# Eventos e mensageria

## Topologia

```
Exchange: trackland.events (topic)
  ordem.criada        ──▶ fila estoque.ordem.criada        (ms-estoque)
  ordem.cancelada     ──▶ fila estoque.ordem.cancelada     (ms-estoque)
  estoque.reservado   ──▶ fila ordem.estoque.reservado     (ms-ordem-servico)
  estoque.indisponivel──▶ fila ordem.estoque.indisponivel  (ms-ordem-servico)

Exchange: trackland.dlx (topic)
  #                   ──▶ fila trackland.dlq
```

As filas são duráveis. O `DlqDeclarator` (compartilhado) declara a DLQ e o
binding `#` no DLX. Mensagens publicadas com `persistent: true`.

## Envelope canônico

```json
{
  "eventId": "5f0c2c7e-8d5e-4c1b-9d0a-2f7d1c3b4a5e",
  "eventType": "ordem.criada",
  "occurredAt": "2026-12-12T12:00:00.000Z",
  "correlationId": "opcional (x-request-id)",
  "payload": {}
}
```

- `eventId` é gerado no publisher (`randomUUID`).
- `eventType` é a routing key.
- `payload` segue os contratos em `packages/contracts`.
- Consumidores validam o envelope (`unwrapEventEnvelope`); payload inválido é
  logado e confirmado (ack) para não poluir a DLQ com lixo permanente.

## Contratos

| Evento | Payload | Produtor | Consumidor |
| --- | --- | --- | --- |
| `ordem.criada` | `ordemServicoId`, `clienteId`, `veiculoId`, `perfilMonitoramentoId` | OS | Estoque |
| `ordem.cancelada` | `ordemServicoId`, `clienteId` | OS | Estoque |
| `estoque.reservado` | `ordemServicoId`, `dispositivosReservados[]` | Estoque | OS |
| `estoque.indisponivel` | `ordemServicoId`, `motivo`, `dispositivosFaltantes[]` | Estoque | OS |

Motivos de indisponibilidade: `ESTOQUE_INSUFICIENTE`, `PERFIL_NAO_MAPEADO`,
`RESERVA_EXPIRADA`.

## Garantias e resiliência

### Publicação

### Outbox transacional

Toda escrita que gera evento grava a linha em `outbox_messages` **na mesma
transação** do agregado (OS, reserva, expiração). `OutboxPublisherJob`:

- reivindica lotes com `FOR UPDATE SKIP LOCKED LIMIT 20`;
- publica com o `eventId` estável da linha;
- marca `PUBLISHED`, `FAILED` (DLQ) ou reagenda com backoff;
- recupera linhas `PROCESSING` travadas (crash) após 60s;
- expõe `trackland_outbox_pending` e `trackland_outbox_failed_total`.

`EventPublisher` continua com 3 tentativas, backoff, DLQ e mensagens
persistentes. Se o publish falhar de forma definitiva, a reconciliação periódica
cria uma nova tentativa para OS ainda não alocadas. Duplicatas são seguras
porque o `eventId` é estável e os consumidores são idempotentes.

### Consumo e idempotência

Cada consumidor executa, na **mesma transação**:

1. `IdempotencyService.markProcessed(manager, eventId, eventType)`.
   - `INSERT ... ON CONFLICT DO NOTHING RETURNING` devolve `true` apenas na
     primeira vez. Não aborta a transação em duplicata.
2. Efeito de negócio (alocar, marcar pendente, reservar, liberar).
3. Commit.

Se o evento for reentregue com o mesmo `eventId`, o efeito é ignorado.

### Concorrência na reserva

No estoque:

- **Advisory lock por OS**: `pg_advisory_xact_lock(hashtext(ordemServicoId))`
  serializa o evento original e a reconciliação da mesma OS.
- **Lock por dispositivo**: `SELECT ... FOR UPDATE SKIP LOCKED LIMIT 1` por tipo.
  Sem `LIMIT 1`, o `FOR UPDATE` bloquearia todas as linhas do tipo e outro
  consumidor poderia receber `SKIP LOCKED` total (bug corrigido).
- **Índice único parcial** em `reservas(dispositivoId) WHERE status='ATIVA'`
  como última barreira.

### Retry e DLQ

O handler do RabbitMQ (`@RabbitSubscribe`) usa o DLX configurado na fila. Erros
transitórios são propagados e a mensagem é reencaminhada para o DLX/DLQ. Erros
de negócio esperados (`ESTOQUE_INSUFICIENTE`, `PERFIL_NAO_MAPEADO`,
`RESERVA_EXPIRADA`) não são exceções: viram evento de resposta no outbox e a
mensagem é confirmada.

Profundidade de filas e DLQ é coletada pela Management API e exposta em
`trackland_rabbitmq_queue_messages{queue,state}` e
`trackland_rabbitmq_dlq_messages`.

Operação da DLQ em [`OPERACAO.md`](OPERACAO.md).

### Reconciliação

`ReconciliaNaoAlocadasJob` roda a cada 30s e reanuncia `ordem.criada` para OS
`CRIADA`/`PENDENTE`. Cobre:

- publish original falho;
- indisponibilidade temporária de estoque;
- evento perdido.

O estoque, ao ver reservas ativas existentes para a OS, republica
`estoque.reservado` em vez de reservar novamente.

### Expiração

`ReservaExpiradaJob` roda a cada minuto:

- busca reservas `ATIVA` com `expiraEm <= now` (lock);
- libera dispositivos (`DISPONIVEL`) e marca reservas `EXPIRADA`;
- publica `estoque.indisponivel` com `motivo=RESERVA_EXPIRADA`;
- a OS aceita `ALOCADA → PENDENTE` apenas nesse motivo.

## Como adicionar um novo evento

1. Defina payload e routing key em `packages/contracts`.
2. Adicione fila em `QUEUES` (prefixo do serviço consumidor).
3. Publique com `EventPublisher.publish(ROUTING_KEYS.X, payload)`.
4. Consuma com `@RabbitSubscribe` + `unwrapEventEnvelope`.
5. Use `IdempotencyService` e `markProcessed` na transação.
6. Emita métricas `trackland_eventos_processados_total`.
7. Adicione teste unitário do consumer e, se possível, um teste de integração.
8. Documente aqui e em [`ARQUITETURA.md`](ARQUITETURA.md).

## Inspeção rápida

```bash
# management UI
open http://localhost:15672   # dev / dev-pass

# filas e mensagens (dentro do container)
docker compose exec rabbitmq rabbitmqctl list_queues name messages_ready messages_unacknowledged

# logs dos serviços
docker compose logs -f ms-ordem-servico ms-estoque
```
