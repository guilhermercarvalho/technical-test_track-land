## O que mudou

<!-- descreva o objetivo e o comportamento antes/depois -->

## Como validar

<!-- comandos, URLs, payloads, evidências -->

- [ ] `pnpm lint`
- [ ] `pnpm build`
- [ ] `pnpm test`
- [ ] `pnpm test:integration` (quando aplicável)
- [ ] `pnpm e2e` / k6 (quando aplicável)

## Checklist

- [ ] Testes adicionados/atualizados
- [ ] Contratos em `packages/contracts` atualizados
- [ ] Migrations idempotentes (quando schema mudou)
- [ ] Documentação/Swagger atualizados
- [ ] Sem segredos ou dados sensíveis no diff
- [ ] Impacto em produção avaliado (rollback/migração)
