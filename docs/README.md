# Documentação — Track Land

Este diretório concentra a documentação direcionada do projeto. O
[`README.md`](../README.md) da raiz é a visão geral; aqui estão os guias
operacionais, decisões e explicações detalhadas.

## Comece por aqui

| Perfil | Documento |
| --- | --- |
| **Avaliador / recrutador** | [Guia do Avaliador](https://github.com/guilhermercarvalho/technical-test_track-land/wiki/Guia-do-Avaliador) — mapa requisito → evidência → comando |
| **Quem quer rodar em dev** | [`DESENVOLVIMENTO.md`](DESENVOLVIMENTO.md) |
| **Quem quer rodar em produção** | [`PRODUCAO.md`](PRODUCAO.md) |
| **Quem quer entender o funcionamento** | [`ARQUITETURA.md`](ARQUITETURA.md) e [`EVENTOS.md`](EVENTOS.md) |
| **Quem vai monitorar** | [`MONITORAMENTO.md`](MONITORAMENTO.md) |
| **Quem vai consumir a API** | [`API.md`](API.md) e Swagger `/docs` |
| **Quem vai testar** | [`TESTES.md`](TESTES.md) |
| **Quem vai operar / incidentes** | [`OPERACAO.md`](OPERACAO.md) |
| **Quem vai contribuir** | [`../CONTRIBUTING.md`](../CONTRIBUTING.md) |
| **Segurança** | [`SEGURANCA.md`](SEGURANCA.md) |
| **Decisões de arquitetura** | [`DECISOES.md`](DECISOES.md) |
| **Diagnóstico do refactor** | [`DIAGNOSTICO.md`](DIAGNOSTICO.md) |
| **Wiki (ponto de entrada)** | [Home](https://github.com/guilhermercarvalho/technical-test_track-land/wiki) |

## Mapa da documentação

```
README.md (raiz)
└── docs/
    ├── README.md                 ← este índice
    ├── ARQUITETURA.md            ← componentes, fronteiras, sequências
    ├── API.md                    ← endpoints, exemplos e erros
    ├── EVENTOS.md                ← contratos, topologia, resiliência
    ├── DESENVOLVIMENTO.md        ← dev local, migrations, debug
    ├── PRODUCAO.md               ← deploy, segredos, upgrade, backup
    ├── MONITORAMENTO.md          ← Grafana/Prometheus, métricas, alertas
    ├── TESTES.md                 ← unit, Testcontainers, e2e, k6
    ├── CI-CD.md                  ← workflows, GHCR, release, deploy
    ├── OPERACAO.md               ← runbook e troubleshooting
    ├── SEGURANCA.md              ← controles e checklist
    ├── DECISOES.md               ← ADRs
    └── DIAGNOSTICO.md            ← problemas encontrados e correções

Wiki (repositório separado): https://github.com/guilhermercarvalho/technical-test_track-land/wiki
```

## Documentação viva

- A API expõe **OpenAPI/Swagger** em `/docs` e `/docs-json` em cada serviço.
- Os diagramas usam [Mermaid](https://mermaid.js.org/) e são renderizados no
  GitHub.
- Commands e URLs são validados no CI (lint, build, testes, compose config).
- A **wiki** é mantida no repositório
  `technical-test_track-land.wiki` e publicada em
  https://github.com/guilhermercarvalho/technical-test_track-land/wiki.
