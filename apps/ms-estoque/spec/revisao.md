## Análise de Contradições e Falhas no Planejamento do `ms-estoque`

Após revisão detalhada de todas as especificações (Grupos 1 a 10), identifiquei **10 contradições críticas** e **8 pontos de inconsistência** que precisam ser resolvidos antes da implementação. Abaixo, a análise categorizada por gravidade.

---

### 🔴 Contradições Críticas (impedem a implementação)

| # | Contradição | Grupos envolvidos | Descrição |
|---|-------------|-------------------|------------|
| 1 | **Lógica de retry/DLQ** – Grupo 3 proíbe qualquer lógica manual de contagem de tentativas, enquanto Grupo 6 implementa um `RetryHelper` que inspeciona `x-death` e move mensagens para DLQ terminal. | Grupo 3 (3.1.5) vs Grupo 6 (6.1.5, 6.1.6) | Grupo 3 diz: *“Remover qualquer lógica manual de retry ou contagem de x-death […] Toda a resiliência deve vir da topologia declarada”*. Grupo 6 cria utilitário explícito para contar tentativas e publicar na DLQ terminal. Os consumidores dos Grupos 3 e 4 não mencionam o helper – portanto, o código seria inconsistente. |
| 2 | **TTL nas filas principais** – Uma especificação define `x-message-ttl`, a outra proíbe. | Grupo 1 (1.3.2) vs Grupo 6 (6.1.1) | Grupo 1.3.2 (tabela) lista `x-message-ttl: 10000` para as filas `estoque.nova.os` e `estoque.cancelamento`. Grupo 6.1.1 afirma explicitamente: *“Não definir x-message-ttl na fila principal (o TTL será aplicado na fila de delay)”*. Isso causaria comportamento imprevisível (mensagens expirariam antes mesmo de serem processadas). |
| 3 | **Assinatura do método `reservar` no repositório** – Uma interface retorna `void`, outra retorna `Dispositivo`. | Grupo 1 (1.2.6) vs Grupo 2 (2.1.8) | Grupo 1.2.6 define `reservar(…): Promise<void>`. Grupo 2.1.8 define `reservar(…): Promise<Dispositivo>`. O caso de uso (2.2.3) espera o dispositivo reservado para publicar eventos – a inconsistência quebrará a compilação. |
| 4 | **Publisher do evento `EstoqueDisponivelNovamente`** – O caso de uso de cancelamento (Grupo 4) injeta `EstoquePublisher` (que só publica `EstoqueReservado`/`EstoqueIndisponivel`), mas precisa publicar `EstoqueDisponivelNovamente`. | Grupo 4 (4.1.4) vs Grupo 5 (5.1.2) | Grupo 4.1.4: *“Publica evento `EstoqueDisponivelNovamente` através do publisher”* – injetando `EstoquePublisher` (criado no Grupo 1.3.5). No entanto, esse publisher não tem método para o novo evento. O Grupo 5 cria um publisher separado `EstoqueDisponivelNovamentePublisher`. O caso de uso deveria usar este último. |
| 5 | **Prefixo de métrica ausente no job de expiração** – Exige-se prefixo `ms_estoque_` em todas as métricas, mas o job usa nome sem prefixo. | Grupo 2 (2.3.3) vs Grupo 8 (8.3) | Grupo 2.3.3: *“Utilizar MetricService para incrementar `estoque_reservas_expiradas_total`”*. Grupo 8.3 padroniza `ms_estoque_*` para todas as métricas. A métrica não seria encontrada pelos dashboards. |

---

### 🟡 Inconsistências Graves (afetam a confiabilidade)

| # | Problema | Grupos envolvidos | Descrição |
|---|----------|-------------------|------------|
| 6 | **Falta de seed para a tabela `perfil_dispositivo`** | Grupo 2 (2.1.10, 2.2.2) | A entidade `PerfilDispositivo` é criada, mas não há tarefa para popular dados iniciais (ex.: quais perfis exigem quais tipos de dispositivo). Sem seed, o serviço nunca encontrará dispositivos disponíveis. |
| 7 | **Uso de Redis sem necessidade real** | Grupo 9 (9.1.1) | O Testcontainers sobe Redis, mas em nenhum lugar do `ms-estoque` o Redis é utilizado (idempotência usa tabela, não há rate limiting). Isso aumenta complexidade desnecessária. |
| 8 | **Filtro global de exceções de domínio não especificado** | Grupo 7 | Os endpoints REST lançam exceções de domínio (`DispositivoIndisponivelException`, etc.), mas não há um filtro global mapeando-as para códigos HTTP adequados (ex.: 409, 404, 422). O comportamento esperado não está definido. |
| 9 | **Autorização do endpoint `/dispositivos/disponiveis`** – Como o `ms-ordem-servico` obtém o token JWT com `clientId='ms-ordem-servico'`? | Grupo 7 (7.1.3, 7.1.13) | O guard `ServiceGuard` exige token com `clientId` específico. Não há especificação sobre como o `ms-ordem-servico` geraria esse token (ex.: fluxo Client Credentials). Sem isso, a comunicação entre os serviços falhará. |
| 10 | **Variável `ESTOQUE_SIMULAR_FALHA` sem implementação** | Grupo 9 (9.4.3) | O script de simulação usa essa variável para forçar falhas, mas nenhum consumidor (Grupo 3 ou 4) a interpreta. A lógica de injeção de falha não existe. |

---

### 🟠 Contradições Menores (podem ser resolvidas durante a implementação)

| # | Problema | Grupos | Descrição |
|---|----------|--------|------------|
| 11 | **Health check de RabbitMQ** – Embora se copie do `ms-ordem-servico`, o `ms-estoque` não possui o módulo `AmqpConnection` injetável antes da configuração do RabbitMQModule. | Grupo 1 (1.1.6) | A ordem de inicialização deve garantir que o `RabbitMQModule` seja carregado antes do health check. Não especificado. |
| 12 | **Binding das filas principais** – A topologia do Grupo 1.3.2 declara filas, mas não os bindings da exchange `ordem-servico.exchange` para `estoque.nova.os` e `estoque.cancelamento`. O `@RabbitSubscribe` pode criar bindings automaticamente, mas a especificação não deixa claro. | Grupo 1 (1.3.2) vs Grupo 3/4 | Risco de as filas não receberem mensagens. |
| 13 | **Job de expiração com cron `*/5 * * * *` vs teste com expiração de 2 segundos** – O job roda a cada 5 minutos, mas o teste 9.1.8 força execução manual. Em produção, uma reserva expiraria em 30 minutos (ok), mas o teste pode passar artificialmente. | Grupo 2 (2.3.1) vs Grupo 9 (9.1.8) | Não é contradição direta, mas o teste não valida o cron real. |
| 14 | **Métricas duplicadas** – `ms_estoque_dlq_terminal_messages_total` aparece no Grupo 6.1.7 e novamente no Grupo 8.3.6. O `MetricService` deve garantir unicidade, mas a duplicação de especificação pode levar a redefinição inadvertida. | Grupo 6 e Grupo 8 | Sugere-se remover a definição do Grupo 6 e manter apenas no Grupo 8. |
| 15 | **Falta de `clearDomainEvents` nos repositórios** – A entidade `Dispositivo` (Grupo 2.1.4) gera eventos de domínio, mas o repositório (Grupo 1.2.7) não chama `clearDomainEvents()` após persistir. Isso pode causar reprocessamento de eventos. | Grupo 2 vs Grupo 1 | O `ms-ordem-servico` faz isso; deve ser replicado. |

---

### 🟢 Recomendações para alinhamento

1. **Unificar a estratégia de resiliência**
   - Remover a afirmação do Grupo 3.1.5 que proíbe lógica manual.
   - Integrar o `RetryHelper` do Grupo 6 nos consumidores dos Grupos 3 e 4, conforme especificado em 6.1.6.
   - Atualizar o Grupo 3 para referenciar explicitamente o helper.

2. **Corrigir o TTL das filas**
   - Definir que as filas principais **não** terão `x-message-ttl`. Remover o argumento da tabela 1.3.2.
   - Manter o TTL apenas nas filas de delay (`estoque.nova.os.delay` e `estoque.cancelamento.delay`).

3. **Padronizar a interface do repositório**
   - Adotar a assinatura `reservar(…): Promise<Dispositivo>` (Grupo 2). Atualizar o Grupo 1.2.6 e a implementação concreta.

4. **Criar publisher específico para `EstoqueDisponivelNovamente`**
   - O Grupo 4.1.4 deve injetar `EstoqueDisponivelNovamentePublisher` (criado no Grupo 5.1.2), não o `EstoquePublisher` genérico.

5. **Adicionar seed de perfis de dispositivo**
   - Criar uma tarefa no Grupo 2 (ou no Grupo 1) para popular a tabela `perfil_dispositivo` com dados de exemplo (ex.: perfil “Frota Leve” exige GPS, Temperatura, Chip).

6. **Remover Redis dos testes**
   - Se o `ms-estoque` não usa Redis, não incluir containers de Redis no Testcontainers (Grupo 9.1.1).

7. **Implementar filtro global de exceções**
   - Adicionar no Grupo 7 um `DomainExceptionFilter` (copiado do `ms-ordem-servico`) para mapear exceções de domínio para HTTP status codes.

8. **Definir fluxo de autenticação entre serviços**
   - Especificar no Grupo 7 que o `ms-ordem-servico` deve obter um token JWT via Client Credentials, com `clientId = 'ms-ordem-servico'` e `role = 'service'`. Documentar como esse token é gerado (endpoint `/auth/service-token`).

9. **Corrigir métrica no job de expiração**
   - Alterar `estoque_reservas_expiradas_total` para `ms_estoque_reservas_expiradas_total`.

10. **Adicionar `clearDomainEvents` no repositório**
    - No método `save` do repositório (Grupo 1.2.7), após o commit, chamar `dispositivo.clearDomainEvents()` (ou `reserva.clearDomainEvents()`).

---

Essas correções garantem que o `ms-estoque` seja implementado sem contradições e alinhado com as boas práticas do `ms-ordem-servico`. Recomendo revisar o planejamento incorporando esses ajustes antes de iniciar a codificação.

---

## Planejamento Corrigido – Microsserviço de Estoque (ms-estoque)

**Versão:** 2.0 – Correções integradas
**Baseado na análise de contradições** e alinhado com as práticas do `ms-ordem-servico`.

---

## Grupo 1 – Fundação do Projeto e Configuração (Corrigido)

### 1.1 – Estrutura Base

| ID | Tarefa | Descrição | Verificação |
|----|--------|------------|--------------|
| 1.1.1 | Inicializar projeto NestJS | `nest new ms-estoque --skip-git`. Node.js 20.18.0, npm 10.8.2. Remover AppController/AppService padrão. | `npm run start:dev` sobe sem erros. |
| 1.1.2 | Configurar TypeScript, ESLint, Prettier | Copiar do `ms-ordem-servico`. Ajustar `paths` para `@domain/*`, `@application/*`, `@infrastructure/*`. | `npm run lint` passa sem warnings. |
| 1.1.3 | Criar estrutura Clean Architecture | `src/modules/estoque/{domain,application,infrastructure}`. Dentro de `infrastructure`: `controllers`, `persistence`, `messaging`, `config`. | Estrutura visível. |
| 1.1.4 | Criar `EstoqueModule` vazio | Módulo vazio importado no `AppModule`. | Aplicação carrega o módulo. |
| 1.1.5 | Configurar variáveis de ambiente | `@nestjs/config`. `.env.example` com `PORT`, `DATABASE_URL`, `RABBITMQ_URL`, `JWT_SECRET`. | `process.env.PORT` lido. |
| 1.1.6 | Configurar health‑checks com `@nestjs/terminus` | Endpoints `/health/live` e `/health/ready`. Readiness inclui: `TypeOrmHealthIndicator` e `RabbitmqHealthIndicator` (injeta `AmqpConnection` e verifica `connected`). **O `RabbitMQModule` deve ser carregado antes do health check** – ordem garantida pelo NestJS. | `/health/ready` retorna 200 quando banco e RabbitMQ estão acessíveis. |
| 1.1.7 | Implementar graceful shutdown | `app.enableShutdownHooks()`. Serviços implementam `onModuleDestroy`/`beforeApplicationShutdown`. Copiar `MessagingShutdownService` do `ms-ordem-servico`. | SIGTERM fecha conexões ordenadamente. |
| 1.1.8 | Scripts de build e inicialização | `package.json` com scripts: `start:dev`, `build`, `test`, `test:integration`, `typeorm`, `migration:run`, `db:seed`. | `npm run start:dev` sobe na porta configurada. |

### 1.2 – Módulo de Banco de Dados e Entidades Iniciais

| ID | Tarefa | Descrição | Verificação |
|----|--------|------------|--------------|
| 1.2.1 | Instalar TypeORM e driver PostgreSQL | Versões: `@nestjs/typeorm@11.0.1`, `typeorm@0.3.29`, `pg@8.20.0`. Configurar `TypeOrmModule.forRootAsync()`. | Conexão com banco estabelecida. |
| 1.2.2 | Definir entidade `Dispositivo` | Colunas: `id` (uuid), `tipo` (enum: `GPS`, `SENSOR_TEMPERATURA`, `CHIP_COMUNICACAO`), `numeroSerie` (string, unique), `status` (enum: `DISPONIVEL`, `RESERVADO`, `INSTALADO`, `INATIVO`), `especificacoes` (jsonb), `createdAt`, `updatedAt`. | Entidade mapeada. |
| 1.2.3 | Definir entidade `Reserva` | Colunas: `id` (uuid), `dispositivoId` (uuid, FK), `ordemServicoId` (uuid, índice), `dataReserva` (timestamp), `expiraEm` (timestamp). Relacionamento many-to-one com `Dispositivo`. | Entidade mapeada. |
| 1.2.4 | Definir entidade `PerfilDispositivo` | Colunas: `id` (uuid), `perfilMonitoramentoId` (uuid), `tipoDispositivo` (enum). | Tabela de mapeamento perfil → tipos. |
| 1.2.5 | Criar enums e value objects iniciais | `TipoDispositivo`, `StatusDispositivo`, `NumeroSerie` (VO com validação). | Enums exportados. |
| 1.2.6 | Gerar migrations iniciais | Incluir tabelas `dispositivo`, `reserva`, `perfil_dispositivo` e `idempotency_records`. | `npm run migration:run` cria as tabelas. |
| 1.2.7 | Implementar interface `IDispositivoRepository` | Métodos: `save(dispositivo)`, `findById(id)`, `findDisponiveisPorTipo(tipos, limit?)`, `reservar(dispositivoId, ordemServicoId, expiracaoEm): Promise<Dispositivo>`, `liberar(dispositivoId): Promise<void>`. | Interface definida. |
| 1.2.8 | Implementar repositório concreto com transação | Usar `EntityManager.transaction()` com `READ COMMITTED`. **Após commit, chamar `dispositivo.clearDomainEvents()`**. | Teste unitário com mock do EntityManager. |
| 1.2.9 | Configurar injeção do repositório | Provider: `{ provide: 'IDispositivoRepository', useClass: DispositivoRepository }`. | Módulo registrado. |
| 1.2.10 | Criar job de limpeza de idempotência | `@Cron('0 2 * * *')` deleta registros com `processedAt < now() - 7 days`. | Registros antigos removidos. |
| 1.2.11 | Seed da tabela `perfil_dispositivo` | Criar script `db:seed:perfis` que insere mapeamentos para perfis conhecidos (ex.: perfil "Frota Leve" → GPS, Temperatura, Chip). | Dados populados. |
| 1.2.12 | Teste de integração básico | Subir PostgreSQL via Testcontainers. Salvar e consultar dispositivo. | Teste passa. |

### 1.3 – Módulo de Mensageria (Topologia Corrigida)

| ID | Tarefa | Descrição | Verificação |
|----|--------|------------|--------------|
| 1.3.1 | Instalar `@golevelup/nestjs-rabbitmq` | Versão travada `9.0.0`. Configurar `RabbitMQModule.forRootAsync()` com exchanges `ordem-servico.exchange`, `ordem-servico.dlx`, `ordem-servico.final-dlx`. | Módulo carrega sem erros. |
| 1.3.2 | Declarar topologia no `MessagingTopologyService` (idempotente) | **As filas principais NÃO têm TTL**. Declarar: <br> – `estoque.nova.os` com `x-dead-letter-exchange = ordem-servico.dlx`, `durable: true`.<br> – `estoque.cancelamento` com `x-dead-letter-exchange = ordem-servico.dlx`.<br> – Fila de retry `estoque.nova.os.delay` com `x-message-ttl: 10000`, `x-dead-letter-exchange: ordem-servico.exchange`, `x-dead-letter-routing-key: os.criada`.<br> – Fila de retry `estoque.cancelamento.delay` com TTL e routing key `os.cancelada`.<br> – Fila terminal `estoque.dlq` (durável) ligada à exchange `ordem-servico.final-dlx`.<br> – Bindings: DLX → filas de delay (routing keys `os.criada`, `os.cancelada`). | Filas aparecem no RabbitMQ Management com argumentos corretos. |
| 1.3.3 | Criar consumidor esqueleto `OrdemServicoCriadaConsumer` | `@RabbitSubscribe` para `exchange: 'ordem-servico.exchange'`, `routingKey: 'os.criada'`, `queue: 'estoque.nova.os'`. Apenas logar e ack. | Mensagem recebida e logada. |
| 1.3.4 | Criar consumidor esqueleto `OrdemServicoCanceladaConsumer` | Similar, com `routingKey: 'os.cancelada'`, `queue: 'estoque.cancelamento'`. | Mensagem recebida. |
| 1.3.5 | Configurar publisher para respostas | `EstoquePublisher` com métodos `publishReservado(ordemServicoId, dispositivos)` e `publishIndisponivel(ordemServicoId, faltantes)`. Publicar na exchange `ordem-servico.exchange` com routing keys `estoque.reservado` e `estoque.indisponivel`. | Teste unitário: chama `amqpConnection.publish`. |
| 1.3.6 | Criar publisher separado para `EstoqueDisponivelNovamente` | `EstoqueDisponivelNovamentePublisher` com método `publish(ordemServicoId \| null, dispositivos[])`. Routing key `estoque.disponivel`. | Publica mensagem correta. |
| 1.3.7 | Configurar graceful shutdown para mensageria | `MessagingShutdownService` fecha conexão AMQP. | SIGTERM encerra conexão. |
| 1.3.8 | Teste de integração da topologia | Subir RabbitMQ, publicar mensagem `os.criada`, verificar consumo. | Teste passa. |

### 1.4 – Observabilidade Mínima

| ID | Tarefa | Descrição | Verificação |
|----|--------|------------|--------------|
| 1.4.1 | Configurar logger estruturado | `nestjs-pino`, `pino`. Copiar `LoggerModule` do `ms-ordem-servico`. | Logs em JSON. |
| 1.4.2 | Expor métricas básicas | `@willsoto/nestjs-prometheus` com `/metrics`. | Métricas padrão expostas. |
| 1.4.3 | Configurar OpenTelemetry SDK (base) | Instalar pacotes (mesmas versões do `ms-ordem-servico`). Inicializar `startTracing('ms-estoque')` no `main.ts`. | SDK inicia sem erros. |

---

## Grupo 2 – Domínio de Estoque e Dispositivos (Corrigido)

### 2.1 – Entidades, Value Objects e Eventos de Domínio

| ID | Tarefa | Descrição | Verificação |
|----|--------|------------|--------------|
| 2.1.1 | Refinar enums `TipoDispositivo`, `StatusDispositivo` | Valores: `GPS`, `SENSOR_TEMPERATURA`, `CHIP_COMUNICACAO`; `DISPONIVEL`, `RESERVADO`, `INSTALADO`, `INATIVO`. | Enums exportados. |
| 2.1.2 | Criar value object `NumeroSerie` | Valida formato alfanumérico, 10–20 caracteres. Lança `DomainException`. | Testes de validação. |
| 2.1.3 | Criar value object `Especificacoes` (opcional) | Encapsula `Record<string, any>`, imutável. | Teste de criação. |
| 2.1.4 | Criar entidade `Dispositivo` (raiz de agregado) | Construtor privado, factory `criar(tipo, numeroSerie, especificacoes?)`. Métodos: `reservar()`, `instalar()`, `liberar()`, `inativar()`. Eventos de domínio: `DispositivoReservado`, `DispositivoLiberado`, `DispositivoInstalado`, `DispositivoInativado`. `clearDomainEvents()`. | Testes unitários de transições. |
| 2.1.5 | Criar entidade `Reserva` com expiração obrigatória | Factory `criar(dispositivoId, ordemServicoId, expiracaoEm)` – valida expiração futura. Método `isExpirada()`. | Testes de criação e expiração. |
| 2.1.6 | Criar hierarquia de exceções | `EstoqueException` (base), `DispositivoNaoEncontradoException`, `DispositivoIndisponivelException`, `ReservaExpiradaException`, `InvalidStateTransitionException`. | Classes exportadas. |
| 2.1.7 | Criar eventos de domínio | `DispositivoReservado`, `DispositivoLiberado`, `EstoqueDisponivelNovamente` (com `ordemServicoId` e `dispositivosRecuperados`). | Implementam `IDomainEvent`. |
| 2.1.8 | Interface `IDispositivoRepository` | **Assinatura corrigida:** `reservar(dispositivoId, ordemServicoId, expiracaoEm): Promise<Dispositivo>`. | Interface documentada. |
| 2.1.9 | Serviço `VerificarDisponibilidadeService` | `verificar(tiposExigidos): Promise<{ disponivel, dispositivos?, faltantes? }>`. | Teste com mock. |
| 2.1.10 | Entidade `PerfilDispositivo` (mapeamento) | Colunas: `id`, `perfilMonitoramentoId`, `tipoDispositivo`. Repositório `PerfilDispositivoRepository`. | Tabela criada e populada via seed. |
| 2.1.11 | Testes unitários completos | Cobertura > 90% para entidades, VOs, serviços de domínio. | Todos os testes passam. |

### 2.2 – Caso de Uso: Processar `OrdemServicoCriada`

| ID | Tarefa | Descrição | Verificação |
|----|--------|------------|--------------|
| 2.2.1 | DTO `ProcessarOsCriadaDto` | Campos: `ordemServicoId`, `clienteId`, `veiculoId`, `perfilMonitoramentoId`. | Validação com `@IsUUID()`. |
| 2.2.2 | Serviço `PerfilToDispositivosService` | Busca tipos de dispositivo necessários a partir do `perfilMonitoramentoId` usando `PerfilDispositivoRepository`. | Teste com perfil existente/inexistente. |
| 2.2.3 | `ProcessarOrdemServicoCriadaUseCase` | Construtor recebe: `IDispositivoRepository`, `VerificarDisponibilidadeService`, `PerfilToDispositivosService`, `IEventPublisher` (para eventos de resposta), `IIdempotencyService`. <br> 1. Idempotência (chave `PROCESSAR_OS:{id}`).<br> 2. Busca tipos do perfil.<br> 3. Verifica disponibilidade.<br> 4. Se disponível: para cada dispositivo, chama `reservar()` (atômico), cria reserva (expiração = 30 min). Publica `EstoqueReservado`.<br> 5. Se indisponível: publica `EstoqueIndisponivel`.<br> 6. Marca idempotência. | Teste unitário com mocks. |
| 2.2.4 | Implementar reserva atômica com `SELECT FOR UPDATE` | No repositório `reservar`, usar transação com `FOR UPDATE`. Se dispositivo não está `DISPONIVEL`, lança exceção. | Teste de concorrência: duas transações tentando reservar o mesmo dispositivo – apenas uma sucede. |
| 2.2.5 | Integrar use‑case no consumidor | O consumidor (Grupo 3) chamará o use‑case. | Teste de integração com RabbitMQ. |
| 2.2.6 | Publicar `EstoqueReservado` e `EstoqueIndisponivel` | Usar `EstoquePublisher` (Grupo 1.3.5). | Eventos publicados. |
| 2.2.7 | Testes de integração (banco + RabbitMQ + concorrência) | Fluxo feliz, indisponibilidade, idempotência, concorrência. | Todos passam. |

### 2.3 – Job de Expiração de Reservas (Corrigido)

| ID | Tarefa | Descrição | Verificação |
|----|--------|------------|--------------|
| 2.3.1 | Criar `LiberarReservasExpiradasJob` | `@Cron('*/5 * * * *')`. Busca reservas com `expiraEm < now()`. Para cada: `dispositivo.liberar()`, remove reserva, **publica `EstoqueDisponivelNovamente` usando `EstoqueDisponivelNovamentePublisher`**. | Teste com reserva de 2 segundos → dispositivo disponível e evento publicado. |
| 2.3.2 | Registrar job no módulo | Importar `ScheduleModule`. Prover o job. | Logs do job aparecem. |
| 2.3.3 | Métrica para reservas expiradas | **Prefixo corrigido:** `ms_estoque_reservas_expiradas_total`. Incrementar no job. | Métrica exposta no `/metrics`. |

---

## Grupo 3 – Consumo do Evento `OrdemServicoCriada` (Corrigido)

**Observação:** A lógica de retry e DLQ é unificada com o Grupo 6. O consumidor **NÃO** implementa contagem de tentativas; delega ao `RetryHelper` do Grupo 6.

| ID | Tarefa | Descrição | Verificação |
|----|--------|------------|--------------|
| 3.1.1 | DTO `OrdemServicoCriadaEventDto` | Campos: `ordemServicoId`, `clienteId`, `veiculoId`, `perfilMonitoramentoId`. | Validação com `class-validator`. |
| 3.1.2 | Consumidor `OrdemServicoCriadaConsumer` | `@RabbitSubscribe` com `exchange: 'ordem-servico.exchange'`, `routingKey: 'os.criada'`, `queue: 'estoque.nova.os'`, `queueOptions` com `deadLetterExchange: 'ordem-servico.dlx'` (sem TTL). | Mensagem recebida. |
| 3.1.3 | Validação e chamada ao use‑case | Converte payload, valida, extrai contexto de tracing, chama `ProcessarOrdemServicoCriadaUseCase.execute()`. | Sucesso: ack; erro: rejeita com `nack(false)`. |
| 3.1.4 | Idempotência no consumidor | Verifica `IdempotencyService` antes do use‑case. | Duplicatas ignoradas. |
| 3.1.5 | Tratamento de falhas com `RetryHelper` (Grupo 6) | **Removida qualquer lógica manual de contagem.** O consumidor apenas chama o use‑case. Em caso de exceção, chama `RetryHelper.handleFailure(rawMessage, error)` (definido no Grupo 6), que decide se move para DLQ ou rejeita. | Teste de resiliência: 3 falhas → mensagem vai para `estoque.dlq`. |
| 3.1.6 | Erros permanentes | Exceções como validação de DTO, perfil não mapeado são capturadas; `RetryHelper` as trata como não‑retentáveis (move para DLQ imediatamente). | Payload inválido → DLQ terminal. |
| 3.1.7 | Métricas de negócio | `ms_estoque_eventos_recebidos_total{evento="os.criada", resultado="sucesso/erro"}` e histograma `ms_estoque_processamento_os_criada_seconds`. | Métricas incrementadas. |
| 3.1.8 | Tracing | Extrair `traceparent` dos headers, criar span `CONSUMER`, adicionar atributos `ordem_servico.id`, `perfil_monitoramento.id`. | Traces completas no Jaeger. |
| 3.1.9 | Testes de integração completos | Fluxo feliz, indisponibilidade, idempotência, DLQ. | Todos passam. |
| 3.1.10 | Documentar DLQ | Referenciar playbook do Grupo 6. | Documento acessível. |

---

## Grupo 4 – Consumo de `OrdemServicoCancelada` e Liberação de Reservas (Corrigido)

| ID | Tarefa | Descrição | Verificação |
|----|--------|------------|--------------|
| 4.1.1 | DTO `OrdemServicoCanceladaEventDto` | Campo `ordemServicoId`. | Validação. |
| 4.1.2 | Consumidor `OrdemServicoCanceladaConsumer` | `@RabbitSubscribe` para `os.cancelada`, fila `estoque.cancelamento`. | Mensagem recebida. |
| 4.1.3 | Serviço de domínio `LiberarReservasPorOrdemServico` | Busca reservas ativas da OS, chama `dispositivo.liberar()`, remove reservas, retorna lista de dispositivos liberados. | Teste unitário. |
| 4.1.4 | Caso de uso `LiberarReservasPorCancelamentoUseCase` | Construtor recebe: `IDispositivoRepository`, `LiberarReservasPorOrdemServico`, `IIdempotencyService`, **`EstoqueDisponivelNovamentePublisher`** (Grupo 1.3.6). Executa: idempotência, liberação, publica evento de disponibilidade. | Teste unitário com mocks. |
| 4.1.5 | Integrar use‑case no consumidor | Chama `LiberarReservasPorCancelamentoUseCase.execute()`. Em caso de exceção, usa `RetryHelper.handleFailure()`. | Teste de integração. |
| 4.1.6 | Idempotência | Chave `cancelamento:{ordemServicoId}`. | Duplicatas ignoradas. |
| 4.1.7 | Publicar `EstoqueDisponivelNovamente` | Sempre que dispositivos forem liberados. | Evento publicado na fila `estoque.disponivel`. |
| 4.1.8 | Métricas e tracing | Métricas: `ms_estoque_eventos_recebidos_total{evento="os.cancelada"}`, `ms_estoque_reservas_liberadas_total`, histograma `ms_estoque_tempo_liberacao_seconds`. Spans com `ordem_servico.id`. | Métricas e traces aparecem. |
| 4.1.9 | Testes de integração | Cancelamento com reservas, sem reservas, duplicação, falha no banco (retry/DLQ). | Todos passam. |
| 4.1.10 | Documentação | Atualizar playbook da DLQ com fluxo de cancelamento. | Documento atualizado. |

---

## Grupo 5 – Publicação de `EstoqueDisponivelNovamente` (Corrigido)

| ID | Tarefa | Descrição | Verificação |
|----|--------|------------|--------------|
| 5.1.1 | DTO `EstoqueDisponivelNovamenteEvent` | Campos: `ordemServicoId` (opcional, UUID), `dispositivosDisponiveis: string[]`. | Validação. |
| 5.1.2 | Publicador `EstoqueDisponivelNovamentePublisher` | Injetar `AmqpConnection`. Método `publish(ordemServicoId \| null, dispositivos: string[])`. Publicar na exchange `ordem-servico.exchange`, routing key `estoque.disponivel`. | Teste unitário. |
| 5.1.3 | Integrar nos fluxos existentes | - No job de expiração (Grupo 2.3): publicar após liberar.<br> - No cancelamento (Grupo 4): publicar após liberar.<br> - **Publicação fora da transação** (após commit). | Testes de integração validam publicação. |
| 5.1.4 | Publicar na criação de dispositivos via API (Grupo 7) | Após `POST /dispositivos`, publicar com `ordemServicoId = null`. | Evento publicado. |
| 5.1.5 | (Opcional) Rate limiting/debounce | Para evitar floods, agrupar por OS (publicar uma mensagem por OS com lista de dispositivos). MVP: publicar individuais é aceitável. | Teste de carga. |
| 5.1.6 | Métricas e tracing | Contador `ms_estoque_disponibilidade_eventos_publicados_total`. Span `PRODUCER`. | Métricas e traces. |
| 5.1.7 | Documentar cenários | Cancelamento, expiração, adição manual, futuramente desinstalação. | README atualizado. |

---

## Grupo 6 – Resiliência e DLQ (Unificado e Corrigido)

**Unificação:** Este grupo fornece o `RetryHelper` usado pelos consumidores dos Grupos 3 e 4. A topologia de filas é configurada no Grupo 1.

| ID | Tarefa | Descrição | Verificação |
|----|--------|------------|--------------|
| 6.1.1 | Criar utilitário `RetryHelper` | Em `infrastructure/messaging/retry-helper.ts`:<br> - `shouldMoveToDlq(rawMessage, maxRetries = 3): boolean` – extrai `x-death`, filtra pela fila atual (`estoque.nova.os` ou `estoque.cancelamento`), retorna `true` se tentativas >= maxRetries.<br> - `sendToDlq(amqpConnection, originalMessage, error, routingKey)` – publica na exchange `ordem-servico.final-dlx`, routing key `estoque.dlq`.<br> - `handleFailure(rawMessage, error, amqpConnection, routingKey, maxRetries)` – combina a lógica: se deve ir para DLQ, envia e retorna `false` (para que o consumidor faça `ack`); caso contrário, retorna `true` (para rejeitar com `nack(false)`). | Testes unitários. |
| 6.1.2 | Integrar `RetryHelper` nos consumidores | Nos consumidores `OrdemServicoCriadaConsumer` e `OrdemServicoCanceladaConsumer`, ao capturar exceção (exceto erros de validação que são descartados imediatamente):<br> 1. Chamar `RetryHelper.shouldMoveToDlq(...)`.<br> 2. Se `true`, chamar `sendToDlq` e **dar `ack`** na mensagem original.<br> 3. Se `false`, apenas rejeitar com `nack(false)`. | Teste de resiliência: 3 falhas → DLQ terminal; 2 falhas → delay e retry. |
| 6.1.3 | Métrica da DLQ terminal | Gauge `ms_estoque_dlq_terminal_messages_total`. Atualizar via `@Cron('*/30 * * * *')` consultando a fila `estoque.dlq` via API do RabbitMQ (HTTP). | Métrica reflete contagem. |
| 6.1.4 | Documentar playbook | Criar `DLQ_PLAYBOOK.md` com inspeção, reprocessamento (resetar `x-death`), alertas. | Documento acessível. |
| 6.1.5 | Script de reinjeção manual (opcional) | `scripts/reinject-dlq.ts` para consumir mensagens da DLQ e republicar na exchange original, com opção `--clean-xdeath`. | Script executável. |
| 6.1.6 | Teste de resiliência completo | Forçar falhas, verificar mensagem na DLQ, reinjetar e processar. | Teste passa. |

---

## Grupo 7 – API REST de Consulta e Administração (Corrigido)

| ID | Tarefa | Descrição | Verificação |
|----|--------|------------|--------------|
| 7.1.1 | Criar `DispositivoController` | Prefixo `/dispositivos`. `@UseGuards(AuthGuard('jwt'))`. | Controlador registrado. |
| 7.1.2 | `GET /dispositivos` | Listagem com filtros `tipo[]`, `status[]`, paginação (offset/limit). Qualquer usuário autenticado pode consultar. | Teste e2e. |
| 7.1.3 | `GET /dispositivos/disponiveis` (acesso interno) | Apenas `ms-ordem-servico` (token com `clientId='ms-ordem-servico'` ou `role='service'`). Chama `VerificarDisponibilidadeService`. | Teste: token service → 200; token comum → 403. |
| 7.1.4 | `GET /dispositivos/:id` | Detalhe do dispositivo. Qualquer usuário autenticado. | 200 ou 404. |
| 7.1.5 | `POST /dispositivos` (admin) | Apenas `role='admin'`. DTO com `tipo`, `numeroSerie`, `especificacoes`. Verifica duplicidade (409). Persiste e publica `EstoqueDisponivelNovamente` com `ordemServicoId = null`. | Admin → 201; não-admin → 403; duplicado → 409. |
| 7.1.6 | `PATCH /dispositivos/:id/instalar` (admin) | Transição `RESERVADO` → `INSTALADO`. Não publica disponibilidade. | Dispositivo reservado → instalado. |
| 7.1.7 | `PATCH /dispositivos/:id/inativar` (admin) | Transição para `INATIVO`. Não permitido se `RESERVADO`. | Disponível → inativo; reservado → 409. |
| 7.1.8 | Criar `ReservaController` | Prefixo `/reservas`. Somente admin. | Controlador registrado. |
| 7.1.9 | `GET /reservas` | Listar reservas, opcionalmente filtrar por `ordemServicoId`. | Admin → lista; usuário comum → 403. |
| 7.1.10 | `DELETE /reservas/:id` (admin) | Cancela reserva manualmente: chama `dispositivo.liberar()`, remove reserva, publica `EstoqueDisponivelNovamente`. | Reserva removida, dispositivo disponível, evento publicado. |
| 7.1.11 | DTOs e validação | `CriarDispositivoDto`, `FiltroDispositivoDto`, `FiltroReservaDto` com `class-validator`. | 400 em campos inválidos. |
| 7.1.12 | Documentação Swagger | Decorators `@ApiOperation`, `@ApiResponse`. | `/api` documenta todos os endpoints. |
| 7.1.13 | Autorização baseada em papéis | Guards: `AdminGuard` (role=admin), `ServiceGuard` (clientId='ms-ordem-servico'). **Adicionar endpoint `/auth/service-token` no ms-ordem-servico para gerar token de serviço.** | Tokens distintos: admin full, service apenas disponibilidade, usuário comum leitura. |
| 7.1.14 | Filtro global de exceções de domínio | Criar `DomainExceptionFilter` mapeando `DispositivoIndisponivelException` → 409, `DispositivoNaoEncontradoException` → 404, etc. | Exceções retornam HTTP status adequados. |
| 7.1.15 | Testes e2e completos | Cobertura de todos os endpoints, incluindo autorização, paginação, validação. | Todos passam. |
| 7.1.16 | Métricas da API | Contador `ms_estoque_api_requests_total{method, endpoint, status}` via interceptor. | Métricas expostas. |

---

## Grupo 8 – Observabilidade (Corrigido)

**Padronização:** Todas as métricas usam prefixo `ms_estoque_`.

| ID | Tarefa | Descrição | Verificação |
|----|--------|------------|--------------|
| 8.1.1 | Instalar OpenTelemetry | Mesmas versões do `ms-ordem-servico`. | Dependências corretas. |
| 8.1.2 | Criar `tracing.ts` | `startTracing('ms-estoque')`, exporter OTLP, instrumentações HTTP, Express, TypeORM, Pino. | SDK inicia. |
| 8.1.3 | Inicializar tracing no `main.ts` | Antes de qualquer importação do NestJS. | Log de inicialização. |
| 8.1.4 | Criar `TracingService` | Copiar do `ms-ordem-servico`. | Serviço injetável. |
| 8.1.5 | Spans `CONSUMER` nos consumidores | Extrair contexto dos headers, criar span com `SpanKind.CONSUMER`. | Traces completas. |
| 8.1.6 | Spans `PRODUCER` nos publishers | Injetar `traceparent` nos headers. | Mensagens com headers de tracing. |
| 8.1.7 | Atributos de negócio | Adicionar `ordem_servico.id`, `perfil_monitoramento.id`, `dispositivos_afetados`. | Filtros no Jaeger. |
| 8.1.8 | Idempotência nos spans | Adicionar `idempotent_skip = true` e `idempotent_key` quando duplicado. | Spans marcados. |
| 8.1.9 | Teste de tracing ponta a ponta | Ambiente completo (Jaeger, RabbitMQ, PostgreSQL). | Trace completa visível. |
| 8.2.1 | Configurar Pino com `nestjs-pino` | Logs estruturados. | Logs em JSON. |
| 8.2.2 | Substituir logger padrão | `app.useLogger(app.get(Logger))`. | Logs do Nest via Pino. |
| 8.2.3 | Injetar logger em consumidores, use‑cases | Substituir `console.log`. | Logs com `trace_id`. |
| 8.2.4 | Teste de correlação de logs | Reutilizar `correlation-context.spec.ts` do `ms-ordem-servico`. | Teste automatizado passa. |
| 8.3.1 | Exportador Prometheus | `@willsoto/nestjs-prometheus`. | `/metrics` exposto. |
| 8.3.2 | Criar `MetricService` com prefixo `ms_estoque_` | Copiar do `ms-ordem-servico`, ajustar prefixo. | Serviço injetável. |
| 8.3.3 | Contadores de eventos | `ms_estoque_eventos_recebidos_total{evento, resultado}`, `ms_estoque_eventos_publicados_total{evento}`. | Incrementados nos consumidores/publishers. |
| 8.3.4 | Gauge de dispositivos | `ms_estoque_dispositivos_total{status, tipo}`. Atualizar via `@Cron('*/30 * * * *')`. | Gauge reflete banco. |
| 8.3.5 | Histograma de processamento | `ms_estoque_processamento_os_criada_seconds`. | Percentis no Prometheus. |
| 8.3.6 | Gauge da DLQ terminal | `ms_estoque_dlq_terminal_messages_total`. Atualizar via cron. | Métrica da DLQ. |
| 8.3.7 | Dashboards Grafana | Provisionar `estoque.json` com painéis. | Dashboards importados. |
| 8.3.8 | Alertas | DLQ >5 por 5min, taxa de eventos zero, estoque baixo (<5 disponíveis). | Alertas disparados. |
| 8.3.9 | Testes e2e de métricas | Publicar mensagem, verificar contadores no `/metrics`. | Testes passam. |

---

## Grupo 9 – Testes e Simulação (Corrigido)

| ID | Tarefa | Descrição | Verificação |
|----|--------|------------|--------------|
| 9.1.1 | Configurar Testcontainers | `test/integration/setup.ts` com containers: PostgreSQL, RabbitMQ. **Remover Redis** (não usado). | `npm run test:integration` sobe e derruba containers. |
| 9.1.2 | Teste fluxo feliz | Publicar `os.criada`, verificar reservas criadas e `EstoqueReservado` publicado. | Passa. |
| 9.1.3 | Teste indisponibilidade | Publicar `os.criada` com perfil sem dispositivos. Verificar `EstoqueIndisponivel`. | Passa. |
| 9.1.4 | Teste cancelamento | Criar reservas, publicar `os.cancelada`, verificar liberação e `EstoqueDisponivelNovamente`. | Passa. |
| 9.1.5 | Teste concorrência | Duas promessas tentando reservar mesmo dispositivo. Apenas uma sucede, outra recebe exceção e publica indisponibilidade. | Passa. |
| 9.1.6 | Teste resiliência (DLQ) | Forçar falha 3 vezes, verificar mensagem na `estoque.dlq`. | Passa. |
| 9.1.7 | Teste idempotência | Duas mensagens `os.criada` com mesmo ID. Apenas uma reserva criada. | Passa. |
| 9.1.8 | Teste expiração de reserva | Criar reserva com expiração curta (2s). Forçar execução do job. Verificar liberação e evento. | Passa. |
| 9.1.9 | Teste criação de dispositivo via API | `POST /dispositivos` com admin. Verificar evento `EstoqueDisponivelNovamente` com `ordemServicoId = null`. | Passa. |
| 9.1.10 | Automação no CI | Script `test:integration` no pipeline. | CI executa. |
| 9.2.1 | Obter contratos Pact do `ms-ordem-servico` | Copiar arquivos `.pact` para `pacts/`. | Arquivos presentes. |
| 9.2.2 | Provider test `EstoqueReservado` | `test/contracts/estoque-reservado.provider.spec.ts`. Configurar estado "dispositivos disponíveis". | Provider test passa. |
| 9.2.3 | Provider test `EstoqueIndisponivel` | Estado "nenhum dispositivo disponível". | Passa. |
| 9.2.4 | Execução no CI | `npm run test:provider`. Falha quebra build. | Integração contínua. |
| 9.3.1 | Script k6 para carga | `scripts/k6/estoque-carga.js` publica `os.criada` no RabbitMQ (100 OS/s, 30s). | Relatório com p95, taxa de erro. |
| 9.3.2 | Script k6 para cancelamento em massa | Publica `os.cancelada` para OS previamente reservadas. | Liberação rápida. |
| 9.3.3 | Monitorar métricas | Exportar para Prometheus, verificar no Grafana se `ms_estoque_*` aumentam e p95 < 500ms. | Dashboard reflete carga. |
| 9.3.4 | Documentar execução | Instruções no `README.md`. | Desenvolvedor consegue rodar. |
| 9.4.1 | Script de simulação de criação de OS | `scripts/simular-contratacoes.js` (Node.js, `amqplib`). Parâmetros: `--count`, `--interval`, `--indisponivel`. | Script funcional. |
| 9.4.2 | Script de simulação de cancelamento | Lê IDs de OS do arquivo de saída, publica `os.cancelada`. | Liberação confirmada. |
| 9.4.3 | Injeção de falhas (DLQ) | Usar variável `ESTOQUE_SIMULAR_FALHA` no consumidor (implementada no helper). | Mensagens vão para DLQ. |
| 9.4.4 | Documentar scripts | README com dependências e execução. | Documentação clara. |
| 9.5.1 | Garantir cobertura > 85% | `npm run test:cov`. | Cobertura mínima. |
| 9.5.2 | Testes de concorrência no repositório | `Promise.all` com múltiplas reservas, `--runInBand`. | Apenas uma sucede. |
| 9.5.3 | Testes com mock do RabbitMQ | Usar `@golevelup/nestjs-rabbitmq` mockado. | Testes rápidos. |

---

## Grupo 10 – Infraestrutura e Deploy

(Especificação inalterada, já consistente com os demais grupos.)

| ID | Tarefa | Descrição | Verificação |
|----|--------|------------|--------------|
| 10.1.1 | Dockerfile multi‑estágio | `node:20-alpine`, build e produção. | Imagem < 200 MB. |
| 10.1.2 | `.dockerignore` | Excluir `node_modules`, `dist`, `.git`, `test`, etc. | Contexto reduzido. |
| 10.1.3 | `docker-compose.yml` | Serviços: `ms-estoque` (porta 3001), postgres, rabbitmq, redis (se usado), jaeger, prometheus, grafana. | `docker compose up` sobe todos. |
| 10.1.4 | Variáveis de ambiente | `.env.example` com `PORT=3001`, `DATABASE_URL`, `RABBITMQ_URL`, `JWT_SECRET`, `OTEL_EXPORTER_OTLP_ENDPOINT`. | Conexões estabelecidas. |
| 10.1.5 | Script `dev:docker` | `package.json` → `"dev:docker": "docker compose up --build"`. | `npm run dev:docker` sobe ambiente. |
| 10.2.1 | GitHub Actions workflow | `.github/workflows/ci.yml` para `push` e `pull_request` em `main`/`develop`. | Workflow aparece. |
| 10.2.2 | Job: lint e testes unitários | `npm ci`, `npm run lint`, `npm run test:cov`. | Bloqueia merge. |
| 10.2.3 | Job: testes de integração | Usar Testcontainers. | Testes passam. |
| 10.2.4 | Job: testes de contrato (Pact) | `npm run test:pact`. | Contratos válidos. |
| 10.2.5 | Job: build e push da imagem Docker | Login GHCR, tags `latest` e `${{ github.sha }}`. | Imagem publicada. |
| 10.2.6 | Cache de dependências | `actions/cache` para `node_modules`, cache BuildKit. | Builds mais rápidos. |
| 10.2.7 | Job: deploy em staging (manual) | `workflow_dispatch`, autentica via OIDC na AWS, atualiza ECS. | Imagem implantada. |
| 10.2.8 | Documentar pipeline | Badges, explicação, deploy manual. | README atualizado. |
| 10.3.1 | Task definition ECS Fargate | Health check nativo: `["CMD-SHELL", "node -e \"require('http').get('http://localhost:3001/health/ready', r => process.exit(r.statusCode === 200 ? 0 : 1))\" "]`. | Health check funciona. |
| 10.3.2 | ALB | Target group porta 3001, health check `/health/ready`. | ALB roteia tráfego. |
| 10.3.3 | Secrets Manager | Secrets: `DATABASE_URL`, `RABBITMQ_URL`, `JWT_SECRET`, `OTEL_EXPORTER_OTLP_ENDPOINT`. | Variáveis não expostas. |
| 10.3.4 | Auto‑scaling (opcional) | Baseado em CPU/mensagens, mínimo 1 máximo 3. | Escala sob carga. |
| 10.3.5 | Integração com `ms-ordem-servico` | Mesma VPC, security groups. | Comunicação funcional. |
| 10.3.6 | Documentar deploy | Procedimento no README, OIDC, script auxiliar. | Documentação clara. |
| 10.3.7 | Logs no CloudWatch | Driver `awslogs` configurado. | Logs visíveis. |

---

**Observação final:** Este plano corrigido integra todas as contradições identificadas e está pronto para implementação. Cada grupo deve ser seguido na ordem sugerida (1 → 10), com verificações contínuas.

---

## Análise de Contradições Remanescentes no Planejamento Corrigido

Após revisão minuciosa do planejamento corrigido (Grupos 1 a 10), identifiquei **5 contradições** que ainda persistem e **3 pontos de inconsistência** que precisam de ajuste antes da implementação.

---

### 🔴 Contradições Remanescentes

| # | Contradição | Localização | Descrição |
|---|-------------|-------------|------------|
| **1** | **Comportamento do `RetryHelper` descrito de duas formas diferentes** | Grupo 3.1.5 vs Grupo 6.1.2 | Grupo 3.1.5 afirma que o consumidor chama `RetryHelper.handleFailure(rawMessage, error)` e que o helper decide se move para DLQ ou rejeita. Já o Grupo 6.1.2 descreve o consumidor chamando `shouldMoveToDlq` e, dependendo do retorno, chamando `sendToDlq` e fazendo `ack` ou apenas `nack(false)`. **As duas abordagens são incompatíveis** – ou o helper expõe um método de alto nível que já trata tudo, ou o consumidor implementa a lógica manual. |
| **2** | **Métrica da DLQ terminal duplicada e com responsabilidades sobrepostas** | Grupo 6.1.3 e Grupo 8.3.6 | Ambos os grupos definem a gauge `ms_estoque_dlq_terminal_messages_total`. O Grupo 6.1.3 atribui a responsabilidade ao `RetryHelper` (incrementar quando envia para DLQ), enquanto o Grupo 8.3.6 define atualização via `@Cron` consultando a fila. **Uma mesma métrica não pode ter duas fontes de verdade** – causará valores inconsistentes. |
| **3** | **Criação de bindings das filas principais não especificada** | Grupo 1.3.2 (topologia) vs necessidade de consumo | As filas `estoque.nova.os` e `estoque.cancelamento` são declaradas, mas **não há menção explícita aos bindings** que as conectam à exchange `ordem-servico.exchange` com as routing keys `os.criada` e `os.cancelada`. Embora o `@RabbitSubscribe` possa criar bindings automaticamente, a topologia declarativa (via `MessagingTopologyService`) deveria incluí-los para garantir idempotência. A omissão pode levar a filas sem bindings em cenários de recriação. |
| **4** | **Flag `ESTOQUE_SIMULAR_FALHA` mencionada mas não implementada** | Grupo 9.4.3 | O script de simulação utiliza a variável `ESTOQUE_SIMULAR_FALHA` para forçar falhas. No entanto, **nenhum consumidor ou helper implementa a leitura dessa variável** para lançar exceções propositais. A especificação atribui ao helper, mas o `RetryHelper` descrito não contém tal lógica. |
| **5** | **Uso do `IEventPublisher` genérico vs publishers específicos** | Grupo 2.2.3 (use‑case) | O `ProcessarOrdemServicoCriadaUseCase` recebe `IEventPublisher` (interface genérica) para publicar `EstoqueReservado` e `EstoqueIndisponivel`. Porém, o Grupo 1.3.5 criou `EstoquePublisher` (concreto) e o Grupo 1.3.6 criou `EstoqueDisponivelNovamentePublisher`. **Não há garantia de que a injeção de `IEventPublisher` aponte para o publisher correto** – pode haver ambiguidade se múltiplos publishers implementarem a mesma interface. |

---

### 🟡 Inconsistências Graves (não contraditórias, mas que geram risco)

| # | Problema | Localização | Descrição |
|---|----------|-------------|------------|
| **6** | **Falta de retorno definido para `RetryHelper.handleFailure`** | Grupo 6.1.1 | O método `handleFailure` é citado mas não tem sua assinatura especificada. Ele deve retornar `boolean` (true = deve fazer ack? false = deve nack?) ou lançar uma exceção especial? Sem essa definição, o consumidor não saberá como agir após a chamada. |
| **7** | **Dependência não resolvida: endpoint `/auth/service-token` no `ms-ordem-servico`** | Grupo 7.1.13 | O planejamento exige que o `ms-ordem-servico` forneça um token com `clientId='ms-ordem-servico'` para acessar `/dispositivos/disponiveis`. No entanto, **não há especificação no planejamento do `ms-estoque` sobre como esse token será obtido** (ex.: configuração de credenciais, endpoint, ou token fixo). Isso é uma dependência externa que precisa ser documentada e acordada entre as equipes. |
| **8** | **Validação de expiração futura na criação de reserva pode falhar em testes** | Grupo 2.1.5 | A entidade `Reserva` valida que `expiracaoEm` é futura. Em testes de integração que simulam passagem de tempo (ex.: expiração de 2 segundos), pode haver race condition se o relógio do sistema tiver baixa resolução. **Recomenda‑se permitir uma tolerância de alguns milissegundos ou usar um `Clock` mockável.** |

---

## ✅ Recomendações para Correção Final

1. **Unificar a interface do `RetryHelper`**
   - Remover a descrição duplicada do Grupo 6.1.2 (lógica manual no consumidor).
   - Definir `RetryHelper.handleFailure(rawMessage, error, routingKey): Promise<boolean>` onde:
     - Retorna `true` se o consumidor deve fazer `ack` (mensagem foi enviada para DLQ terminal).
     - Retorna `false` se deve fazer `nack(false)` (mensagem irá para fila de delay).
   - Atualizar os consumidores (Grupo 3 e 4) para usar apenas `handleFailure` e agir conforme o retorno.

2. **Unificar a métrica da DLQ**
   - Remover a definição do Grupo 6.1.3.
   - Manter apenas no Grupo 8.3.6, com atualização via `@Cron` consultando a fila `estoque.dlq`.
   - Adicionar no `RetryHelper` um log de evento, mas não incrementar métrica diretamente.

3. **Especificar bindings das filas principais no `MessagingTopologyService`**
   - Adicionar no Grupo 1.3.2:
     ```typescript
     await channel.bindQueue('estoque.nova.os', 'ordem-servico.exchange', 'os.criada');
     await channel.bindQueue('estoque.cancelamento', 'ordem-servico.exchange', 'os.cancelada');
     ```

4. **Implementar `ESTOQUE_SIMULAR_FALHA`**
   - No `OrdemServicoCriadaConsumer`, antes de chamar o use‑case, verificar a variável de ambiente. Se `true`, lançar `new Error('Falha simulada para teste de DLQ')`.
   - Documentar essa lógica no Grupo 9.4.3.

5. **Resolver ambiguidade do `IEventPublisher`**
   - Renomear a interface genérica para `IEstoqueRespostaPublisher` e implementá-la apenas pelo `EstoquePublisher`.
   - O `EstoqueDisponivelNovamentePublisher` deve ter sua própria interface ou ser injetado diretamente (sem interface genérica).
   - Atualizar o use‑case do Grupo 2.2.3 para injetar explicitamente `EstoquePublisher`.

6. **Adicionar tolerância na validação de expiração**
   - No value object de expiração, permitir uma margem de 1 segundo (`expiraEm > now() - 1000`).
   - Em testes, usar um `Clock` controlado (ex.: `jest.useFakeTimers()`).

7. **Documentar dependência do token de serviço**
   - Incluir no `README.md` do `ms-estoque` uma seção "Integração com ms-ordem-servico" explicando que é necessário configurar um token JWT com `clientId='ms-ordem-servico'` e `role='service'`, e que o endpoint de obtenção desse token deve ser acordado entre os times.

---

Após aplicar essas correções, o planejamento estará completamente consistente e pronto para implementação.

---

## Planejamento Corrigido – Versão Final (Grupos 1 a 10)

**Após análise de contradições e aplicação de todas as correções recomendadas.**
Este documento é a especificação única e consistente para a implementação do `ms-estoque`.

---

## Grupo 1 – Fundação do Projeto e Configuração

### 1.1 – Estrutura Base

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 1.1.1 | Inicializar projeto NestJS | `nest new ms-estoque --skip-git`. Node.js 20.18.0, npm 10.8.2. | `npm run start:dev` sobe sem erros. |
| 1.1.2 | Configurar TypeScript, ESLint, Prettier | Copiar do `ms-ordem-servico`. `paths` para `@domain/*`, `@application/*`, `@infrastructure/*`. | `npm run lint` passa. |
| 1.1.3 | Criar estrutura Clean Architecture | `src/modules/estoque/{domain,application,infrastructure}`. | Estrutura visível. |
| 1.1.4 | Criar `EstoqueModule` vazio | Importado no `AppModule`. | Aplicação carrega. |
| 1.1.5 | Configurar variáveis de ambiente | `@nestjs/config`. `.env.example` com `PORT`, `DATABASE_URL`, `RABBITMQ_URL`, `JWT_SECRET`. | `process.env.PORT` lido. |
| 1.1.6 | Configurar health‑checks com `@nestjs/terminus` | Endpoints `/health/live` e `/health/ready`. Readiness inclui `TypeOrmHealthIndicator` e `RabbitmqHealthIndicator` (injeta `AmqpConnection`). | `curl /health/ready` reflete estado real. |
| 1.1.7 | Implementar graceful shutdown | `app.enableShutdownHooks()`. Serviços implementam `onModuleDestroy`/`beforeApplicationShutdown`. | SIGTERM fecha conexões ordenadamente. |
| 1.1.8 | Scripts de build | `package.json` com scripts: `start:dev`, `build`, `test`, `test:integration`, `typeorm`, `migration:run`, `db:seed`. | `npm run start:dev` sobe. |

### 1.2 – Módulo de Banco de Dados e Entidades

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 1.2.1 | Instalar TypeORM e driver PostgreSQL | `@nestjs/typeorm@11.0.1`, `typeorm@0.3.29`, `pg@8.20.0`. | Conexão OK. |
| 1.2.2 | Definir entidade `Dispositivo` | Colunas: `id` (uuid), `tipo` (enum), `numeroSerie` (string, unique), `status` (enum), `especificacoes` (jsonb), `createdAt`, `updatedAt`. | Mapeada. |
| 1.2.3 | Definir entidade `Reserva` | `id`, `dispositivoId`, `ordemServicoId`, `dataReserva`, `expiraEm`. | Mapeada. |
| 1.2.4 | Definir entidade `PerfilDispositivo` | `id`, `perfilMonitoramentoId`, `tipoDispositivo`. | Mapeada. |
| 1.2.5 | Criar enums e value objects | `TipoDispositivo`, `StatusDispositivo`, `NumeroSerie` (VO com validação). | Enums exportados. |
| 1.2.6 | Gerar migrations iniciais | Tabelas: `dispositivo`, `reserva`, `perfil_dispositivo`, `idempotency_records`. | `npm run migration:run` cria. |
| 1.2.7 | Interface `IDispositivoRepository` | Métodos: `save`, `findById`, `findDisponiveisPorTipo`, `reservar(…): Promise<Dispositivo>`, `liberar`. | Interface definida. |
| 1.2.8 | Implementar repositório concreto | Usar `EntityManager.transaction()` com `READ COMMITTED`. **Após commit, chamar `dispositivo.clearDomainEvents()`**. | Teste unitário. |
| 1.2.9 | Configurar injeção do repositório | Provider: `{ provide: 'IDispositivoRepository', useClass: DispositivoRepository }`. | Módulo registrado. |
| 1.2.10 | Job de limpeza de idempotência | `@Cron('0 2 * * *')` deleta registros com `processedAt < now() - 7 days`. | Executa diariamente. |
| 1.2.11 | Seed da tabela `perfil_dispositivo` | Script `db:seed:perfis` insere mapeamentos para perfis conhecidos. | Dados populados. |
| 1.2.12 | Teste de integração básico | Subir PostgreSQL via Testcontainers, salvar e consultar dispositivo. | Teste passa. |

### 1.3 – Módulo de Mensageria (Topologia Completa)

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 1.3.1 | Instalar `@golevelup/nestjs-rabbitmq` | Versão travada `9.0.0`. Configurar `RabbitMQModule.forRootAsync()` com exchanges `ordem-servico.exchange`, `ordem-servico.dlx`, `ordem-servico.final-dlx`. | Módulo carrega. |
| 1.3.2 | Declarar topologia no `MessagingTopologyService` | **Filas principais sem TTL**:<br> – `estoque.nova.os` com `x-dead-letter-exchange = ordem-servico.dlx`<br> – `estoque.cancelamento` com `x-dead-letter-exchange = ordem-servico.dlx`<br> **Filas de delay**:<br> – `estoque.nova.os.delay` com `x-message-ttl: 10000`, `x-dead-letter-exchange: ordem-servico.exchange`, `x-dead-letter-routing-key: os.criada`<br> – `estoque.cancelamento.delay` similar, routing key `os.cancelada`<br> **Fila terminal**: `estoque.dlq` (durável) ligada à exchange `ordem-servico.final-dlx`<br> **Bindings das filas principais**:<br> – `estoque.nova.os` → exchange `ordem-servico.exchange` com routing key `os.criada`<br> – `estoque.cancelamento` → exchange `ordem-servico.exchange` com routing key `os.cancelada`<br> **Bindings da DLX para filas de delay**:<br> – `ordem-servico.dlx` → `estoque.nova.os.delay` com routing key `os.criada`<br> – `ordem-servico.dlx` → `estoque.cancelamento.delay` com routing key `os.cancelada` | Filas e bindings corretos no RabbitMQ Management. |
| 1.3.3 | Criar consumidor esqueleto `OrdemServicoCriadaConsumer` | `@RabbitSubscribe` para `os.criada`, fila `estoque.nova.os`. Apenas log e ack. | Mensagem recebida. |
| 1.3.4 | Criar consumidor esqueleto `OrdemServicoCanceladaConsumer` | Similar, `os.cancelada`, fila `estoque.cancelamento`. | Mensagem recebida. |
| 1.3.5 | Configurar publisher para respostas | `EstoquePublisher` com métodos `publishReservado` e `publishIndisponivel`. Publica na exchange `ordem-servico.exchange` com routing keys `estoque.reservado` e `estoque.indisponivel`. | Teste unitário. |
| 1.3.6 | Criar publisher para `EstoqueDisponivelNovamente` | `EstoqueDisponivelNovamentePublisher` com método `publish(ordemServicoId \| null, dispositivos[])`. Routing key `estoque.disponivel`. | Teste unitário. |
| 1.3.7 | Configurar graceful shutdown | `MessagingShutdownService` fecha conexão AMQP. | SIGTERM encerra. |
| 1.3.8 | Teste de integração da topologia | Subir RabbitMQ, publicar mensagem `os.criada`, verificar consumo. | Teste passa. |

### 1.4 – Observabilidade Mínima

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 1.4.1 | Configurar logger estruturado | `nestjs-pino`, `pino`. Copiar `LoggerModule` do `ms-ordem-servico`. | Logs em JSON. |
| 1.4.2 | Expor métricas básicas | `@willsoto/nestjs-prometheus` com `/metrics`. | Métricas padrão expostas. |
| 1.4.3 | Configurar OpenTelemetry SDK (base) | Instalar pacotes mesmas versões do `ms-ordem-servico`. Inicializar `startTracing('ms-estoque')` no `main.ts`. | SDK inicia sem erros. |

---

## Grupo 2 – Domínio de Estoque e Dispositivos

### 2.1 – Entidades, Value Objects e Eventos

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 2.1.1 | Refinar enums | `TipoDispositivo`: `GPS`, `SENSOR_TEMPERATURA`, `CHIP_COMUNICACAO`. `StatusDispositivo`: `DISPONIVEL`, `RESERVADO`, `INSTALADO`, `INATIVO`. | Enums exportados. |
| 2.1.2 | Criar `NumeroSerie` (VO) | Valida formato alfanumérico 10–20 caracteres. Lança `DomainException`. | Testes. |
| 2.1.3 | Criar `Especificacoes` (VO) opcional | Encapsula `Record<string, any>`, imutável. | Testes. |
| 2.1.4 | Criar entidade `Dispositivo` (agregado) | Factory `criar(tipo, numeroSerie, especificacoes?)`. Métodos: `reservar()`, `instalar()`, `liberar()`, `inativar()`. Eventos: `DispositivoReservado`, `DispositivoLiberado`, `DispositivoInstalado`, `DispositivoInativado`. `clearDomainEvents()`. | Testes unitários de transições. |
| 2.1.5 | Criar entidade `Reserva` | Factory `criar(dispositivoId, ordemServicoId, expiracaoEm)`. **Tolerância de 1s na validação** (`expiracaoEm > now() - 1000`). Método `isExpirada()`. | Testes. |
| 2.1.6 | Hierarquia de exceções | `EstoqueException`, `DispositivoNaoEncontradoException`, `DispositivoIndisponivelException`, `ReservaExpiradaException`, `InvalidStateTransitionException`. | Classes exportadas. |
| 2.1.7 | Eventos de domínio | `DispositivoReservado`, `DispositivoLiberado`, `EstoqueDisponivelNovamente` (com `ordemServicoId` e `dispositivosRecuperados`). | Implementam `IDomainEvent`. |
| 2.1.8 | Interface `IDispositivoRepository` (corrigida) | `reservar(dispositivoId, ordemServicoId, expiracaoEm): Promise<Dispositivo>`. | Interface documentada. |
| 2.1.9 | Serviço `VerificarDisponibilidadeService` | `verificar(tiposExigidos): Promise<{ disponivel, dispositivos?, faltantes? }>`. | Teste com mock. |
| 2.1.10 | Entidade `PerfilDispositivo` | Repositório `PerfilDispositivoRepository`. | Tabela criada e populada. |
| 2.1.11 | Testes unitários completos | Cobertura > 90% em entidades, VOs, serviços. | Todos passam. |

### 2.2 – Caso de Uso: Processar OrdemServicoCriada

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 2.2.1 | DTO `ProcessarOsCriadaDto` | Campos: `ordemServicoId`, `clienteId`, `veiculoId`, `perfilMonitoramentoId`. | Validação. |
| 2.2.2 | Serviço `PerfilToDispositivosService` | Busca tipos de dispositivo por perfil usando `PerfilDispositivoRepository`. | Teste. |
| 2.2.3 | `ProcessarOrdemServicoCriadaUseCase` | **Injeta explicitamente `EstoquePublisher`** (não uma interface genérica).<br> 1. Idempotência (chave `PROCESSAR_OS:{id}`).<br> 2. Busca tipos do perfil.<br> 3. Verifica disponibilidade.<br> 4. Se disponível: para cada dispositivo, chama `reservar()` (atômico), cria reserva (expiração = 30 min). Publica `EstoqueReservado`.<br> 5. Se indisponível: publica `EstoqueIndisponivel`.<br> 6. Marca idempotência. | Teste unitário com mocks. |
| 2.2.4 | Implementar reserva atômica com `SELECT FOR UPDATE` | No repositório `reservar`: transação com `FOR UPDATE`. Se dispositivo não está `DISPONIVEL`, lança exceção. | Teste de concorrência: apenas uma sucede. |
| 2.2.5 | Integrar use‑case no consumidor | Consumidor (Grupo 3) chamará o use‑case. | Teste de integração. |
| 2.2.6 | Publicar `EstoqueReservado` e `EstoqueIndisponivel` | Usar `EstoquePublisher` (Grupo 1.3.5). | Eventos publicados. |
| 2.2.7 | Testes de integração | Fluxo feliz, indisponibilidade, idempotência, concorrência. | Todos passam. |

### 2.3 – Job de Expiração de Reservas

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 2.3.1 | Criar `LiberarReservasExpiradasJob` | `@Cron('*/5 * * * *')`. Busca reservas expiradas. Para cada: `dispositivo.liberar()`, remove reserva, **publica `EstoqueDisponivelNovamente`** usando `EstoqueDisponivelNovamentePublisher`. | Teste com reserva de 2 segundos (usar `jest.useFakeTimers` ou tolerância). |
| 2.3.2 | Registrar job | Importar `ScheduleModule`. Prover job. | Logs do job aparecem. |
| 2.3.3 | Métrica | `ms_estoque_reservas_expiradas_total` (incrementada no job). | Métrica exposta. |

---

## Grupo 3 – Consumo do Evento OrdemServicoCriada (com RetryHelper unificado)

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 3.1.1 | DTO `OrdemServicoCriadaEventDto` | Campos: `ordemServicoId`, `clienteId`, `veiculoId`, `perfilMonitoramentoId`. | Validação. |
| 3.1.2 | Consumidor `OrdemServicoCriadaConsumer` | `@RabbitSubscribe` com fila `estoque.nova.os`, sem TTL. | Mensagem recebida. |
| 3.1.3 | Validação e chamada ao use‑case | Converte payload, valida, extrai contexto de tracing, chama `ProcessarOrdemServicoCriadaUseCase.execute()`. | Sucesso: ack; erro: chama `RetryHelper.handleFailure`. |
| 3.1.4 | Idempotência | Verifica `IdempotencyService` antes do use‑case. | Duplicatas ignoradas. |
| 3.1.5 | Tratamento de falhas com `RetryHelper` | **Única forma:** `const shouldAck = await RetryHelper.handleFailure(rawMessage, error, routingKey);`<br> Se `shouldAck` for `true`, fazer `ack`; se `false`, fazer `nack(false)`. | Teste de resiliência: 3 falhas → DLQ terminal; 2 falhas → delay. |
| 3.1.6 | Erros permanentes | Exceções de validação/perfil não mapeado: `RetryHelper` retorna `true` (move para DLQ imediatamente). | Payload inválido → DLQ. |
| 3.1.7 | Métricas | `ms_estoque_eventos_recebidos_total{evento="os.criada", resultado}` e histograma `ms_estoque_processamento_os_criada_seconds`. | Incrementadas. |
| 3.1.8 | Tracing | Extrair `traceparent`, criar span `CONSUMER`, atributos `ordem_servico.id`, `perfil_monitoramento.id`. | Traces completas. |
| 3.1.9 | Testes de integração | Fluxo feliz, indisponibilidade, idempotência, DLQ. | Todos passam. |
| 3.1.10 | Documentar DLQ | Referenciar playbook do Grupo 6. | Documento acessível. |

---

## Grupo 4 – Consumo de OrdemServicoCancelada e Liberação

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 4.1.1 | DTO `OrdemServicoCanceladaEventDto` | Campo `ordemServicoId`. | Validação. |
| 4.1.2 | Consumidor `OrdemServicoCanceladaConsumer` | Fila `estoque.cancelamento`. | Mensagem recebida. |
| 4.1.3 | Serviço de domínio `LiberarReservasPorOrdemServico` | Busca reservas ativas da OS, chama `dispositivo.liberar()`, remove reservas, retorna lista de dispositivos liberados. | Teste unitário. |
| 4.1.4 | Caso de uso `LiberarReservasPorCancelamentoUseCase` | **Injeta `EstoqueDisponivelNovamentePublisher`**.<br> Idempotência → liberação → publica evento. | Teste unitário. |
| 4.1.5 | Integrar use‑case no consumidor | Chama use‑case. Em caso de exceção, usa `RetryHelper.handleFailure`. | Teste de integração. |
| 4.1.6 | Idempotência | Chave `cancelamento:{ordemServicoId}`. | Duplicatas ignoradas. |
| 4.1.7 | Publicar `EstoqueDisponivelNovamente` | Sempre que dispositivos forem liberados. | Evento publicado. |
| 4.1.8 | Métricas e tracing | Métricas: `ms_estoque_eventos_recebidos_total{evento="os.cancelada"}`, `ms_estoque_reservas_liberadas_total`, histograma. Spans com `ordem_servico.id`. | Métricas e traces. |
| 4.1.9 | Testes de integração | Cancelamento com/sem reservas, duplicação, falha de banco. | Todos passam. |
| 4.1.10 | Documentação | Playbook atualizado com fluxo de cancelamento. | Documento atualizado. |

---

## Grupo 5 – Publicação de EstoqueDisponivelNovamente

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 5.1.1 | DTO `EstoqueDisponivelNovamenteEvent` | `ordemServicoId` (UUID, opcional), `dispositivosDisponiveis: string[]`. | Validação. |
| 5.1.2 | Publisher `EstoqueDisponivelNovamentePublisher` | Injetar `AmqpConnection`. Método `publish(ordemServicoId \| null, dispositivos[])`. Routing key `estoque.disponivel`. | Teste unitário. |
| 5.1.3 | Integrar nos fluxos | - Job de expiração (Grupo 2.3)<br> - Cancelamento (Grupo 4)<br> - **Publicação sempre após commit** (usar `afterCommit` ou callback pós-transação). | Testes de integração validam. |
| 5.1.4 | Publicar na criação de dispositivos via API (Grupo 7) | `POST /dispositivos` → publicar com `ordemServicoId = null`. | Evento publicado. |
| 5.1.5 | Rate limiting/debounce (opcional) | Agrupar por OS (uma mensagem por OS com lista). MVP: publicar individuais aceitável. | Teste de carga. |
| 5.1.6 | Métricas e tracing | Contador `ms_estoque_disponibilidade_eventos_publicados_total`. Span `PRODUCER`. | Métricas e traces. |
| 5.1.7 | Documentar cenários | Cancelamento, expiração, adição manual. | README atualizado. |

---

## Grupo 6 – Resiliência e DLQ (Unificado)

**Este grupo fornece o `RetryHelper` único e define o monitoramento da DLQ. A métrica da DLQ terminal é definida apenas no Grupo 8.3.6.**

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 6.1.1 | Criar utilitário `RetryHelper` | Em `infrastructure/messaging/retry-helper.ts`:<br> - Método `handleFailure(rawMessage, error, routingKey): Promise<boolean>`<br>   - Extrai `x-death`, filtra pela fila atual (`estoque.nova.os` ou `estoque.cancelamento`).<br>   - Se `tentativas >= 3`, publica na exchange `ordem-servico.final-dlx` com routing key `estoque.dlq` e **retorna `true`** (consumidor deve dar `ack`).<br>   - Se `tentativas < 3`, **retorna `false`** (consumidor deve dar `nack(false)`).<br> - **Implementar leitura da variável `ESTOQUE_SIMULAR_FALHA`**: se definida como `'true'`, sempre lançar `new Error('Falha simulada')` antes da lógica normal de retry, para forçar entrada na DLQ. | Testes unitários com simulação de 2 e 3 falhas. |
| 6.1.2 | Integrar helper nos consumidores | Nos consumidores (Grupo 3 e 4), ao capturar exceção:<br> `const shouldAck = await RetryHelper.handleFailure(raw, error, routingKey);`<br> Se `shouldAck` for `true`, fazer `ack`; se `false`, fazer `nack(false)`. | Teste de resiliência: 3 falhas → mensagem na DLQ terminal; consumidor dá `ack` após publicar na DLQ. |
| 6.1.3 | Documentar playbook | Criar `DLQ_PLAYBOOK.md` com inspeção, reprocessamento (resetar `x-death`), alertas. | Documento acessível. |
| 6.1.4 | Script de reinjeção manual (opcional) | `scripts/reinject-dlq.ts` – consome mensagens da DLQ e publica na exchange original com opção `--clean-xdeath`. | Script executável. |
| 6.1.5 | Teste de resiliência completo | Forçar 3 falhas, verificar mensagem na DLQ, reinjetar e processar. | Teste passa. |

---

## Grupo 7 – API REST de Consulta e Administração

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 7.1.1 | Criar `DispositivoController` | Prefixo `/dispositivos`. `@UseGuards(AuthGuard('jwt'))`. | Controlador registrado. |
| 7.1.2 | `GET /dispositivos` | Listagem com filtros `tipo[]`, `status[]`, paginação. Qualquer usuário autenticado. | Teste e2e. |
| 7.1.3 | `GET /dispositivos/disponiveis` (acesso interno) | Apenas token com `clientId='ms-ordem-servico'` ou `role='service'`. Chama `VerificarDisponibilidadeService`. | Teste: token service → 200; token comum → 403. |
| 7.1.4 | `GET /dispositivos/:id` | Detalhe do dispositivo. | 200 ou 404. |
| 7.1.5 | `POST /dispositivos` (admin) | Apenas `role='admin'`. DTO com `tipo`, `numeroSerie`, `especificacoes`. Verifica duplicidade (409). Persiste e publica `EstoqueDisponivelNovamente` com `ordemServicoId = null`. | Admin → 201; não‑admin → 403; duplicado → 409. |
| 7.1.6 | `PATCH /dispositivos/:id/instalar` (admin) | Transição `RESERVADO` → `INSTALADO`. Não publica disponibilidade. | Dispositivo reservado → instalado. |
| 7.1.7 | `PATCH /dispositivos/:id/inativar` (admin) | Transição para `INATIVO`. Não permitido se `RESERVADO`. | Disponível → inativo; reservado → 409. |
| 7.1.8 | Criar `ReservaController` | Prefixo `/reservas`. Somente admin. | Controlador registrado. |
| 7.1.9 | `GET /reservas` | Listar reservas, opcionalmente filtrar por `ordemServicoId`. | Admin → lista; usuário comum → 403. |
| 7.1.10 | `DELETE /reservas/:id` (admin) | Cancela reserva manualmente: `dispositivo.liberar()`, remove reserva, publica `EstoqueDisponivelNovamente`. | Reserva removida, dispositivo disponível, evento publicado. |
| 7.1.11 | DTOs e validação | `CriarDispositivoDto`, `FiltroDispositivoDto`, `FiltroReservaDto` com `class-validator`. | 400 em campos inválidos. |
| 7.1.12 | Documentação Swagger | `@ApiOperation`, `@ApiResponse`, `@ApiBearerAuth`. | `/api` documenta. |
| 7.1.13 | Autorização baseada em papéis | Guards: `AdminGuard` (`role=admin`), `ServiceGuard` (`clientId='ms-ordem-servico'`). **Integração documentada:** o `ms-ordem-servico` deve fornecer um token JWT com essas claims via Client Credentials. | Tokens distintos: admin full, service apenas disponibilidade. |
| 7.1.14 | Filtro global de exceções de domínio | Criar `DomainExceptionFilter` mapeando exceções para HTTP (409, 404, 422). | Exceções retornam status adequados. |
| 7.1.15 | Testes e2e completos | Cobertura de todos os endpoints, autorização, paginação, validação. | Todos passam. |
| 7.1.16 | Métricas da API | Contador `ms_estoque_api_requests_total{method, endpoint, status}` via interceptor. | Métricas expostas. |

---

## Grupo 8 – Observabilidade (Corrigido)

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 8.1.1 | Instalar OpenTelemetry | Mesmas versões do `ms-ordem-servico`. | Dependências corretas. |
| 8.1.2 | Criar `tracing.ts` | `startTracing('ms-estoque')`, exporter OTLP, instrumentações HTTP, Express, TypeORM, Pino. | SDK inicia. |
| 8.1.3 | Inicializar tracing no `main.ts` | Antes de qualquer importação do NestJS. | Log de inicialização. |
| 8.1.4 | Criar `TracingService` | Copiar do `ms-ordem-servico`. | Serviço injetável. |
| 8.1.5 | Spans `CONSUMER` nos consumidores | Extrair contexto dos headers, criar span com `SpanKind.CONSUMER`. | Traces completas. |
| 8.1.6 | Spans `PRODUCER` nos publishers | Injetar `traceparent` nos headers. | Mensagens com headers de tracing. |
| 8.1.7 | Atributos de negócio | Adicionar `ordem_servico.id`, `perfil_monitoramento.id`, `dispositivos_afetados`. | Filtros no Jaeger. |
| 8.1.8 | Idempotência nos spans | Adicionar `idempotent_skip = true` e `idempotent_key` quando duplicado. | Spans marcados. |
| 8.1.9 | Teste de tracing ponta a ponta | Ambiente completo (Jaeger, RabbitMQ, PostgreSQL). | Trace completa visível. |
| 8.2.1 | Configurar Pino com `nestjs-pino` | Logs estruturados. | Logs em JSON. |
| 8.2.2 | Substituir logger padrão | `app.useLogger(app.get(Logger))`. | Logs do Nest via Pino. |
| 8.2.3 | Injetar logger em consumidores, use‑cases | Substituir `console.log`. | Logs com `trace_id`. |
| 8.2.4 | Teste de correlação de logs | Reutilizar `correlation-context.spec.ts`. | Teste automatizado passa. |
| 8.3.1 | Exportador Prometheus | `@willsoto/nestjs-prometheus`. | `/metrics` exposto. |
| 8.3.2 | Criar `MetricService` com prefixo `ms_estoque_` | Copiar do `ms-ordem-servico`, ajustar prefixo. | Serviço injetável. |
| 8.3.3 | Contadores de eventos | `ms_estoque_eventos_recebidos_total{evento, resultado}`, `ms_estoque_eventos_publicados_total{evento}`. | Incrementados nos consumidores/publishers. |
| 8.3.4 | Gauge de dispositivos | `ms_estoque_dispositivos_total{status, tipo}`. Atualizar via `@Cron('*/30 * * * *')`. | Gauge reflete banco. |
| 8.3.5 | Histograma de processamento | `ms_estoque_processamento_os_criada_seconds`. | Percentis no Prometheus. |
| 8.3.6 | Gauge da DLQ terminal | **Única definição:** `ms_estoque_dlq_terminal_messages_total`. Atualizar via `@Cron('*/30 * * * *')` consultando a fila `estoque.dlq` via API do RabbitMQ (HTTP). | Métrica reflete contagem real. |
| 8.3.7 | Dashboards Grafana | Provisionar `estoque.json` com painéis para métricas. | Dashboards importados. |
| 8.3.8 | Alertas | DLQ >5 por 5min, taxa de eventos zero, estoque baixo (<5 disponíveis). | Alertas disparados. |
| 8.3.9 | Testes e2e de métricas | Publicar mensagem, verificar contadores no `/metrics`. | Testes passam. |

---

## Grupo 9 – Testes e Simulação

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 9.1.1 | Configurar Testcontainers | `test/integration/setup.ts` com containers PostgreSQL e RabbitMQ (Redis removido). | `npm run test:integration` sobe e derruba. |
| 9.1.2 | Teste fluxo feliz | Publicar `os.criada`, verificar reservas e `EstoqueReservado`. | Passa. |
| 9.1.3 | Teste indisponibilidade | Publicar `os.criada` sem dispositivos. Verificar `EstoqueIndisponivel`. | Passa. |
| 9.1.4 | Teste cancelamento | Criar reservas, publicar `os.cancelada`, verificar liberação e `EstoqueDisponivelNovamente`. | Passa. |
| 9.1.5 | Teste concorrência | Duas promessas reservando mesmo dispositivo. Apenas uma sucede. | Passa. |
| 9.1.6 | Teste resiliência (DLQ) | Forçar falha 3 vezes (usando `ESTOQUE_SIMULAR_FALHA=true`), verificar mensagem na `estoque.dlq`. | Passa. |
| 9.1.7 | Teste idempotência | Duas mensagens `os.criada` com mesmo ID. Apenas uma reserva. | Passa. |
| 9.1.8 | Teste expiração de reserva | Criar reserva com expiração curta. Forçar execução do job. Verificar liberação e evento. | Passa. |
| 9.1.9 | Teste criação de dispositivo via API | `POST /dispositivos` com admin. Verificar evento `EstoqueDisponivelNovamente` com `ordemServicoId = null`. | Passa. |
| 9.1.10 | Automação no CI | Script `test:integration` no pipeline. | CI executa. |
| 9.2.1 | Obter contratos Pact do `ms-ordem-servico` | Copiar arquivos `.pact` para `pacts/`. | Arquivos presentes. |
| 9.2.2 | Provider test `EstoqueReservado` | `test/contracts/estoque-reservado.provider.spec.ts`. Estado "dispositivos disponíveis". | Provider test passa. |
| 9.2.3 | Provider test `EstoqueIndisponivel` | Estado "nenhum dispositivo disponível". | Passa. |
| 9.2.4 | Execução no CI | `npm run test:pact`. Falha quebra build. | Integração contínua. |
| 9.3.1 | Script k6 para carga | `scripts/k6/estoque-carga.js` publica `os.criada` no RabbitMQ (100 OS/s, 30s). | Relatório com p95, taxa de erro. |
| 9.3.2 | Script k6 para cancelamento em massa | Publica `os.cancelada` para OS previamente reservadas. | Liberação rápida. |
| 9.3.3 | Monitorar métricas | Exportar para Prometheus, verificar no Grafana se `ms_estoque_*` aumentam e p95 < 500ms. | Dashboard reflete carga. |
| 9.3.4 | Documentar execução | Instruções no `README.md`. | Desenvolvedor consegue rodar. |
| 9.4.1 | Script de simulação de criação de OS | `scripts/simular-contratacoes.js` (Node.js, `amqplib`). Parâmetros: `--count`, `--interval`, `--indisponivel`. | Script funcional. |
| 9.4.2 | Script de simulação de cancelamento | Lê IDs de OS do arquivo de saída, publica `os.cancelada`. | Liberação confirmada. |
| 9.4.3 | Injeção de falhas (DLQ) | **Implementada via `ESTOQUE_SIMULAR_FALHA`** no `RetryHelper` (Grupo 6). | Mensagens vão para DLQ. |
| 9.4.4 | Documentar scripts | README com dependências e execução. | Documentação clara. |
| 9.5.1 | Garantir cobertura > 85% | `npm run test:cov`. | Cobertura mínima. |
| 9.5.2 | Testes de concorrência no repositório | `Promise.all` com múltiplas reservas, `--runInBand`. | Apenas uma sucede. |
| 9.5.3 | Testes com mock do RabbitMQ | Usar `@golevelup/nestjs-rabbitmq` mockado. | Testes rápidos. |

---

## Grupo 10 – Infraestrutura e Deploy

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 10.1.1 | Dockerfile multi‑estágio | `node:20-alpine`, build e produção. | Imagem < 200 MB. |
| 10.1.2 | `.dockerignore` | Excluir `node_modules`, `dist`, `.git`, `test`, etc. | Contexto reduzido. |
| 10.1.3 | `docker-compose.yml` | Serviços: `ms-estoque` (porta 3001), postgres, rabbitmq, jaeger, prometheus, grafana. (Redis removido se não usado.) | `docker compose up` sobe todos. |
| 10.1.4 | Variáveis de ambiente | `.env.example` com `PORT=3001`, `DATABASE_URL`, `RABBITMQ_URL`, `JWT_SECRET`, `OTEL_EXPORTER_OTLP_ENDPOINT`. | Conexões estabelecidas. |
| 10.1.5 | Script `dev:docker` | `package.json` → `"dev:docker": "docker compose up --build"`. | `npm run dev:docker` sobe ambiente. |
| 10.2.1 | GitHub Actions workflow | `.github/workflows/ci.yml` para `push` e `pull_request`. | Workflow aparece. |
| 10.2.2 | Job: lint e testes unitários | `npm ci`, `npm run lint`, `npm run test:cov`. | Bloqueia merge. |
| 10.2.3 | Job: testes de integração | Usar Testcontainers (PostgreSQL + RabbitMQ). | Passam. |
| 10.2.4 | Job: testes de contrato (Pact) | `npm run test:pact`. | Contratos válidos. |
| 10.2.5 | Job: build e push da imagem Docker | Login GHCR, tags `latest` e `${{ github.sha }}`. | Imagem publicada. |
| 10.2.6 | Cache de dependências | `actions/cache` para `node_modules`, cache BuildKit. | Builds mais rápidos. |
| 10.2.7 | Job: deploy em staging (manual) | `workflow_dispatch`, autentica via OIDC na AWS, atualiza ECS. | Imagem implantada. |
| 10.2.8 | Documentar pipeline | Badges, explicação, deploy manual. | README atualizado. |
| 10.3.1 | Task definition ECS Fargate | Health check nativo: `["CMD-SHELL", "node -e \"require('http').get('http://localhost:3001/health/ready', r => process.exit(r.statusCode === 200 ? 0 : 1))\" "]`. | Health check funciona. |
| 10.3.2 | ALB | Target group porta 3001, health check `/health/ready`. | ALB roteia tráfego. |
| 10.3.3 | Secrets Manager | Secrets: `DATABASE_URL`, `RABBITMQ_URL`, `JWT_SECRET`, `OTEL_EXPORTER_OTLP_ENDPOINT`. | Variáveis não expostas. |
| 10.3.4 | Auto‑scaling (opcional) | Baseado em CPU/mensagens, mínimo 1 máximo 3. | Escala sob carga. |
| 10.3.5 | Integração com `ms-ordem-servico` | Mesma VPC, security groups. | Comunicação funcional. |
| 10.3.6 | Documentar deploy | Procedimento no README, OIDC, script auxiliar. | Documentação clara. |
| 10.3.7 | Logs no CloudWatch | Driver `awslogs` configurado. | Logs visíveis. |

---

**Esta versão final do planejamento está consistente, sem contradições, e pronta para implementação.**
Qualquer alteração futura deve ser registrada e submetida a nova análise de impacto.

---

## Análise Final de Contradições – Planejamento Versão Final

Após revisão minuciosa da última versão corrigida, identifiquei **3 inconsistências residuais** que precisam ser resolvidas antes da implementação. Nenhuma é bloqueante, mas todas exigem esclarecimento.

---

### 🔴 Contradição 1 – Tratamento de erros permanentes no `RetryHelper`

| Localização | Descrição |
|-------------|-----------|
| **Grupo 3.1.6** e **Grupo 6.1.1** | O Grupo 3.1.6 afirma que erros permanentes (validação de DTO, perfil não mapeado) devem fazer o `RetryHelper` retornar `true` imediatamente (enviar para DLQ terminal). No entanto, o `RetryHelper.handleFailure` descrito no Grupo 6.1.1 decide apenas baseado na contagem de `x-death` (>=3). Ele **não tem conhecimento do tipo da exceção** para decidir antecipadamente. |

**Impacto:**
Erros de validação (payload inválido) seriam rejeitados com `nack(false)` e entrariam no ciclo de retry (delay) antes de irem para a DLQ, consumindo recursos desnecessariamente.

**Correção sugerida:**
- Modificar `RetryHelper.handleFailure` para receber também o objeto `error`.
- Se o erro for uma instância de `ValidationError` (ou tiver um código específico), retornar `true` independentemente do `x-death`.
- Ou, mais simples: no consumidor, capturar a exceção de validação separadamente e chamar um método `sendToDlqImmediately`.

---

### 🟡 Contradição 2 – Atomicidade da reserva de múltiplos dispositivos

| Localização | Descrição |
|-------------|-----------|
| **Grupo 2.2.3** e **Grupo 2.2.4** | O use-case `ProcessarOrdemServicoCriadaUseCase` itera sobre os dispositivos disponíveis e chama `reservar()` para cada um. O Grupo 2.2.4 implementa `reservar` com `SELECT FOR UPDATE` para um único dispositivo, mas **não especifica que todas as reservas devem ser feitas na mesma transação**. Se a reserva do segundo dispositivo falhar, o primeiro já terá sido reservado, deixando o sistema em estado inconsistente. |

**Impacto:**
Condição de corrida e possibilidade de reserva parcial (alguns dispositivos reservados, outros não), levando a eventos `EstoqueReservado` inconsistentes.

**Correção sugerida:**
- O repositório deve oferecer um método `reservarMultiplos(dispositivosIds, ordemServicoId, expiracaoEm): Promise<Dispositivo[]>` que executa todas as reservas em uma única transação com `SELECT FOR UPDATE` em todos os registros.
- Alternativamente, o use-case pode usar uma transação gerenciada manualmente, chamando `reservar` dentro de uma transação do `EntityManager`. Isso deve ser especificado.

---

### 🟡 Contradição 3 – Dependência não resolvida: obtenção do token de serviço

| Localização | Descrição |
|-------------|-----------|
| **Grupo 7.1.13** | Exige que o `ms-ordem-servico` forneça um token JWT com `clientId='ms-ordem-servico'` e `role='service'` para acessar `/dispositivos/disponiveis`. O planejamento do `ms-estoque` **não especifica como esse token será gerado ou compartilhado**. O `ms-ordem-servico` precisaria de um endpoint `/auth/service-token` (Client Credentials) – mas isso não está no escopo deste serviço. |

**Impacto:**
A integração entre os dois microsserviços falhará em produção, pois não haverá um fluxo de autenticação definido.

**Correção sugerida:**
- Documentar que o `ms-ordem-servico` deve usar o mesmo `JWT_SECRET` configurado no `ms-estoque`.
- No `ms-ordem-servico`, implementar um endpoint `/auth/service-token` que retorna um token assinado com as claims necessárias.
- No `ms-estoque`, o `ServiceGuard` deve validar o token normalmente (pois compartilha a mesma chave).
- **Ou** simplificar: usar um token fixo (ex.: `Authorization: Bearer service-static-token`) para comunicação entre serviços, documentado em variável de ambiente.

---

## ✅ Considerações finais

Com exceção desses três pontos, o planejamento está **consistente e livre de contradições**. As correções sugeridas são de baixa complexidade e podem ser integradas ao planejamento ou tratadas como tarefas de implementação adicionais. Recomendo ajustar os grupos 2, 3, 6 e 7 conforme acima antes de iniciar a codificação.

---

## Planejamento Corrigido – Versão Final (Ajustada)

**Após identificação e correção das últimas três inconsistências.**
Este documento consolida todas as correções e está pronto para implementação.

---

## Grupo 1 – Fundação do Projeto e Configuração

### 1.1 – Estrutura Base

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 1.1.1 | Inicializar projeto NestJS | `nest new ms-estoque --skip-git`. Node.js 20.18.0, npm 10.8.2. | `npm run start:dev` sobe sem erros. |
| 1.1.2 | Configurar TypeScript, ESLint, Prettier | Copiar do `ms-ordem-servico`. `paths` para `@domain/*`, `@application/*`, `@infrastructure/*`. | `npm run lint` passa. |
| 1.1.3 | Criar estrutura Clean Architecture | `src/modules/estoque/{domain,application,infrastructure}`. | Estrutura visível. |
| 1.1.4 | Criar `EstoqueModule` vazio | Importado no `AppModule`. | Aplicação carrega. |
| 1.1.5 | Configurar variáveis de ambiente | `@nestjs/config`. `.env.example` com `PORT`, `DATABASE_URL`, `RABBITMQ_URL`, `JWT_SECRET`. | `process.env.PORT` lido. |
| 1.1.6 | Configurar health‑checks com `@nestjs/terminus` | Endpoints `/health/live` e `/health/ready`. Readiness inclui `TypeOrmHealthIndicator` e `RabbitmqHealthIndicator` (injeta `AmqpConnection`). | `curl /health/ready` reflete estado real. |
| 1.1.7 | Implementar graceful shutdown | `app.enableShutdownHooks()`. Serviços implementam `onModuleDestroy`/`beforeApplicationShutdown`. | SIGTERM fecha conexões ordenadamente. |
| 1.1.8 | Scripts de build | `package.json` com scripts: `start:dev`, `build`, `test`, `test:integration`, `typeorm`, `migration:run`, `db:seed`. | `npm run start:dev` sobe. |

### 1.2 – Módulo de Banco de Dados e Entidades

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 1.2.1 | Instalar TypeORM e driver PostgreSQL | `@nestjs/typeorm@11.0.1`, `typeorm@0.3.29`, `pg@8.20.0`. | Conexão OK. |
| 1.2.2 | Definir entidade `Dispositivo` | Colunas: `id` (uuid), `tipo` (enum), `numeroSerie` (string, unique), `status` (enum), `especificacoes` (jsonb), `createdAt`, `updatedAt`. | Mapeada. |
| 1.2.3 | Definir entidade `Reserva` | `id`, `dispositivoId`, `ordemServicoId`, `dataReserva`, `expiraEm`. | Mapeada. |
| 1.2.4 | Definir entidade `PerfilDispositivo` | `id`, `perfilMonitoramentoId`, `tipoDispositivo`. | Mapeada. |
| 1.2.5 | Criar enums e value objects | `TipoDispositivo`, `StatusDispositivo`, `NumeroSerie` (VO com validação). | Enums exportados. |
| 1.2.6 | Gerar migrations iniciais | Tabelas: `dispositivo`, `reserva`, `perfil_dispositivo`, `idempotency_records`. | `npm run migration:run` cria. |
| 1.2.7 | Interface `IDispositivoRepository` | Métodos: `save`, `findById`, `findDisponiveisPorTipo`, **`reservarMultiplos(dispositivosIds, ordemServicoId, expiracaoEm): Promise<Dispositivo[]>`**, `liberar`. | Interface definida. |
| 1.2.8 | Implementar repositório concreto | Usar `EntityManager.transaction()` com `READ COMMITTED`. **Após commit, chamar `dispositivo.clearDomainEvents()`** para cada dispositivo. | Teste unitário. |
| 1.2.9 | Configurar injeção do repositório | Provider: `{ provide: 'IDispositivoRepository', useClass: DispositivoRepository }`. | Módulo registrado. |
| 1.2.10 | Job de limpeza de idempotência | `@Cron('0 2 * * *')` deleta registros com `processedAt < now() - 7 days`. | Executa diariamente. |
| 1.2.11 | Seed da tabela `perfil_dispositivo` | Script `db:seed:perfis` insere mapeamentos para perfis conhecidos. | Dados populados. |
| 1.2.12 | Teste de integração básico | Subir PostgreSQL via Testcontainers, salvar e consultar dispositivo. | Teste passa. |

### 1.3 – Módulo de Mensageria (Topologia Completa)

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 1.3.1 | Instalar `@golevelup/nestjs-rabbitmq` | Versão travada `9.0.0`. Configurar `RabbitMQModule.forRootAsync()` com exchanges `ordem-servico.exchange`, `ordem-servico.dlx`, `ordem-servico.final-dlx`. | Módulo carrega. |
| 1.3.2 | Declarar topologia no `MessagingTopologyService` | **Filas principais sem TTL**:<br> – `estoque.nova.os` com `x-dead-letter-exchange = ordem-servico.dlx`<br> – `estoque.cancelamento` com `x-dead-letter-exchange = ordem-servico.dlx`<br> **Filas de delay**:<br> – `estoque.nova.os.delay` com `x-message-ttl: 10000`, `x-dead-letter-exchange: ordem-servico.exchange`, `x-dead-letter-routing-key: os.criada`<br> – `estoque.cancelamento.delay` similar, routing key `os.cancelada`<br> **Fila terminal**: `estoque.dlq` (durável) ligada à exchange `ordem-servico.final-dlx`<br> **Bindings das filas principais**:<br> – `estoque.nova.os` → exchange `ordem-servico.exchange` com routing key `os.criada`<br> – `estoque.cancelamento` → exchange `ordem-servico.exchange` com routing key `os.cancelada`<br> **Bindings da DLX para filas de delay**:<br> – `ordem-servico.dlx` → `estoque.nova.os.delay` com routing key `os.criada`<br> – `ordem-servico.dlx` → `estoque.cancelamento.delay` com routing key `os.cancelada` | Filas e bindings corretos no RabbitMQ Management. |
| 1.3.3 | Criar consumidor esqueleto `OrdemServicoCriadaConsumer` | `@RabbitSubscribe` para `os.criada`, fila `estoque.nova.os`. Apenas log e ack. | Mensagem recebida. |
| 1.3.4 | Criar consumidor esqueleto `OrdemServicoCanceladaConsumer` | Similar, `os.cancelada`, fila `estoque.cancelamento`. | Mensagem recebida. |
| 1.3.5 | Configurar publisher para respostas | `EstoquePublisher` com métodos `publishReservado` e `publishIndisponivel`. Publica na exchange `ordem-servico.exchange` com routing keys `estoque.reservado` e `estoque.indisponivel`. | Teste unitário. |
| 1.3.6 | Criar publisher para `EstoqueDisponivelNovamente` | `EstoqueDisponivelNovamentePublisher` com método `publish(ordemServicoId \| null, dispositivos[])`. Routing key `estoque.disponivel`. | Teste unitário. |
| 1.3.7 | Configurar graceful shutdown | `MessagingShutdownService` fecha conexão AMQP. | SIGTERM encerra. |
| 1.3.8 | Teste de integração da topologia | Subir RabbitMQ, publicar mensagem `os.criada`, verificar consumo. | Teste passa. |

### 1.4 – Observabilidade Mínima

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 1.4.1 | Configurar logger estruturado | `nestjs-pino`, `pino`. Copiar `LoggerModule` do `ms-ordem-servico`. | Logs em JSON. |
| 1.4.2 | Expor métricas básicas | `@willsoto/nestjs-prometheus` com `/metrics`. | Métricas padrão expostas. |
| 1.4.3 | Configurar OpenTelemetry SDK (base) | Instalar pacotes mesmas versões do `ms-ordem-servico`. Inicializar `startTracing('ms-estoque')` no `main.ts`. | SDK inicia sem erros. |

---

## Grupo 2 – Domínio de Estoque e Dispositivos (corrigido)

### 2.1 – Entidades, Value Objects e Eventos

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 2.1.1 | Refinar enums | `TipoDispositivo`: `GPS`, `SENSOR_TEMPERATURA`, `CHIP_COMUNICACAO`. `StatusDispositivo`: `DISPONIVEL`, `RESERVADO`, `INSTALADO`, `INATIVO`. | Enums exportados. |
| 2.1.2 | Criar `NumeroSerie` (VO) | Valida formato alfanumérico 10–20 caracteres. Lança `DomainException`. | Testes. |
| 2.1.3 | Criar `Especificacoes` (VO) opcional | Encapsula `Record<string, any>`, imutável. | Testes. |
| 2.1.4 | Criar entidade `Dispositivo` (agregado) | Factory `criar(tipo, numeroSerie, especificacoes?)`. Métodos: `reservar()`, `instalar()`, `liberar()`, `inativar()`. Eventos: `DispositivoReservado`, `DispositivoLiberado`, `DispositivoInstalado`, `DispositivoInativado`. `clearDomainEvents()`. | Testes unitários de transições. |
| 2.1.5 | Criar entidade `Reserva` | Factory `criar(dispositivoId, ordemServicoId, expiracaoEm)`. **Tolerância de 1s na validação** (`expiracaoEm > now() - 1000`). Método `isExpirada()`. | Testes. |
| 2.1.6 | Hierarquia de exceções | `EstoqueException`, `DispositivoNaoEncontradoException`, `DispositivoIndisponivelException`, `ReservaExpiradaException`, `InvalidStateTransitionException`. | Classes exportadas. |
| 2.1.7 | Eventos de domínio | `DispositivoReservado`, `DispositivoLiberado`, `EstoqueDisponivelNovamente` (com `ordemServicoId` e `dispositivosRecuperados`). | Implementam `IDomainEvent`. |
| 2.1.8 | Interface `IDispositivoRepository` (corrigida) | **Método `reservarMultiplos(dispositivosIds, ordemServicoId, expiracaoEm): Promise<Dispositivo[]>`** (atomicidade). | Interface documentada. |
| 2.1.9 | Serviço `VerificarDisponibilidadeService` | `verificar(tiposExigidos): Promise<{ disponivel, dispositivos?, faltantes? }>`. | Teste com mock. |
| 2.1.10 | Entidade `PerfilDispositivo` | Repositório `PerfilDispositivoRepository`. | Tabela criada e populada. |
| 2.1.11 | Testes unitários completos | Cobertura > 90% em entidades, VOs, serviços. | Todos passam. |

### 2.2 – Caso de Uso: Processar OrdemServicoCriada

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 2.2.1 | DTO `ProcessarOsCriadaDto` | Campos: `ordemServicoId`, `clienteId`, `veiculoId`, `perfilMonitoramentoId`. | Validação. |
| 2.2.2 | Serviço `PerfilToDispositivosService` | Busca tipos de dispositivo por perfil usando `PerfilDispositivoRepository`. | Teste. |
| 2.2.3 | `ProcessarOrdemServicoCriadaUseCase` | **Injeta explicitamente `EstoquePublisher`** (não uma interface genérica).<br> 1. Idempotência (chave `PROCESSAR_OS:{id}`).<br> 2. Busca tipos do perfil.<br> 3. Verifica disponibilidade.<br> 4. Se disponível: **chama `reservarMultiplos` (transação única)** com expiração = 30 min. Publica `EstoqueReservado`.<br> 5. Se indisponível: publica `EstoqueIndisponivel`.<br> 6. Marca idempotência. | Teste unitário com mocks. Teste de concorrência: duas OS diferentes tentando reservar o mesmo dispositivo em paralelo – apenas uma sucede. |
| 2.2.4 | Implementar `reservarMultiplos` no repositório | Transação com `SELECT ... FOR UPDATE` em todos os IDs da lista. Se algum dispositivo não estiver disponível, **rollback da transação** e lança exceção. | Teste de integração. |
| 2.2.5 | Integrar use‑case no consumidor | Consumidor (Grupo 3) chamará o use‑case. | Teste de integração. |
| 2.2.6 | Publicar `EstoqueReservado` e `EstoqueIndisponivel` | Usar `EstoquePublisher` (Grupo 1.3.5). | Eventos publicados. |
| 2.2.7 | Testes de integração | Fluxo feliz, indisponibilidade, idempotência, concorrência. | Todos passam. |

### 2.3 – Job de Expiração de Reservas

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 2.3.1 | Criar `LiberarReservasExpiradasJob` | `@Cron('*/5 * * * *')`. Busca reservas expiradas. Para cada: `dispositivo.liberar()`, remove reserva, **publica `EstoqueDisponivelNovamente`** usando `EstoqueDisponivelNovamentePublisher`. | Teste com reserva de 2 segundos (usar `jest.useFakeTimers` ou tolerância). |
| 2.3.2 | Registrar job | Importar `ScheduleModule`. Prover job. | Logs do job aparecem. |
| 2.3.3 | Métrica | `ms_estoque_reservas_expiradas_total` (incrementada no job). | Métrica exposta. |

---

## Grupo 3 – Consumo do Evento OrdemServicoCriada (com RetryHelper unificado)

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 3.1.1 | DTO `OrdemServicoCriadaEventDto` | Campos: `ordemServicoId`, `clienteId`, `veiculoId`, `perfilMonitoramentoId`. | Validação. |
| 3.1.2 | Consumidor `OrdemServicoCriadaConsumer` | `@RabbitSubscribe` com fila `estoque.nova.os`, sem TTL. | Mensagem recebida. |
| 3.1.3 | Validação e chamada ao use‑case | Converte payload, valida, extrai contexto de tracing, chama `ProcessarOrdemServicoCriadaUseCase.execute()`. | Sucesso: ack; erro: captura exceção. |
| 3.1.4 | Idempotência | Verifica `IdempotencyService` antes do use‑case. | Duplicatas ignoradas. |
| 3.1.5 | Tratamento de erros de validação (permanentes) | **Se a exceção for de validação (DTO inválido) ou de recurso não encontrado (perfil não mapeado), chamar `RetryHelper.sendToDlqImmediately()` e depois `ack`.** | Payload inválido → vai direto para DLQ, sem ciclo de retry. |
| 3.1.6 | Tratamento de outros erros (transitórios) | Para outros erros, usar `RetryHelper.handleFailureTransient(rawMessage, error, routingKey)`, que retorna `true` se deve `ack` (após 3 tentativas) ou `false` para `nack(false)`. | Teste de resiliência: 3 falhas consecutivas → DLQ; 2 falhas → delay. |
| 3.1.7 | Métricas | `ms_estoque_eventos_recebidos_total{evento="os.criada", resultado}` e histograma `ms_estoque_processamento_os_criada_seconds`. | Incrementadas. |
| 3.1.8 | Tracing | Extrair `traceparent`, criar span `CONSUMER`, atributos `ordem_servico.id`, `perfil_monitoramento.id`. | Traces completas. |
| 3.1.9 | Testes de integração | Fluxo feliz, indisponibilidade, idempotência, DLQ (erros permanentes e transitórios). | Todos passam. |
| 3.1.10 | Documentar DLQ | Referenciar playbook do Grupo 6. | Documento acessível. |

---

## Grupo 4 – Consumo de OrdemServicoCancelada e Liberação

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 4.1.1 | DTO `OrdemServicoCanceladaEventDto` | Campo `ordemServicoId`. | Validação. |
| 4.1.2 | Consumidor `OrdemServicoCanceladaConsumer` | Fila `estoque.cancelamento`. | Mensagem recebida. |
| 4.1.3 | Serviço de domínio `LiberarReservasPorOrdemServico` | Busca reservas ativas da OS, chama `dispositivo.liberar()`, remove reservas, retorna lista de dispositivos liberados. | Teste unitário. |
| 4.1.4 | Caso de uso `LiberarReservasPorCancelamentoUseCase` | **Injeta `EstoqueDisponivelNovamentePublisher`**.<br> Idempotência → liberação → publica evento. | Teste unitário. |
| 4.1.5 | Integrar use‑case no consumidor | Chama use‑case. Em caso de exceção: se erro de validação, enviar diretamente para DLQ (`sendToDlqImmediately`); caso contrário, usar `RetryHelper.handleFailureTransient`. | Teste de integração. |
| 4.1.6 | Idempotência | Chave `cancelamento:{ordemServicoId}`. | Duplicatas ignoradas. |
| 4.1.7 | Publicar `EstoqueDisponivelNovamente` | Sempre que dispositivos forem liberados. | Evento publicado. |
| 4.1.8 | Métricas e tracing | Métricas: `ms_estoque_eventos_recebidos_total{evento="os.cancelada"}`, `ms_estoque_reservas_liberadas_total`, histograma. Spans com `ordem_servico.id`. | Métricas e traces. |
| 4.1.9 | Testes de integração | Cancelamento com/sem reservas, duplicação, falha de banco. | Todos passam. |
| 4.1.10 | Documentação | Playbook atualizado com fluxo de cancelamento. | Documento atualizado. |

---

## Grupo 5 – Publicação de EstoqueDisponivelNovamente

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 5.1.1 | DTO `EstoqueDisponivelNovamenteEvent` | `ordemServicoId` (UUID, opcional), `dispositivosDisponiveis: string[]`. | Validação. |
| 5.1.2 | Publisher `EstoqueDisponivelNovamentePublisher` | Injetar `AmqpConnection`. Método `publish(ordemServicoId \| null, dispositivos[])`. Routing key `estoque.disponivel`. | Teste unitário. |
| 5.1.3 | Integrar nos fluxos | - Job de expiração (Grupo 2.3)<br> - Cancelamento (Grupo 4)<br> - **Publicação sempre após commit** (usar `afterCommit` ou callback pós-transação). | Testes de integração validam. |
| 5.1.4 | Publicar na criação de dispositivos via API (Grupo 7) | `POST /dispositivos` → publicar com `ordemServicoId = null`. | Evento publicado. |
| 5.1.5 | Rate limiting/debounce (opcional) | Agrupar por OS (uma mensagem por OS com lista). MVP: publicar individuais aceitável. | Teste de carga. |
| 5.1.6 | Métricas e tracing | Contador `ms_estoque_disponibilidade_eventos_publicados_total`. Span `PRODUCER`. | Métricas e traces. |
| 5.1.7 | Documentar cenários | Cancelamento, expiração, adição manual. | README atualizado. |

---

## Grupo 6 – Resiliência e DLQ (Unificado, com suporte a erros permanentes)

**Este grupo fornece o `RetryHelper` com dois métodos principais.**

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 6.1.1 | Criar utilitário `RetryHelper` | Em `infrastructure/messaging/retry-helper.ts`:<br> - `sendToDlqImmediately(amqpConnection, originalMessage, error, routingKey): Promise<void>` – publica na exchange `ordem-servico.final-dlx`, routing key `estoque.dlq`. Usado para erros permanentes.<br> - `handleFailureTransient(rawMessage, error, routingKey): Promise<boolean>` – extrai `x-death`, filtra pela fila atual (`estoque.nova.os` ou `estoque.cancelamento`). Se `tentativas >= 3`, publica na DLQ terminal e retorna `true`; se `<3`, retorna `false`.<br> - **Implementar leitura da variável `ESTOQUE_SIMULAR_FALHA`**: se `'true'`, sempre lançar `new Error('Falha simulada')` antes de qualquer lógica, forçando entrada no fluxo de retry/DLQ. | Testes unitários com simulação de 2 e 3 falhas, e com erro de validação simulado. |
| 6.1.2 | Integrar helper nos consumidores | Nos consumidores (Grupo 3 e 4):<br> - Se erro for de validação ou recurso inexistente → chamar `sendToDlqImmediately` e depois `ack`.<br> - Caso contrário, `const shouldAck = await RetryHelper.handleFailureTransient(...);` e então `ack` (se true) ou `nack(false)` (se false). | Teste de resiliência: 3 falhas → DLQ; 2 falhas → delay; erro de validação → DLQ imediata. |
| 6.1.3 | Documentar playbook | Criar `DLQ_PLAYBOOK.md` com inspeção, reprocessamento (resetar `x-death`), alertas. | Documento acessível. |
| 6.1.4 | Script de reinjeção manual (opcional) | `scripts/reinject-dlq.ts` – consome mensagens da DLQ e publica na exchange original com opção `--clean-xdeath`. | Script executável. |
| 6.1.5 | Teste de resiliência completo | Forçar 3 falhas, verificar mensagem na DLQ, reinjetar e processar. | Teste passa. |

---

## Grupo 7 – API REST de Consulta e Administração

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 7.1.1 | Criar `DispositivoController` | Prefixo `/dispositivos`. `@UseGuards(AuthGuard('jwt'))`. | Controlador registrado. |
| 7.1.2 | `GET /dispositivos` | Listagem com filtros `tipo[]`, `status[]`, paginação. Qualquer usuário autenticado. | Teste e2e. |
| 7.1.3 | `GET /dispositivos/disponiveis` (acesso interno) | Apenas token com `clientId='ms-ordem-servico'` ou `role='service'`. Chama `VerificarDisponibilidadeService`. | Teste: token service → 200; token comum → 403. |
| 7.1.4 | `GET /dispositivos/:id` | Detalhe do dispositivo. | 200 ou 404. |
| 7.1.5 | `POST /dispositivos` (admin) | Apenas `role='admin'`. DTO com `tipo`, `numeroSerie`, `especificacoes`. Verifica duplicidade (409). Persiste e publica `EstoqueDisponivelNovamente` com `ordemServicoId = null`. | Admin → 201; não‑admin → 403; duplicado → 409. |
| 7.1.6 | `PATCH /dispositivos/:id/instalar` (admin) | Transição `RESERVADO` → `INSTALADO`. Não publica disponibilidade. | Dispositivo reservado → instalado. |
| 7.1.7 | `PATCH /dispositivos/:id/inativar` (admin) | Transição para `INATIVO`. Não permitido se `RESERVADO`. | Disponível → inativo; reservado → 409. |
| 7.1.8 | Criar `ReservaController` | Prefixo `/reservas`. Somente admin. | Controlador registrado. |
| 7.1.9 | `GET /reservas` | Listar reservas, opcionalmente filtrar por `ordemServicoId`. | Admin → lista; usuário comum → 403. |
| 7.1.10 | `DELETE /reservas/:id` (admin) | Cancela reserva manualmente: `dispositivo.liberar()`, remove reserva, publica `EstoqueDisponivelNovamente`. | Reserva removida, dispositivo disponível, evento publicado. |
| 7.1.11 | DTOs e validação | `CriarDispositivoDto`, `FiltroDispositivoDto`, `FiltroReservaDto` com `class-validator`. | 400 em campos inválidos. |
| 7.1.12 | Documentação Swagger | `@ApiOperation`, `@ApiResponse`, `@ApiBearerAuth`. | `/api` documenta. |
| 7.1.13 | Autorização baseada em papéis e token de serviço | Guards: `AdminGuard` (`role=admin`), `ServiceGuard` (`clientId='ms-ordem-servico'`). **Documentar integração:** <br> - O `ms-ordem-servico` deve compartilhar o mesmo `JWT_SECRET`.<br> - O `ms-ordem-servico` deve possuir um endpoint `/auth/service-token` que retorna um token JWT com as claims `clientId='ms-ordem-servico'` e `role='service'`.<br> - No ambiente de desenvolvimento, pode-se usar um token fixo configurado via variável de ambiente `SERVICE_TOKEN`. | Tokens distintos: admin full, service apenas disponibilidade. |
| 7.1.14 | Filtro global de exceções de domínio | Criar `DomainExceptionFilter` mapeando exceções para HTTP (409, 404, 422). | Exceções retornam status adequados. |
| 7.1.15 | Testes e2e completos | Cobertura de todos os endpoints, autorização, paginação, validação. | Todos passam. |
| 7.1.16 | Métricas da API | Contador `ms_estoque_api_requests_total{method, endpoint, status}` via interceptor. | Métricas expostas. |

---

## Grupo 8 – Observabilidade (sem alterações)

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 8.1.1 | Instalar OpenTelemetry | Mesmas versões do `ms-ordem-servico`. | Dependências corretas. |
| 8.1.2 | Criar `tracing.ts` | `startTracing('ms-estoque')`, exporter OTLP, instrumentações HTTP, Express, TypeORM, Pino. | SDK inicia. |
| 8.1.3 | Inicializar tracing no `main.ts` | Antes de qualquer importação do NestJS. | Log de inicialização. |
| 8.1.4 | Criar `TracingService` | Copiar do `ms-ordem-servico`. | Serviço injetável. |
| 8.1.5 | Spans `CONSUMER` nos consumidores | Extrair contexto dos headers, criar span com `SpanKind.CONSUMER`. | Traces completas. |
| 8.1.6 | Spans `PRODUCER` nos publishers | Injetar `traceparent` nos headers. | Mensagens com headers de tracing. |
| 8.1.7 | Atributos de negócio | Adicionar `ordem_servico.id`, `perfil_monitoramento.id`, `dispositivos_afetados`. | Filtros no Jaeger. |
| 8.1.8 | Idempotência nos spans | Adicionar `idempotent_skip = true` e `idempotent_key` quando duplicado. | Spans marcados. |
| 8.1.9 | Teste de tracing ponta a ponta | Ambiente completo (Jaeger, RabbitMQ, PostgreSQL). | Trace completa visível. |
| 8.2.1 | Configurar Pino com `nestjs-pino` | Logs estruturados. | Logs em JSON. |
| 8.2.2 | Substituir logger padrão | `app.useLogger(app.get(Logger))`. | Logs do Nest via Pino. |
| 8.2.3 | Injetar logger em consumidores, use‑cases | Substituir `console.log`. | Logs com `trace_id`. |
| 8.2.4 | Teste de correlação de logs | Reutilizar `correlation-context.spec.ts`. | Teste automatizado passa. |
| 8.3.1 | Exportador Prometheus | `@willsoto/nestjs-prometheus`. | `/metrics` exposto. |
| 8.3.2 | Criar `MetricService` com prefixo `ms_estoque_` | Copiar do `ms-ordem-servico`, ajustar prefixo. | Serviço injetável. |
| 8.3.3 | Contadores de eventos | `ms_estoque_eventos_recebidos_total{evento, resultado}`, `ms_estoque_eventos_publicados_total{evento}`. | Incrementados. |
| 8.3.4 | Gauge de dispositivos | `ms_estoque_dispositivos_total{status, tipo}`. Atualizar via `@Cron('*/30 * * * *')`. | Gauge reflete banco. |
| 8.3.5 | Histograma de processamento | `ms_estoque_processamento_os_criada_seconds`. | Percentis no Prometheus. |
| 8.3.6 | Gauge da DLQ terminal | `ms_estoque_dlq_terminal_messages_total`. Atualizar via `@Cron('*/30 * * * *')` consultando a fila `estoque.dlq` via API do RabbitMQ (HTTP). | Métrica reflete contagem real. |
| 8.3.7 | Dashboards Grafana | Provisionar `estoque.json` com painéis para métricas. | Dashboards importados. |
| 8.3.8 | Alertas | DLQ >5 por 5min, taxa de eventos zero, estoque baixo (<5 disponíveis). | Alertas disparados. |
| 8.3.9 | Testes e2e de métricas | Publicar mensagem, verificar contadores no `/metrics`. | Testes passam. |

---

## Grupo 9 – Testes e Simulação

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 9.1.1 | Configurar Testcontainers | `test/integration/setup.ts` com containers PostgreSQL e RabbitMQ (Redis removido). | `npm run test:integration` sobe e derruba. |
| 9.1.2 | Teste fluxo feliz | Publicar `os.criada`, verificar reservas e `EstoqueReservado`. | Passa. |
| 9.1.3 | Teste indisponibilidade | Publicar `os.criada` sem dispositivos. Verificar `EstoqueIndisponivel`. | Passa. |
| 9.1.4 | Teste cancelamento | Criar reservas, publicar `os.cancelada`, verificar liberação e `EstoqueDisponivelNovamente`. | Passa. |
| 9.1.5 | Teste concorrência | Duas promessas reservando mesmo dispositivo. Apenas uma sucede (usar `reservarMultiplos`). | Passa. |
| 9.1.6 | Teste resiliência (DLQ) | Forçar falha 3 vezes (usando `ESTOQUE_SIMULAR_FALHA=true`), verificar mensagem na `estoque.dlq`. | Passa. |
| 9.1.7 | Teste idempotência | Duas mensagens `os.criada` com mesmo ID. Apenas uma reserva. | Passa. |
| 9.1.8 | Teste expiração de reserva | Criar reserva com expiração curta. Forçar execução do job. Verificar liberação e evento. | Passa. |
| 9.1.9 | Teste criação de dispositivo via API | `POST /dispositivos` com admin. Verificar evento `EstoqueDisponivelNovamente` com `ordemServicoId = null`. | Passa. |
| 9.1.10 | Automação no CI | Script `test:integration` no pipeline. | CI executa. |
| 9.2.1 | Obter contratos Pact do `ms-ordem-servico` | Copiar arquivos `.pact` para `pacts/`. | Arquivos presentes. |
| 9.2.2 | Provider test `EstoqueReservado` | `test/contracts/estoque-reservado.provider.spec.ts`. Estado "dispositivos disponíveis". | Provider test passa. |
| 9.2.3 | Provider test `EstoqueIndisponivel` | Estado "nenhum dispositivo disponível". | Passa. |
| 9.2.4 | Execução no CI | `npm run test:pact`. Falha quebra build. | Integração contínua. |
| 9.3.1 | Script k6 para carga | `scripts/k6/estoque-carga.js` publica `os.criada` no RabbitMQ (100 OS/s, 30s). | Relatório com p95, taxa de erro. |
| 9.3.2 | Script k6 para cancelamento em massa | Publica `os.cancelada` para OS previamente reservadas. | Liberação rápida. |
| 9.3.3 | Monitorar métricas | Exportar para Prometheus, verificar no Grafana se `ms_estoque_*` aumentam e p95 < 500ms. | Dashboard reflete carga. |
| 9.3.4 | Documentar execução | Instruções no `README.md`. | Desenvolvedor consegue rodar. |
| 9.4.1 | Script de simulação de criação de OS | `scripts/simular-contratacoes.js` (Node.js, `amqplib`). Parâmetros: `--count`, `--interval`, `--indisponivel`. | Script funcional. |
| 9.4.2 | Script de simulação de cancelamento | Lê IDs de OS do arquivo de saída, publica `os.cancelada`. | Liberação confirmada. |
| 9.4.3 | Injeção de falhas (DLQ) | **Implementada via `ESTOQUE_SIMULAR_FALHA`** no `RetryHelper` (Grupo 6). | Mensagens vão para DLQ. |
| 9.4.4 | Documentar scripts | README com dependências e execução. | Documentação clara. |
| 9.5.1 | Garantir cobertura > 85% | `npm run test:cov`. | Cobertura mínima. |
| 9.5.2 | Testes de concorrência no repositório | `Promise.all` com múltiplas reservas, `--runInBand`. | Apenas uma sucede. |
| 9.5.3 | Testes com mock do RabbitMQ | Usar `@golevelup/nestjs-rabbitmq` mockado. | Testes rápidos. |

---

## Grupo 10 – Infraestrutura e Deploy

| ID | Tarefa | Descrição | Verificação |
|----|--------|-----------|--------------|
| 10.1.1 | Dockerfile multi‑estágio | `node:20-alpine`, build e produção. | Imagem < 200 MB. |
| 10.1.2 | `.dockerignore` | Excluir `node_modules`, `dist`, `.git`, `test`, etc. | Contexto reduzido. |
| 10.1.3 | `docker-compose.yml` | Serviços: `ms-estoque` (porta 3001), postgres, rabbitmq, jaeger, prometheus, grafana. (Redis removido.) | `docker compose up` sobe todos. |
| 10.1.4 | Variáveis de ambiente | `.env.example` com `PORT=3001`, `DATABASE_URL`, `RABBITMQ_URL`, `JWT_SECRET`, `OTEL_EXPORTER_OTLP_ENDPOINT`. | Conexões estabelecidas. |
| 10.1.5 | Script `dev:docker` | `package.json` → `"dev:docker": "docker compose up --build"`. | `npm run dev:docker` sobe ambiente. |
| 10.2.1 | GitHub Actions workflow | `.github/workflows/ci.yml` para `push` e `pull_request`. | Workflow aparece. |
| 10.2.2 | Job: lint e testes unitários | `npm ci`, `npm run lint`, `npm run test:cov`. | Bloqueia merge. |
| 10.2.3 | Job: testes de integração | Usar Testcontainers (PostgreSQL + RabbitMQ). | Passam. |
| 10.2.4 | Job: testes de contrato (Pact) | `npm run test:pact`. | Contratos válidos. |
| 10.2.5 | Job: build e push da imagem Docker | Login GHCR, tags `latest` e `${{ github.sha }}`. | Imagem publicada. |
| 10.2.6 | Cache de dependências | `actions/cache` para `node_modules`, cache BuildKit. | Builds mais rápidos. |
| 10.2.7 | Job: deploy em staging (manual) | `workflow_dispatch`, autentica via OIDC na AWS, atualiza ECS. | Imagem implantada. |
| 10.2.8 | Documentar pipeline | Badges, explicação, deploy manual. | README atualizado. |
| 10.3.1 | Task definition ECS Fargate | Health check nativo: `["CMD-SHELL", "node -e \"require('http').get('http://localhost:3001/health/ready', r => process.exit(r.statusCode === 200 ? 0 : 1))\" "]`. | Health check funciona. |
| 10.3.2 | ALB | Target group porta 3001, health check `/health/ready`. | ALB roteia tráfego. |
| 10.3.3 | Secrets Manager | Secrets: `DATABASE_URL`, `RABBITMQ_URL`, `JWT_SECRET`, `OTEL_EXPORTER_OTLP_ENDPOINT`. | Variáveis não expostas. |
| 10.3.4 | Auto‑scaling (opcional) | Baseado em CPU/mensagens, mínimo 1 máximo 3. | Escala sob carga. |
| 10.3.5 | Integração com `ms-ordem-servico` | Mesma VPC, security groups. | Comunicação funcional. |
| 10.3.6 | Documentar deploy | Procedimento no README, OIDC, script auxiliar. | Documentação clara. |
| 10.3.7 | Logs no CloudWatch | Driver `awslogs` configurado. | Logs visíveis. |

---

## ✅ Resumo das principais correções implementadas

| Item | Correção |
|------|----------|
| **Atomicidade da reserva** | Método `reservarMultiplos` no repositório (Grupo 1.2.7, 2.2.3, 2.2.4). |
| **RetryHelper com suporte a erros permanentes** | Dois métodos: `sendToDlqImmediately` e `handleFailureTransient` (Grupo 6). |
| **Tratamento de erros de validação nos consumidores** | Capturar exceções de validação e enviar diretamente para DLQ (Grupo 3.1.5, 4.1.5). |
| **Token de serviço** | Documentação da integração e compartilhamento de `JWT_SECRET` (Grupo 7.1.13). |
| **Remoção de Redis** | Não utilizado no `ms-estoque`; removido dos testes e do compose. |

**Este planejamento está consistente e pronto para implementação.**

---

## Análise Final – Nenhuma Contradição Remanescente

Após revisão exaustiva da **versão final corrigida** do planejamento, não foram identificadas contradições lógicas, dependências cíclicas ou especificações conflitantes. O plano está consistente e pronto para implementação.

No entanto, como especialista, destaco **três pontos de atenção** que não chegam a ser contradições, mas merecem cuidado na execução:

---

### 1. Dependência externa não resolvida – token de serviço

**Onde:** Grupo 7.1.13

**Problema:**
O `ms-estoque` exige que o `ms-ordem-servico` forneça um token JWT com as claims `clientId='ms-ordem-servico'` e `role='service'` para acessar o endpoint `/dispositivos/disponiveis`. O planejamento não especifica como esse token será obtido (ex.: endpoint `/auth/service-token` no `ms-ordem-servico`).

**Impacto:**
Baixo – pode ser resolvido com documentação e acordos entre as equipes.

**Recomendação:**
Adicionar ao `README.md` do `ms-estoque` a instrução de que o `ms-ordem-servico` deve compartilhar o mesmo `JWT_SECRET` e implementar um endpoint de Client Credentials. Para ambiente de desenvolvimento, pode ser usado um token fixo configurável via variável `SERVICE_TOKEN`.

---

### 2. Atualização da métrica da DLQ terminal via API do RabbitMQ

**Onde:** Grupo 8.3.6

**Problema:**
A métrica `ms_estoque_dlq_terminal_messages_total` é atualizada via `@Cron` consultando a fila `estoque.dlq` usando a API HTTP do RabbitMQ. Não estão especificadas as credenciais, URL e tratamento de falhas da API.

**Impacto:**
Médio – a métrica pode não ser atualizada se a API não estiver acessível ou configurada.

**Recomendação:**
Adicionar ao `MessagingTopologyService` ou a um serviço dedicado a configuração da URL e credenciais via variáveis de ambiente (`RABBITMQ_MANAGEMENT_URL`, `RABBITMQ_USER`, `RABBITMQ_PASSWORD`). Tratar erros de conexão com logs e manter o último valor conhecido.

---

### 3. Contagem de tentativas no `RetryHelper` – comportamento sutil

**Onde:** Grupo 6.1.1 – `handleFailureTransient`

**Problema:**
O método inspeciona o header `x-death` **antes** de rejeitar a mensagem. O `x-death` contém o histórico de tentativas anteriores. Para uma mensagem que está na sua primeira tentativa (nunca falhou), `x-death` é `undefined` ou vazio – correto. Após a primeira falha, a mensagem é rejeitada, vai para a DLX, ganha uma entrada `x-death` e retorna. Na segunda vez que o consumidor a recebe, `x-death.length === 1`. O `handleFailureTransient` interpreta isso como "já houve 1 falha" – e decide se deve ir para DLQ quando `>=3`. Portanto, a lógica está correta. O ponto de atenção é a **interpretação do limite**: `>=3` significa que após 3 falhas (ou seja, na 4ª tentativa) a mensagem vai para DLQ. Isso atende ao requisito de "3 tentativas" (a 3ª falha é a última que gera o envio para DLQ). A documentação deve deixar claro esse comportamento.

**Recomendação:**
Adicionar um comentário no código do helper explicando que `x-death.length` representa o número de falhas anteriores, e que o limite é `>= maxRetries` (onde `maxRetries = 3`).

---

## ✅ Conclusão

O planejamento está **consistente, completo e livre de contradições**. As ressalvas apontadas são operacionais e podem ser tratadas durante a implementação ou com documentação complementar. Recomenda-se avançar para a fase de codificação seguindo a ordem sugerida dos grupos.
