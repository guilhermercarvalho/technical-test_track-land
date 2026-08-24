# Planejamento Spec‑Driven — Microsserviço de Estoque de Ativos (ms-estoque)

Este documento descreve as especificações necessárias para implementar o serviço de estoque que se integra ao `ms-ordem-servico`. Ele consome eventos de criação de OS, verifica disponibilidade de dispositivos (GPS, sensores, chips) e publica respostas (`EstoqueReservado` / `EstoqueIndisponivel`). Além disso, gerencia reservas, liberações e pode notificar quando dispositivos se tornam disponíveis novamente.

Cada especificação pode ser transformada em tarefas atômicas e executada de forma isolada, mas sempre tendo o horizonte completo em mente.

---

## Grupo 1 – Fundação do Projeto e Configuração

**Propósito:** Criar o esqueleto do serviço com configuração base, conexões com PostgreSQL e RabbitMQ, health checks e graceful shutdown.

**Escopo:**
- Inicializar projeto NestJS (TypeScript, ESLint, Prettier) – mesma stack do `ms-ordem-servico`.
- Estrutura de pastas: `domain`, `application`, `infrastructure` (Clean Architecture).
- Configuração de variáveis de ambiente (porta, `DATABASE_URL`, `RABBITMQ_URL`, etc.).
- Módulo de banco de dados (TypeORM, PostgreSQL) com entidades `Dispositivo` e `Reserva`.
- Módulo de mensageria (`@golevelup/nestjs-rabbitmq`), configurado para consumir da fila `estoque.nova.os` e publicar nas exchanges do `ms-ordem-servico`.
- Health checks: `/health/live` e `/health/ready` (PostgreSQL, RabbitMQ).
- Graceful shutdown (fechar conexões ao receber `SIGTERM`).

**Dependências:** Nenhuma.

**Critérios de aceitação:**
- `npm run start:dev` sobe sem erros.
- Conecta ao PostgreSQL e RabbitMQ (logs de sucesso).
- Endpoints `/health/ready` retornam 200 quando dependências estão prontas.
- Ao enviar `SIGTERM`, conexões são fechadas ordenadamente.

---

## Grupo 2 – Domínio de Estoque e Dispositivos

**Propósito:** Modelar as entidades, value objects e regras de negócio do estoque de ativos (dispositivos).

**Escopo:**
- Entidade `Dispositivo`: id (UUID), tipo (enum: `GPS`, `SENSOR_TEMPERATURA`, `CHIP_COMUNICACAO`), número de série, status (`DISPONIVEL`, `RESERVADO`, `INSTALADO`, `INATIVO`), especificações técnicas (JSON).
- Value objects: `TipoDispositivo`, `NumeroSerie`, `Especificacoes`.
- Entidade `Reserva`: id, dispositivoId, ordemServicoId, dataReserva, expiraEm (timestamp).
- Regras de negócio:
  - Um dispositivo só pode ser reservado se estiver `DISPONIVEL`.
  - Reserva tem tempo de expiração (ex.: 30 minutos) – pode ser implementado por um job futuro.
  - Ao cancelar uma OS, a reserva deve ser liberada (dispositivo volta a `DISPONIVEL`).
- Eventos de domínio: `DispositivoReservado`, `DispositivoLiberado`, `EstoqueDisponivelNovamente` (quando um dispositivo volta ao estoque após instalação ou liberação).
- Serviço de domínio `VerificarDisponibilidadeService`: dado um conjunto de tipos de sensores exigidos por um perfil, retorna lista de dispositivos disponíveis ou dispositivos faltantes.

**Dependências:** Grupo 1.

**Critérios de aceitação:**
- Testes unitários cobrem todas as regras de negócio.
- `VerificarDisponibilidadeService` retorna dispositivos disponíveis quando existem, caso contrário lista os tipos faltantes.

---

## Grupo 3 – Consumo do Evento `OrdemServicoCriada`

**Propósito:** Implementar o consumidor que recebe eventos do `ms-ordem-servico`, verifica disponibilidade e publica a resposta apropriada.

**Escopo:**
- Consumer `OrdemServicoCriadaConsumer` inscrito na fila `estoque.nova.os` (routing key `os.criada`).
- Validação do payload (schema usando `class-validator`).
- Chamada ao `VerificarDisponibilidadeService`.
- Se todos os dispositivos necessários estão disponíveis:
  - Criar uma `Reserva` para cada dispositivo, marcando-os como `RESERVADO`.
  - Publicar evento `EstoqueReservado` na exchange `ordem-servico.exchange` com routing key `estoque.reservado`.
- Se faltam dispositivos:
  - Publicar evento `EstoqueIndisponivel` com a lista de dispositivos faltantes.
- Idempotência: usar o `ordemServicoId` como chave para evitar processamento duplicado (tabela `idempotency_keys`).
- Tratamento de erros e retry:
  - Falhas temporárias (ex.: DB indisponível) → `nack` com `requeue: false` + DLQ com TTL (10s) por até 3 tentativas.
  - Erros permanentes → `nack` sem reenfileirar + log + métrica.
- **Decisão**: Não atualizamos a OS diretamente; publicamos eventos e o `ms-ordem-servico` gerencia seu estado.

**Dependências:** Grupo 2, Grupo 1.

**Critérios de aceitação:**
- Consumidor processa mensagem, reserva dispositivos e publica evento correto.
- Testes de integração com RabbitMQ real validam fluxos feliz e de indisponibilidade.
- Idempotência impede duplicação.

---

## Grupo 4 – Consumo de `OrdemServicoCancelada` e Liberação de Reservas

**Propósito:** Ao receber evento de cancelamento da OS, liberar as reservas associadas, retornando os dispositivos ao estado `DISPONIVEL`.

**Escopo:**
- Consumer `OrdemServicoCanceladaConsumer` inscrito na fila `estoque.cancelamento` (routing key `os.cancelada`).
- Buscar todas as reservas ativas para a `ordemServicoId`.
- Para cada reserva: atualizar o dispositivo para `DISPONIVEL` e remover a reserva (ou marcar como `LIBERADA`).
- Publicar evento `DispositivoLiberado` (opcional, para auditoria).
- Idempotência (já tratada pelo evento de cancelamento, mas é seguro reaplicar).

**Dependências:** Grupo 2, Grupo 3.

**Critérios de aceitação:**
- Ao receber `OrdemServicoCancelada`, os dispositivos reservados voltam ao estoque.
- Teste de integração: criar OS, reservar, cancelar → dispositivos disponíveis novamente.

---

## Grupo 5 – Re‑verificação e Publicação de `EstoqueDisponivelNovamente`

**Propósito:** Quando dispositivos voltam ao estoque (após liberação ou instalação), notificar o `ms-ordem-servico` para que OS pendentes possam ser realocadas.

**Escopo:**
- Evento de domínio `EstoqueDisponivelNovamente` publicando na exchange `ordem-servico.exchange` com routing key `estoque.disponivel`.
- Gatilhos:
  - Após liberação de reserva (Group 4) – se a OS correspondente ainda estiver pendente, publicar evento.
  - Opcional: Job que varre reservas expiradas (mais de 30 min) e as libera, publicando o evento.
- O `ms-ordem-servico` consome este evento e agenda a re‑verificação (já implementado no `EstoqueReverificacaoJob`).

**Dependências:** Grupo 4.

**Critérios de aceitação:**
- Quando um dispositivo fica disponível, o evento é publicado.
- Teste de integração: OS pendente recebe o evento e é realocada.

---

## Grupo 6 – Resiliência e DLQ (Dead Letter Queue)

**Propósito:** Garantir que mensagens que falham repetidamente sejam movidas para uma DLQ terminal, com monitoramento e procedimento de reprocessamento.

**Escopo:**
- Configurar fila `estoque.nova.os` com `x-dead-letter-exchange = ordem-servico.dlx` e `x-message-ttl = 10000` (10s).
- No consumidor, após 3 falhas (contadas via header `x-death` filtrado pela fila), mover para fila terminal `estoque.dlq.terminal`.
- Criar métrica `dlq_terminal_messages_total` (contador) e painel no Grafana.
- Documentar playbook de inspeção e reprocessamento manual (pode usar script para republish na fila original, resetando `x-death`).

**Dependências:** Grupo 3.

**Critérios de aceitação:**
- Após 3 falhas consecutivas, a mensagem vai para a DLQ terminal.
- Alerta é disparado se mensagens acumularem na fila terminal.

---

## Grupo 7 – API REST de Consulta e Administração

**Propósito:** Expor endpoints para consultar disponibilidade de dispositivos, listar reservas e, eventualmente, permitir ações administrativas (reabastecimento, inativação).

**Escopo:**
- `GET /dispositivos?tipo=...&status=...` – listar dispositivos.
- `GET /dispositivos/disponiveis?tipos[]=GPS&tipos[]=TEMPERATURA` – consultar disponibilidade para um conjunto de tipos.
- `POST /dispositivos/abastecer` – adicionar novos dispositivos ao estoque (admin).
- `PATCH /dispositivos/:id/inativar` – marcar dispositivo como inativo.
- Autenticação JWT (reutilizar o mesmo `AuthModule` do `ms-ordem-servico` ou ter um próprio). Apenas usuários administrativos podem modificar.
- Documentação Swagger.

**Dependências:** Grupo 2.

**Critérios de aceitação:**
- Endpoints protegidos por autenticação.
- Testes e2e validam permissões e respostas.

---

## Grupo 8 – Observabilidade (OpenTelemetry, Logs, Métricas)

**Propósito:** Instrumentar o serviço para tracing distribuído, logs estruturados e métricas de negócio.

**Escopo:**
- Configurar OpenTelemetry SDK (mesmo padrão do `ms-ordem-servico`), exportando traces para Jaeger.
- Propagação de contexto RabbitMQ (injetar/extrair `traceparent` nos headers).
- Spans manuais para:
  - Consumo de `OrdemServicoCriada` (span `CONSUMER`).
  - Verificação de disponibilidade.
  - Publicação de eventos de resposta (`PRODUCER`).
- Logs estruturados com Pino + `trace_id`/`span_id`.
- Métricas Prometheus (`prom-client`):
  - `estoque_dispositivos_total{status}` – gauge.
  - `estoque_reservas_ativas_total` – gauge.
  - `estoque_verificacao_duracao_seconds` – histograma.
  - Contadores de eventos publicados (`estoque_reservado_total`, `estoque_indisponivel_total`).
- Dashboard no Grafana com as métricas.

**Dependências:** Grupos 3, 4, 5.

**Critérios de aceitação:**
- Traces completas desde o consumo até a publicação, visíveis no Jaeger.
- Logs com `trace_id` em toda a cadeia.
- Métricas disponíveis no endpoint `/metrics` e no Grafana.

---

## Grupo 9 – Testes e Simulação

**Propósito:** Testar o serviço isoladamente e em conjunto com o `ms-ordem-servico`.

**Escopo:**
- Testes unitários (Jest) para domínio, serviços, consumidores.
- Testes de integração com containers (PostgreSQL, RabbitMQ) para validar:
  - Fluxo de reserva e resposta.
  - Fluxo de indisponibilidade.
  - Liberação de reservas ao cancelar OS.
  - Comportamento de DLQ após falhas.
- Testes de contrato (Pact) para os eventos publicados (`EstoqueReservado`, `EstoqueIndisponivel`, `EstoqueDisponivelNovamente`) – como provedor.
- Script de carga simples (k6) para simular consumo de eventos e medir latência.

**Dependências:** Todos os grupos anteriores.

**Critérios de aceitação:**
- Testes de integração passam em pipeline CI.
- Pact verifica que os eventos estão de acordo com o contrato definido no `ms-ordem-servico`.

---

## Grupo 10 – Infraestrutura e Deploy

**Propósito:** Empacotar o serviço em Docker e preparar para execução na AWS (ECS) de forma similar ao `ms-ordem-servico`.

**Escopo:**
- Dockerfile multi‑estágio (node:20-alpine).
- Docker Compose para desenvolvimento local (com PostgreSQL, RabbitMQ, Jaeger, Grafana).
- Pipeline CI/CD (GitHub Actions): lint, testes, build, push da imagem.
- Deploy opcional em ECS Fargate com task definition, health check nativo (sem `curl`), Application Load Balancer, Secrets Manager.
- Documentação de variáveis de ambiente e procedimentos de deploy.

**Dependências:** Grupo 1, Grupo 8.

**Critérios de aceitação:**
- `docker compose up` sobe o serviço e suas dependências.
- Health check funciona (Node.js nativo).
- Pipeline publica imagem no ECR/GHCR.

---

## Ordem recomendada de execução

1. **Grupo 1** – Fundação e conectividade.
2. **Grupo 2** – Domínio e regras de negócio (independente de mensageria).
3. **Grupo 3** – Consumo do evento `OrdemServicoCriada` (core do fluxo).
4. **Grupo 4** – Consumo de cancelamento e liberação.
5. **Grupo 5** – Publicação de `EstoqueDisponivelNovamente`.
6. **Grupo 6** – Resiliência e DLQ.
7. **Grupo 7** – API REST (pode ser paralelo ao 6).
8. **Grupo 8** – Observabilidade.
9. **Grupo 9** – Testes e simulação (paralelo aos anteriores).
10. **Grupo 10** – Infraestrutura e deploy.

---

Com esse planejamento, o `ms-estoque` evolui de forma incremental, entregando valor desde o primeiro grupo (conexões básicas) até um serviço completo, resiliente e observável, seguindo as mesmas práticas do `ms-ordem-servico`. Quando estiver pronto, os dois microsserviços juntos formarão um sistema integrado de ordens de serviço com alocação de ativos.
