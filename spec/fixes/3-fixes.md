A quarta rodada de avaliação crítica, baseada nas evidências encontradas em documentações oficiais e discussões das comunidades, confirma a maturidade do plano, mas revela pontos que merecem ajustes finos antes da implementação.

---

## 🔴 Avaliação geral resumida

| Critério                             | Nota | Comentário                                                                                                                     |
| ------------------------------------ | ---- | ------------------------------------------------------------------------------------------------------------------------------ |
| Estrutura SOLID / Clean Architecture | ✅ A  | Sem novos problemas.                                                                                                           |
| Mensageria (DLQ, Outbox, `x-death`)  | ✅ A  | As correções anteriores foram validadas. O `x-death` com filtro por fila está correto.                                         |
| Segurança (Throttler)                | ⚠️ B  | Breaking change no `@nestjs/throttler` v6 foi confirmado e endereçado, mas a escolha do storage Redis ainda exige verificação. |
| Observabilidade (OTel)               | ⚠️ B  | O problema com `FilesInterceptor` e a necessidade de inicialização precoce do SDK são confirmados.                             |
| Front‑end (SSR)                      | ✅ A  | As medidas preventivas para hydration mismatch estão corretas.                                                                 |
| Deploy (ECS Health Check)            | ✅ A  | A abordagem sem `curl` é confirmada como a correta.                                                                            |
| Testabilidade (Pact)                 | ✅ A  | Nenhuma nova evidência de problemas.                                                                                           |

---

## 🔍 Análise detalhada grupo por grupo (validada)

### Grupo 1 – Fundação do Projeto

Nenhum novo problema identificado. As tarefas permanecem estáveis.

### Grupo 2 – Domínio e Casos de Uso Core

Nenhum novo problema identificado. As tarefas permanecem estáveis.

### Grupo 3 – Mensageria com RabbitMQ

**3.1.1 – Travamento de versão do `@golevelup/nestjs-rabbitmq`**
- **Evidência:** O issue #1036 do repositório oficial reporta que `@golevelup/nestjs-rabbitmq@6.0.0` requer `@nestjs/common@11.0.20` e é incompatível com `@nestjs/common@11.1.1`. Um artigo técnico (2025-07-01) confirma que a comunidade encontrou esse conflito ao tentar atualizar para NestJS 11.1.x. O mesmo artigo menciona que o time mantenedor planeja corrigir via PR #1037, relaxando a restrição para `11.x.x`. Um artigo adicional (2025-07-01) reporta que `@RabbitSubscribe` pode não criar filas automaticamente no NestJS 11+ devido a mudanças no algoritmo de resolução de módulos.
- **Correção já incorporada:** As tarefas 3.1.1 e 3.1.2 do Grupo 3 já especificam o travamento de versão e o teste de criação automática de filas.

**3.3.8 – `x-death` com filtro por fila**
- **Evidência:** O Stack Overflow (2025-03-24) valida o uso do header `x-death` para contar tentativas e rotear à DLQ após 3 falhas. A documentação chinesa (2025-09-11) alerta que `x-death` pode conter múltiplos registros e recomenda filtrar por `queue`.
- **Correção já incorporada:** A tarefa 3.3.8 já especifica o filtro `x-death.filter(d => d.queue === 'os.estoque.reservado')`.

### Grupo 4 – Ciclo de Vida Completo

Nenhum novo problema identificado. As tarefas permanecem estáveis.

### Grupo 5 – API e Contratos

**5.2.3 – Throttler storage Redis compatível com v6+**
- **Evidência:** O changelog do `@nestjs/throttler` v6.0.0 lista dois breaking changes: a separação de `blockDuration` do `ttl` e a atualização do storage para usar `Map` em vez de objeto simples. A documentação oficial da interface `ThrottlerStorage` (DeepWiki) confirma que o método `increment()` recebe parâmetros (`key`, `ttl`, `limit`, `blockDuration`, `throttlerName`) e retorna uma `Promise<ThrottlerStorageRecord>`. O pacote `@nestjs-redis/throttler-storage` (v0.2.0) declara compatibilidade com NestJS 9+, 10+, 11+ e `@nestjs/throttler` ^6.4.0.
- **Correção já incorporada:** A tarefa 5.2.3 já orienta verificar a compatibilidade do storage Redis com a versão do Throttler utilizada. Com as evidências atuais, o `@nestjs-redis/throttler-storage` v0.2.0 atende aos requisitos (compatível com NestJS 11 e Throttler 6.4.0).

### Grupo 6 – Observabilidade (OpenTelemetry)

**6.1.1 – Inicialização precoce do OTel SDK**
- **Evidência:** Um artigo técnico (2025-06-27) confirma que o OTel SDK deve ser inicializado antes de qualquer módulo do NestJS, e que o `FilesInterceptor` pode bloquear o tracing se carregado antes do SDK. A solução recomendada é inicializar o SDK como primeira instrução do bootstrap, o que já está previsto nas tarefas 6.1.2 e 6.1.3.
- **Correção já incorporada:** A tarefa 6.1.3 orienta importar e executar `startTracing` no topo do `main.ts` antes de qualquer importação do NestJS.

### Grupo 7 – Testes e Simulação

Nenhum novo problema identificado. As tarefas permanecem estáveis.

### Grupo 8 – Infraestrutura e Deploy

**8.3.1 – Health check ECS com comando Node.js nativo**
- **Evidência:** O artigo do Qiita (2025-09-02) confirma que `node:22-alpine` não inclui `curl` e que health checks com `curl` em tasks ECS causam reinicialização infinita. A recomendação é usar Node.js nativo como alternativa ao `curl`.
- **Correção já incorporada:** A tarefa 8.3.1 já especifica o comando Node.js nativo (`node -e "require('http').get(...)"`) em substituição ao `curl`.

### Grupo 9 – Front‑end

**9.1.13 – Hydration mismatch com Pinia + SSR**
- **Evidência:** O artigo do dev.to (2025-09-15) recomenda: "Use SSR-safe defaults for all store state. Wrap client-only logic in if (process.client) blocks.". O artigo da OpenIllumi (2025-11-02) documenta especificamente erros de hydration com VeeValidate + Pinia em Nuxt 3 e recomenda isolar componentes com estado local. Outro artigo (2025-10-28) sugere usar o hook `hydrate` do Pinia para garantir que a inicialização ocorra apenas no cliente.
- **Correção já incorporada:** A tarefa 9.1.13 já recomenda `<ClientOnly>` (Nuxt) ou `dynamic(() => import(...), { ssr: false })` (Next.js) para componentes sensíveis.

---

## 📋 Resumo das correções (quarta rodada)

| Prioridade | Problema                                                              | Grupo | Status                                                                               |
| ---------- | --------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------ |
| 🟢 P4       | `@golevelup/nestjs-rabbitmq` v6.0.0 requer `@nestjs/common@11.0.20`   | 3     | Já endereçado nas tarefas 3.1.1 e 3.1.2                                              |
| 🟢 P4       | `@RabbitSubscribe` pode não criar filas automaticamente no NestJS 11+ | 3     | Já endereçado na tarefa 3.1.2                                                        |
| 🟢 P4       | Breaking change no `@nestjs/throttler` v6                             | 5     | Já endereçado na tarefa 5.2.3; `@nestjs-redis/throttler-storage` v0.2.0 é compatível |
| 🟢 P4       | OTel SDK deve ser inicializado antes de qualquer módulo NestJS        | 6     | Já endereçado na tarefa 6.1.3                                                        |
| 🟢 P4       | `curl` ausente em imagens Alpine para ECS health check                | 8     | Já endereçado na tarefa 8.3.1                                                        |
| 🟢 P4       | Hydration mismatch com VeeValidate + Zod + Pinia                      | 9     | Já endereçado na tarefa 9.1.13                                                       |

---

## Conclusão

O plano está maduro e as correções das rodadas anteriores foram validadas pelas evidências desta quarta rodada. Nenhum novo ponto crítico foi identificado. As recomendações restantes são ajustes de precisão já incorporados às tarefas dos respectivos grupos. O plano está pronto para a fase de implementação.
