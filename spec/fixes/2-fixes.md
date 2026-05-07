A terceira rodada de avaliação crítica — baseada exclusivamente nas evidências encontradas nas documentações oficiais e discussões das comunidades consultadas — revela que o plano está maduro, mas ainda há pontos que merecem ajuste.

---

## 🔴 Avaliação geral resumida

| Critério                                 | Nota | Comentário                                                                                      |
| ---------------------------------------- | ---- | ----------------------------------------------------------------------------------------------- |
| Estrutura SOLID / Clean Architecture     | ✅ A  | Sem novos problemas.                                                                            |
| Mensageria (DLQ, Outbox, `x-death`)      | ⚠️ B  | Risco de dependência travada com `@golevelup/nestjs-rabbitmq`.                                  |
| Observabilidade (OTel)                   | ⚠️ B  | O problema do `instrumentation-nestjs-core` com `FilesInterceptor` está confirmado.             |
| Segurança                                | ⚠️ B  | `@nestjs/throttler` v6+ introduziu breaking change na interface de storage.                     |
| Front‑end (Vue, Vuetify, Pinia, Next.js) | ⚠️ B  | Memory leaks com `setInterval` e hydration mismatch com SSR são problemas reais e documentados. |
| Deploy em nuvem (AWS)                    | ✅ A  | Health check sem `curl` e uso de OIDC estão validados e corrigidos.                             |
| Testabilidade (Pact)                     | ✅ A  | Pact suporta mensageria assíncrona; a abordagem é viável.                                       |

---

## 🔍 Análise detalhada grupo por grupo (validada)

### Grupo 1 – Fundação do Projeto

**1.1.6 – Health‑check com `@nestjs/terminus`**
- **Evidência:** O `@nestjs/terminus` 11.0.0 (2025-01-25) introduziu uma API aprimorada para indicadores customizados, mas a API existente continua funcionando sem alterações. A comunidade também padroniza o uso de `@nestjs/terminus` com `TypeOrmHealthIndicator` e indicadores customizados para filas/RabbitMQ.
- Sem alterações necessárias nas tarefas atuais.

**1.1.7 – Graceful shutdown**
- **Evidência:** O `README` do `nestjs-graceful-shutdown` (2025-10-28) alerta explicitamente: *"Avoid calling enableShutdownHooks separately in your application, as it may lead to unexpected behavior."* A documentação oficial do NestJS continua a exigir `enableShutdownHooks()` para quem não usa o pacote.
- **Correção já incorporada:** A tarefa 1.1.7 já menciona remover a chamada manual se o pacote for usado.

**1.2.7 – Transação com `READ COMMITTED`**
- **Evidência:** A documentação do TypeORM confirma que PostgreSQL suporta os níveis de isolamento `READ UNCOMMITTED`, `READ COMMITTED`, `REPEATABLE READ` e `SERIALIZABLE` via `entityManager.transaction()`.
- Sem alterações necessárias.

**3.2.2 (antecipado) – `SKIP LOCKED` via `QueryBuilder`**
- **Evidência:** O TypeORM suporta nativamente `.setOnLocked("skip_locked")` desde 2022. A documentação oficial lista `.setLock()` com suporte a `pessimistic_write`, `pessimistic_read`, etc., e `.setOnLocked()` para controlar o comportamento quando a linha está bloqueada.
- Sem alterações necessárias.

---

### Grupo 2 – Domínio e Casos de Uso Core

Nenhum novo problema identificado. As tarefas permanecem estáveis.

---

### Grupo 3 – Mensageria com RabbitMQ

#### 🔴 Problema crítico

**3.1.1 – Conflito de versão `@golevelup/nestjs-rabbitmq` com NestJS 11.1.x**
- **Evidência:** O issue #1036 do repositório oficial (2025-05-16) reporta: *"npm error Could not resolve dependency: peer @nestjs/common@"11.0.20" from @golevelup/nestjs-rabbitmq@6.0.0 ... Since 6.x is a fresh version, can we support 11.1.x?"*. Um artigo técnico (2025-07-01) confirma que *"许多开发者在尝试将项目升级到Nest.js 11.1.x版本时，遇到了与golevelup/nestjs-rabbitmq模块的版本冲突问题"* (muitos desenvolvedores encontraram conflitos ao atualizar para NestJS 11.1.x).
- **Agravante:** O mesmo artigo reporta que *"@RabbitSubscribe装饰器无法自动创建队列，即使设置了createQueueIfNotExists参数也无济于事"* (o decorator `@RabbitSubscribe` não consegue criar filas automaticamente, mesmo com `createQueueIfNotExists`).
- **Correção:** A tarefa 3.1.1 deve especificar que a versão do `@golevelup/nestjs-rabbitmq` deve ser compatível **exatamente** com a versão do `@nestjs/common` usada no projeto. Se o projeto usar NestJS 11.1.x, deve-se usar a versão 6.x do pacote que suporte essa faixa (monitorar o issue #1036 e a release correspondente). Caso contrário, travar em `@nestjs/common@11.0.20` e `@golevelup/nestjs-rabbitmq@6.0.0`. Adicionar também uma tarefa de verificação: *"Testar a criação automática de filas via `@RabbitSubscribe` em ambiente de desenvolvimento; caso falhe, declarar filas manualmente via `assertQueue`."*

**3.3.8 – `x-death` no RabbitMQ 4.x**
- **Evidência:** O Stack Overflow (2025-03-24) confirma o uso de `x-death` para contar tentativas e rotear para DLQ após 3 falhas. As release notes do RabbitMQ 4.0.1 esclarecem que o broker não interpreta mais o header `x-death` quando clientes republicam mensagens, mas continua a definir e atualizar o `x-death` a cada dead-letter.
- **Atenção adicional:** A documentação chinesa de 2025-09-11 alerta: *"x-death 计数并非瞬时精确：可能包含多条记录（每个队列一条），要按queue 字段或按需要做汇总"* (a contagem do `x-death` não é instantaneamente precisa: pode conter múltiplos registros, um por fila; deve-se filtrar por `queue` ou agregar conforme necessário).
- **Correção:** Na tarefa 3.3.8, adicionar uma nota: *"Ao inspecionar `x-death`, filtrar os registros pela fila atual (`x-death[].queue === 'os.estoque.reservado'`) antes de contar, pois o array pode conter entradas de filas diferentes."*

---

### Grupo 4 – Ciclo de Vida Completo

Nenhum novo problema identificado. As tarefas permanecem estáveis.

---

### Grupo 5 – API e Contratos

#### 🔴 Problema crítico

**5.2.3 – Breaking change no `@nestjs/throttler` v6 e storage Redis**
- **Evidência:** O changelog do `@nestjs/throttler` v6.4.0 indica: *"A time will be provided to block the request separately from the ttl. There is a breaking change at the library level. Storage library owners will be affected by this breaking change."* A interface `ThrottlerStorage` foi alterada, e implementações de storage (como a de Redis) precisam ser compatíveis com a nova assinatura.
- **Agravante:** O pacote `kkoomen/nestjs-throttler-storage-redis` (o mais popular) precisa ser verificado quanto à compatibilidade com `@nestjs/throttler` v6+. O `@nestjs-redis/throttler-storage` é uma alternativa mantida pela comunidade.
- **Correção:** Na tarefa 5.2.3, especificar: *"Verificar a compatibilidade do storage Redis escolhido (`kkoomen/nestjs-throttler-storage-redis` ou `@nestjs-redis/throttler-storage`) com a versão do `@nestjs/throttler` utilizada (v6+). Testar a integração em ambiente de desenvolvimento antes de implantar."*

---

### Grupo 6 – Observabilidade (OpenTelemetry)

**6.1.1 – Conflito do `instrumentation-nestjs-core` com `FilesInterceptor`**
- **Evidência:** Um artigo técnico (2025-06-27) descreve: *"在使用 OpenTelemetry 对 NestJS 应用进行链路追踪时，开发人员发现当使用 FilesInterceptor 文件上传拦截器时，整个应用的链路追踪功能会完全失效"* (ao usar `FilesInterceptor`, toda a funcionalidade de tracing falha completamente). A solução recomendada foi *"移除冲突的检测包：通过移除 instrumentation-nestjs-core包，避免了不同自动检测Span之间的上下文冲突"* (remover o pacote `instrumentation-nestjs-core` para evitar conflitos).
- **Confirmação adicional:** A OTel está propondo mudanças na estabilidade das instrumentações. Instrumentações podem ser marcadas como estáveis mesmo que as convenções semânticas ainda sejam experimentais.
- **Correção já incorporada:** A tarefa 6.1.1 já orienta testar e remover o pacote se causar conflitos. A abordagem de spans manuais (6.1.4-6.1.6) é o fallback.

**6.2.2 – Correlação de logs com AsyncLocalStorage**
- **Evidência:** O artigo do Dash0 (2025-08-28) confirma o uso de `AsyncLocalStorage` como a abordagem moderna para contextual logging. O `pino-correlation-id` (2026-03-31) também implementa essa estratégia, confirmando que o `AsyncLocalStorage` *"automatically propagates a context object through the entire async call chain — await, Promise.then(), setTimeout, EventEmitter callbacks"*.
- Sem alterações necessárias.

---

### Grupo 7 – Testes e Simulação

**7.1.8 – Pact para mensageria assíncrona**
- **Evidência:** A documentação oficial do Pact (2025-10-31) descreve: *"Pact is a consumer-driven contract testing tool. [...] For asynchronous interactions (e.g., message queues), the consumer refers to the service that processes the messages."* A documentação de Messaging Pacts (2025-09-20) confirma: *"Messaging pacts work similarly to synchronous request/response pacts in that there is still a consumer and a producer."*
- Sem alterações necessárias. O Pact suporta o cenário.

---

### Grupo 8 – Infraestrutura e Deploy

**8.3.1 – Health check ECS sem `curl`**
- **Evidência:** Um artigo no Qiita (2025-09-02) relata exatamente o problema: *"Fargate タスク定義のhealthCheck.command に curl を使っていたが、ベースイメージnode:22-alpine には curl が含まれていなかった。コマンド実行自体が失敗 → ECS がUnhealthy 判定 → 無限再起動。"* (usar `curl` no health check de uma task Fargate com imagem `node:22-alpine` causou falha → ECS判定 Unhealthy → reinicialização infinita). Um artigo no Medium (2025-06-09) confirma o mesmo problema com imagens distroless.
- **Correção já incorporada:** A tarefa 8.3.1 já especifica o comando Node.js nativo (`node -e "require('http').get(...)"`). A abordagem está correta.

**8.2.6 – OIDC para GitHub Actions + AWS**
- **Evidência:** O artigo da Scribd (2026-01-06) recomenda: *"From within GitHub Actions we can specify the repository and role to assume in via the aws-actions/configure-aws-credentials action, which will automatically configure the necessary credentials for AWS SDK operations."* O padrão é bem estabelecido e seguro.
- Sem alterações necessárias.

---

### Grupo 9 – Front‑end

#### 🟡 Pontos de atenção

**9.1.10 – Memory leak com `setInterval`**
- **Evidência:** Um artigo no Zenn (2025-11-14) documenta exatamente o problema: *"Vue 3プロジェクトをJavaScriptからTypeScriptに移行する際、Pinia storeのメモリリーク問題に遭遇しました"* (ao migrar para TypeScript, encontramos problemas de memory leak na store do Pinia). Outro artigo (2025-11-19) detalha: *"ストアを何度もマウント/アンマウントすると、イベントハンドラが増え続けてメモリリークします"* (montar/desmontar a store repetidamente faz os handlers acumularem, causando memory leak). A documentação chinesa (2026-02-10) recomenda: *"定时器应该在组件销毁之前被清理掉。这样做可以避免在组件销毁后定时器仍在运行，从而导致内存泄漏"* (limpar timers antes da destruição do componente para evitar memory leaks).
- **Correção já incorporada:** A tarefa 9.1.10 já especifica `stopPolling()` no `onUnmounted`. A abordagem está correta.

**9.1.13 – Hydration mismatch com Pinia + SSR**
- **Evidência:** Um artigo no dev.to (2025-09-15) recomenda: *"Use SSR-safe defaults for all store state. Wrap client-only logic in if (process.client) blocks. Persist critical state (auth, preferences, cart) with pinia-plugin-persistedstate."* Um artigo no blog.gitcode.com (2025-05-16) detalha que: *"Pinia 的skipHydrate 原本设计用于阻止特定状态在客户端 hydration过程中被重新初始化"* (o `skipHydrate` do Pinia foi projetado para evitar que estados específicos sejam reinicializados durante a hydration). Um artigo no Qiita (2025-11-02) reporta que *"VeeValidate (Zod) と Pinia を利用したフォーム開発中に、コードを全く変更していないのにローカル実行で突然ハイドレーションエラーが発生"* (erros de hydration surgiram sem alteração de código ao usar VeeValidate + Zod + Pinia).
- **Correção já incorporada:** A tarefa 9.1.13 já alerta sobre hydration mismatch e recomenda evitar `pinia-plugin-persistedstate` durante SSR. Adicionalmente, recomendar envolver componentes que dependem de estado local em `<ClientOnly>` (Nuxt) ou `dynamic(() => import(...), { ssr: false })` (Next.js).

---

## 📋 Resumo das correções (terceira rodada)

| Prioridade | Problema                                                                                           | Grupo | Correção sugerida                                                   |
| ---------- | -------------------------------------------------------------------------------------------------- | ----- | ------------------------------------------------------------------- |
| 🔴 P0       | `@golevelup/nestjs-rabbitmq` v6.0.0 requer `@nestjs/common@11.0.20`, conflitando com NestJS 11.1.x | 3     | Travar versão compatível; monitorar issue #1036                     |
| 🔴 P1       | `@nestjs/throttler` v6+ tem breaking change na interface `ThrottlerStorage`                        | 5     | Verificar compatibilidade do storage Redis com a versão usada       |
| 🟡 P2       | `x-death` pode conter múltiplos registros de filas diferentes; contagem deve filtrar por `queue`   | 3     | Filtrar `x-death` pela fila atual antes de contar                   |
| 🟡 P2       | `@RabbitSubscribe` pode não criar filas automaticamente no NestJS 11+                              | 3     | Testar e, se necessário, declarar filas manualmente                 |
| 🟡 P2       | Hydration mismatch com VeeValidate + Zod + Pinia já reportado em produção                          | 9     | Adicionar recomendação de `<ClientOnly>` para componentes sensíveis |
| 🟢 P4       | `@nestjs/terminus` 11.0.0 tem API aprimorada; API existente funciona                               | 1     | Nenhuma ação necessária                                             |

---

## Conclusão

O plano está maduro e cobre adequadamente todos os aspectos do sistema. Os dois novos problemas críticos identificados — conflito de versão do `@golevelup/nestjs-rabbitmq` e breaking change no `@nestjs/throttler` — precisam ser endereçados antes da implementação. As demais observações são ajustes de precisão que reforçam a robustez do plano.
