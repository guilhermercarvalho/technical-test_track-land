# Contribuindo

## Fluxo

1. Crie uma branch a partir de `main`.
2. Faça mudanças pequenas e focadas.
3. Rode os checks locais.
4. Abra PR com contexto, evidências e riscos.
5. Aguarde CI verde e revisão.

## Checks locais

```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm build
pnpm test
pnpm test:integration   # Testcontainers (Docker)
pnpm test:pact          # contratos Pact
# opcional: pnpm perf   # gate de performance/SLO
```

Para mudanças de runtime:

```bash
pnpm stack:up
pnpm e2e
```

## Commits

Use Conventional Commits:

- `feat: ...`
- `fix: ...`
- `refactor: ...`
- `docs: ...`
- `test: ...`
- `chore: ...`
- `ci: ...`

## Checklist de PR

- [ ] Testes unitários adicionados/atualizados.
- [ ] Teste de integração (Testcontainers) quando há SQL/lock/concorrência.
- [ ] Contrato Pact quando muda payload de evento.
- [ ] E2E/k6 quando muda o fluxo entre serviços.
- [ ] Migrations idempotentes e com `down`.
- [ ] Contratos atualizados em `packages/contracts`.
- [ ] Documentação atualizada (`README`, `docs/`, Swagger).
- [ ] Sem segredos/credenciais no diff.
- [ ] `pnpm lint && pnpm build && pnpm test` verdes.

## Estilo

- TypeScript estrito, sem `any` desnecessário.
- ESLint/Prettier compartilhados (`packages/eslint-config`).
- Domínio isolado de infraestrutura quando possível.
- Erros de negócio como eventos/respostas, não como falhas de infraestrutura.
- Logs sem tokens/senhas.

## Documentação

- Arquitetura: `docs/ARQUITETURA.md`.
- Eventos: `docs/EVENTOS.md`.
- Operação: `docs/OPERACAO.md`.
- Decisões: `docs/DECISOES.md`.
- Guia do avaliador: https://github.com/guilhermercarvalho/technical-test_track-land/wiki/Guia-do-Avaliador.
