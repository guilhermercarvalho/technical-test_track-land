A avaliação crítica das especificações atualizadas, baseada na consulta a documentações oficiais e discussões das comunidades, revela pontos importantes que merecem atenção antes do início da implementação.

---

## 🔴 Avaliação geral resumida

| Critério                                 | Nota | Comentário                                                                                                                    |
| ---------------------------------------- | ---- | ----------------------------------------------------------------------------------------------------------------------------- |
| Estrutura SOLID / Clean Architecture     | ✅ A  | Mantida. Nenhum novo problema estrutural.                                                                                     |
| Mensageria (DLQ, Outbox, `x-death`)      | ✅ A  | As escolhas (SKIP LOCKED, `x-death`) estão alinhadas às práticas atuais. Pequenos ajustes.                                    |
| Observabilidade (OTel)                   | ⚠️ B  | Plano revisado é melhor, mas a comunidade ainda reporta fragilidades com a instrumentação NestJS e perda de contexto em logs. |
| Segurança                                | ⚠️ B  | Boa cobertura com JWT, Throttler, Helmet. Ajustes pontuais necessários para rate‑limiting distribuído.                        |
| Front‑end (Vue, Vuetify, Pinia, Next.js) | ⚠️ B  | Atende aos requisitos. A comunidade alerta sobre hydration com SSR e memory leaks com polling.                                |
| Deploy em nuvem (AWS)                    | ✅ A  | Bem coberto com ECS, ALB, Secrets Manager, OIDC.                                                                              |
| Testabilidade                            | ✅ A  | Continua robusta.                                                                                                             |

---

## 🔍 Análise detalhada grupo por grupo (validada)

### Grupo 1 – Fundação do Projeto

**1.1.6 – Health‑check com `@nestjs/terminus`**
- Confirmado: A comunidade usa `@nestjs/terminus` como padrão para health checks que retornam `200` se todos os serviços estiverem saudáveis ou `503` caso contrário. Um endpoint que inclui banco, Redis e RabbitMQ é a referência. A ausência de um indicador específico para RabbitMQ, porém, pode ocultar falhas no broker até que uma mensagem seja perdida.
- Correção: Incluir, na tarefa 1.1.6, um health indicator customizado para RabbitMQ, por exemplo verificando se o canal está aberto e se a conexão está ativa.

**1.1.7 – Graceful shutdown com `enableShutdownHooks`**
- Confirmado: O guia mais recente do `nestjs-graceful-shutdown` alerta explicitamente: *"Avoid calling enableShutdownHooks separately in your application, as it may lead to unexpected behavior."*
- Correção: Se o pacote `nestjs-graceful-shutdown` for adotado, a tarefa 1.1.7 deve remover a chamada `app.enableShutdownHooks()` do `main.ts`, pois o próprio `setupGracefulShutdown()` já a ativa. Caso contrário, os hooks podem ser registrados duas vezes.

**1.2.7 – `SELECT ... FOR UPDATE SKIP LOCKED`**
- Confirmado: O ecossistema do TypeORM suporta `onLocked: "skip_locked"` no `FindOneOptions`. Para consultas de múltiplas linhas, o `QueryBuilder` com `.setLock("pessimistic_write")` e `.setOnLocked("skip_locked")` funciona no PostgreSQL. A abordagem original (SQL nativo) também é válida, mas usar a API do TypeORM reduz o acoplamento com o dialeto SQL.
- Correção: Na tarefa 3.2.2, considerar usar `QueryBuilder` com `.setLock()` e `.setOnLocked()` em vez de SQL bruto, mantendo a portabilidade entre bancos.

### Grupo 2 – Domínio e Casos de Uso Core

**2.2.3 – Validação de existência de recursos**
- **Risco de UX:** A validação de UUID feita no DTO e a validação de existência feita no use‑case (via `IClienteService`, etc.) geram mensagens de erro diferentes: `400 Bad Request` para UUID inválido e `422 Unprocessable Entity` para recurso não encontrado. O front‑end precisa tratar esses dois códigos de forma distinta, o que não é óbvio.
- Correção: Documentar na tarefa 5.1.6 (Swagger) os possíveis códigos de erro para cada endpoint (`400`, `401`, `403`, `404`/`422`, `409`, `429`).

### Grupo 3 – Mensageria com RabbitMQ

**3.1.1 – `@golevelup/nestjs-rabbitmq` e NestJS 11**
- Confirmado: A versão 6.0.0 do pacote exige `@nestjs/common@"11.0.20"`, o que pode causar conflitos de dependência com NestJS 11.1.x. A comunidade relata problemas quando a versão do `@nestjs/common` no projeto não casa exatamente com a esperada pela biblioteca.
- Correção: Travar a versão do `@golevelup/nestjs-rabbitmq` (a última estável compatível) no `package.json` e revisá‑la a cada upgrade do NestJS.

**3.3.8 – Contagem de retry com `x-death`**
- Confirmado: O Stack Overflow (março de 2025) valida o uso do header `x-death` para contar tentativas. O RabbitMQ 4.x continua a definir e atualizar o array `x-death` a cada ciclo de DLX.
- **Atenção:** Quando o consumidor manualmente republica a mensagem na DLQ terminal (após `x-death.length >= 3`), ele está efetivamente criando uma nova mensagem — o `x-death` não "viaja" nesse novo publish. O ideal é que o próprio broker faça o roteamento final, configurando um binding alternativo ou usando um argumento `x-dead-letter-exchange` na fila que aponte para a DLQ terminal após o TTL. A abordagem manual descrita na tarefa 3.3.8 funciona, mas o procedimento de inspeção e reprocessamento precisa documentar que a mensagem original (com histórico de `x-death`) estará na fila terminal e que qualquer reprocessamento deve preservar ou resetar esse histórico conforme a política definida.

### Grupo 4 – Ciclo de Vida

**4.1.5 – Re‑verificação com CronJob**
- Confirmado: Um `CronJob` a cada 10 minutos é uma abordagem válida para polling. Entretanto, o ideal é que o job verifique se há OS em estado `PENDENTE_ESTOQUE` **e** se o estoque reportou disponibilidade (evento `EstoqueDisponivelNovamente`) para então alocar. O Consumer‑Driven Contract com o estoque precisa ser claro sobre esse evento.
- Correção: Na tarefa 4.1.5, explicitar que o CronJob reexecuta o `AlocarOrdemServicoUseCase` apenas se houver um evento recente de disponibilidade, evitando consultas desnecessárias ao estoque.

### Grupo 5 – API e Contratos

**5.2.3 – Rate limiting com `@nestjs/throttler`**
- Confirmado: O armazenamento padrão do Throttler é em memória. Em produção com múltiplas instâncias do `ms-ordem-servico` (ex.: 2+ tarefas ECS), o limite de taxa **não será global**, pois cada instância terá seu próprio contador.
- Correção: Adicionar tarefa 5.2.3‑b: *“Configurar `@nestjs/throttler` com armazenamento Redis (`nestjs-throttler-storage-redis` ou `@nestjs/throttler-storage-redis`)”* para garantir que o rate limit seja compartilhado entre todas as instâncias.

**5.2.6 – Validação de `clienteId` do token**
- Confirmado: A validação proposta é correta e cobre o cenário de autorização. Entretanto, o endpoint `POST /ordens-servico` deveria extrair o `clienteId` do token JWT (não do corpo da requisição), evitando que um cliente forje o ID de outro. O DTO `CriarOrdemServicoDto` deve ser alterado para não exigir `clienteId` — ele será obtido do token no controller.
- Correção: Na tarefa 5.2.6, incluir que o controller deve ignorar qualquer `clienteId` enviado no corpo e utilizar exclusivamente o valor do token.

### Grupo 6 – Observabilidade

**6.1.1 – OTel JS SDK 2.0**
- Confirmado: O SDK 2.0 (2025) elevou o Node.js mínimo para 18.x e TypeScript mínimo para 5.0.x, o que é compatível com o Dockerfile (`node:20-alpine`). Porém, a inicialização do SDK agora configura automaticamente propagação e gerenciamento de contexto. O `NodeSDK` deve ser iniciado antes de qualquer importação do NestJS, conforme as tarefas já especificam.
- Sem alterações necessárias, mas o time deve verificar a compatibilidade das instrumentações com o SDK 2.0.

**6.1.4‑6.1.6 – Spans manuais**
- Confirmado: A comunidade relata que `@opentelemetry/instrumentation-nestjs-core` ainda perde contexto com `FilesInterceptor` e conflita com outros pacotes. A estratégia de spans manuais para use‑cases e handlers de mensageria é a mais segura.
- Sem alterações.

**6.2.2 – Correlação de logs com Pino + OTel**
- Confirmado: O artigo do Dash0 (agosto de 2025) explica que `AsyncLocalStorage` é a base para o contextual logging. Fora de um `context.with()`, o logger não encontra o span ativo e os logs perdem `trace_id`/`span_id`.
- Correção: A tarefa 6.2.2 deve incluir um teste automatizado que valide a correlação em callbacks assíncronos (ex.: `setTimeout` dentro de um use‑case).

### Grupo 7 – Testes

**7.1.8 – Teste de contrato com Pact**
- A tarefa é opcional, mas a comunidade recomenda fortemente consumer‑driven contracts para microsserviços assíncronos. O risco de o mock do `ms‑estoque` divergir do serviço real permanece.
- Correção: Tornar a tarefa 7.1.8 obrigatória para os cenários de `EstoqueReservado` e `EstoqueIndisponivel`.

### Grupo 8 – Infraestrutura

**8.3.1 – Task definition com `curl` para health check**
- Confirmado: A imagem `node:20-alpine` **não inclui `curl`**. O comando `curl -f http://localhost:3000/health/ready` falhará, causando `UNHEALTHY` e reinicialização contínua das tarefas no ECS.
- Correção: Na tarefa 8.3.1, substituir o comando por `CMD-SHELL ["node", "-e", "require('http').get('http://localhost:3000/health/ready', r => process.exit(r.statusCode === 200 ? 0 : 1))"]` ou instalar `curl` no Dockerfile.

**8.2.6 / 8.3 – Uso de OIDC para deploy**
- Confirmado: OIDC é o padrão recomendado para GitHub Actions + AWS, eliminando a necessidade de credenciais de longa duração.
- Correção: Especificar na documentação que o deploy usa OIDC, não access keys estáticos.

### Grupo 9 – Front‑end

**9.1.10 – Polling com `setInterval`**
- Confirmado: `setInterval` em componentes Vue pode causar memory leaks se não for limpo no `onUnmounted`. O `ordensStore` deve expor um método `stopPolling()` e chamá‑lo quando o componente for destruído.
- Correção: Na tarefa 9.1.10, incluir o cleanup adequado do intervalo no hook `onUnmounted`.

**9.1.13 – SSR com Next.js + Pinia**
- Confirmado: Hydration mismatch é um problema conhecido ao usar Pinia com SSR. A comunidade recomenda evitar `pinia-plugin-persistedstate` durante o SSR e garantir que o estado inicial seja idêntico no servidor e no cliente.
- Correção: Adicionar nota na tarefa 9.1.13 sobre a necessidade de testar a hidratação e, se necessário, usar `ClientOnly` para trechos que dependem de estado local.

---

## 📋 Resumo das correções prioritárias (validado)

| Prioridade | Problema                                                      | Grupo | Correção sugerida                                 |
| ---------- | ------------------------------------------------------------- | ----- | ------------------------------------------------- |
| 🔴 P0       | `curl` ausente na imagem Alpine para health check ECS         | 8     | Substituir por health check nativo com Node.js    |
| 🔴 P1       | Rate limiting in‑memory não funciona com múltiplas instâncias | 5     | Adotar Redis como storage do Throttler            |
| 🔴 P1       | `@golevelup/nestjs-rabbitmq` pode conflitar com NestJS 11.1.x | 3     | Travar versão compatível e revisar a cada upgrade |
| 🟡 P2       | RabbitMQ health check customizado está ausente                | 1     | Criar indicador no `@nestjs/terminus`             |
| 🟡 P2       | Polling sem cleanup pode causar memory leak no front‑end      | 9     | Limpar intervalo no `onUnmounted`                 |
| 🟡 P2       | Hydration mismatch com Pinia + SSR                            | 9     | Testar e documentar mitigação                     |
| 🟡 P3       | Contrato com `ms‑estoque` não é versionado                    | 7     | Tornar Pact obrigatório                           |
| 🟢 P4       | `SKIP LOCKED` pode usar API nativa do TypeORM                 | 3     | Preferir `QueryBuilder` a SQL bruto               |
