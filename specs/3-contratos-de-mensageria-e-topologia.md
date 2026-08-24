# Spec 3 – Contratos de Mensageria e Topologia (fonte única)

> Resolve: C1, C2, C4, C5, M2, M6 + drift de contratos. Implementada em `libs/shared/src/messaging/topology.ts` e `event-envelope.ts`.

## 3.1 Exchanges

| Exchange | Tipo | Durável | Uso |
|---|---|---|---|
| `trackland.os` | topic | sim | Eventos de negócio (substitui `ordem-servico.exchange`) |
| `trackland.os.dlx` | topic | sim | Retry delay (dead-letter das filas de consumo) |
| `trackland.os.dlq` | topic | sim | Terminal pós-esgotamento de retries |

**Renomeação:** nomes ganham prefixo do domínio (`trackland.*`) para eliminar ambiguidade "exchange do serviço A usada pelo B". Ambos os apps declaram as 3 exchanges **a partir da mesma constante** (idempotente).

## 3.2 Routing keys (constantes tipadas)

```ts
export const RK = {
  OS_CRIADA:            'os.criada',
  OS_CANCELADA:         'os.cancelada',        // C1: passa a existir de fato
  ESTOQUE_RESERVADO:    'estoque.reservado',
  ESTOQUE_INDISPONIVEL: 'estoque.indisponivel',
  ESTOQUE_DISPONIVEL:   'estoque.disponivel',
} as const;
```

## 3.3 Filas e bindings

| Fila | Bind (exchange ← rk) | Args críticos |
|---|---|---|
| `estoque.os-criada` | trackland.os ← `os.criada` | durable; DLX=`trackland.os.dlx` |
| `estoque.os-cancelada` | trackland.os ← `os.cancelada` | idem |
| `estoque.os-criada.delay` | dlx ← `os.criada` | TTL=10s; DLX=`trackland.os`; **SEM `x-dead-letter-routing-key`** ⭐ |
| `estoque.os-cancelada.delay` | dlx ← `os.cancelada` | idem ⭐ |
| `os.eventos-estoque` | trackland.os ← `estoque.*` | durable; DLX=`trackland.os.dlx` |
| `os.eventos-estoque.delay` | dlx ← `estoque.*` | TTL=10s; DLX=`trackland.os`; **SEM dlrk** ⭐ |
| `dlq.estoque` | dlq ← `estoque.#` | terminal do ms-estoque |
| `dlq.ordem-servico` | dlq ← `os.#` | terminal do ms-ordem-servico (M2 resolvido) |

⭐ **Regra central (corrige C2):** filas de delay **nunca** definem `x-dead-letter-routing-key`. Sem esse argumento o RabbitMQ preserva a routing key original da mensagem ao retornar — `estoque.indisponivel` volta como `indisponivel`, não vira `reservado`.

## 3.4 Protocolo de retry (corrige C4 e C5)

Implementado em `shared/messaging/retry.helper.ts`, usado por todos os consumers:

```
falha transitória:
  count = getXDeathCount(headers, minhaFilaPrincipal)     // lê entry.count, não length
  se count >= MAX_RETRIES(3):
      publish(trackland.os.dlq, rkTerminalDaApp, envelope+erro)  // UMA cópia, terminal
      ack()
  senão:
      nack(false)   // → dlx → fila .delay → retorna com MESMA rk após TTL

falha permanente (validação/negócio):
      publish direto na dlq terminal + ack
```

Proibições rígidas (lint review):
- ❌ publicar manualmente na DLX **e** fazer `nack(false)` no mesmo caminho (era a duplicação C5);
- ❌ contar retries por `x-death.length`.

## 3.5 Envelope padrão de eventos (payloads versionados)

Todos os eventos carregam:

```ts
interface EventEnvelope<T> {
  eventId: string;          // UUID gerado pelo produtor (idempotência)
  eventType: string;        // ex.: 'estoque.reservado'
  eventVersion: 1;
  occurredAt: string;       // ISO-8601
  data: T;                  // payload específico
}
```

Schemas `data` (class-validator, na lib compartilhada):

| Evento | Campos `data` |
|---|---|
| `os.criada` | `ordemServicoId*`, `clienteId*`, `veiculoId*`, `perfilMonitoramentoId*` (UUIDs) — **elimina M6** (reverificação passa a usar este mesmo schema) |
| `os.cancelada` | `ordemServicoId*`, `motivo?` |
| `estoque.reservado` | `ordemServicoId*`, `dispositivosReservados*: {numeroSerie, tipo}[]` |
| `estoque.indisponivel` | `ordemServicoId*`, `dispositivosFaltantes: string[]`, `motivo: 'ESTOQUE_INSUFICIENTE' \| 'PERFIL_NAO_MAPEADO'` ⭐ |
| `estoque.disponivel` | `ordemServicoId?`, `dispositivosDisponiveis: {numeroSerie, tipo}[]` |

⭐ `motivo: PERFIL_NAO_MAPEADO` formaliza a decisão D-C3 (Spec 4): perfil desconhecido é **resposta de negócio**, não erro.

Consumers validam com `whitelist: true` mas **sem** `forbidNonWhitelisted` (evita quebrar produtor por campo novo — lição M6).

## 3.6 Publicação

- Sempre **após commit** da transação DB (outbox pattern garante; M7 resolvido removendo publish inline em `reserva.controller.ts`).
- Publisher único compartilhado usa publisher-confirms quando disponível; mensagens persistentes.
- Headers obrigatórios: `traceparent` (propagação OTel), `eventId`.

## 3.7 Fluxos ponta-a-ponta resultantes

```
FELIZ:      POST /ordens-servico → outbox(os.criada)
            → estoque reserva → estoque.reservado → os.alocar() = ALOCADA

INDISPONÍVEL: perfil sem estoque → estoque.indisponivel(motivo=ESTOQUE_INSUFICIENTE)
            → PENDENTE_ESTOQUE → cliente decide AGUARDAR/CANCELAR
              └ cancelar → outbox(os.cancelada) → libera reservas → estoque.disponivel

REALOCAÇÃO: estoque.disponivel → handler grava record
            → ReavaliacaoPendentesJob (cron 5s) republica outbox os.criada
            → fluxo feliz → ALOCADA
```

## 3.8 Critérios de aceite

- [ ] Grep prova: nenhum literal de exchange/fila/rk fora de `topology.ts`
- [ ] Teste unitário `retry.helper.spec`: x-death com `count=2/3/5` comporta-se conforme §3.4
- [ ] Teste de integração topologia: mensagem `estoque.indisponivel` falhando 1× retorna à fila com **rk preservada**
- [ ] Schemas de evento compartilhados importados por produtor e consumidor nos dois apps

---

## 3.9 Status de implementação (F3 ✅)

- `topology.ts` reescrito com os canônicos desta spec (exchanges `trackland.*`, filas §3.3, `RETRY`, `terminalDlqRoutingKey`); curinga `estoque.*` = `RK.ESTOQUE_WILDCARD`.
- Topology services ×2 declaram as 3 exchanges, filas principais/delay/DLQs terminais (M2) com bindings §3.3 — delays **sem** `x-dead-letter-routing-key` (C2).
- Envelope §3.5 na lib (`createEnvelope`/schemas/`validateEnvelope`), adotado por todos os produtores e consumidores; consumers com `whitelist:true` sem `forbidNonWhitelisted`.
- Protocolo §3.4 no `RetryHelper`: decisão `nack-retry`/`ack-terminal`; DLQ terminal recebe cópia única via rk preservada (C5); contador lê `x-death[].count` da fila principal (C4).
- Testes: `retry.helper.spec` (x-death count=0/2, permanente vs transitória, fallback), `event-envelope.spec` (válido, sem schema, sem data, campo obrigatório).
