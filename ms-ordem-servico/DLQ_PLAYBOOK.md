# Playbook: DLQ Terminal do ms-ordem-servico

Este documento descreve os procedimentos para monitorar, inspecionar e reprocessar mensagens que foram parar na **DLQ terminal** (`ordem-servico.final-dlx`). Essas mensagens falharam após 3 tentativas de processamento e exigem intervenção manual.

---

## 1. Contexto

- **Fila terminal:** `os.dlq` (binding: `ordem-servico.final-dlx` → `os.dlq`)
- **Exchange terminal:** `ordem-servico.final-dlx`
- **Causa comum:** falhas repetidas no consumidor `EstoqueEventConsumer`, como erros de validação, exceções não tratadas ou falhas de infraestrutura.

---

## 2. Monitoramento

### 2.1 Via Grafana
- Painel **DLQ Terminal Monitor** (uid: `dlq-terminal`) exibe a métrica `dlq_terminal_messages_total`.
- Se o valor ultrapassar 5 por mais de 5 minutos, o alerta `DLQTerminalHigh` é disparado.

### 2.2 Via endpoint da aplicação
```bash
curl http://localhost:3000/health/dlq-stats
```
Retorna:
```json
{ "pendingOutbox": 0, "failedOutbox": 12 }
```
O campo `failedOutbox` representa as mensagens que falharam na publicação (não necessariamente as que estão na DLQ terminal, mas é um indicativo).

### 2.3 Via RabbitMQ Management
- Acesse `http://<host>:15672` (usuário `guest`, senha `guest`).
- Vá até a aba **Queues** e localize `os.dlq`.
- Clique na fila para ver o número de mensagens prontas e o conteúdo (via **Get messages**).

### 2.4 Via métricas Prometheus
- Consulte `http://localhost:3000/metrics` e busque por `dlq_terminal_messages_total`.
- O Prometheus coleta essas métricas automaticamente se configurado.

---

## 3. Inspeção de mensagens

### 3.1 Via RabbitMQ Management (recomendado)
1. No painel, vá até a fila `os.dlq`.
2. Clique em **Get messages** e escolha **N messages** para visualizar o payload.
3. Cada mensagem contém:
   - `originalMessage`: o payload original do evento.
   - `error`: a mensagem de erro.
   - `routingKey`: a routing key original (ex.: `estoque.reservado`).

### 3.2 Via linha de comando (curl)
```bash
curl -u guest:guest -H "content-type:application/json" -X POST \
  http://localhost:15672/api/queues/%2F/os.dlq/get \
  -d '{"count":1, "ackmode":"ack_requeue_true", "encoding":"auto", "truncate":50000}'
```
Isso retorna uma mensagem e a reencaminha para a fila (útil para inspeção rápida, mas cuidado: a mensagem será processada novamente).

---

## 4. Procedimentos de reprocessamento

### 4.1 Opção 1: Reenfileiramento manual (via RabbitMQ Management)
1. Selecione as mensagens desejadas na fila `os.dlq`.
2. Use o botão **Move** e escolha como destino a fila `os.estoque.events`.
3. **Atenção:** Se a causa do erro não foi corrigida, as mensagens retornarão para a DLQ após 3 novas tentativas.

### 4.2 Opção 2: Script de reinjeção (recomendado para lotes)
Utilize o script `scripts/reinject-dlq.ts` (a ser criado na raiz do projeto) para ler as mensagens da DLQ e republicá‑las na exchange original, com opção de limpar o array `x-death`.

Exemplo de uso do script:
```bash
npx ts-node scripts/reinject-dlq.ts --clean-xdeath
```

O script:
- Conecta ao RabbitMQ usando as credenciais do `.env`.
- Consome todas as mensagens da fila `os.dlq` sem `ack`.
- Republica cada uma na exchange `ordem-servico.exchange` com a routing key original.
- Se a flag `--clean-xdeath` for passada, remove o header `x-death` antes de republicar (resetando o contador de tentativas).

### 4.3 Opção 3: Reenvio manual via RabbitMQ Management (com limpeza de x-death)
1. Obtenha a mensagem (via **Get messages** com `ackmode=ack_requeue_false`).
2. Copie o payload (`originalMessage`) e a routing key.
3. No painel, vá até a aba **Exchanges** → `ordem-servico.exchange` → **Publish message**.
4. Cole o payload e use a routing key original.
5. **Antes de publicar**, remova o header `x-death` (no Management, é possível editar os headers manualmente).
6. Publique a mensagem.

---

## 5. Tratamento do header x-death

- O array `x-death` é adicionado pelo RabbitMQ a cada vez que uma mensagem é rejeitada e reencaminhada para a DLX.
- Nosso consumidor filtra as entradas pela fila `os.estoque.events` para contar as tentativas.
- **Ao reprocessar manualmente:**
  - Se a mensagem for movida para `os.estoque.events` **sem limpar o `x-death`**, as tentativas anteriores serão mantidas e a mensagem poderá ir direto para a DLQ novamente se o limite já tiver sido atingido.
  - Para **resetar** o contador, remova o header `x-death` completamente ou utilize a flag `--clean-xdeath` no script de reinjeção.

---

## 6. Pós‑reprocessamento

1. Monitore o painel **DLQ Terminal Monitor** e o endpoint `/health/dlq-stats` para confirmar que as mensagens foram consumidas com sucesso.
2. Verifique os logs da aplicação (`EstoqueEventConsumer`) para garantir que não houve novas falhas.
3. Se o problema persistir, corrija a causa raiz (ex.: serviço de estoque indisponível, validação de dados) antes de reprocessar novamente.

---

## 7. Prevenção

- **Alertas:** O alerta `DLQTerminalHigh` no Prometheus notifica a equipe assim que a fila terminal começar a acumular mensagens.
- **Logs:** Mantenha o nível de log em `debug` durante investigações para rastrear o fluxo completo.
- **Testes:** Execute o teste de integração `estoque-event.consumer.integration.spec.ts` periodicamente para validar a resiliência do consumidor.
