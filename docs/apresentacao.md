# Teste Técnico Track Land — apresentação

> Documento de apoio para o avaliador. Consolida o contexto do desafio, o diagnóstico, a solução espec-driven e como reproduzir a prova de funcionamento. Fonte primária de detalhes técnicos: `specs/*`.
>
> Autor: Guilherme Carvalho · dev.gcarvalho@gmail.com

---

## 1. Descrição da vaga e contexto

Vaga de **Desenvolvedor FullStack Pleno** na **Track Land** — empresa de **monitoramento veicular e telemetria**. O teste técnico simulou uma entrevista com o produto real da empresa: foi entregue um repositório já implementado, porém **deliberadamente quebrado**, com a tarefa de fazê-lo funcionar de ponta a ponta e sob carga.

## 2. Core do desafio

> **Criar uma Ordem de Serviço → reservar estoque de dispositivos → OS chegar a `ALOCADA`**, com resiliência em mensageria assíncrona e prova de funcionamento sob k6.

O README original admitia o fracasso: *"o fluxo assíncrono (criação → alocação) não está se completando em ambiente local"*. O núcleo do teste era o **diagnóstico e a correção das causas-root**, não a construção de features novas.

### Estado recebido — falhas catalogadas (Spec 0)

| Grupo | Problemas |
|---|---|
| **C1–C5** | Fluxo principal, contratos AMQP, retry/delay/DLQ — mensageria quebrada em 5 pontos |
| **B1–B4** | Bootstrap travava sem OTel (`main.ts`, 30×1s); sem runtime fora do devcontainer; seeds/migrations manuais; `k6.js` inerte (throttler sem `APP_GUARD`, tipo de dispositivo inexistente, rotas DELETE inexistentes) |
| **M1–M8** | Outbox preso em `PROCESSING` (sem reaper); idempotência sem unique constraint; corrida de reserva (TOCTOU); delay queue sobrescrevia routing key; evento fantasma publicado dentro da transação; corrida expiração×cancelamento |

### Estado entregue

| Aspecto | Recebido | Entregue |
|---|---|---|
| Fluxo principal | Não completa (OS presa) | 10 cenários E2E verdes sob carga |
| Runtime | Só devcontainer (não sobe fora do VS Code) | `docker compose up -d --wait` sobe tudo com healthcheck |
| Contratos AMQP | Strings espalhadas e divergentes | Topologia única versionada em `libs/shared`, zero literais fora dela |
| Teste de carga | `k6.js` solto, sem caminho reproduzível | Suíte com 2 modos + script de aceite + relatório versionado |
| Observabilidade | OTel bloqueava bootstrap; Grafana colidia com porta da app | OTel→Jaeger/Prometheus/Grafana com dashboard provisionado como código |

---

## 3. Abordagem: refatoração spec-driven

Em vez de correções avulsas, o trabalho seguiu: **diagnóstico formal → especificações → execução em fases com critérios de saída**.

```
specs/0 (diagnóstico + evidências: arquivo:linha)
   └──> specs/1–7 (planejamento: arquitetura, mensageria, correções, k6, runbook)
            └──> código (cada decisão rastreável à causa-root) + F1–F6
```

Todas as fases têm gate verificável em `specs/1-planning.md`; o avaliador pode auditar **cada decisão até seu defeito de origem**.

### As correções mais representativas

- **C1 — Outbox sem routing key**: evento de cancelamento gravado sem rk → binding `os.cancelada` jamais casava → estoque nunca liberava reserva. Correção: rk obrigatória no outbox.
- **C2 — Delay queue sobrescrevia routing key**: `x-dead-letter-routing-key` fixa fazia todo `estoque.indisponivel` retornar como `reservado` → **OS alocada sem estoque confirmado**. Correção: omitir o argumento preserva a rk original.
- **C3/C4/C5 — Retry quebrado por 3 mecanismos**: perfil desconhecido virava DLQ eterna em vez de resposta de negócio; contador de retry lia `x-death` errado; duplo publish+Nack duplicava mensagens geometricamente.
- **M4 — Corrida de reserva (TOCTOU)**: verificação fora do lock permitia reservar o mesmo dispositivo em paralelo. Correção: `FOR UPDATE SKIP LOCKED`.
- **B3/E6 — Rate limit in-memory**: perdia estado no restart. Correção: storage customizado em Redis (contador + chave de bloqueio 60s, não-deslizante).
- **R28 — Teardown cego do k6**: listas passadas por valor (serialização) chegavam vazias e deixavam zumbis. Correção: teardown dirigido pelo estado real do servidor.

---

## 4. Prova de funcionamento (roteiro para o avaliador)

Pré-requisitos: Node 22, pnpm 11, Docker.

```bash
pnpm install
npm run stack:up                 # sobe tudo com healthchecks (~2 min)
bash scripts/run-aceite.sh       # série oficial de aceite
```

**Resultado esperado:** 4 execuções (3 sequenciais + idempotência imediata), todas `EXIT=0` e checks 100%; banco zerado ao final; zero mensagens em DLQ. Os 10 cenários cobrem:

| Cenário | Valida |
|---|---|
| F1/E2/F3 | Fluxo feliz (CRIADA→ALOCADA); cancela ALOCADA; cancela pendente |
| F2/F4 | Pendência sem estoque; realocação após reabastecimento (≤90s) |
| E1/E5 | Payload inválido (400); token inválido (401) |
| E3/E4 | Cliente em rota admin (403); acesso cross-client bloqueado |
| E6 | Rate limit: rajada acima de 8/min recebe 429 |

### Visualização ao vivo durante a execução

| Painel | URL | O que observar |
|---|---|---|
| Grafana (dashboard provisionado) | http://localhost:3002 → *Track Land* | Dispositivos por status/tipo, OS criadas/min, reservas, métricas k6 |
| RabbitMQ Management | http://localhost:15672 (`guest`/`guest`) | Filas `estoque.os-criada` / `os.eventos-estoque` pulsando; `dlq.*` zeradas |
| Jaeger | http://localhost:16686 | Trace atravessando os dois serviços com propagação de contexto |

---

## 5. Qualidade e números

- **Testes unitários (Jest): 21/21 verdes** cobrindo use cases e handlers corrigidos.
- **Aceite k6:** série oficial 4× EXIT=0 (relatório versionado em `docs/aceite/aceite-F5.md`).
- **Monorepo consolidado:** commit estrutural `4647c06` (−25.509 / +20.048 linhas) + tag `f5-concluida`.
- **Documentação:** 7 specs + relatório de aceite + runbook (`specs/7`); 12 arquivos legados removidos com justificativa auditável (`docs/cleanup-notes.md`).
- **Histórico limpo:** 4 commits temáticos.

## 6. Limites conhecidos (transparência)

- **F6 parcial:** CI no GitHub Actions pendente — execução já documentada no README.
- **Modo `load`:** VUs paralelos cruzam thresholds de criação devido ao rate limit 8/min (esperado); cenário podia espaçar criações para isolá-lo.
- **Interceptor de métricas:** gera labels `undefined` em rotas não casadas; observado `500` em `DELETE` durante teardown sob carga (follow-up registrado).

---

## 7. Estrutura de referência rápida

```
apps/ms-ordem-servico/    # API REST de OS, máquina de estados, throttler Redis, reverificação
apps/ms-estoque/          # Dispositivos, reserva transacional, expiração, gauges
libs/shared/              # Topologia AMQP, envelope/outbox, idempotência, retry, métricas/tracing
k6/                       # Cenários F1–F4/E1–E6 (modos load e aceite) + helpers
scripts/run-aceite.sh     # Série de aceite headless
specs/                    # Especificações canônicas 0–7 (fonte da verdade)
docs/                     # Relatórios de aceite e notas
docker-compose.yml        # Runtime completo (Spec 7)
```
