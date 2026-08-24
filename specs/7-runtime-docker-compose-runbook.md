# Spec 7 – Runtime, Docker Compose e Runbook de Execução

> Resolve O4/B2. Princípio: **nenhum comando é executado sem estar listado aqui** (lição do incidente devcontainer §0.2).

## 7.1 Separação definitiva de responsabilidades

| Artefato | Responsabilidade | Nunca usar para |
|---|---|---|
| `.devcontainer/docker-compose.yml` | Ambiente VS Code (container `app` do editor) | executar a stack |
| `docker-compose.yml` (raiz, novo) | **Runtime** da stack completa + k6 | desenvolver dentro do VS Code |

## 7.2 Serviços do compose raiz

| Serviço | Imagem **pinada** | Porta host | Notas |
|---|---|---|---|
| `postgres` | postgres:16-alpine | 5432 | init script cria `ms_ordem_servico_db` + `ms_estoque_db`; healthcheck pg_isready |
| `rabbitmq` | rabbitmq:3.13-management | 5672 / 15672 | tag fixa (evita crash "cookie" da §0.2.5); healthcheck ping |
| `redis` | redis:7-alpine | 6379 | healthcheck ping |
| `otel-collector` | otel/opentelemetry-collector-contrib:0.x pin | 4317/4318 | config mínima própria em `docker/otel/`; **sem depends_on das apps** |
| `jaeger` | jaegertracing/all-in-one:1.x pin | 16686 | destino dos traces |
| `prometheus` | prom/prometheus:v2.x pin | 9090 | remote-write receiver p/ k6 |
| `grafana` | grafana/grafana:11.x pin | **3002** | fim do conflito com ms-estoque |
| `ms-ordem-servico` | build `apps/ms-ordem-servico/Dockerfile` | 3000 | envs explícitas apontando p/ service names deste compose; entrypoint roda migrations+seeds antes do start |
| `ms-estoque` | build `apps/ms-estoque/Dockerfile` | 3001 | idem |
| `k6` | grafana/k6:0.x pin | — | profile `loadtest`; monta `./k6` e ataca service names |

Rede única `trackland-net`. Todos com `healthcheck`; apps só iniciam após infra saudável (`depends_on.condition: service_healthy`) — e mesmo assim mantêm os waits do bootstrap.

## 7.3 Dockerfiles (multi-stage, por app)

```
build:  node:22-alpine → npm ci -w … → nest build
runtime: node:22-alpine, non-root, só dist + node_modules de produção
entrypoint.sh: wait-for deps → migration:run → seed idempotente → node dist/main.js
```

Seeds idempotentes unificados: usuários (cliente1/cliente2/admin), perfis FROTA_LEVE/FROTA_PESADA. Rodam a cada start sem duplicar (upsert/check).

## 7.4 Variáveis de ambiente

`.env.example` na raiz documenta TODAS (compose injeta nos containers; para rodar fora de container, copiar e ajustar hosts p/ localhost). Correções incluídas: `THROTTLER_LIMIT`, portas explícitas, `RABBITMQ_URL=amqp://guest:guest@rabbitmq:5672`.

## 7.5 RUNBOOK – comandos aprovados

> Cada comando com efeito declarado. Executar apenas o necessário, nesta ordem.

### Diagnóstico/manutenção
```bash
# Ver o que está rodando AGORA (somente leitura)
docker ps -a --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'

# Liberar espaço em disco ANTES de builds (o incidente "no space left")
docker system df                 # leitura: quanto cada categoria ocupa
docker builder prune             # remove cache de build não usado
```

### Subir stack runtime (a partir da raiz do repo)
```bash
# Infra isolada (para rodar apps via npm local):
docker compose up -d postgres rabbitmq redis otel-collector jaeger
docker compose ps                          # conferir health

# Stack COMPLETA (infra + 2 apps já migradas/semeadas):
npm run stack:up                           # = docker compose up -d --wait
```

### Preparar banco quando rodando apps fora de container
```bash
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/ms_ordem_servico_db npm run db:migrate -w apps/ms-ordem-servico
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/ms_estoque_db     npm run db:migrate -w apps/ms-estoque
DATABASE_URL=… npm run db:seed -w apps/ms-ordem-servico   # usuários
DATABASE_URL=… npm run db:seed -w apps/ms-estoque         # perfis
```
(No modo stack:up isso é automático pelo entrypoint.)

### Desenvolvimento (fora de container)
```bash
npm install                     # raiz, uma vez (workspaces)
npm run dev:os                  # watch ms-ordem-servico :3000
npm run dev:estoque             # watch ms-estoque :3001
```

### Teste de carga
```bash
# Via binário local:
npm run k6                      # modo functional contra localhost:3000/3001

# Via container k6 (sem instalar nada) contra a stack do compose:
docker compose --profile loadtest run --rm k6
```

### Derrubar
```bash
npm run stack:down              # containers param; volumes anônimos somem
docker compose down -v          # (opcional) também redes/volumes nomeados — RESET total
```

## 7.6 Comandos PROIBIDOS (motivo registrado)

| Comando | Por quê |
|---|---|
| `docker compose -f .devcontainer/docker-compose.yml up [-d]` | builda/sobe o container do VS Code; otel depende dele; não é runtime (§0.2) |
| Qualquer `up` sem conferir `docker system df` se houve erro recente de disco | evita repetir "no space left" no meio do build |
| `down -v` em ambientes compartilhados sem avisar | apaga estado de todos os serviços do compose |

## 7.7 Validação pós-subida (smoke)

```bash
curl -fsS http://localhost:3000/health/ready   # OS ok
curl -fsS http://localhost:3001/health/ready   # estoque ok
curl -fsS -X POST http://localhost:3000/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"admin","password":"admin"}' | jq -r .access_token   # JWT admin
```

Critério: os 3 comandos respondem como esperado ⇒ ambiente pronto para `npm run k6`.

## 7.8 Critérios de aceite

- [x] Máquina limpa (só Docker + Node): `stack:up` sobe tudo sem passos manuais ocultos
- [x] Grafana em 3002 não conflita com ms-estoque
- [x] RabbitMQ em versão fixa (3.13-management); restart recriou topologia corretamente
- [ ] Runbook reproduzido por terceiro sem ajuda adicional
