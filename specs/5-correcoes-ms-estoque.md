# Spec 5 – Correções: ms-estoque

> Resolve C2 (lado estoque), C3, C4, C5 (consumidor), M3, M6, M7, M8, B4 + divergências B1/E1–E4 da auditoria.

## 5.1 Topologia e retry

- Adota topologia/protocolo da Spec 3 (`trackland.*`, filas delay **sem** `x-dead-letter-routing-key`, `entry.count`).
- Remover `RetryHelper.handleFailureTransient` atual (publicação manual duplicada); consumidor usa apenas nack(false) OU terminal direto.
- Filas de consumo: `estoque.os-criada` (rk `os.criada`) e `estoque.os-cancelada` (rk `os.cancelada`) — nomes novos, bindings via constantes compartilhadas.
- DLQ terminal própria: fila `dlq.estoque` bind `estoque.#` (não `#` — não rouba mensagens do serviço de OS).

## 5.2 Perfil desconhecido ≠ erro permanente (C3)

- Nova exceção de negócio: `PerfilNaoMapeadoException extends DomainException` em `PerfilToDispositivosService`.
- Consumer `os.criada`: captura a exceção → publica `estoque.indisponivel` com:
  ```json
  { "ordemServicoId": "...", "dispositivosFaltantes": ["PERFIL_NAO_MAPEADO"], "motivo": "PERFIL_NAO_MAPEADO" }
  ```
  → ack. OS entra `PENDENTE_ESTOQUE` no ms-ordem-servico.
- Teste: OS com perfil inexistente termina PENDENTE_ESTOQUE (integração ponta-a-ponta) e nada vai à DLQ.

## 5.3 Idempotência robusta (M3)

- Migration nova: unique constraint `(eventType, aggregateId)` em `idempotency_records`; índice também em `(perfil_monitoramento_id, tipo_dispositivo)` na `perfil_dispositivo`.
- Chave canônica única por consumidor: `('os.criada', ordemServicoId)` e `('os.cancelada', ordemServicoId)`; remover chave paralela `'PROCESSAR_OS'` do use case (idempotência fica no consumer, um único ponto).
- `IdempotencyService` (shared): check+insert atômico via INSERT ... ON CONFLICT DO NOTHING retornando se ganhou o direito de processar.

## 5.4 Reserva sem corrida (verificação dentro do lock)

- Substituir fluxo "verificar fora → reservar depois" por **uma transação**:
  ```sql
  SELECT id FROM dispositivo
   WHERE tipo = :tipo AND status = 'DISPONIVEL'
   ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED;
  ```
  por tipo exigido; faltante → rollback total → publica `indisponivel(motivo=ESTOQUE_INSUFICIENTE)`.
- Elimina a janela TOCTOU (bug #6 do diagnóstico) e o erro transitório `"Um ou mais dispositivos não estão disponíveis"`.

## 5.5 Expiração de reservas segura (M8)

Job `liberar-reservas-expiradas.job.ts`:
- Uma **transação por OS expirada** (não por dispositivo).
- Idempotência `('expiracao', ordemServicoId)` para não disputar com cancelamento simultâneo: se reserva já liberada → skip silencioso (nunca exceção).
- Publica `estoque.disponivel(ordemServicoId?, seriais[])` **após commit**.

## 5.6 Publicação pós-commit (M7)

- `reserva.controller.ts` (DELETE /reservas/:id) e qualquer outro ponto: publicar eventos somente após commit (helper `afterCommit(em, fn)` na shared ou mover publish para fora do callback).

## 5.7 Enum + seeds (B4, L5)

- `TipoDispositivo` ganha `SENSOR_PRESSAO = 'SENSOR_PRESSAO'`.
- Migration: `ALTER TYPE dispositivo_tipo_enum ADD VALUE 'SENSOR_PRESSAO'`.
- Seed perfis (idempotente):
  - `FROTA_LEVE (33d5ca9c-…)` → GPS, SENSOR_TEMPERATURA, CHIP_COMUNICACAO
  - `FROTA_PESADA (21f03b20-…)` → **SENSOR_PRESSAO** (permite indisponibilidade real → realocação F4)
- Unique constraint em `perfil_dispositivo(perfilMonitoramentoId, tipoDispositivo)`.

## 5.8 API canônica

| Rota | Auth | Notas |
|---|---|---|
| `POST /dispositivos` | admin | valida `numeroSerie` duplicado → **409** (tratar violação unique, hoje vira 500); publica `estoque.disponivel(null,[serial])` pós-commit |
| `DELETE /dispositivos/:id` | admin | **nova**: só se `DISPONIVEL`; senão 409 |
| `GET /dispositivos/disponiveis?tipos=` | service/admin | valor inválido de tipo → 400 (hoje vira "faltante" silencioso) |
| demais rotas existentes | — | mantidas |

- `ServiceGuard`: unifica semântica — sem user → 401; role insuficiente → 403.

## 5.9 Consumo `os.cancelada`

- Idempotência no consumer (`os.cancelada` + id) antes do use case.
- Reserva já inexistente/liberada → ack idempotente (sem exceção).

## 5.10 Critérios de aceite

- [ ] Integração: 2 consumers concorrentes processam a mesma mensagem → efeito único (constraint prova)
- [ ] Integração: falha transitória 3× em `os.criada` → mensagem termina em `dlq.estoque`
- [ ] Integração: perfil desconhecido → `indisponivel(PERFIL_NAO_MAPEADO)` publicado, ack, DLQ vazia
- [ ] Integração: corrida de reserva (N mensagens simultâneas, estoque para N-2) → N-2 ALOCADAS, 2 INDISPONÍVEIS, nenhum deadlock
- [ ] `POST /dispositivos` com serie duplicada → 409

---

## 5.11 Status de implementação (F3 ✅)

- **C3** `PerfilNaoMapeadoException` lançada pelo serviço de perfil; consumer captura e publica `estoque.indisponivel(motivo='PERFIL_NAO_MAPEADO')` com ACK. Coberto por specs do consumer e do serviço.
- **M4/§5.4** reserva transacional única `reservarPorTipos` com `FOR UPDATE SKIP LOCKED` + rollback total quando falta tipo (`EstoqueInsuficienteException.faltantes` → evento com motivo `ESTOQUE_INSUFICIENTE`). Chave paralela `'PROCESSAR_OS'` removida.
- **M3/§5.3** `claim()` atômico nos consumers (`os.criada`/`os.cancelada`) + migration UNIQUE `(eventType, aggregateId)`; duplicado → ack silencioso.
- **§5.5** job de expiração: transação por OS, claim `('expiracao', osId)`, publish só após commit.
- **M7/§5.6** `reserva.controller` publica depois do commit.
- **§5.7** `SENSOR_PRESSAO` no enum + migrations (ALTER TYPE ×2) + seed FROTA_PESADA (21f03b20…) com SENSOR_PRESSAO+GPS.
- **§5.8** POST serial duplicado→409 (`NumeroSerieDuplicadoException`), nova rota `DELETE /dispositivos/:id` (admin, bloqueia RESERVADO, auditoria), `GET /dispositivos/disponiveis` valida tipos→400, ServiceGuard 401/403 corretos.
- **§5.9** consumer `os.cancelada` com claim canônica; chave paralela `'cancelamento'` removida do use case.
- Pendências pós-F3 (F5): testes de integração contra RabbitMQ real (fila delay/rk preservada, DLQ terminal após 3×).
