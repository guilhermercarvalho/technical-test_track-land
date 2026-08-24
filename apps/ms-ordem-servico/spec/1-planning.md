# Planejamento Spec‑Driven — Microsserviço de Ordens de Serviço (ms-ordem-servico)

Este documento descreve as especificações independentes necessárias para implementar o sistema, com correções preventivas incorporadas após consulta às documentações oficiais (NestJS, OpenTelemetry, RabbitMQ, TypeORM, Pino, GitHub Actions, Vue, Vuetify, Pact) e às discussões das comunidades. As divergências de pacotes identificadas durante a fase de instalação já foram sanadas e as versões finais estão alinhadas com o `package.json` funcional. Cada especificação pode ser transformada em tarefas individuais e executada de forma isolada.

---

## Grupo 1 – Fundação do Projeto

### 1.1. Estrutura Base do Microsserviço `ms-ordem-servico` com NestJS

**Propósito:** Criar o esqueleto do serviço com configuração de injeção de dependências, variáveis de ambiente, health‑checks robustos e graceful shutdown.
**Escopo:**
- Projeto NestJS (TypeScript, ESLint, Prettier).
- Módulo principal `OrdemServicoModule`.
- Configuração de `ConfigModule` (variáveis de ambiente: porta, strings de conexão, credenciais RabbitMQ, OTel).
- **Health‑checks com `@nestjs/terminus`** – indicadores para PostgreSQL (`TypeOrmHealthIndicator`) **e um indicador customizado para RabbitMQ** (verificação de conexão/canal), separação `/health/live` (liveness) e `/health/ready` (readiness).
- **Graceful shutdown** – `enableShutdownHooks()` no `main.ts` **ou**, se adotar `nestjs-graceful-shutdown`, remover a chamada manual pois o pacote já ativa os hooks. Hooks `onModuleDestroy`/`beforeApplicationShutdown` para drenagem de conexões HTTP, RabbitMQ e banco.
- Separação inicial das pastas `domain`, `application`, `infrastructure`.
**Dependências:** Nenhuma.
**Critério de aceitação:** Aplicação sobe, `/health/ready` reflete estado real das dependências (incluindo RabbitMQ) e o serviço encerra conexões ordenadamente ao receber `SIGTERM`.

### 1.2. Módulo de Banco de Dados e Padrão Outbox

**Propósito:** Configurar TypeORM com PostgreSQL, definir a entidade `OrdemServico`, tabela de Outbox e repositório transacional com isolamento adequado.
**Escopo:**
- Modelo de dados: tabela `ordem_servico` (com enum de status), tabela `outbox_message` (type, payload, status `pending`/`published`, `attemptCount`).
- Repositório transacional usando `EntityManager.transaction()` com nível de isolamento `READ COMMITTED`.
- Migrations.
**Dependências:** 1.1.
**Critério de aceitação:** Ao criar uma OS, o registro aparece na tabela `ordem_servico` e uma mensagem correspondente na `outbox`; a transação é atômica e isolada contra leituras sujas.

---

## Grupo 2 – Domínio e Casos de Uso Core

### 2.1. Entidades e Objetos de Valor do Domínio

**Propósito:** Modelar a raiz de agregado `OrdemServico`, value objects e eventos de domínio, aplicando SOLID e DDD.
**Escopo:**
- Classe `OrdemServico` com factory method `criar()`, métodos `alocar()`, `marcarPendenteEstoque()`, `cancelar()`, validações de transição de estado, e método `clearDomainEvents()` para limpar eventos após persistência.
- Value objects: `StatusOS` (enum), `ClienteId`, `VeiculoId`, `PerfilMonitoramentoId`.
- Eventos de domínio: `OrdemServicoCriada`, `OrdemServicoCancelada`.
- Hierarquia de exceções de domínio (`DomainException`) para mapeamento consistente de erros.
**Dependências:** Nenhuma.
**Critério de aceitação:** Testes unitários cobrem todas as transições de estado, rejeitam fluxos inválidos e garantem que eventos são limpos após persistência.

### 2.2. Caso de Uso: Criar Ordem de Serviço

**Propósito:** Fluxo de negócio de criação da OS com validação de existência de recursos e persistência via Outbox.
**Escopo:**
- `CriarOrdemServicoUseCase`: recebe DTO, valida UUIDs, constrói value objects, verifica existência de `clienteId`/`veiculoId`/`perfilMonitoramentoId` (via serviço de domínio ou anti‑corruption layer), chama `OrdemServico.criar()`, persiste OS e evento na outbox em transação única.
- Portas: `IOrdemServicoRepository`, `IOutboxRepository`.
- Tradução de `DomainException` para HTTP 422 via `HttpExceptionFilter`.
**Dependências:** 2.1, 1.2.
**Critério de aceitação:** Teste de integração confirma persistência atômica da OS e do evento na outbox, e validação de existência dos recursos referenciados.

> **Nota (UX/API):** A validação de UUID gera `400`, enquanto a validação de existência gera `422`. A documentação Swagger deverá listar ambos os códigos.

---

## Grupo 3 – Mensageria com RabbitMQ (revisado — 3ª rodada)

### 3.1. Infraestrutura de Mensageria com `@golevelup/nestjs-rabbitmq`

**Propósito:** Configurar a mensageria usando a biblioteca madura da comunidade, com conexão resiliente, topologia declarativa e classes base para publicação/consumo.
**Escopo:**
- Módulo `RabbitMQModule` do `@golevelup/nestjs-rabbitmq` registrado globalmente.
- **Versão travada explicitamente** para casar com a versão exata do `@nestjs/common` do projeto (ex.: `@nestjs/common@11.1.19` com `@golevelup/nestjs-rabbitmq@9.0.0`).
- **Verificação adicional:** testar se o `@RabbitSubscribe` cria filas automaticamente em ambiente de desenvolvimento; se falhar, declarar filas manualmente via `assertQueue`.
- Declaração idempotente de exchanges (`ordem-servico.exchange`, `ordem-servico.dlx`) e filas (`estoque.nova.os`, `os.estoque.reservado`, `os.estoque.indisponivel`) com políticas de DLQ (TTL 10s).
- Configuração de `frameMax` compatível com RabbitMQ 4.1.0.
- Publisher com confirmação (publisher confirms).
- Base para consumidores com suporte a `ack`/`nack` manual e extração de headers.
**Dependências:** 1.1.
**Critério de aceitação:** Mensagens publicadas são roteadas corretamente; ao derrubar o consumidor momentaneamente, as mensagens vão para a DLQ após retentativas configuradas.

### 3.2. Publicador de Eventos Resiliente (com Outbox e `SKIP LOCKED`)

**Propósito:** Worker que lê a tabela Outbox publicando no RabbitMQ sem duplicação por concorrência.
**Escopo:**
- `OutboxPublisherService` (cron ou loop) com consulta usando `QueryBuilder` com `.setLock("pessimistic_write")` e `.setOnLocked("skip_locked")` no PostgreSQL.
- Retry com backoff exponencial e limite de tentativas (5); após exceder, marca como `failed`.
- Tratamento do cenário de publicação bem‑sucedida mas falha na atualização do status (a idempotência do consumidor resolverá duplicações raras).
**Dependências:** 1.2, 3.1.
**Critério de aceitação:** Nenhuma mensagem é perdida; múltiplos workers paralelos não processam o mesmo registro; após indisponibilidade do broker, mensagens são publicadas assim que a conexão retorna.

### 3.3. Consumo e Tratamento de Eventos do Estoque (com `x-death` para retry)

**Propósito:** Handlers que consomem `EstoqueReservado` e `EstoqueIndisponivel`, com idempotência e contagem de retry usando o array `x-death` injetado pelo broker.
**Escopo:**
- `EstoqueReservadoHandler` e `EstoqueIndisponivelHandler` que chamam os use‑cases correspondentes.
- Serviço de idempotência com chave `ordemServicoId:eventType` (tabela `idempotency_keys` ou Redis).
- Lógica de retry: ao rejeitar uma mensagem (`nack` sem `requeue`), inspecionar `ea.properties.headers['x-death']`.
  - **Filtrar os registros de `x-death` pela fila atual** (`x-death[].queue === 'os.estoque.reservado'`) antes de contar, pois o array pode conter entradas de filas diferentes.
  - Se o comprimento filtrado for >= 3, mover para fila DLQ terminal.
- **Documentar que o histórico original viaja na mensagem que permanece na DLQ, e que o reprocessamento manual deve considerar resetar ou preservar esse histórico.**
- Dashboards e alertas para profundidade das filas DLQ, com procedimento documentado de reprocessamento.
**Dependências:** 3.1, 2.2 (use‑cases de alocação e pendência do Grupo 4).
**Critério de aceitação:** Mensagens duplicadas não alteram estado; após 3 tentativas, mensagens vão para DLQ terminal e geram alerta.

---

## Grupo 4 – Ciclo de Vida Completo da Ordem de Serviço

### 4.1. Casos de Uso: Alocar e Marcar Pendente (baseado em evento)

**Propósito:** `AlocarOrdemServicoUseCase` e `MarcarPendenteEstoqueUseCase` com transições de estado validadas e idempotentes.
**Escopo:**
- `AlocarOrdemServicoUseCase`: transita OS para `ALOCADA` se estado atual permitir (CRIADA ou PENDENTE_ESTOQUE).
- `MarcarPendenteEstoqueUseCase`: transita para `PENDENTE_ESTOQUE` e agenda **obrigatoriamente** um `CronJob` de 10 minutos para re‑verificação de estoque (republicação do evento de criação com flag `reprocess`). **O CronJob deve primeiro verificar se há um evento recente de `EstoqueDisponivelNovamente` antes de tentar realocar, evitando consultas desnecessárias ao estoque.**
- Diagrama de estados da OS (Mermaid) publicado como documentação.
**Dependências:** 2.1, 1.2, 3.1.
**Critério de aceitação:** Transições de estado respeitam a máquina de estados; o CronJob é registrado e executa a re‑verificação periódica apenas quando há indício de disponibilidade.

### 4.2. Decisão do Cliente e Cancelamento

**Propósito:** Endpoint e use‑case para o cliente decidir entre aguardar ou cancelar uma OS pendente de estoque.
**Escopo:**
- `ResponderPendenciaEstoqueUseCase`: valida estado `PENDENTE_ESTOQUE`, executa `cancelar()` se decisão for `CANCELAR`, publica `OrdemServicoCancelada`.
- Porta `IClienteNotifier` para notificação (mock inicial).
- Endpoint `PATCH /ordens-servico/:id/decisao`.
**Dependências:** 4.1, 3.1, 5.1.
**Critério de aceitação:** Cancelamento transiciona estado e publica evento; decisão de "aguardar" mantém estado e a re‑verificação periódica continua.

---

## Grupo 5 – API e Contratos (revisado — 3ª rodada)

### 5.1. Controladores REST

**Propósito:** Expor endpoints com validação, documentação OpenAPI e tratamento consistente de erros.
**Escopo:**
- `POST /ordens-servico` e `PATCH /ordens-servico/:id/decisao`.
- `ValidationPipe` global com `whitelist` e `forbidNonWhitelisted` (complementa a validação do `class-validator` com sanitização explícita).
- `HttpExceptionFilter` que mapeia `DomainException` para HTTP 422.
- Documentação Swagger (incluindo códigos 400, 401, 403, 404, 409, 422, 429).
**Dependências:** 2.2, 4.2.
**Critério de aceitação:** Endpoints rejeitam entradas inválidas com mensagens claras; documentação acessível via `/api`.

### 5.2. Segurança da API

**Propósito:** Proteger a API contra acessos não autorizados, abusos e vazamento de informações.
**Escopo:**
- Rate limiting global e por rota com `@nestjs/throttler`, **usando armazenamento Redis (`@nestjs-redis/throttler-storage`) para que o limite seja compartilhado entre múltiplas instâncias em produção.**
  - **Verificar a compatibilidade do storage Redis escolhido com a versão do `@nestjs/throttler` utilizada (v6+), pois houve breaking change na interface `ThrottlerStorage`.**
- Autenticação JWT usando `@nestjs/jwt` e `@nestjs/passport` (`AuthGuard`).
- **O `clienteId` do token JWT substitui qualquer `clienteId` enviado no corpo da requisição** – o controller deve ignorar o campo do corpo e usar exclusivamente o valor do token, evitando que um cliente forje o ID de outro.
- Headers de segurança com `Helmet`.
- Configuração restritiva de CORS.
**Dependências:** 5.1.
**Critério de aceitação:** Rotas sem token retornam 401; tentativas de cliente A criar/alterar OS para cliente B são bloqueadas; limites de requisição são aplicados globalmente mesmo com múltiplas instâncias.

---

## Grupo 6 – Observabilidade (OpenTelemetry) (revisado — com correções de pacotes)

### 6.1. Instrumentação de Traces e Contexto no RabbitMQ (com fallback manual)

**Propósito:** Tracing distribuído com OTel, criando spans manuais para use‑cases e handlers (fallback da instrumentação automática experimental do NestJS) e spans `PRODUCER`/`CONSUMER` no RabbitMQ conforme convenções semânticas.
**Escopo:**
- Setup do SDK com `OTLPTraceExporter` (Jaeger), `W3CTraceContextPropagator` (obtido via `@opentelemetry/core`).
- **Pacote `@opentelemetry/instrumentation-express@0.65.0`:** verificar a geração de spans ao iniciar a aplicação; se necessário, substituir por spans manuais, pois a compatibilidade com o SDK `0.217.0` pode não ser garantida.
- Instrumentações automáticas: HTTP, Express, TypeORM. (**A instrumentação NestJS é opcional e deve ser testada; em caso de conflito com `FilesInterceptor` ou perda de contexto, removê‑la e usar spans manuais.**)
- Spans manuais nos use‑cases com `trace.getTracer().startSpan()` e `context.with()`.
- Publisher: span `PRODUCER`, injeção de `traceparent` nos headers.
- Consumer: span `CONSUMER` extraindo contexto dos headers, com `messaging.system` e `messaging.destination.name`.
- Atributos de negócio (`ordem_servico.id`, `cliente.id`, `status`) e tratamento de idempotência (`idempotent_skip`).
**Dependências:** 3.1, 3.2, 3.3.
**Critério de aceitação:** Uma trace completa no Jaeger mostra spans encadeados do `POST /ordens-servico` até o consumidor e persistência, mesmo em cenários de retry.

### 6.2. Logs Estruturados com Correlation IDs (AsyncLocalStorage)

**Propósito:** Substituir o logger padrão pelo Pino, injetando automaticamente `trace_id` e `span_id` em logs de todas as camadas, inclusive em contextos assíncronos. A integração com OTel é feita via `@opentelemetry/instrumentation-pino`.
**Escopo:**
- Configuração do Pino com `@opentelemetry/instrumentation-pino` e `AsyncLocalStorageContextManager`.
- Injeção do logger customizado (token `LOGGER`) em controllers, use‑cases e handlers.
- **Testes automatizados** que confirmam a correlação de logs emitidos em promessas e `setTimeout`, garantindo que callbacks assíncronos não percam o contexto de tracing.
**Dependências:** 6.1.
**Critério de aceitação:** Todos os logs gerados durante uma requisição contêm o mesmo `trace_id`; logs de callbacks assíncronos mantêm o contexto.

### 6.3. Métricas de Negócio e Alertas (com labels)

**Propósito:** Expor métricas Prometheus com labels para filtro, dashboards no Grafana e alertas para eventos críticos.
**Escopo:**
- Counters: `ordem_servico.criada.total`, `alocada.total`, `pendente.total`, `cancelada.total`, com labels `status` e `perfil_id`.
- Histograma: `ordem_servico.tempo_ate_alocacao_seconds`.
- Gauge: `ordem_servico.pendente_estoque.ativa` (incrementado/decrementado nos use‑cases).
- Dashboard `ordens-servico.json` provisionado no Grafana.
- Alerta: `ordem_servico_pendente_estoque_ativa > 0 for 30m`.
**Dependências:** 6.1, 4.1.
**Critério de aceitação:** Após criar OS, o contador com a label correta incrementa; o alerta dispara se OS pendentes persistirem.

---

## Grupo 7 – Testes e Simulação

### 7.1. Testes de Integração com RabbitMQ Real (ou container)

**Propósito:** Validar fluxo completo de mensageria, retry com `x-death`, DLQ e idempotência.
**Escopo:**
- Ambiente com Docker (`docker-compose.test.yml` ou Testcontainers).
- Mock do `ms‑estoque` que consome e responde com eventos configuráveis.
- Cenários: fluxo feliz (alocação), indisponibilidade (pendência), falha do consumidor (retry → DLQ terminal após `x-death.length >= 3`), duplicação (idempotência), falha do RabbitMQ durante publicação (Outbox recupera).
- **Teste de contrato com Pact (obrigatório)** para os eventos `EstoqueReservado` e `EstoqueIndisponivel`, garantindo que o mock e os handlers respeitam os schemas acordados.
**Dependências:** Todos os grupos anteriores.
**Critério de aceitação:** Testes de contrato e integração passam em CI com containers efêmeros; resiliência comprovada conforme especificações.

### 7.2. Script de Simulação de Carga (para validação manual)

**Propósito:** Script Node.js parametrizável para demonstração e verificação visual nos dashboards.
**Escopo:**
- Simulação de múltiplas contratações (`-n`, `-i`, `-h`).
- Flags para gerar indisponibilidade (`--indisponivel`) e simular decisão do cliente (`--cancelar`).
- Resumo estatístico ao final.
- Documentação no `README.md`.
**Dependências:** 5.1, 6.1, 6.3.
**Critério de aceitação:** O script executa sem erros, as métricas refletem a simulação e as traces aparecem completas no Jaeger.

---

## Grupo 8 – Infraestrutura e Deploy

### 8.1. Dockerfile e Docker‑Compose para Desenvolvimento Local

**Propósito:** Ambiente completo com todos os serviços (PostgreSQL, RabbitMQ, Jaeger, Prometheus, Grafana) via Docker Compose.
**Escopo:**
- Dockerfile multi‑estágio não‑root.
- `docker-compose.yml` com health‑checks para dependências.
- Provisionamento automático de dashboards no Grafana.
- Script `npm run dev:docker`.
**Dependências:** 5.1, 6.3.
**Critério de aceitação:** `docker compose up` disponibiliza o sistema inteiro funcional.

### 8.2. Pipeline CI/CD

**Propósito:** Automação de lint, testes unitários, testes de integração, build e push da imagem, com deploy em staging.
**Escopo:**
- Workflow GitHub Actions com jobs: `lint-and-unit-test`, `integration-tests` (com containers), `build-and-push` (Docker Hub/GHCR), `deploy-staging` (gatilho manual) que atualiza o serviço ECS.
- Cache de dependências e layers Docker.
- **Uso de OIDC para autenticação na AWS**, eliminando credenciais de longa duração.
**Dependências:** 7.1, 8.1.
**Critério de aceitação:** Pipeline bloqueia merge se testes falham; imagem é publicada com tag de commit; deploy usa identidade federada.

### 8.3. Deploy na AWS (ECS/EC2)

**Propósito:** Garantir que o serviço seja implantável na AWS, atendendo ao requisito da vaga.
**Escopo:**
- Template de `task-definition.json` para ECS Fargate. **Health check definido com comando Node.js nativo** (`node -e "require('http').get('http://localhost:3000/health/ready', r => process.exit(r.statusCode === 200 ? 0 : 1))"`), pois a imagem Alpine não inclui `curl`.
- Application Load Balancer com health‑check configurado para `/health/ready`.
- Documentação de variáveis de ambiente para produção (AWS Secrets Manager, Parameter Store).
**Dependências:** 8.1.
**Critério de aceitação:** A task definition é válida; o serviço responde ao health‑check do ALB sem dependência de `curl`.

---

## Grupo 9 – Front‑end (revisado — 3ª rodada)

### 9.1. Aplicação Vue 3 + Vuetify 3

**Propósito:** Implementar a interface do cliente para contratação de planos e gestão de pendências de estoque, atendendo aos requisitos FullStack da vaga.
**Escopo:**
- Projeto Vue 3 + Vuetify 3 com Vite.
- Tela de contratação com formulário validado (Vee‑Validate + Zod) integrado ao `POST /ordens-servico`.
- Gerenciamento de estado com Pinia (store de ordens, status). **O polling (`setInterval`) implementado na store deve expor um método `stopPolling()` e ser limpo no `onUnmounted` dos componentes que o utilizam, evitando memory leaks.**
- Tela de pendência com notificação e ações "Aguardar" / "Cancelar" conectadas ao `PATCH /ordens-servico/:id/decisao`.
- Atualização de status via polling ou WebSocket.
- Integração com autenticação JWT (login, refresh token, interceptor).
- Testes unitários com Vitest e Testing Library.
- (Opcional) SSR com Next.js para página pública de status da OS. **Atenção ao hydration mismatch com Pinia – evitar `pinia-plugin-persistedstate` durante SSR e garantir estado inicial idêntico no servidor e no cliente. Envolver componentes sensíveis a estado local em `<ClientOnly>` (Nuxt) ou `dynamic(() => import(...), { ssr: false })` (Next.js), especialmente ao usar Vee‑Validate + Zod.**
**Dependências:** 5.2 (segurança).
**Critério de aceitação:** O usuário consegue contratar um plano, visualizar OS pendentes, decidir aguardar/cancelar e ter a UI atualizada automaticamente com o status correto. A navegação entre páginas não acumula intervalos não limpos.

---

## Como usar as especificações no specdriven.ai

Cada especificação pode ser transformada em um card de feature com:

- Título e descrição (conforme acima).
- Critérios de aceitação detalhados.
- Dependências técnicas.

Em seguida, gere as listas de tarefas atômicas para cada especificação. A própria plataforma specdriven pode auxiliar nessa decomposição.

**Ordem recomendada de execução (revisada):**
1. Grupo 1 (com health‑checks e graceful shutdown).
2. Grupo 2 (domínio rico).
3. Grupo 3 (mensageria com `@golevelup/nestjs-rabbitmq` versão travada, Outbox com `SKIP LOCKED`, `x-death` com filtro por fila).
4. Grupo 4 (ciclo de vida completo, CronJob incluído).
5. Grupo 5 (API + Segurança, com Redis para rate limiting e storage compatível com Throttler v6+).
6. Grupo 6 (observabilidade com fallback manual, AsyncLocalStorage, labels).
7. Grupo 7 (testes e simulação, com Pact obrigatório).
8. Grupo 8 (Docker, CI/CD, Deploy AWS com OIDC e health check nativo).
9. Grupo 9 (Front‑end) — em paralelo com os grupos finais.
