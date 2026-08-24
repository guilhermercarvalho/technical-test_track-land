# Relatório de aceite — Fase F5 (cenários k6)

**Data:** 2026-08-24 · **Executor:** `scripts/run-aceite.sh` · **Ambiente:** Docker Compose local (9 serviços healthy)

## Resultado

| Execução | EXIT | Checks | Observação |
|---|---|---|---|
| run1 | 0 | 100% | fluxo funcional completo (F1,E2,F2,F3,E1,E3,E5,F4,E4,E6) |
| run2 | 0 | 100% | consecutivo — incluiu espera do throttler no setup |
| run3 | 0 | 100% | consecutivo |
| idempotência | 0 | 100% | 4ª execução imediata: teardown server-driven re-limpa sem falhas |

**Estado pós-série:** `ordem_servico=0`, `reservas=0`, `dispositivos=0`; nenhuma mensagem em filas DLQ.

## Critérios atendidos (Spec 6 §6.5)

- [x] 3 execuções funcionais consecutivas com thresholds verdes
- [x] Zero mensagens em DLQ
- [x] Teardown idempotente
- README raiz (modos dev/CI): pendente para F6

## Thresholds aplicados (estritos)

```
errors==0 · checks rate==1 · grupos_executados count==10 · http_req_failed==0 · http_req_duration p(95)<1500
```

O contador `grupos_executados` garante que nenhum grupo seja pulado silenciosamente
(um `criarOS` 429 com retorno antecipado derruba o exit code).

## Reprodução

```bash
npm run stack:up            # aguarda healthchecks
./scripts/run-aceite.sh     # série completa + verificação de estado/DLQ
```

> Os logs brutos desta execução não foram retidos (`/tmp` volátil). Os resultados acima
> constam também do registro de execução F5 (Spec 2 §2.6.4, decisões R28–R34).
