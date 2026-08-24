#!/usr/bin/env bash
# ⭐ F5/Série de aceite (Spec 6 §6.5):
#   3 execuções funcionais consecutivas verdes + 1 execução extra
#   (idempotência do teardown) + verificação de DLQs vazias.
#
# Entre runs, remove as chaves throttler:* do Redis para eliminar a
# interferência do blockDuration deixado pelo burst do E6 — o cenário k6
# também sonda/aguarda sozinho; aqui é cinto e suspensórios.
set -uo pipefail
cd "$(dirname "$0")/.."

LOGDIR="${LOGDIR:-/tmp/opencode/aceite-$(date +%Y%m%d-%H%M%S)}"
mkdir -p "$LOGDIR"
RUNS_VERDE=0

flush_throttler() {
  docker compose exec -T redis sh -c \
    "redis-cli --scan --pattern 'throttler:*' | xargs -r redis-cli del" >/dev/null 2>&1
}

run_k6() { # $1 = nome do log
  flush_throttler
  set +e
  docker compose --profile loadtest run --rm k6 >"$LOGDIR/$1.log" 2>&1
  local EXIT=$?
  set -e
  local CHECKS
  CHECKS=$(grep -oE 'checks\.+: [0-9.]+%' "$LOGDIR/$1.log" | tail -1 | grep -oE '[0-9.]+' || echo '?')
  printf '%-12s EXIT=%-4s CHECKS=%s%%\n' "$1" "$EXIT" "$CHECKS"
  return $EXIT
}

echo "=== Série de aceite — logs em $LOGDIR ===" 
for i in 1 2 3; do
  if ! run_k6 "run$i"; then
    echo "FALHA: run$i não-verde. Abortando série."
    exit 1
  fi
  RUNS_VERDE=$((RUNS_VERDE + 1))
done

echo "=== Idempotência do teardown (execução imediatamente após a série) ==="
if ! run_k6 "idempotencia"; then
  echo "FALHA: execução de idempotência não-verde."
  exit 1
fi

echo "=== Verificação de estado pós-série ==="
OS=$(docker compose exec -T postgres psql -U postgres -d ms_ordem_servico_db -tAc "SELECT count(*) FROM ordem_servico" | tr -d '[:space:]')
RESERVAS=$(docker compose exec -T postgres psql -U postgres -d ms_estoque_db -tAc "SELECT count(*) FROM reserva" | tr -d '[:space:]')
DISP=$(docker compose exec -T postgres psql -U postgres -d ms_estoque_db -tAc "SELECT count(*) FROM dispositivo" | tr -d '[:space:]')
DLQ=$(docker compose exec -T rabbitmq rabbitmqctl list_queues name messages --quiet 2>/dev/null | grep -iE 'dlq|dead' || true)
echo "ordem_servico=$OS reservas=$RESERVAS dispositivos=$DISP"
if [ -n "$DLQ" ]; then
  echo "DLQs:"; echo "$DLQ"
  if echo "$DLQ" | grep -qvE '(^|\s)[a-z0-9._-]*dlq[a-z0-9._-]*\s+0$'; then
    echo "FALHA: há mensagens acumuladas em DLQ."; exit 1
  fi
else
  echo "Nenhuma fila DLQ declarada (aceitável se nenhum erro ocorreu)."
fi

if [ "$OS" != "0" ] || [ "$RESERVAS" != "0" ]; then
  echo "FALHA: teardown não limpou o estado ($OS OSs, $RESERVAS reservas)."; exit 1
fi

echo "✅ ACEITE OK: ${RUNS_VERDE}/3 runs consecutivos verdes + idempotência + estado limpo."
