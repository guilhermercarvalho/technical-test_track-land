# Diagnóstico do projeto (antes do refactor)

> **Status:** este documento é histórico. As evoluções posteriores — outbox,
> OTel/Loki/Tempo, RBAC/refresh/auditoria, `/v1`/paginação/Idempotency-Key,
> Testcontainers/Pact e SLO/Alertmanager — estão implementadas na versão 0.2.0
> (ver [`../CHANGELOG.md`](../CHANGELOG.md)).

Este documento registra os problemas encontrados na revisão, a evidência de
cada um e o que foi alterado.

## 1. Build quebrado para runtime

**Sintoma:** `pnpm build` terminava com sucesso, mas o artefato ficava em
`apps/ms-ordem-servico/dist/apps/ms-ordem-servico/src/main.js`.

**Causa:** o `tsconfig.json` dos apps usava `paths` apontando para
`packages/contracts/src`. O TypeScript passava a emitir também os arquivos
externos ao app, mudando a raiz do `outDir` (inferência de `rootDir`).

**Impacto:** `start:prod` (`node dist/main.js`), Dockerfile e healthcheck
apontavam para um arquivo inexistente.

**Correção:** consumir `@trackland/contracts` e `@trackland/shared` como
pacotes de workspace (build próprio + `main`/`types` no `dist`) e fixar
`rootDir: ./src`/`tsBuildInfoFile` nos apps.

## 2. Dockerfiles/imagens quebrados

- Não havia `.dockerignore`: `COPY . .` copiava `node_modules` do host para a
  imagem, sobrescrevendo binários instalados no container.
- O estágio `runtime` copiava o `node_modules` da raiz, mas as dependências dos
  apps ficam em `apps/*/node_modules` (pnpm); o processo falharia com
  `MODULE_NOT_FOUND`.
- `pnpm install --frozen-lockfile --filter ...` precisava dos pacotes
  `@repo/*` no contexto, que não eram copiados.

**Correção:** Dockerfile multi-stage com pnpm, build dos pacotes de workspace e
`pnpm deploy --prod --legacy` para gerar um diretório autocontido; `.dockerignore`
adicionado.

## 3. `ms-estoque` era um placeholder

`apps/ms-estoque/src/estoque/estoque.module.ts` não tinha providers,
controllers nem entidades. Nenhum serviço consumia `ordem.criada`; a OS
permanecia `CRIADA` para sempre.

**Correção:** implementação completa do domínio de estoque:

- entidades `Dispositivo`, `Reserva`, `PerfilDispositivo`;
- repositórios com `FOR UPDATE SKIP LOCKED`;
- consumers de `ordem.criada`/`ordem.cancelada`;
- reserva atômica por tipo, liberação e expiração;
- API de consulta/criação e seed de desenvolvimento;
- migrations.

## 4. Ausência de módulos compartilhados

Antes, cada app repetia (ou omitia) configuração de:

- conexão RabbitMQ/exchanges/DLQ;
- idempotência;
- autenticação JWT;
- healthcheck;
- bootstrap HTTP (`helmet`, `ValidationPipe`, CORS);
- rate limit.

**Correção:** `packages/shared` (`@trackland/shared`) com módulos globais
reutilizáveis. Ver tabela no README.

## 5. `.env` não encontrado em execução via Turborepo

`ConfigModule.forRoot({ envFilePath: ['.env'] })` resolve relativo ao `cwd`.
Com `turbo run dev`, o cwd é `apps/ms-ordem-servico` (ou `ms-estoque`), então o
`.env` da raiz era ignorado. Isso quebrava a montagem de `DATABASE_URL` e
`RABBITMQ_URL` no desenvolvimento local.

**Correção:** `TracklandConfigModule` localiza a raiz pelo `pnpm-workspace.yaml`
e carrega o `.env` da raiz como fallback.

## 6. Scripts de teste quebrados

- `jest` sem `--config` → nenhum transform de TypeScript, 17 suítes falhando
  com `Cannot use import statement outside a module`.
- `test:integration` → `rootDir: 'test'` não existia.
- `scripts/e2e.sh` era referenciado no `package.json`, mas havia sido removido.

**Correção:** `test` aponta para `jest.unit.config.js`; configs de integração
têm diretório existente e `--passWithNoTests`; e2e reimplementado.

## 7. Schema e migrations

`TypeOrmModule` usava `synchronize: NODE_ENV !== 'production'` e não havia
migrations. Em produção (Docker runtime define `NODE_ENV=production`), nenhuma
tabela seria criada.

**Correção:** migrations iniciais em cada app, `migrationsRun` habilitado e
`synchronize` desligado por padrão.

## 8. Observabilidade incompleta

- Prometheus fazia scrape de `/metrics`, mas as apps não expunham a rota.
- Dashboard consultava métricas que nunca existiram
  (`ms_estoque_dispositivos_total`, etc.).
- k6 definia `K6_PROMETHEUS_RW_SERVER_URL`, mas o entrypoint não incluía
  `--out experimental-prometheus-rw`; nenhuma métrica de carga chegava ao
  Prometheus.
- Healthchecks retornavam sempre `ok`, sem testar Postgres/RabbitMQ.

**Correção:** `MetricsModule` com `/metrics`, métricas de HTTP/eventos/domínio,
dashboard atualizado, remote write do k6 e `/health/ready` com dependências.

## 9. Rate limit e autenticação

- Throttler global usava tracker padrão por IP; o requisito de 8/min é **por
  cliente**.
- `POST /auth/login` tinha `@SkipThrottle()`, permitindo brute-force.
- Consumidores AMQP tinham `@SkipThrottle()` por segurança, mas a configuração
  era duplicada.

**Correção:** `UserThrottlerGuard` usa `JWT sub`; login limitado a 5/min;
throttler compartilhado com storage Redis.

## 10. Fragilidade dos consumidores

- A idempotência era só por `eventId`. A reconciliação gera um novo `eventId`,
  então uma OS já `ALOCADA` podia receber nova tentativa e derrubar a
  transação com “transição inválida” (→ DLQ).
- `ordem.cancelada` não era consumida pelo estoque.
- Não havia liberação de reservas expiradas.

**Correção:** consumidores idempotentes tratam `ALOCADA`/`CANCELADA` como
no-op, reaproveitam reservas existentes na republicação, liberam no
cancelamento e expiram reservas após 30 min (evento `RESERVA_EXPIRADA`).

**Bug de concorrência encontrado no e2e:** `getOne()` do TypeORM **não aplica
`LIMIT 1` quando há lock**. A query `... FOR UPDATE SKIP LOCKED` bloqueava
todas as linhas do tipo; um segundo consumidor concorrente recebia
`SKIP LOCKED` em tudo e respondia `ESTOQUE_INSUFICIENTE` mesmo com dezenas de
dispositivos disponíveis. Corrigido com `.limit(1)` explícito em
`lockDisponivelIn`.

## 11. Contratos duplicados

`packages/contracts` tinha uma interface `CriarOrdemServicoDto`, enquanto o app
tinha uma classe de validação com o mesmo nome. Enums e tipos de evento não
incluíam status de estoque.

**Correção:** contratos centralizados (eventos, enums, motivos de
indisponibilidade, routing keys/filas). A validação HTTP permanece na borda,
como classe `class-validator`.

## 12. Migrations não idempotentes e schema legado

**Sintoma:** em um volume criado pela versão anterior (que usava
`synchronize`), o boot falhava com `type "ordens_servico_status_enum" already
exists`.

**Correção:** migrations com guards (`DO $$ ... duplicate_object`,
`CREATE TABLE IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `CREATE INDEX IF NOT
EXISTS`) e conversão das colunas de data para `timestamptz`. O stack sobe tanto
em banco novo quanto em volume existente.

## 13. Outros

- `package.json` raiz apontava para um `scripts/e2e.sh` inexistente.
- `POST /ordens/:id/cancelar` respondia 201; agora 200.
- `alocar` ignorava os dispositivos reservados; agora a OS persiste
  `dispositivosReservados` (JSONB) e a API expõe o resultado.
- `typeorm` e `jest` binários quebrados no `node_modules` por instalação
  parcial anterior (resolvido com `pnpm install` limpo).
