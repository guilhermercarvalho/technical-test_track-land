# CI/CD

## Workflows

| Workflow | Arquivo | Gatilhos | O que faz |
| --- | --- | --- | --- |
| **CI** | `.github/workflows/ci.yml` | push em `main`, PR, manual | lint, build, unitários, integração com Testcontainers, Pact, build das imagens Docker e validação dos compose/alertas |
| **E2E** | `.github/workflows/e2e.yml` | manual + diário (03:00 UTC) | sobe o stack completo, roda os cenários k6 e publica logs |
| **Performance** | `.github/workflows/performance.yml` | manual + diário (04:00 UTC) | gate de latência/erro com k6 + SLO |
| **CD** | `.github/workflows/cd.yml` | tags `v*` + manual | build/push das imagens no GHCR e criação da release |

Dependabot: `.github/dependabot.yml` (npm, GitHub Actions e Docker).

## Desempenho do CI

O pipeline foi organizado para reduzir o tempo de parede (wall clock):

- `quality`, `integration`, `contracts` e `docker` rodam **em paralelo**; o job
  `quality` continua sendo o gate de lint/build/testes, mas não bloqueia mais o
  início dos demais.
- O cache local do Turborepo (`.turbo/cache`) é persistido entre execuções com
  `actions/cache`, keyed pelo lockfile. Em runs repetidos, tarefas inalteradas
  são reproduzidas do cache (`FULL TURBO`).
- O store do pnpm é cacheado pelo `actions/setup-node` (`cache: pnpm`), então
  `pnpm install --frozen-lockfile` costuma levar poucos segundos.
- As duas imagens Docker usam cache GHA por app e também leem o cache da imagem
  irmã, compartilhando as camadas comuns do monorepo (base + dependências +
  build de `contracts`/`shared`).
- `cancel-in-progress` vale apenas para PRs. Pushes em `main` não são mais
  cancelados por um push seguinte, garantindo uma execução completa do commit
  que está no branch default.

Resultado observado: o CI completo caiu de ~3 min para ~1,5 min em runs com
cache quente, mantendo os mesmos checks obrigatórios.

## CI (`ci.yml`)

### Job `quality`

1. checkout;
2. pnpm 11 + Node 22 com cache;
3. `pnpm install --frozen-lockfile`;
4. `pnpm audit --audit-level high` (gate de segurança);
5. `pnpm lint`;
6. `pnpm build`;
7. `pnpm test` (unitários, com cobertura);
8. validação de `docker-compose.yml` e `docker-compose.prod.yml`.

### Job `integration`

- `pnpm test:integration`;
- Testcontainers sobe/descarta Postgres e não precisa de serviço externo;
- cobre concorrência de reservas, outbox, auditoria, RBAC e consumers.

### Job `contracts`

- `pnpm test:pact`;
- gera o pacto do consumidor e verifica no provider;
- publica `apps/ms-ordem-servico/pacts` como artefato.

### Job `docker`

- Matrix `ms-ordem-servico` e `ms-estoque`;
- `docker/build-push-action` com cache GHA;
- build sem push (valida Dockerfiles e build do monorepo).

## E2E (`e2e.yml`)

- `bash scripts/e2e.sh` com `KEEP=1`;
- em caso de falha/sucesso, coleta `docker compose logs` e publica como artefato;
- sempre derruba o stack com `docker compose down -v`.

Execução local equivalente:

```bash
KEEP=1 bash scripts/e2e.sh
```

## CD (`cd.yml`)

Em push de tag `v*`:

1. login no GHCR com `GITHUB_TOKEN`;
2. metadados de tag (`v0.1.0`, `sha-...`);
3. build/push de:
   - `ghcr.io/<owner>/<repo>/ms-ordem-servico`
   - `ghcr.io/<owner>/<repo>/ms-estoque`
4. criação da GitHub Release com notas geradas.

Permissões necessárias: `contents: write` e `packages: write` (já declaradas).

### Publicar uma versão

```bash
git tag v0.1.0
git push origin v0.1.0
```

Acompanhe em **Actions → CD — publicar imagens**. As imagens ficam no GHCR do
repositório.

### Deploy em um host

O workflow publica imagens; o deploy pode ser feito por pull no host de
produção:

```bash
export REGISTRY=ghcr.io/<owner>/<repo>
export TAG=v0.1.0
docker login ghcr.io
docker compose --env-file .env.production -f docker-compose.prod.yml pull
docker compose --env-file .env.production -f docker-compose.prod.yml up -d --wait
```

Para automatizar, adicione um job de deploy com SSH/Ansible ou integração com
Kubernetes/ECS. Segredos sugeridos:

| Secret | Uso |
| --- | --- |
| `DEPLOY_HOST` | host de produção |
| `DEPLOY_USER` | usuário SSH |
| `DEPLOY_SSH_KEY` | chave privada |
| `GHCR_PAT` | pull de imagens privadas no host |

## Rodando os mesmos checks localmente

```bash
pnpm install --frozen-lockfile
pnpm audit --audit-level high
pnpm lint
pnpm build
pnpm test
pnpm test:integration   # Testcontainers (Docker)
pnpm test:pact
pnpm perf               # opcional; sobe stack e roda carga
docker compose --env-file .env.production.example \
  -f docker-compose.prod.yml config >/dev/null
```

## Branch protection sugerida

- PR obrigatório para `main`;
- checks obrigatórios: `quality`, `integration`, `contracts`,
  `docker (ms-ordem-servico)`, `docker (ms-estoque)`;
- revisão obrigatória;
- histórico linear / squash;
- tags `v*` protegidas.

## Observações

- O E2E diário pode consumir minutos de Actions; ajuste o cron ou remova se não
  fizer sentido no seu plano.
- O CD não faz deploy automático em um ambiente real (não há infraestrutura
  provisionada no repositório). Ele publica artefatos versionados e a release.
- Para múltiplos ambientes (staging/prod), use GitHub Environments com aprovação
  manual e secrets por ambiente.
