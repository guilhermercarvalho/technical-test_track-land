# Avaliação crítica atualizada do planejamento spec‑driven — `ms-ordem-servico`

**Objetivo:** Avaliar preventivamente o plano diante de documentações oficiais (NestJS, OpenTelemetry, RabbitMQ, TypeORM, Pino, GitHub Actions), boas práticas de mercado e discussões relevantes da comunidade, corrigindo riscos antes da implementação.

> **Resumo para ação rápida:** O plano é arquiteturalmente sólido, mas subestima complexidades importantes: confiabilidade do Outbox em produção (condição de corrida), instrumentação OTel com NestJS (experimental e com perda de contexto), segurança da API (totalmente ausente) e a lacuna completa de front‑end (crítica para a vaga FullStack). As correções priorizadas estão no quadro ao final.

---

## 🔴 Avaliação geral resumida

| Critério                             | Nota | Comentário                                                       |
| ------------------------------------ | ---- | ---------------------------------------------------------------- |
| Estrutura SOLID / Clean Architecture | ✅ A  | Bem aplicada                                                     |
| Mensageria resiliente (DLQ, Outbox)  | ⚠️ B  | Bons conceitos, mas com riscos operacionais confirmados          |
| Observabilidade (OTel)               | ⚠️ B  | Ambição correta, mas setup subestimado; evidências de limitações |
| Segurança                            | 🔴 F  | Inexistente – autenticação, rate limit, headers, CORS            |
| Front‑end (requisito da vaga)        | 🔴 F  | Inexistente – Vue, Vuetify, Next.js não planejados               |
| Deploy em nuvem (AWS)                | 🔴 F  | Containerizado, mas sem menção a ECS/EC2 reais                   |
| Testabilidade                        | ✅ A  | Boa cobertura prevista                                           |
| Documentação e scripts               | ✅ A  | Bem planejados                                                   |

---

## 🔍 Análise detalhada grupo por grupo (validada)

### **Grupo 1 – Fundação do Projeto**

#### ✅ Acertos
- Estrutura de pastas compatível com NestJS + Clean Architecture.
- Uso de `@nestjs/config` para variáveis de ambiente.

#### 🔴 Problemas confirmados

**1. Health‑check ingênuo (1.1.6)**
- **Evidência:** A comunidade NestJS (issue osirison/engram#19) padroniza health checks com `@nestjs/terminus`, usando `pingCheck()` para banco, Redis e RabbitMQ. A documentação oficial recomenda separar liveness e readiness para orquestradores como ECS/K8s.
- **Risco:** Um `{ status: 'ok' }` simples faz o load balancer rotear tráfego antes de o serviço estar realmente pronto, gerando erros 502.
- **Correção:** Adicionar tarefa: *“Configurar health‑checks com `@nestjs/terminus`, incluindo `TypeOrmHealthIndicator`, indicador customizado para RabbitMQ, e expor `/health/live` e `/health/ready`.”*

**2. Falta de graceful shutdown (ausente em todo o plano)**
- **Evidência:** A documentação oficial do NestJS (**Lifecycle Events**) exige `enableShutdownHooks()` e os hooks `onModuleDestroy`, `beforeApplicationShutdown` e `onApplicationShutdown`. A biblioteca `nestjs-graceful-shutdown` alerta contra o uso isolado de `enableShutdownHooks` e recomenda `setupGracefulShutdown()`.
- **Risco:** Durante deploy ou scale‑down, `SIGTERM` interrompe processamento de mensagens no meio de transações, causando perda de `ack`/`nack`.
- **Correção:** Adicionar tarefa no Grupo 1 ou 8: *“Implementar graceful shutdown com `enableShutdownHooks()` e hooks nos serviços de mensageria e banco para drenagem de conexões.”*

**3. Transação manual com EntityManager (1.2.7) sem isolamento adequado**
- **Evidência:** A documentação do TypeORM suporta `entityManager.transaction()`, mas o plano omite o nível de isolamento. Para o Outbox Pattern, é crítico evitar que o worker leia dados sujos.
- **Risco:** Condição de corrida com múltiplos workers lendo a outbox simultaneamente.
- **Correção:** Especificar nível `READ COMMITTED` ou `REPEATABLE READ` e documentar na tarefa 3.2.2 que a consulta usará `SELECT ... FOR UPDATE SKIP LOCKED` para evitar disputa.

---

### **Grupo 2 – Domínio e Casos de Uso Core**

#### ✅ Acertos
- Entidade rica com factory method e eventos de domínio.
- Value objects com validação de UUID.
- Testes unitários abrangentes.

#### 🟡 Pontos de atenção

**4. Eventos de domínio em array mutável (2.1.7) sem limpeza**
- **Boas práticas DDD:** A lista `domainEvents` deve ser esvaziada após a persistência (`clearEvents()`), caso contrário eventos são reprocessados em operações subsequentes.
- **Correção sugerida:** Adicionar método `clearDomainEvents()` na entidade e chamá‑lo no repositório após salvar.

**5. Dupla validação sem contrato de erro único (2.1.2‑2.1.3 vs. 2.2.1)**
- O DTO valida formato UUID, e os value objects também. A intenção é defesa em profundidade, mas o plano não especifica como erros de domínio são traduzidos para HTTP.
- **Risco:** Dois formatos de erro (exceção de domínio vs. resposta do `ValidationPipe`).
- **Correção sugerida:** Criar `DomainException` como base e mapeá‑la para HTTP 422 no `HttpExceptionFilter` (tarefa 5.1.5).

---

### **Grupo 3 – Mensageria com RabbitMQ**

#### 🔴 Problemas críticos confirmados

**6. Risco de duplicação no worker do Outbox (3.2.2‑3.2.5)**
- **Evidência:** O padrão Transactional Outbox (Udi Dahan, NServiceBus) exige que o worker publique com sucesso **e** marque a mensagem como `published` atomicamente. O plano separa essas operações. Se o worker publicar mas falhar antes de atualizar, a mensagem será republicada.
- **Evidência adicional (TypeORM issue #2037):** O TypeORM não oferece suporte nativo a `SKIP LOCKED`, necessário para evitar que múltiplos workers processem a mesma linha. A comunidade implementa via SQL nativo (`entityManager.query('SELECT ... FOR UPDATE SKIP LOCKED')`).
- **Correção:** Especificar consulta SQL nativa com `SELECT ... FOR UPDATE SKIP LOCKED` na tarefa 3.2.2, e documentar que o sistema adota entrega **at‑least‑once com consumidor idempotente**.

**7. Uso de `amqplib` cru vs. bibliotecas consolidadas**
- **Evidência:** A biblioteca `@golevelup/nestjs-rabbitmq` é o padrão da comunidade e encapsula `amqplib` com API declarativa. Um artigo técnico (2025) confirma que ela delega features avançadas (ex.: contagem de retry) ao desenvolvedor. Após o RabbitMQ 4.1.0, o `frame_max` mínimo subiu para 8192, exigindo ajustes manuais se `amqplib` for usado diretamente.
- **Correção:** Adotar `@golevelup/nestjs-rabbitmq` para reduzir boilerplate, mantendo a responsabilidade da contagem de retry e DLQ com o time.

**8. Topologia RabbitMQ declarada em código (3.1.4) — risco de colisão**
- **Evidência:** Declarações concorrentes durante deploy azul/verde podem gerar erro `PRECONDITION_FAILED` se parâmetros divergirem.
- **Correção:** Usar `assertExchange`/`assertQueue` com parâmetros idempotentes e versionados via variáveis de ambiente.

**9. Falta de estratégia para DLQ terminal (3.3.8)**
- **Evidência:** Documentação do RabbitMQ e Stack Overflow (2025) mostram que mensagens na DLQ terminal precisam de alertas e playbook de reprocessamento, caso contrário acumulam‑se silenciosamente.
- **Correção:** Adicionar tarefa: *“Dashboard no Grafana para profundidade das filas DLQ, alerta se > N mensagens, e documentar procedimento de reprocessamento (shovel manual).”*

---

### **Grupo 4 – Ciclo de Vida Completo da Ordem de Serviço**

**10. Saga coreografada sem especificação da máquina de estados**
- O plano menciona saga mas não fornece um diagrama de estados. A falta de um documento claro pode gerar implementações divergentes.
- **Correção:** Adicionar tarefa de design: *“Diagrama de estados da OS (Mermaid) e tabela de transições permitidas, versionado como documentação do módulo.”*

**11. Re‑verificação de estoque (4.1.5) como TODO**
- **Evidência:** Regra de negócio exige que OS em `PENDENTE_ESTOQUE` com cliente “aguardando” seja reavaliada. O plano delega isso a um cron job não especificado.
- **Correção:** Tornar a tarefa obrigatória, detalhando um `CronJob` a cada 10 min que republica evento de criação com flag `reprocess`.

---

### **Grupo 5 – API e Contratos**

#### 🔴 Lacunas críticas

**12. Segurança totalmente ausente**
- **Evidência:** A documentação do NestJS descreve Guards, Passport (JWT), Helmet, CORS e Throttler. Nenhum está presente no plano.
- **Risco:** API pública sem proteção é inaceitável para uma vaga Pleno.
- **Correção:** Adicionar **Grupo 5.2 – Segurança** com tarefas: Throttler, AuthGuard JWT, Helmet, validação de `clienteId` do token contra o corpo da requisição e CORS restritivo.

**13. Validação de UUID sem verificação de existência**
- O DTO aceita UUIDs válidos, mas não checa se os recursos (`clienteId`, `veiculoId`, `perfilMonitoramentoId`) existem nos serviços de domínio.
- **Risco:** OS criada com referências inválidas; erro descoberto tardiamente.
- **Correção:** Adicionar verificação de existência via serviço de domínio ou evento de validação no use‑case.

---

### **Grupo 6 – Observabilidade (OpenTelemetry)**

#### 🔴 Riscos técnicos confirmados

**14. Instrumentação NestJS do OTel é experimental e limitada**
- **Evidência:** A página npm do `@opentelemetry/instrumentation-nestjs-core` (v0.55.0) afirma que coleta dados apenas de controllers. Um artigo técnico (2025) relata que o uso de `FilesInterceptor` quebra todo o tracing, e a solução foi remover o pacote.
- **Correção:** Adicionar tarefa 6.1.2‑b: *“Criar spans manuais com `trace.getTracer().startSpan(...)` e `context.with()` para use‑cases e handlers de mensageria, como fallback para a instrumentação automática.”*

**15. Propagação de contexto no RabbitMQ requer spans PRODUCER/CONSUMER**
- **Evidência:** As Semantic Conventions do OTel para RabbitMQ (ainda em status **Development**) definem que o span do producer deve ser do tipo `PRODUCER` e o do consumer do tipo `CONSUMER`, com `messaging.system = "rabbitmq"`. A propagação usa o header `traceparent` (padrão W3C), e o vínculo é feito via links, não apenas como pai‑filho.
- **Correção:** Atualizar tarefa 6.1.4 para criar explicitamente spans `PRODUCER` e `CONSUMER` conforme a convenção, usando `SpanKind.PRODUCER`/`CONSUMER` e `messaging.destination.name`.

**16. Logs com Pino + OTel perdem contexto em callbacks assíncronos**
- **Evidência:** O artigo do Dash0 (2025) detalha que o `pino-opentelemetry` depende de `AsyncLocalStorage`. Fora de `context.with()`, o mixin não encontra `trace_id` e `span_id`.
- **Correção:** A tarefa 6.2.2 deve especificar `AsyncLocalStorageContextManager` e incluir testes que garantam logs correlacionados em promessas e `setTimeout`.

**17. Métricas de negócio sem labels**
- O plano cria counters mas ignora atributos como `status` e `perfil_id`, essenciais para filtrar dashboards.
- **Correção:** Adicionar labels aos counters e histogramas (tarefa 6.3.2‑b).

---

### **Grupo 7 – Testes e Simulação**

**18. Mock do `ms‑estoque` sem contrato versionado**
- **Boas práticas (Consumer‑Driven Contracts):** O mock usado nos testes de integração pode divergir do serviço real, gerando falsos positivos.
- **Correção:** Adicionar tarefa opcional: *“Implementar teste de contrato com Pact (consumer side) para `EstoqueReservado` e `EstoqueIndisponivel`.”*

**19. Contagem de retry usando header customizado (3.3.8) — validação necessária**
- **Evidência:** O Stack Overflow (2025) e a documentação do RabbitMQ mostram que o mecanismo idiomático é inspecionar o array `x-death` injetado pelo broker, **não** um header `x-retry-count` customizado.
- **Correção:** Alterar tarefa 3.3.8 para usar `ea.properties.headers['x-death']`, contar elementos e redirecionar para DLQ terminal se `x-death.length >= 3`. O teste 7.1.5 deve validar esse comportamento.

---

### **Grupo 8 – Infraestrutura e Deploy**

**20. Deploy AWS (ECS/EC2) não endereçado**
- **Evidência:** A vaga exige conhecimento de AWS EC2 e ECS. O plano para em Docker local.
- **Correção:** Adicionar **Grupo 8.3 – Deploy AWS** com `task-definition.json`, ALB apontando para `/health/ready`, Secrets Manager para variáveis de produção.

**21. Pipeline CI/CD sem etapa de deploy**
- O pipeline (8.2) apenas constrói e publica a imagem, sem deploy em staging.
- **Correção:** Adicionar job `deploy-staging` (gatilho manual) que atualiza o serviço ECS.

---

## 🔴 Lacuna crítica para a vaga: Front‑end

A vaga é **FullStack Pleno** com requisitos explícitos de **Vue + Vuetify, arquitetura de componentes, estado (Pinia/Vuex) e Next.js**. O plano **não contém absolutamente nada sobre front‑end**, o que foi apontado na avaliação final do entrevistador.

**Especificação sugerida — Grupo 9: Front‑end**
- 9.1: Projeto Vue 3 + Vuetify 3 com Vite.
- 9.2: Tela de contratação de plano com formulário validado (Vee‑Validate + Zod).
- 9.3: Estado global com Pinia (store de ordens e status).
- 9.4: Tela de pendência com notificação e ações “Aguardar” / “Cancelar”.
- 9.5: Atualização de status via polling ou WebSocket.
- 9.6: Autenticação JWT (login, refresh, interceptor).
- 9.7: Testes unitários com Vitest e Testing Library.
- 9.8: (Opcional) SSR com Next.js para status público da OS.

---

## 📋 Resumo das correções prioritárias (validado)

| Prioridade | Problema                                                    | Grupo | Correção sugerida                                                        |
| ---------- | ----------------------------------------------------------- | ----- | ------------------------------------------------------------------------ |
| 🔴 P0       | Segurança inexistente (auth, rate limit, Helmet, CORS)      | 5     | Criar Grupo 5.2 – Segurança da API                                       |
| 🔴 P0       | Front‑end ausente (requisito FullStack)                     | —     | Criar Grupo 9 – Front‑end (Vue, Vuetify, Pinia)                          |
| 🔴 P0       | Condição de corrida no worker do Outbox (sem `SKIP LOCKED`) | 3     | SQL nativo `SELECT ... FOR UPDATE SKIP LOCKED` na consulta de pendentes  |
| 🔴 P1       | Instrumentação OTel NestJS experimental e limitada          | 6     | Adicionar spans manuais como fallback                                    |
| 🔴 P1       | Contagem de retry com header `x-retry-count` incorreto      | 3     | Usar array `x-death` do broker para contar tentativas                    |
| 🟡 P2       | Health‑check simples (`{ status: 'ok' }`)                   | 1     | `@nestjs/terminus` com indicadores e separação live/ready                |
| 🟡 P2       | Graceful shutdown ausente                                   | 1 / 8 | `enableShutdownHooks()` + drenagem de conexões                           |
| 🟡 P2       | Re‑verificação de estoque como TODO                         | 4     | Tornar obrigatória com `CronJob` de 10 min                               |
| 🟡 P3       | Topologia RabbitMQ pode colidir em deploy                   | 3     | Declarações idempotentes e versionadas                                   |
| 🟡 P3       | Falta de processo operacional para DLQ terminal             | 3     | Dashboard + alerta + playbook de reprocessamento                         |
| 🟢 P4       | `amqplib` cru vs. `@golevelup/nestjs-rabbitmq`              | 3     | Adotar a biblioteca da comunidade, mantendo responsabilidade sobre retry |

---

Essa revisão reflete as descobertas reais das documentações e discussões consultadas, transformando os apontamentos em um guia de correção pronto para ser aplicado ao planejamento spec‑driven. Se desejar, posso gerar o plano completo já revisado.
