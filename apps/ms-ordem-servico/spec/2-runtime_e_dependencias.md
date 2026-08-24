Para garantir que a instalação ocorra sem divergências e respeitando as restrições de compatibilidade identificadas durante as avaliações críticas, fixamos abaixo as versões do runtime, do gerenciador de pacotes e de **todas** as dependências do `ms-ordem-servico`.

---

## 1. Runtime e gerenciador de pacotes

| Ferramenta  | Versão fixada                          | Justificativa                                                                                                                           |
| ----------- | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| **Node.js** | **20.18.0** (LTS)                      | Compatível com todas as bibliotecas (OTel SDK ≥18, TypeORM e NestJS recomendam ≤22). É a mesma versão usada na imagem `node:20-alpine`. |
| **npm**     | **10.8.2** (integrado ao Node 20.18.0) | Evita surpresas com comportamento de resolução de dependências.                                                                         |

---

## 2. `package.json` do `ms-ordem-servico`

> **Nota sobre `@nestjs/common` e `@golevelup/nestjs-rabbitmq`:**
> A versão `9.0.0` do `@golevelup/nestjs-rabbitmq` exige **pelo menos** `@nestjs/common@^11.1.17` e `@nestjs/core@^11.1.17`. O conjunto abaixo foi resolvido e instalado com sucesso pelo npm, sem conflitos.

```json
{
  "name": "ms-ordem-servico",
  "version": "1.0.0",
  "private": true,
  "engines": {
    "node": "20.18.0",
    "npm": "10.8.2"
  },
  "scripts": {
    "build": "nest build",
    "start:dev": "nest start --watch",
    "start:prod": "node dist/main",
    "lint": "eslint \"{src,apps,libs,test}/**/*.ts\" --fix",
    "format": "prettier --write \"src/**/*.ts\" \"test/**/*.ts\"",
    "test:unit": "jest",
    "test:integration": "jest --config ./test/jest-integration.json",
    "migration:run": "typeorm migration:run"
  },
  "dependencies": {
    "@golevelup/nestjs-rabbitmq": "9.0.0",
    "@nestjs-redis/throttler-storage": "1.2.0",
    "@nestjs/common": "11.1.19",
    "@nestjs/config": "4.0.4",
    "@nestjs/core": "11.1.19",
    "@nestjs/jwt": "11.0.2",
    "@nestjs/passport": "11.0.5",
    "@nestjs/platform-express": "11.1.19",
    "@nestjs/schedule": "6.1.3",
    "@nestjs/swagger": "11.4.2",
    "@nestjs/terminus": "11.1.1",
    "@nestjs/throttler": "6.5.0",
    "@nestjs/typeorm": "11.0.1",
    "@opentelemetry/api": "1.9.1",
    "@opentelemetry/core": "2.7.1",
    "@opentelemetry/exporter-prometheus": "0.217.0",
    "@opentelemetry/exporter-trace-otlp-grpc": "0.217.0",
    "@opentelemetry/instrumentation-express": "0.65.0",
    "@opentelemetry/instrumentation-http": "0.217.0",
    "@opentelemetry/instrumentation-pino": "0.63.0",
    "@opentelemetry/instrumentation-typeorm": "0.17.0",
    "@opentelemetry/sdk-metrics": "2.7.1",
    "@opentelemetry/sdk-node": "0.217.0",
    "class-transformer": "0.5.1",
    "class-validator": "0.15.1",
    "helmet": "8.1.0",
    "nestjs-pino": "4.6.1",
    "passport": "0.7.0",
    "passport-jwt": "4.0.1",
    "pg": "8.20.0",
    "pino": "10.3.1",
    "reflect-metadata": "0.2.2",
    "rxjs": "7.8.2",
    "typeorm": "0.3.28",
    "uuid": "14.0.0"
  },
  "devDependencies": {
    "@nestjs/cli": "11.0.21",
    "@nestjs/schematics": "11.1.0",
    "@nestjs/testing": "11.1.19",
    "@types/express": "5.0.6",
    "@types/jest": "30.0.0",
    "@types/node": "25.6.1",
    "@types/passport-jwt": "4.0.1",
    "@types/uuid": "10.0.0",
    "eslint": "9.39.4",
    "eslint-config-prettier": "10.1.8",
    "jest": "30.4.0",
    "prettier": "3.8.3",
    "source-map-support": "0.5.21",
    "supertest": "7.2.2",
    "ts-jest": "29.4.9",
    "ts-loader": "9.5.7",
    "ts-node": "10.9.2",
    "tsconfig-paths": "4.2.0",
    "typescript": "6.0.3"
  }
}
```

---

## 3. Justificativa das escolhas críticas

| Pacote                                                | Versão                                                    | Por quê                                                                                                                      |
| ----------------------------------------------------- | --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `@golevelup/nestjs-rabbitmq`                          | **9.0.0**                                                 | Versão estável que exige `@nestjs/common@^11.1.17` e `@nestjs/core@^11.1.17`, resolvida sem conflitos.                       |
| `@nestjs/common`, `@nestjs/core` e demais `@nestjs/*` | **11.1.19**                                               | Conjunto coeso exigido pela versão 9.0.0 do `@golevelup/nestjs-rabbitmq`.                                                    |
| `@nestjs/throttler`                                   | **6.5.0**                                                 | Compatível com NestJS 11 e com o storage Redis `@nestjs-redis/throttler-storage@1.2.0`.                                      |
| `@nestjs-redis/throttler-storage`                     | **1.2.0**                                                 | Versão mais recente que funciona com `@nestjs/throttler@^6.5.0` e NestJS 11.                                                 |
| `typeorm`                                             | **0.3.28**                                                | Suporta `SKIP LOCKED` via `QueryBuilder` e aceita `redis@^5.0.14` (peer optional), eliminando conflitos com o storage Redis. |
| `@opentelemetry/sdk-node` e pacotes OTel              | **0.217.0** (SDK) + **instrumentações compatíveis**       | Canal experimental atual do OTel, compatível com Node.js 20.18.0.                                                            |
| `@opentelemetry/instrumentation-nestjs-core`          | **ausente**                                               | A instrumentação NestJS é experimental e causa conflitos com `FilesInterceptor`. Usaremos spans manuais, conforme planejado. |
| `@opentelemetry/propagator-w3c`                       | **substituído por `@opentelemetry/core`**                 | O propagador W3C (`W3CTraceContextPropagator`) já está incluído em `@opentelemetry/core`.                                    |
| `pino-opentelemetry`                                  | **substituído por `@opentelemetry/instrumentation-pino`** | Pacote oficial do OTel para integração com Pino.                                                                             |
| `typescript`                                          | **6.0.3**                                                 | Versão instalada com sucesso, compatível com o ecossistema.                                                                  |
| `uuid`                                                | **14.0.0**                                                | Geração de UUIDs para chaves de idempotência e IDs de entidades.                                                             |
| `pino`                                                | **10.3.1**                                                | Versão estável mais recente, compatível com `nestjs-pino@4.6.1`.                                                             |

---

## 4. Instruções para validação

1. **Certifique-se de usar as versões exatas de Node e npm:**
   ```bash
   nvm install 20.18.0
   nvm use 20.18.0
   npm install -g npm@10.8.2
   ```

2. **Crie um diretório limpo e coloque o `package.json` acima.**

3. **Execute a instalação:**
   ```bash
   npm install
   ```

4. **Verifique se não há erros de peer dependency:**
   ```bash
   npm ls --depth=0
   ```

5. **Audite vulnerabilidades:**
   ```bash
   npm audit
   ```
   O resultado esperado é `found 0 vulnerabilities`.

Com essas versões, a instalação foi concluída com sucesso e o ambiente está pronto para iniciar a implementação do **Grupo 1** conforme as especificações.
