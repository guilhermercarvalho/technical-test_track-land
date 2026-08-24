# Spec 6 – k6: cenários corrigidos e executáveis

> Resolve B4/L6. Arquivo alvo: `k6/scenarios/main.js` (ex-`k6.js`), com helpers em `k6/lib/`. Execução via compose (Spec 7) ou binário local.

## 6.1 Defeitos no script atual

| # | Onde | Defeito | Correção |
|---|---|---|---|
| K1 | `criarDispositivo(adminToken,'SENSOR_PRESSAO',…)` (F4) | Tipo inexistente no enum → 400 → setup/F4 falha sempre | Após Spec 5.7 o tipo existe; F4 passa a usar perfil FROTA_PESADA real |
| K2 | F2/F4 usam UUID aleatório como perfil | Com C3 corrigido vira `PENDENTE_ESTOQUE(motivo=PERFIL_NAO_MAPEADO)` ✔ — mas F4 **não** pode usar UUID: realocação exige perfil mapeado | F2 mantém UUID aleatório; **F4 usa `FROTA_PESADA`** (`21f03b20-…`) |
| K3 | teardown `deletarOS`/`deletarDispositivo` chamam rotas DELETE inexistentes | 404 mascarado como sucesso; resíduos acumulam | Novas rotas admin da Spec 4.6/5.8; teardown cancela→deleta de verdade e verifica status |
| K4 | E6 espera 429 | Throttler inerte + limite global jamais atingido com 15 reqs | Throttle por rota (Spec 4.4) torna E6 determinístico |
| K5 | `waitForStatus` lista+filter | O(n) por poll, sem consulta direta | Usa novo `GET /ordens-servico/:id` |
| K6 | Sem thresholds formais | "Passou" era subjetivo | Thresholds obrigatórios §6.3 |
| K7 | Setup aborta se dispositivos falham | Depende de seed manual invisível | Pré-checagem `/health/ready` dos 2 apps com mensagem acionável |

## 6.2 Cenários canônicos (pós-correções)

| Grupo | Fluxo esperado | Verificações chave |
|---|---|---|
| F1 feliz | POST OS (cliente1, FROTA_LEVE) → outbox → estoque reserva → ALOCADA | 201; status ALOCADA ≤ 30s |
| E2 cancela ALOCADA | PATCH decisao CANCELAR → 200; estoque libera (estoque.disponivel publicado) | 200; dispositivo volta DISPONIVEL (GET admin) |
| F2 pendência | POST OS perfil UUID desconhecido → `indisponivel(PERFIL_NAO_MAPEADO)` → PENDENTE_ESTOQUE ≤ 20s | status PENDENTE_ESTOQUE |
| F3 cancela pendente | CANCELAR → 200 → CANCELADA ≤ 10s | status CANCELADA |
| F4 realocação | POST OS **FROTA_PESADA** → PENDENTE_ESTOQUE → admin cria SENSOR_PRESSAO → reverificação → ALOCADA ≤ 45s | status ALOCADA |
| E1 validação | veiculoId inválido → 400 | 400 |
| E3 RBAC | cliente token em POST /dispositivos → 403 | 403 |
| E4 cross-client | cliente2 decide OS do cliente1 → 403 | 403 |
| E5 token inválido | GET com lixo → 401 | 401 |
| E6 rate limit | 15 POSTs rápidos → ≥1 429 | ≥1 429; demais 201/429 aceitos |

Constantes compartilhadas (env com defaults): `PERFIL_FROTA_LEVE=33d5ca9c-…`, `PERFIL_FROTA_PESADA=21f03b20-…`.

Timing budget por iteração ≈ F1(≤32s) + E2 + F2(≤22s) + F3 + F4(≤47s) + E* ⇒ executor `per-vu-iterations`, VUs=1, ~3 min/iteração; carga real medida separadamente (§6.4).

## 6.3 Options e thresholds

```js
export const options = {
  scenarios: { main: { executor: 'per-vu-iterations', vus: 1, iterations: Number(__ENV.ITERATIONS || 1) } },
  thresholds: {
    'errors':                ['rate<0.02'],
    'checks':                ['rate>0.95'],
    'http_req_failed':       ['rate<0.05'],   // 4xx/5xx brutos tolerados p/ cenários E*
    'http_req_duration':     ['p(95)<1500'],
  },
};
```

Teardown: cancelar OS ativas → aguardar 5s (liberação assíncrona) → DELETE dispositivos → DELETE OS (admin) → assert limpo (opcional `--no-teardown-assert` para depurar).

## 6.4 Dois modos de execução

| Modo | Objetivo | Comando |
|---|---|---|
| `functional` (default) | Provar os fluxos ponta-a-ponta (esta spec) | `npm run k6` |
| `load` | Vazão/latência: N usuários criando OS com FROTA_LEVE, sem polling longo | `k6 run -e MODE=load -e VUS=10 -e DURATION=2m k6/scenarios/main.js` |

Modo load usa apenas F1+E1 (sem grupos dependentes de estado) para gerar tráfego paralelo previsível; métricas exportadas p/ Prometheus quando `K6_PROMETHEUS_RW_SERVER_URL` definido.

## 6.5 Critérios de aceite

- [x] 3 execuções consecutivas do modo functional com thresholds verdes (`scripts/run-aceite.sh`, logs 2026-08-24: EXIT=0 / checks 100% nos 3 + execução extra)
- [x] Zero mensagens em `dlq.*` ao final de run feliz
- [x] Teardown idempotente (rodar 2× seguidas não falha — 4ª execução imediata verde; teardown dirigido pelo estado do servidor, registro R32 da Spec 2)
- [x] README raiz documenta ambos os modos (concluído na F6 — CI da F6 permanece pendente)
