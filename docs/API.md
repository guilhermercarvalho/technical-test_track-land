# API

Documentação interativa (OpenAPI):

- OS: http://localhost:3000/docs · JSON: `/docs-json`
- Estoque: http://localhost:3001/docs · JSON: `/docs-json`

As rotas de negócio são **versionadas em `/v1`**. Health e métricas permanecem
sem versão (`/health`, `/metrics`).

Autenticação:

1. `POST /v1/auth/login` devolve `accessToken` (JWT curto, default 15m) e
   `refreshToken` (opaco, 7 dias, rotação).
2. Envie `Authorization: Bearer <accessToken>` nas rotas privadas.
3. Renove com `POST /v1/auth/refresh`; revogue com `POST /v1/auth/logout`.

## Convenções

- IDs são UUID.
- Erros seguem o padrão Nest:
  ```json
  { "statusCode": 400, "message": ["..."], "error": "Bad Request" }
  ```
- Paginação: `?page=1&limit=20`; resposta `{ data, meta }`.
- Rate limit: `POST /v1/ordens` 8/min por usuário; login 20/min por IP.
- `Idempotency-Key` (8–128 chars) no POST de OS: repetir com a mesma chave e
  payload retorna a mesma resposta e o header `Idempotent-Replayed: true`.
- RBAC: usuário `CLIENTE` só vê/cancela suas OS; `ADMIN` vê todas. Em caso de
  recurso de outro cliente, a API responde 404 (sem vazar existência).

## ms-ordem-servico (`:3000`)

| Método | Rota | Auth | Descrição |
| --- | --- | --- | --- |
| POST | `/v1/auth/login` | — | Autentica e retorna access + refresh |
| POST | `/v1/auth/refresh` | — | Rotaciona refresh e emite novo access |
| POST | `/v1/auth/logout` | — | Revoga refresh token |
| POST | `/v1/ordens` | Bearer | Cria OS (`CRIADA`) |
| GET | `/v1/ordens` | Bearer | Lista paginada (filtros `status`, `clienteId` admin) |
| GET | `/v1/ordens/:id` | Bearer | Consulta (dono ou admin) |
| POST | `/v1/ordens/:id/cancelar` | Bearer | Cancela (dono ou admin) |

### Login

```bash
curl -s -X POST http://localhost:3000/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"username":"dev","password":"dev-pass"}'
```

```json
{
  "accessToken": "eyJ...",
  "refreshToken": "opaco",
  "tokenType": "Bearer",
  "expiresIn": "15m"
}
```

### Refresh / logout

```bash
curl -s -X POST http://localhost:3000/v1/auth/refresh \
  -H 'Content-Type: application/json' \
  -d '{"refreshToken":"<refresh>"}'

curl -s -X POST http://localhost:3000/v1/auth/logout \
  -H 'Content-Type: application/json' \
  -d '{"refreshToken":"<refresh>"}'
```

Reutilizar um refresh já rotacionado revoga toda a família e responde 401.

### Criar OS

```bash
curl -s -X POST http://localhost:3000/v1/ordens \
  -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: criar-os-123456' \
  -d '{
    "clienteId":"11111111-1111-4111-8111-111111111111",
    "veiculoId":"22222222-2222-4222-8222-222222222222",
    "perfilMonitoramentoId":"33333333-3333-4333-8333-333333333333"
  }'
```

> Para `CLIENTE`, o `clienteId` do corpo é ignorado e o valor do JWT é usado.
> Admin pode informar qualquer cliente.

Resposta inicial: `201` com `status: "CRIADA"` e
`dispositivosReservados: []`. A alocação é assíncrona.

### Listar paginado

```bash
curl -s 'http://localhost:3000/v1/ordens?page=1&limit=20&status=ALOCADA' \
  -H "Authorization: Bearer $TOKEN"
```

```json
{
  "data": [{ "id": "...", "status": "ALOCADA" }],
  "meta": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 }
}
```

### Status possíveis

`CRIADA`, `PENDENTE`, `ALOCADA`, `CANCELADA`.

## ms-estoque (`:3001`)

| Método | Rota | Auth | Descrição |
| --- | --- | --- | --- |
| GET | `/v1/dispositivos` | — | Lista paginada (`status`, `tipo`) |
| GET | `/v1/dispositivos/:id` | — | Consulta dispositivo |
| POST | `/v1/dispositivos` | Bearer + ADMIN | Cadastra dispositivo |
| GET | `/v1/reservas` | Bearer + ADMIN | Lista paginada (`ordemServicoId`, `status`) |

### Criar dispositivo (admin)

```bash
curl -s -X POST http://localhost:3001/v1/dispositivos \
  -H "Authorization: Bearer $ADMIN_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"numeroSerie":"GPS-0001","tipo":"GPS","especificacoes":{"modelo":"TL-100"}}'
```

`tipo`: `GPS`, `SENSOR_TEMPERATURA`, `CHIP_COMUNICACAO`, `SENSOR_PRESSAO`.

### Listar reservas por OS

```bash
curl -s "http://localhost:3001/v1/reservas?ordemServicoId=$ID&page=1&limit=20" \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

## Infra / observabilidade

| Método | Rota | Descrição |
| --- | --- | --- |
| GET | `/health` | Liveness |
| GET | `/health/live` | Liveness |
| GET | `/health/ready` | Postgres + RabbitMQ |
| GET | `/metrics` | Prometheus |

Headers de correlação: `x-request-id` (aceito/gerado) e `x-trace-id` (quando há
trace ativo).

## Códigos de erro comuns

| Código | Situação |
| --- | --- |
| 400 | validação de DTO/UUID, `Idempotency-Key` inválida |
| 401 | token ausente/inválido, refresh expirado/reutilizado |
| 403 | rota admin sem role, usuário sem cliente |
| 404 | recurso inexistente ou fora do escopo do cliente |
| 409 | `numeroSerie` duplicado, `Idempotency-Key` com payload diferente/em andamento |
| 429 | rate limit |
| 503 | readiness falhou (banco/broker) |
