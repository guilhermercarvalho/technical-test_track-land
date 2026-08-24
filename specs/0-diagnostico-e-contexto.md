# Spec 0 – Diagnóstico e Contexto

> **Status:** Aprovado pendente revisão do autor
> **Data:** 2026-08-23
> **Escopo:** Estado atual do repositório, falhas encontradas (com evidências) e lições aprendidas. Este documento justifica todas as decisões das specs 1–7.

---

## 0.1 Visão geral do repositório hoje

```
track-land/
├── .devcontainer/            # Ambiente VS Code (NÃO é runtime)
│   ├── docker-compose.yml    # Sobe o container "app" do VS Code + infra
│   └── ...
├── ms-ordem-servico/         # Projeto NestJS autônomo (porta 3000)
├── ms-estoque/               # Projeto NestJS autônomo (porta 3001)
├── k6.js                     # Script de carga na raiz, solto
├── temp/, *.txt              # Exportações descartáveis (DeepSeek context)
└── README.md                 # Descreve apenas ms-ordem-servico
```

Problemas estruturais:

| # | Problema | Consequência |
|---|----------|--------------|
| A1 | Dois projetos npm independentes (`node_modules`, tsconfig, deps duplicadas/divergentes) | Duplicação de logger, tracing, métricas, guards, topologia AMQP; risco de drift de contratos |
| A2 | Contratos de mensageria definidos implicitamente em cada serviço (strings espalhadas) | Bugs de integração silenciosos (ver C1, C2) |
| A3 | `k6.js` solto na raiz, sem compose/runtime para executá-lo | Nenhum caminho documentado reproduzível para rodar carga |
| A4 | Sem orquestração de runtime (só devcontainer) | Impossível subir a stack fora do VS Code |

## 0.2 Lição crítica: `.devcontainer` ≠ runtime

**Evidência:** `.devcontainer/docker-compose.yml`

1. O serviço `app` é **o próprio container do VS Code** (`build.context: .`). Qualquer `docker compose up` nele tenta buildar o devcontainer — falha ou sobe ambiente errado.
2. Os `.env` dos serviços apontam para hostnames **da rede interna desse compose** (`db`, `queue`, `redis`) — as apps só resolvem DNS dentro dele.
3. `otel-collector` tem `depends_on: app` → não sobe sem o container do VS Code; e `main.ts` do ms-ordem-servico **bloqueia o bootstrap** esperando OTel na porta 4317 (`src/main.ts:93-95`) → app não sobe.
4. Grafana ocupa a porta **3001**, que colide com a porta do ms-estoque.
5. RabbitMQ usa imagem `rabbitmq:3-management` (**tag móvel**) → no dia da análise subiu versão nova e crashou com `Too short cookie string` (crash loop). Tag fixa elimina essa classe de surpresa.

**Decisão resultante:** criar `docker-compose.yml` na raiz dedicado a **runtime** (Spec 7), deixando `.devcontainer/` exclusivo para desenvolvimento no VS Code. Todo comando de execução passa a vir do runbook (Spec 7), nunca do devcontainer.

## 0.3 Falhas no fluxo assíncrono principal

O objetivo central ("criar OS → reservar estoque → ALOCADA") não completa. Causas-raiz confirmadas por leitura de código:

### Críticos (quebram o fluxo feliz)

| ID | Onde | Defeito |
|----|------|---------|
| C1 | `ms-ordem-servico/src/modules/ordem-servico/application/use-cases/responder-pendencia-estoque.use-case.ts:47` | Salva evento de cancelamento **sem routing key** → outbox publica com rk vazia → binding `os.cancelada` nunca casa → estoque nunca libera reserva. A string `'os.cancelada'` não existe em nenhum arquivo deste serviço. |
| C2 | `ms-ordem-servico/src/modules/ordem-servico/infrastructure/messaging/messaging-topology.service.ts:18-32` | Fila de delay define `x-dead-letter-routing-key` **fixa** = `estoque.reservado`. No RabbitMQ esse argumento **sobrescreve** a rk original de toda mensagem morta → qualquer `estoque.indisponivel` que passe pelo retry volta como `reservado` → OS é **alocada sem confirmação de estoque**. |
| C3 | Perfil desconhecido tratado como erro permanente | `PerfilToDispositivosService` lança `DomainException("não possui dispositivos mapeados")`; o consumer classifica como permanente → **DLQ direto, sem publicar `estoque.indisponivel`** → OS fica `CRIADA` eternamente. Quebra os cenários F2/F3/F4 do k6. |
| C4 | `ms-estoque .../messaging/retry-helper.ts:35-42` | Contagem de retry lê `xDeath.filter(...).length` (sempre ≤1). RabbitMQ mantém **uma entrada por fila** e incrementa `entry.count`. Resultado: retries transitórios **nunca esgotam** → loop infinito delay↔principal. |
| C5 | Retry duplo | Consumidor publica cópia manual na DLX **e** faz `Nack(false)` (fila já tem DLX) → cada falha gera **2 mensagens**; as vindas por Nack perdem o header → contador zera → crescimento geométrico. |

### Bloqueios de execução (impedem até subir)

| ID | Onde | Defeito |
|----|------|---------|
| B1 | `ms-ordem-servico/src/main.ts:87-95` | Bootstrap exige OTel Collector ativo (30 tentativas × 1s) antes do Nest subir. Observabilidade **não** pode ser pré-condição de execução. |
| B2 | Hostnames/portas | `.env` só funciona na rede do devcontainer; Grafana conflita com ms-estoque (3001); RabbitMQ tag móvel crashando (§0.2.5). |
| B3 | Seeds/migrations manuais | Perfis (`33d5ca9c-…`) e usuários (`cliente1/admin`) precisam de comandos manuais esquecíveis; k6 depende deles. |
| B4 | `k6.js` | Usa tipo `SENSOR_PRESSAO` inexistente no enum `TipoDispositivo` (F4 sempre falha); chama rotas DELETE inexistentes no teardown; E6 espera 429 mas throttler está **inerte** (sem `APP_GUARD`) e limite configurado (100/min) jamais seria atingido com 15 requests. |

### Médios/altos (confiabilidade)

| ID | Onde | Defeito |
|----|------|---------|
| M1 | Outbox publisher | Mensagens podem ficar presas em `PROCESSING` após crash (sem reaper). |
| M2 | `ordem-servico.final-dlx` | Publicada mas **nenhuma fila** `os.dlq` declarada/bindada neste serviço; `estoque.dlq` bindada com `#` rouba mensagens alheias. |
| M3 | Idempotência (ambos serviços) | Tabela sem unique constraint `(eventType, aggregateId)`; catch de `23505` é código morto; chaves divergentes (`os.criada` vs `PROCESSAR_OS`). |
| M4 | Rate limit | Guard nunca registrado (`APP_GUARD` ausente) + env var trocada (`THROTTLER_LIMIT` vs `.env THROTTLE_LIMIT`). |
| M5 | Código morto / providers órfãos | `RabbitMQService` (URL default `redis:5672`!), `OrdemServicoPublisher`, `EstoqueReverificacaoJob` nunca registrado, provider duplicado em `ordem-servico.module.ts`. |
| M6 | Reverificação | Job republica `os.criada` com `{aggregateId}` mas DTO do estoque exige `ordemServicoId` + `forbidNonWhitelisted` → DLQ imediata. |
| M7 | Publish dentro de transação DB | `reserva.controller.ts` publica AMQP dentro do callback transactional (evento fantasma se rollback). |
| M8 | Corrida expiração×cancelamento | Job libera dispositivos um-a-um em transações separadas; cancelamento simultâneo lança exceção → DLQ imediata. |

## 0.4 Inventário de contratos observados (estado atual)

Exchanges (topic): `ordem-servico.exchange`, `ordem-servico.dlx`, `ordem-servico.final-dlx`.
Routing keys produzidas: `os.criada`, `os.cancelada`(quebrada, C1), `estoque.reservado`, `estoque.indisponivel`, `estoque.disponivel`, `estoque.dlq`, `os.dlq`.

Filas: `estoque.nova.os`, `estoque.cancelamento` (+ delays), `os.estoque.events` (+ delay), `estoque.dlq`. **Ausente:** `os.dlq`.

Payloads: números de série em `dispositivosReservados/Disponiveis`; **tipos** em `dispositivosFaltantes`; reverificação usa campo errado (M6). Formalização completa na Spec 3.

## 0.5 Usuários/perfis de referência (seed atual)

| Identidade | Valor | Observação |
|---|---|---|
| cliente1 / 123456 | clientId `550e8400-…-0001` | seed ms-ordem-servico ✔ |
| cliente2 / 123456 | clientId `550e8400-…-0002` | idem ✔ |
| admin / admin | role admin | idem ✔ |
| FROTA_LEVE `33d5ca9c-4ddc-427a-b796-4e52f04abbd7` | GPS + SENSOR_TEMPERATURA + CHIP_COMUNICACAO | seed ms-estoque ✔ |
| FROTA_PESADA `21f03b20-63ad-4364-89af-7692aa013527` | **declarada, nunca semeada** | gap real para testar indisponibilidade→realocação |

Enum `TipoDispositivo`: apenas `GPS`, `SENSOR_TEMPERATURA`, `CHIP_COMUNICACAO` — sem tipo raro para cenário F4.

## 0.6 Critério de sucesso do programa

Executar `k6 run k6/scenarios/main.js` contra a stack subida pelo **compose de runtime da raiz** e obter:
- F1 (feliz): OS criada → `ALOCADA`;
- F2/F3: perfil inexistente → `PENDENTE_ESTOQUE` → cancelamento propaga liberação;
- F4: perfil real sem estoque → `PENDENTE_ESTOQUE` → reabastecimento → `ALOCADA`;
- E1–E6: validação 400, RBAC 403, cross-client 403, token inválido 401, rate-limit 429;
- Teardown limpo (sem resíduos, sem DLQ com mensagens do caminho feliz);
- `errors < 2%` e `checks > 95%`.
