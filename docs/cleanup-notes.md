# Notas de limpeza — pós-refatoração F1–F5

Data: 2026-08-24 · Commit posterior à tag `f5-concluida` (`4647c06`)

## Arquivos removidos

| Caminho | Motivo |
|---|---|
| `apps/ms-ordem-servico/spec/` (13 arquivos) | Suíte de especificações antiga (formato "grupos 1–9", era pré-monorepo). Foi substituída pelo diretório `specs/` na raiz durante a F1 (Specs 0–7 canônicas, incluindo `0.5-auditoria-specs-originais.md`, que audita justamente essa suíte velha). Nenhuma referência em código, `nest-cli.json`, `tsconfig*`, Jest ou scripts. |
| `export_for_deepseek.sh` | Utilitário pessoal para serializar o repositório e colá-lo num LLM externo (gerava `temp/`). Não faz parte do produto, não é citado por nenhuma spec do novo formato e poluía a raiz. |

## Mantidos deliberadamente

| Caminho | Motivo |
|---|---|
| `jest.config.js` (raiz) | Configuração válida com projetos por app + `libs/shared` (Spec 4 §4.10). |
| `.devcontainer/` | Ambiente de dev no VS Code; documentado como "não-runtime" pela Spec 0 §0.2 e mantido como contexto histórico/ferramental. |
| `docs/aceite/` | Relatórios de aceite versionados (F5). |

## Verificação feita

- `grep` global (código, configs, scripts, specs) sem ocorrências aos caminhos removidos.
- `git ls-files` confirmou que ambos estavam rastreados (remoção via `git rm`).
