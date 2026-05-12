# 🐛 Conexões efêmeras com RabbitMQ causadas por health checks manuais

**Descrição:**
A aplicação abre, autentica e fecha conexões com o RabbitMQ em milissegundos, repetidamente. Isso gera carga desnecessária no broker e pode levar a erros de limite de conexões.

**Evidência nos logs:**
```
2026-05-12 04:12:05 [info] accepting AMQP connection <0.880.0>
2026-05-12 04:12:05 [info] connection <0.880.0> user 'guest' authenticated
2026-05-12 04:12:05 [info] closing AMQP connection <0.880.0>
```

**Causa identificada no código:**
1. **`src/modules/health/indicators/rabbitmq.health.ts`** – Toda requisição ao endpoint `/health/ready` cria e fecha uma conexão.
2. **`src/main.ts`** – A função `waitForService('RabbitMQ', ...)` abre e fecha uma conexão **durante a inicialização** da aplicação, antes do módulo `MessagingModule` ser carregado.

**Impacto:**
- Sobrecarga do RabbitMQ com conexões efêmeras.
- Perda dos benefícios do `amqp-connection-manager` (conexão persistente e reconexão automática).
- Pode contribuir para instabilidade e maior latência.

**Correção proposta:**
1. **Remover a verificação manual no `main.ts`** – a inicialização do `RabbitMQModule` já garante a conectividade. Basta confiar no módulo.
2. **Substituir `rabbitmq.health.ts`** – em vez de criar uma nova conexão, injetar a conexão gerenciada (ex.: `AmqpConnection`) e verificar seu estado (ex.: `connection.isConnected()`). Se não for possível, remover o health check customizado e usar o indicador padrão do `@nestjs/terminus` para RabbitMQ, ou simplesmente retornar `true` se a aplicação conseguiu conectar na inicialização.
   - Exemplo de implementação correta:
     ```typescript
     @Injectable()
     export class RabbitmqHealthIndicator extends HealthIndicator {
       constructor(private readonly amqpConnection: AmqpConnection) { super(); }
       async isHealthy(key: string) {
         const isConnected = this.amqpConnection.connected;
         return this.getStatus(key, isConnected);
       }
     }
     ```

**Testes após correção:**
- A aplicação deve manter **uma única conexão persistente** com o RabbitMQ, mesmo com requisições repetidas ao `/health/ready`.
- Logs do RabbitMQ não devem mais mostrar padrão de “aceitar → fechar” contínuo.

**Referências:**
- [RabbitMQ best practices – reuse connections](https://www.rabbitmq.com/connections.html#long-lived-connections)
- [`@golevelup/nestjs-rabbitmq` uses `amqp-connection-manager`](https://github.com/golevelup/nestjs/tree/master/packages/rabbitmq)


## Issue 2 (Secundária) – Quebrar ciclo de reinicialização da aplicação

```markdown
# 🔁 Ciclo de reinicialização constante da aplicação (pode agravar conexões efêmeras)

**Descrição:**
A aplicação está reiniciando em loop. Cada reinicialização executa o `waitForService` do RabbitMQ (Issue #1), gerando novas conexões efêmeras. O ciclo precisa ser quebrado corrigindo a causa da reinicialização.

**Evidência (a ser verificada):**
- Containers com contagem de reinicialização alta (`kubectl get pods` ou `docker ps`).
- Logs da aplicação mostrando `Nest application successfully started` seguido de crash minutos depois.

**Possíveis causas:**
1. **Health checks de liveness/readiness mal configurados** – se o endpoint `/health/ready` falha por um motivo qualquer (ex.: database timeout, event-loop bloqueado), o orquestrador mata o container.
2. **Exceção não tratada** em serviços de longa duração, como `OutboxPublisherService` (cron job) ou `EstoqueEventConsumer` (rabbitmq subscriber).
3. **Desligamento gracioso (graceful shutdown)** não implementado corretamente – a aplicação pode não conseguir fechar conexões e liberar recursos, forçando reinicialização.

**Correção proposta:**
- [ ] **Revisar os health checks** (`/health/ready`, `/health/live`). Garantir que apenas dependências essenciais sejam verificadas e com timeouts adequados. Adicionar logs claros quando um health check falha.
- [ ] **Adicionar handlers para exceções** em todos os `@RabbitSubscribe` e no `OutboxPublisherService`, com logs e retry apropriado. Nunca deixar uma exceção não tratada derrubar o processo.
- [ ] **Implementar graceful shutdown** completo:
  ```typescript
  app.enableShutdownHooks();
  // No módulo de messaging, fechar conexões explicitamente no onApplicationShutdown
  ```
- [ ] **Monitorar a reinicialização** – adicionar métrica de contagem de reinícios e alerta.

**Passos para diagnosticar agora:**
1. Identificar o motivo da última reinicialização: `kubectl describe pod <nome>` ou `docker inspect <container>`.
2. Verificar logs da aplicação antes do crash – procurar por `Error`, `UnhandledRejection`, `EXCEPTION`.
3. Testar localmente o health check: `curl http://localhost:3000/health/ready` e simular falhas.

Após corrigir a causa da reinicialização, a Issue #1 (conexões efêmeras) perderá o ciclo que a retroalimentava, mas ainda assim ambas devem ser corrigidas.
```

---

## Como usar

1. Copie o conteúdo de cada issue acima (incluindo o bloco de código com as três crases) para uma **nova issue** no GitHub do projeto.
2. Ajuste labels como `bug`, `observability`, `performance` conforme seu gosto.
3. Se preferir, pode mesclar as duas em uma única issue, mas recomendo manter separadas para facilitar a priorização (a Issue 1 é mais imediata e de baixo risco; a Issue 2 depende de investigação mais profunda).

Ambas as issues estão prontas para colar diretamente no campo de descrição. O GitHub renderizará o Markdown corretamente.
