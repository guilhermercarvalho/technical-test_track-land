# ms-ordem-servico — Microsserviço de Ordens de Serviço (Track Land)

Projeto prático desenvolvido para demonstrar competências exigidas na vaga de **Desenvolvedor FullStack Pleno** da Track Land, combinando domínio real da empresa com arquitetura moderna e resiliência.

## 🚀 Motivação
Simular uma entrevista técnica utilizando o produto da Track Land (monitoramento veicular e telemetria). A partir de uma conversa aprofundada sobre o negócio, foi modelado e implementado um microsserviço de Ordens de Serviço que comunica‑se assíncronamente com um serviço de estoque de ativos via RabbitMQ, seguindo princípios **SOLID**, **Clean Architecture** e **Domain‑Driven Design**.

## 📦 Tecnologias e boas práticas

| Camada              | Ferramentas / Técnicas                                                                    |
| ------------------- | ----------------------------------------------------------------------------------------- |
| **Backend**         | NestJS (Node.js), TypeScript, TypeORM, PostgreSQL, Redis                                  |
| **Mensageria**      | RabbitMQ com `@golevelup/nestjs-rabbitmq`, DLQ, retry com `x-death`, Outbox transacional  |
| **Observabilidade** | OpenTelemetry (traces, métricas), Jaeger, Prometheus, Grafana, logs com Pino + `trace_id` |
| **Segurança**       | JWT, Passport, Helmet, CORS, rate‑limit com Redis                                         |
| **Qualidade**       | Testes unitários, integração, e2e, contract testing (Pact), teste de carga com **k6**     |
| **Infraestrutura**  | Docker, Docker Compose, CI/CD (GitHub Actions), deploy AWS (ECS Fargate) planejado        |
| **Documentação**    | Especificações spec‑driven, playbooks de DLQ, diagrama de estados da OS                   |

## 📐 Arquitetura

O domínio foi modelado como uma máquina de estados finita da **Ordem de Serviço** (`CRIADA → ALOCADA / PENDENTE_ESTOQUE → CANCELADA`). A comunicação com o serviço de estoque é orientada a eventos, com garantia de consistência eventual:

1. **Criação da OS** – o controller autentica o cliente, valida os IDs e chama o use case.
2. **Persistência + Outbox** – OS e mensagem de evento são salvas na mesma transação.
3. **Publicação resiliente** – um worker lê a tabela de outbox com `SKIP LOCKED` e publica no RabbitMQ com retry e backoff.
4. **Consumo e idempotência** – os handlers consomem `EstoqueReservado` e `EstoqueIndisponivel`, atualizam o estado da OS e garantem que operações duplicadas não provoquem efeitos colaterais.
5. **Decisão do cliente** – endpoint para o cliente decidir aguardar ou cancelar uma OS pendente, com verificação de autorização.

Toda a arquitetura de pastas segue os princípios da **Clean Architecture** (`domain`, `application`, `infrastructure`), com injeção de dependências e interfaces bem definidas.

## 📊 Observabilidade

- **Tracing** distribuído do controller HTTP até os consumidores RabbitMQ, propagando `traceparent`.
- **Logs** estruturados com `trace_id` e `span_id` em todas as camadas.
- **Métricas** de negócio: contadores por status/perfil, gauge de pendentes ativas, histograma de tempo de alocação.
- **Alertas** para acúmulo na DLQ e para OS pendentes há mais de 30 minutos.

## 📁 Organização do repositório

```
.
├── ms-ordem-servico/              # Código do microsserviço
│   ├── src/
│   │   ├── modules/ordem-servico/ # Módulo principal com Clean Architecture
│   │   ├── infrastructure/        # Configurações de DB, tracing, métricas, logger
│   │   └── main.ts
│   ├── test/                      # Testes e2e, integração, contract, helpers
│   ├── scripts/k6/                # Cenários de carga com k6
│   └── spec/                      # Especificações spec‑driven (grupos 1-9)
├── issues/                        # Issues documentadas encontradas nos testes
└── .devcontainer/                 # Ambiente de desenvolvimento reproduzível
```

## 🔍 Status atual

✅ Domínio rico, value objects, máquina de estados implementada
✅ API REST segura com JWT, rate‑limit e autorização granular
✅ Mensageria com Outbox, DLQ, idempotência e spans de tracing
✅ Testes unitários, integração, e2e e contract tests passando
✅ Ambiente local com Docker Compose (PostgreSQL, RabbitMQ, Redis, Jaeger, Grafana, Prometheus)
⚠️ Teste de carga **k6** revelou que o fluxo assíncrono (criação → alocação) não está se completando em ambiente local. As investigações apontam para possíveis falhas na publicação outbox ou no mock do serviço de estoque. Issues detalhadas estão em `issues/`.

## 🛠️ Executando o projeto

```bash
# Subir todos os serviços (desenvolvimento)
docker compose up -d

# Rodar as migrations (opcional, dependendo do ambiente)
npm run migration:run

# Criar usuário de teste (cliente1 / 123456)
npm run db:seed:user

# Acessar a API em http://localhost:3000
# Swagger em http://localhost:3000/api
# Grafana em http://localhost:3001 (admin/admin)
# Jaeger em http://localhost:16686
```

## 📈 Próximos passos (roadmap)

1. 🔧 Corrigir o fluxo assíncrono (outbox/consumidor) para que os testes de carga passem.
2. 🐳 Construir imagens otimizadas multi‑estágio e validar o funcionamento em containers.
3. ☁️ Deploy em ECS Fargate com health‑check nativo, ALB e auto‑scaling.
4. 📊 Expandir dashboards e alertas, incluir testes de resiliência com falhas de rede.
5. 🖥️ Integrar front‑end Vue + Vuetify para consumir a API e completar o ciclo FullStack.

---

**Autor:** Guilherme Carvalho
**Contato:** dev.gcarvalho@gmail.com
