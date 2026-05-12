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
