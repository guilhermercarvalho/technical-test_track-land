# Track Land — Monorepo `ms-ordem-servico` + `ms-estoque`

Projeto prático desenvolvido para demonstrar competências exigidas na vaga de **Desenvolvedor FullStack Pleno** da Track Land. A partir do produto da empresa (monitoramento veicular e telemetria), modelou-se um ecossistema de dois microsserviços que coordenam a instalação de dispositivos de rastreamento via **Ordens de Serviço**, com mensageria resiliente, observabilidade ponta a ponta e suíte de aceite reproduzível com **k6**.

O desenvolvimento foi conduzido de forma **spec-driven**: as especificações em [`specs/`](specs/) são a fonte da verdade e cada fase (F1–F6) tem critérios de saída verificáveis ([`specs/1-planning.md`](specs/1-planning.md)).

## 📦 Tecnologias

| Camada | Ferramentas / Técnicas |
| --- | --- |
| **Runtime** | Node 22, NestJS 11, TypeScript, TypeORM, PostgreSQL 16 |
| **Monorepo** | pnpm workspaces (`apps/*`, `libs/shared`) |
| **Mensageria** | RabbitMQ 3.13 (`@golevelup/nestjs-rabbitmq`), topologia única em `libs/shared`, Outbox transacional, retry com filas de delay + DLQ terminal, idempotência por claim atômico |
| **Segurança** | JWT, Helmet, CORS, rate-limit distribuído em Redis (throttler customizado) |
| **Observabilidade** | OpenTelemetry → Jaeger (traces), Prometheus + Grafana (métricas/gauges), logs estruturados com `trace_id` |
| **Qualidade** | Jest (unitário), k6 0.54 (carga + aceite funcional), Docker Compose com healthchecks |

## 📐 Arquitetura

Dois serviços independentes, comunicação assíncrona por eventos no exchange topic `trackland.os`, consistência eventual via Outbox:

```
 k6 / REST ──► ms-ordem-servico (:3000)          ms-estoque (:3001)
                    │  outbox: os.criada/os.cancelada     ▲
                    ▼                                     │ outbox: estoque.*
             ┌──────────────────── RabbitMQ trackland.os ─┴────────┐
             │  estoque.os-criada ► reserva transacional           │
             │  estoque.os-cancelada ► libera reservas             │
             │  os.eventos-estoque ◄ reservado/indisponivel/       │
             │                       disponivel                    │
             │  falha ► DLX ► fila .delay (TTL 10s) ► retry ×3     │
             │         ► DLQ terminal (dlq.estoque/dlq.ordem-servico)│
             └─────────────────────────────────────────────────────┘
```

**Máquina de estados da OS:**

```
              estoque.reservado
   ┌────────┐ ─────────────► ┌─────────┐
   │ CRIADA │                │ ALOCADA │──┐ CANCELAR
   └────────┘ ◄───────────── └─────────┘  ▼
        │      reavaliação (cron 5s)  ┌───────────┐
        ▼                             │ CANCELADA │ terminal
   ┌──────────────────┐ reservado     └───────────┘
   │ PENDENTE_ESTOQUE │ ───► ALOCADA
   └──────────────────┘
        │ CANCELAR ──► CANCELADA
```

Fluxo resumido: OS criada (**CRIADA**) publica `os.criada`; o ms-estoque resolve os tipos exigidos pelo perfil de monitoramento e **reserva atomicamente** (`FOR UPDATE SKIP LOCKED`) um dispositivo DISPONIVEL de cada tipo, criando reserva com expiração de 30 min. Sem estoque ⇒ `estoque.indisponivel` ⇒ **PENDENTE_ESTOQUE**; o cron de reverificação reenfileira a OS quando um evento `estoque.disponivel` (liberação por cancelamento ou expiração) indicar reposição. Reserva efetivada ⇒ **ALOCADA**; cancelamento é permitido de qualquer estado ativo e é terminal.

Detalhes contratuais: [`specs/3-contratos-de-mensageria-e-topologia.md`](specs/3-contratos-de-mensageria-e-topologia.md) · Correções: Specs 4 e 5 · Decisões arquiteturais: [`specs/2-arquitetura-alvo-monorepo.md`](specs/2-arquitetura-alvo-monorepo.md).

## 📁 Organização

```
.
├── apps/
│   ├── ms-ordem-servico/   # API REST de OS, máquina de estados, throttler Redis, reverificação
│   └── ms-estoque/         # Dispositivos, reserva transacional, expiração, gauges
├── libs/shared/            # Topologia AMQP, envelope/outbox, idempotência, retry, métricas/tracing
├── k6/
│   ├── scenarios/main.js   # Cenários F1–F4/E1–E6 (modos load e aceite)
│   └── lib/helpers.js      # Helpers HTTP/auth dos cenários
├── scripts/run-aceite.sh   # Série de aceite headless (3 runs + idempotência)
├── specs/                  # Especificações canônicas (0–7), fonte da verdade
├── docs/                   # Relatórios de aceite (aceite-F5.md) e notas
├── docker/                 # Configs de otel/prometheus/grafana/postgres
├── docker-compose.yml      # Runtime completo (Spec 7)
└── jest.config.js          # Projetos Jest por app + shared
```

## 🔍 Status

- ✅ Fases **F1–F5 concluídas** (monorepo, mensageria, runtime, correções e cenários k6 estáveis) — tag `f5-concluida`
- ✅ Testes unitários: 21/21 verdes (`pnpm test`)
- ✅ Aceite k6: série oficial 4× EXIT=0 com thresholds estritos ([`docs/aceite/aceite-F5.md`](docs/aceite/aceite-F5.md))
- 🚧 F6: README ✅ (este documento) — CI (GitHub Actions) pendente

## 🛠️ Executando

### Pré-requisitos

- Node.js ≥ 22 e pnpm ≥ 11
- Docker + Docker Compose v2
- O binário do k6 **não** é obrigatório: os cenários rodam dentro do container `grafana/k6` via compose (ou instale localmente para usar `npm run k6`).

### Subir a stack

```bash
pnpm install
npm run stack:up    # docker compose up -d --build --wait (healthchecks inclusos)
npm run stack:down
```

| Serviço | URL |
| --- | --- |
| API Ordens de Serviço | http://localhost:3000 |
| API Estoque | http://localhost:3001 |
| RabbitMQ Management | http://localhost:15672 (guest/guest) |
| Grafana | http://localhost:3002 (admin/admin) |
| Jaeger UI | http://localhost:16686 |
| Prometheus | http://localhost:9090 |

Variáveis de ambiente: ver [`.env.example`](.env.example). As credenciais no compose são defaults de desenvolvimento.

### Testes unitários

```bash
pnpm test                 # todos os projetos (apps + libs/shared)
# ou por app:
cd apps/ms-ordem-servico && pnpm test
cd apps/ms-estoque && pnpm test
```

### Testes k6 — dois modos

Os mesmos 10 grupos de cenários rodam em dois modos, escolhidos pela env `MODE`:

| Modo | Uso | Executor | Thresholds |
| --- | --- | --- | --- |
| `load` | Medição de desempenho sob tráfego paralelo; exporta métricas para o Prometheus | constant-vus (`VUS`=10, `DURATION`=2m) | `errors==0`, `checks==1`, `http_req_failed==0`, `p95<1500ms` |
| `aceite` (default) | Validação funcional ponta a ponta com teardown limpo | per-vu-iterations ×1 | idem + `grupos_executados==10`, timeouts de setup/teardown de 2m |

**Modo interativo (dev):**

```bash
npm run k6                                        # requer binário k6 no host
# ou containerizado:
docker compose --profile loadtest run --rm -e MODE=load -e VUS=10 k6
```

> ⚠️ O rate-limit de criação de OS (8/min) arma um bloqueio de **60 s** no Redis. Entre execuções consecutivas manuais, limpe as chaves ou use o script de aceite:
> ```bash
> docker compose exec redis redis-cli --scan --pattern 'throttler:*' \
>   | xargs -r docker compose exec -T redis redis-cli del
> ```

**Modo headless (recomendado):**

```bash
bash scripts/run-aceite.sh                  # flush do throttler entre runs,
LOGDIR=/tmp/logs bash scripts/run-aceite.sh # preserva logs bruto/resumo
```

Executa 3 rodadas sequenciais fail-fast + uma 4ª imediata (prova de idempotência/teardown) e valida estado final (sem OSs/reservas remanescentes, sem mensagens em DLQ). Exit code ≠ 0 = falha.

**Variáveis suportadas:** `MODE` (`load`\|`aceite`), `VUS`, `DURATION`, `ITERATIONS`, `BASE_OS`, `BASE_ESTOQUE`, `ADMIN_USER`/`ADMIN_PASS` (default `admin`/`admin`).

### Cenários cobertos

| Grupo | Validação |
| --- | --- |
| F1 / E2 / F3 | Fluxo feliz (CRIADA→ALOCADA); cancela ALOCADA; cancela pendente |
| F2 / F4 | Pendência sem estoque; realocação após reabastecimento (≤90 s) |
| E1 / E5 | Payload inválido (400); token inválido (401) |
| E3 / E4 | Cliente em rota admin (403); acesso cross-client bloqueado |
| E6 | Rate limit: rajada acima de 8/min recebe 429 com espera |

## 🔧 Troubleshooting

- **429 persistente na criação de OS**: bloqueio de 60 s do throttler ainda ativo → flush das chaves `throttler:*` (comando acima).
- **Mensagens acumuladas em `dlq.*`**: inspecione headers `x-death` no Rabbit Management; o gauge de DLQ também aparece no Grafana.
- **Stack não sobe/serviço reiniciando**: os apps esperam Postgres/Rabbit/Redis saudáveis (`depends_on: condition: service_healthy`); verifique `docker compose ps` e os logs do serviço antes das apps.
- **Run k6 falha logo no setup**: o precheck de health falha rápido com mensagem acionável — suba a stack e aguarde os healthchecks.

## 📈 Roadmap

1. CI com GitHub Actions (build + unit + série de aceite headless) — conclusão da F6
2. Deploy AWS (ECS Fargate) com ALB e auto-scaling
3. Front-end Vue + Vuetify consumindo as APIs
4. Testes de resiliência (falhas de rede/broker) e expansão de dashboards/alertas

---

**Autor:** Guilherme Carvalho · dev.gcarvalho@gmail.com
