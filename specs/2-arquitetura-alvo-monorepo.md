# Spec 2 – Arquitetura Alvo: Monorepo NestJS

> Objetivos: O2 (unificação), O3 (contratos explícitos).

## 2.1 Estrutura de diretórios alvo

```
track-land/
├── package.json                  # npm workspaces + scripts orquestradores
├── nest-cli.json                 # NestJS monorepo mode (projects: 2 apps)
├── tsconfig.base.json            # paths @trackland/*
├── docker-compose.yml            # RUNTIME (Spec 7) — raiz
├── .env.example
├── k6/
│   ├── scenarios/main.js         # ex-k6.js corrigido
│   └── lib/*.js                  # helpers
├── specs/                        # estas specs
├── libs/
│   └── shared/
│       ├── package.json          # @trackland/shared
│       ├── tsconfig.lib.json
│       └── src/
│           ├── index.ts
│           ├── config/env.validation.ts        # fail-fast p/ vars essenciais
│           ├── bootstrap/app.bootstrap.ts      # main.ts comum (helmet, cors, pipes, swagger, waits)
│           ├── observability/
│           │   ├── tracing.ts                  # startTracing(serviceName)
│           │   ├── logger.module.ts
│           │   ├── metrics.module.ts / metric.service.ts
│           │   └── health/                     # controllers Terminus reutilizáveis
│           ├── auth/
│           │   ├── jwt-payload.interface.ts    # contrato único {userId, username, clientId, role}
│           │   ├── jwt.strategy.ts
│           │   ├── admin.guard.ts / service.guard.ts / roles.decorator.ts
│           │   └── jwt.constants.ts            # JWT_SECRET, expires
│           ├── messaging/
│           │   ├── topology.ts                 # ⭐ única fonte: exchanges, filas, rks, args
│           │   ├── event-envelope.ts           # schema base de todos os eventos
│           │   ├── rabbitmq.module.ts          # @golevelup configurado por env
│           │   ├── topology-assert.service.ts  # assertExchanges/assertQueues idempotente
│           │   ├── retry.helper.ts             # x-death count correto (C4/C5)
│           │   ├── error-classifier.util.ts
│           │   ├── messaging-shutdown.service.ts
│           │   ├── outbox/
│           │   │   ├── outbox-message.entity.ts
│           │   │   ├── outbox.publisher.service.ts   # SKIP LOCKED + reaper (M1)
│           │   │   └── outbox.repository.port.ts
│           │   └── idempotency/
│           │       ├── idempotency-record.entity.ts  # unique(eventType, aggregateId)
│           │       └── idempotency.service.ts
│           ├── domain/
│           │   ├── exceptions/                 # DomainException base + filter HTTP
│           │   └── events/domain-event.interface.ts
│           └── http/
│               ├── domain-exception.filter.ts
│               └── metrics.interceptor.ts
├── apps/
│   ├── ms-ordem-servico/
│   │   ├── Dockerfile
│   │   ├── entrypoint.sh                     # wait → migration:run → seed → node dist/main
│   │   ├── tsconfig.app.json / jest config
│   │   └── src/
│   │       ├── main.ts                       # só chama bootstrapComum({app:'os'})
│   │       ├── app.module.ts
│   │       └── modules/{ordem-servico,auth,health}/...   # domínio/application/infra específicos
│   └── ms-estoque/
│       ├── Dockerfile
│       ├── entrypoint.sh
│       └── src/ … (idem, módulos estoque/health)
└── .devcontainer/              # INALTERADO p/ uso no VS Code apenas
```

## 2.2 Decisões

| ID | Decisão | Justificativa |
|----|---------|---------------|
| D2.1 | **pnpm workspaces** (`pnpm-workspace.yaml`) — **decisão do autor** | Install rápido/determinístico; symlinks por workspace mantêm `node_modules/<dep>` resolúvel dentro de cada app (scripts `typeorm` continuam válidos); sem Lerna/Nx (escopo não justifica) |
| D2.2 | **NestJS monorepo mode** (`nest-cli.json` com `projects`) + `nest g library shared` | Build unificado via CLI oficial; libs entram no bundle pelo path mapping |
| D2.3 | Lib única `@trackland/shared` (subpastas por domínio técnico) | Começar simples; split em múltiplas libs só se acoplamento cobrar |
| D2.4 | Apps mantêm **domain/application próprios**; compartilham apenas infra técnica | Preserva Clean Architecture e fronteiras de serviço (cada app continua deployável isoladamente — padrão microsserviços) |
| D2.5 | Contratos AMQP (topology.ts + event schemas) **na lib** | Fim do drift C1/C2/M6: produtor e consumidor leem as mesmas constantes |
| D2.6 | `main.ts` de cada app vira chamada ao bootstrap compartilhado com overrides (portas, swagger title, filtros) | B1 resolvido: espera de OTel vira *non-blocking* (warn) e waits essenciais configuráveis |
| D2.7 | Jest na raiz com `projects` (unit) + configs por app (e2e/integration) | Uma execução `npm test` |
| D2.8 | ESLint/Prettier únicos na raiz | Consistência |

## 2.3 Path mapping (tsconfig.base.json)

```json
{
  "compilerOptions": {
    "baseUrl": ".",
    "paths": {
      "@trackland/shared":        ["libs/shared/src/index.ts"],
      "@trackland/shared/*":      ["libs/shared/src/*"]
    }
  }
}
```

Apps herdam via `extends`. Jest usa `moduleNameMapper` equivalente.

## 2.4 Scripts raiz (package.json + pnpm-workspace.yaml)

```yaml
# pnpm-workspace.yaml
packages:
  - "apps/*"
  - "libs/*"
```

```jsonc
{
  "scripts": {
    "build":        "nest build ms-ordem-servico && nest build ms-estoque",
    "dev:os":       "nest start ms-ordem-servico --watch",
    "dev:estoque":  "nest start ms-estoque --watch",
    "test":         "pnpm -r run test",                       // unit por workspace
    "test:e2e":     "jest --config jest.e2e.config.js -i",
    "lint":         "eslint \"apps/**\" \"libs/**\"",
    "db:migrate":   "pnpm --filter ms-ordem-servico db:migrate && pnpm --filter ms-estoque db:migrate",
    "db:seed":      "pnpm --filter ms-ordem-servico db:seed && pnpm --filter ms-estoque db:seed",
    "k6":           "k6 run k6/scenarios/main.js",
    "stack:up":     "docker compose up -d --wait",
    "stack:down":   "docker compose down"
  }
}
```

## 2.5 Migração mecânica (Fase F1 – sem mudança comportamental)

Passos ordenados, cada um com build verde antes do próximo:

1. Criar `package.json` raiz (workspaces) e `tsconfig.base.json`.
2. `git mv ms-ordem-servico apps/ms-ordem-servico` e idem estoque.
3. Remover `node_modules`/`package-lock.json` dos apps; `npm install` na raiz regenera lock único.
4. Ajustar `nest-cli.json` raiz (monorepo mode), `tsconfig.app.json` por app, scripts.
5. Corrigir imports relativos que atravessavam a antiga raiz do projeto (nenhum esperado entre apps).
6. Rodar builds + suítes de teste existentes → **gate F1**.

### 2.5.1 Registro de execução F1 (✅ concluída) — desvios e evidências

| # | Desvio / descoberta | Ação aplicada |
|---|---------------------|---------------|
| R1 | `git mv` falhou (`fatal: bad source`) — working tree já tinha deleções pendentes do autor | Movimento físico `mv`; o git detecta renome por conteúdo no commit |
| R2 | pnpm 11 **removeu** `onlyBuiltDependencies`/`ignoredBuiltDependencies` | Substituídos por mapa `allowBuilds:` em `pnpm-workspace.yaml` (bcrypt/@swc/core/protobufjs=true; @nestjs/core, pact-node, scarf, cpu-features, ssh2, unrs-resolver=false). `pnpm install` limpo |
| R3 | pnpm strict expôs **dependências-fantasma** que o hoisting flat do npm escondia; TS5103 (`ignoreDeprecations: "6.0"` inválido p/ TS 5.9) revelou typescript fantasma | Declaradas explicitamente nos 2 apps: `typescript@5.9.3`, `dotenv@16.6.1`, `@opentelemetry/context-async-hooks@2.7.1`; OS também `@opentelemetry/sdk-metrics@2.7.1`; estoque também `express@5.2.1` (import não-type-only em `domain-exception.filter.ts`). OS usa apenas `import type { Request }` → sem dep runtime |
| R4 | `"ignoreDeprecations": "6.0"` inválido em TS <6 | Removido dos 6 tsconfigs (`tsconfig.json/.build/.test` × 2 apps); nenhuma opção deprecada em uso |
| R5 | `rabbitmq.service.ts` (OS) importava amqplib sem declarar — código morto confirmado (M5: nunca registrado em módulo) | **Removido** (Spec 0/M5 já mandava removê-lo em F3); idem import morto de amqplib no `main.ts` do OS |
| R6 | Builder `swc` no monorepo mode (CLI 11.0.21 + pnpm) termina "com sucesso" **sem emitir arquivo algum** | `builder: "tsc"` nos 2 projetos do `nest-cli.json` raiz (typecheck já rodava verde); swc fica para dev/watch quando estável. Revertível em F2+ |
| R7 | Layout real de output: `apps/<app>/dist/main.js` (não `dist/apps/<app>/src/main.js` como previsto) | `start:prod` = `node dist/main.js` (relativo ao diretório do app) |

**Gate F1:** `nest build ms-ordem-servico` ✅ e `nest build ms-estoque` ✅ (TSC 0 issues + emissão verificada em `apps/*/dist/main.js`). Suítes de teste: inexistem hoje (0 `.spec.ts` — ver Spec 0 §C), configs mortas já removidas dos package.json; critério de saída atendido no limite do existente.

## 2.6 Extração das libs (Fase F2 – ordem de extração)

1. `observability` (tracing/logger/metrics) → maior volume, zero risco.
2. `auth` (strategy + guards + payload) → remove divergência de claims entre serviços.
3. `messaging/topology.ts` + retry/error-classifier/shutdown → base para F3.
4. `messaging/outbox` + `idempotency` (com constraint nova).
5. `http` filters/interceptors e `bootstrap`.

Cada extração: mover arquivos, atualizar imports, build+tests verdes.

### 2.6.1 Registro de execução F2 (✅ concluída) — desvios e evidências

| # | Decisão / descoberta | Detalhe |
|---|---------------------|---------|
| R8 | Lib como **pacote pnpm** real | `libs/shared/package.json` declara suas deps (nestjs, typeorm, otel, golevelup, pino…) com versões pinadas às já resolvidas no lockfile; apps dependem via `"@trackland/shared": "workspace:*"`. Resolve TS2307 que o hoisting flat do npm escondia |
| R9 | `rootDir: "./src"` removido dos `tsconfig.build.json` | Com imports fora do app, tsc recalcula a raiz comum: output = `apps/<app>/dist/apps/<app>/src/main.js` + `dist/libs/shared/src/**`. `start:prod` atualizado para o novo caminho |
| R10 | `tsconfig.base.json` na raiz | Opções comuns; apps estendem e mantêm seus paths (`@domain/*` etc.) + novos `@trackland/shared(/*)` |
| R11 | Escolha de canônicos | `tracing.ts`=OS (superset c/ métricas); `tracing.service` parametrizado via `OTEL_SERVICE_NAME`; `logger.module`=EST (**otelMixin** — OS passa a logar trace_id/span_id: aditivo); entidade idempotência=OS (`@Unique(eventType,aggregateId)`; sem efeito em DB pois `synchronize:false`) |
| R12 | `JwtPayload`/validate unificados | `{userId, username, role, clientId}` — campos aditivos para ambos os apps |
| R13 | `topology.ts` com valores **atuais** | Migração para os nomes canônicos `trackland.*` (Spec 3 §3.1–3.3) é mudança comportamental → fica para o **F3**, alterando apenas este arquivo. Constantes já seguem a nomenclatura da Spec 3 |
| R14 | Descoberta: fila fantasma `'os.estoque.events'` | Consumer do OS assina fila que **ninguém declara/bind** (só a `.delay` existia) — reforça C2/C3; correção no F3 (Spec 3 §3.3 cria `os.eventos-estoque` bound a `estoque.*`). Nome centralizado em `QUEUES.OS_ESTOQUE_EVENTS` |
| R15 | Filtro HTTP: base compartilhada + subclasses finas por app | Shape JSON único na lib (`code` emitido só se existir — resposta do estoque inalterada); mapeamento exceção→status permanece local (comportamento idêntico). Bootstrap comum (item 5/D2.6) **adiado para o F3**: é mudança comportamental (B1 non-blocking OTel) |
| R16 | `MetricsInterceptor` parametrizado | `counterName`/`description` opcionais; default preserva `ms_estoque_api_requests_total`. OS pode adotar depois |

**Gate F2:** builds limpos nos 2 apps (0 erros TS, rebuild completo sem tsbuildinfo); grep prova: nenhum arquivo duplicado de observability/auth/messaging/http restante em `apps/*/src`; todos os nomes de exchange/fila/rk vivem só em `topology.ts` (exceção: labels de spans de tracing tipo `'ordem-servico.exchange publish'`, que são metadados de telemetria, não wiring AMQP). Suítes de teste continuam inexistentes (nascem no F3).

### 2.6.2 Registro de execução F3 (✅ concluída) — desvios e decisões

| ID | Tema | Decisão |
|----|------|---------|
| R17 | Reverificação × idempotência | Republicação `os.criada` (E5) colide com a claim `('os.criada', osId)` do estoque da tentativa original. Resolução: o consumer reprocessa quando **não há reservas** para a OS (`delete()` da claim + re-claim). Mantém M3 atômico e viabiliza E5 sem nova routing key |
| R18 | Contrato `validateEnvelope` | Retorna os **dados validados** (`data`) — não o envelope completo. Consumers fazem `await` (bug de promise não-awaitada foi pego por teste unitário antes do runtime) |
| R19 | throttler v6 | `@Skip()` renomeado para `@SkipThrottle()` na v6; `THROTTLER_LIMIT=8/min` via `@Throttle` no POST `/ordens-servico`, global 100 como fallback |
| R20 | M7 sem helper | Publish pós-commit implementado como movimento explícito nos call-sites (`reserva.controller`, job de expiração), sem helper genérico `afterCommit` |
| R21 | Fonte única de rk | Enum morto `EstoqueEventType` removido; curinga `estoque.*` promovido a `RK.ESTOQUE_WILDCARD`. Grep §3.8 passa sem exceções além dos asserts de topologia |

**Gate F3:** builds limpos ×2; jest raiz com 3 projetos (os/estoque/shared) — **20/20 testes** cobrindo C1, C3, C4, C5, M3 (claim/reclaim R17), envelope §3.5 e protocolo §3.4.

## 2.7 Critérios de aceite

- [ ] `npm install` único na raiz provisiona tudo
- [ ] `npm run build` compila os 2 apps + lib
- [ ] Nenhum arquivo duplicado entre apps nas categorias §2.6
- [ ] `topology.ts` é a **única** ocorrência dos nomes de exchanges/filas/rks no repo (grep prova)
- [ ] Suítes existentes verdes após F1 e F2

### 2.6.3 Registro de execução F4 (✅ concluída) — desvios e decisões

| ID | Tema | Decisão |
|----|------|---------|
| R22 | `pnpm deploy` | pnpm 11 exige `--legacy` sem injeção de workspace; imagens ficam com dist + node_modules de produção (§7.3 atendido) |
| R23 | Deps da lib em runtime | Código compilado de `@trackland/shared` resolve imports do node_modules raiz → dependências runtime da lib (`sdk-metrics`, `pino-pretty`) espelhadas como deps diretas dos apps |
| R24 | TypeORM entities | `autoLoadEntities: true` nos dois apps — glob `__dirname/**/*.entity` não cobre entidades da lib |
| R25 | B3 × consumers | `ThrottlerGuard` global aplicava rate limit ao contexto AMQP (`res.header is not a function`) → `HttpThrottlerGuard` ignora contextos não-HTTP |
| R26 | DI-safe na lib | Parâmetros opcionais não-decorados viram tokens irresolúveis em runtime compilado (`TracingService`, `MetricsInterceptor`); `publishReservado` agora envia `DispositivoResumido{numeroSerie,tipo}` conforme §3.6 (bug pego no smoke, não por build) |
| R27 | data-source dual-mode | Globs `.ts`(CLI)/`.js`(dist) via `__dirname`; entrypoint roda migrations+seed programaticamente (sem ts-node no container) |

**Gate F4:** `stack:up` em máquina limpa sobe 9 serviços healthy; smoke §7.7 ok; fluxo ponta-a-ponta POST→CRIADA→reserva→ALOCADA verificado com DBs zerados.

### 2.6.4 Registro de execução F5 (✅ concluída) — desvios e decisões

| ID | Tema | Decisão |
|----|------|---------|
| R28 | Delay canônico de reverificação | `INTERVALO_MINIMO_REAVALIACAO_MS = 60_000` (min-age desde o registro da disponibilidade, cron 5s). Cenário F4 do k6 usa timeout de 90s: latência observada ponta-a-ponta ≈75–80s (record ~5s + min-age 60s + tick 5s + outbox/consumo ~5s) |
| R29 | Evento genérico × reverificação | `estoque.disponivel` sem `ordemServicoId` (ex.: POST /dispositivo) registra records para **todas** as OS PENDENTE_ESTOQUE, com dedup contra records não processados (`EstoqueDisponivelNovamenteHandler`) — antes só logava e a reavaliação nunca disparava |
| R30 | Idempotência × republicação | Reentrega de `os.criada` pela reverificação colide com a claim original no estoque; consumer reprocessa quando não há reservas para a OS (R17) e o OS-ms ignora `reservado` tardio de OS já CANCELADA (guard no use case de alocação) |
| R31 | Cancelamento amplo | `ResponderPendenciaEstoqueUseCase`: decisao=CANCELAR permitida de CRIADA/ALOCADA/PENDENTE_ESTOQUE (Spec 6 §6.2 E2); AGUARDAR restrita a PENDENTE_ESTOQUE; gauge `pendente_estoque_ativa` decresce só se houve transição de fato |
| R32 | k6 setup() por valor | Retorno do `setup()` é serializado entre contextos: mutações em arrays (`createdOS`) não chegam ao teardown → teardown reescrito **dirigido pelo estado do servidor** (lista/cancela/deleta via API, 2 passagens) |
| R33 | Throttler entre execuções | Burst do E6 arma `blockDuration=60s` na rota POST; setup sonda com payload inválido até expirar (bloqueio NÃO é deslizante — early-return no storage Redis confirmado empiricamente) e `scripts/run-aceite.sh` flusha `throttler:*` entre runs |
| R34 | Thresholds estritos | `errors==0`, `checks rate==1`, `http_req_failed==0`, `grupos_executados count==10` (Counter anti-skip-silencioso: grupo que retorna antecipado derruba o exit code) — EXIT=0 ⇔ aceite |

**Gate F5:** série de aceite verde — 3 execuções funcionais consecutivas + execução extra imediata (idempotência do teardown), todas EXIT=0/100% checks; pós-série `ordem_servico=0`, `reservas=0`, `dispositivos=0`; nenhuma mensagem em DLQ.
