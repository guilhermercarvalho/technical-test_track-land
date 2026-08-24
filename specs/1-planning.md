# Spec 1 – Planning Geral (Programa de Correção e Unificação)

> **Fonte da verdade** para escopo, ordem e aceite. Nenhuma fase inicia sem a anterior marcada ✅.
> **Insumos:** Spec 0 (diagnóstico de código/runtime) e **Spec 0.5 (auditoria das specs originais)** — em conflito, prevalecem as specs `specs/`.

## 1.1 Objetivos

1. **O1 – Fluxo principal funcional:** k6 executa os cenários F1–F4/E1–E6 com sucesso (ver §0.6).
2. **O2 – Unificação:** monorepo NestJS único (`apps/` + `libs/`) com npm workspaces, eliminando duplicação entre ms-ordem-servico e ms-estoque.
3. **O3 – Contratos explícitos:** topologia AMQP + schemas de eventos versionados numa única lib compartilhada.
4. **O4 – Runtime reproduzível:** `docker compose up` na raiz sobe tudo (infra + 2 apps + seeds); comandos documentados no runbook; `.devcontainer` permanece exclusivo do VS Code.
5. **O5 – Confiabilidade:** retry/DLQ/idempotência corretos; sem loops infinitos; outbox com reaper.

## 1.2 Não-objetivos (fora de escopo)

- Front-end Vue/Vuetify (spec grupo 9 original) — mantido fora desta onda.
- Deploy AWS/ECS — apenas manter Dockerfiles prontos para isso.
- Pact contract tests — substituídos nesta onda por testes de contrato locais (schemas compartilhados); migração para Pact fica como follow-up.
- Mudança de banco/ORM ou reescrita de domínio.

## 1.3 Fases

| Fase | Entrega | Spec | Critério de saída |
|------|---------|------|-------------------|
| **F1** ✅ | Monorepo scaffolding: workspaces, `apps/*`, mover código sem mudança comportamental | 2 | Builds verdes nos 2 apps (registro §2.5.1 da Spec 2) |
| **F2** ✅ | Libs compartilhadas extraídas (`@trackland/shared`) | 2 | Apps importam da lib; zero duplicação de logger/tracing/metrics/auth/messaging (registro §2.6.1) |
| **F3** ✅ | Correções de mensageria/topologia/outbox/idempotência + testes unitários novos | 3,4,5 | Testes novos cobrem cada bug C1–C5/M1–M8 corrigido (registro §2.6.2 da Spec 2) |
| **F4** ✅ | Runtime raiz: Dockerfiles multi-stage, compose, entrypoint com migrations+seeds, portas sem conflito | 7 | `docker compose up -d --wait` → healthchecks verdes → smoke via curl (registro §2.6.3 da Spec 2) |
| **F5** ✅ | k6 corrigido e executando verde | 6 | Run completo atinge §0.6; relatório salvo (registro §2.6.4 da Spec 2) |
| **F6** | CI (GitHub Actions) + README raiz reescrito | — | Pipeline build+test verde; README explica execução |

## 1.4 Ordem de trabalho dentro das fases (dependências)

```
F1 ──► F2 ──► F3 ──► F5
        │            ▲
        └──► F4 ─────┘   (runtime pode avançar em paralelo após F2)
                 └──► F6
```

## 1.5 Riscos e mitigação

| Risco | Mitigação |
|---|---|
| Mover arquivos quebra imports ocultos | F1 é puramente mecânica: `git mv` + ajuste de tsconfig paths + builds verdes antes de qualquer refatoração |
| Comportamento de retry muda contratos de fila existentes no broker | Filas/exchanges são efêmeras no ambiente local (sem volumes persistentes); runbook inclui reset do RabbitMQ na troca de topologia |
| k6 depende de timing assíncrono | Timeouts de polling folgados (Spec 6) + jobs de reverificação com cron curto (5s) |
| Regressão nos testes existentes | Cada fase exige suíte verde; bugs corrigidos ganham teste de regressão dedicado |
| Execução acidental de comandos indevidos na máquina | Runbook (Spec 7) lista **comandos aprovados** e **comandos proibidos**, com explicação de efeitos |

## 1.6 Definição de Pronto (programa)

- [ ] Todas as fases F1–F6 com critério de saída atendido
- [ ] `k6` verde 3 execuções consecutivas
- [ ] Zero mensagens em DLQ após run feliz
- [ ] Lint/typecheck/testes verdes no monorepo
- [ ] README raiz reflete o novo fluxo de execução
