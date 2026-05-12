#!/bin/bash
# set -e

# Define diretório base para os scripts k6
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
# Define diretório de logs relativo à raiz do projeto (dois níveis acima de scripts/k6)
PROJECT_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
LOGS_DIR="$PROJECT_ROOT/logs/k6"
UNIFIED_LOG="$PROJECT_ROOT/logs/k6.json"

mkdir -p "$LOGS_DIR"

echo "===== Cenário: carga no login ====="
k6 run "$SCRIPT_DIR/auth-load.js" \
  --summary-export="$LOGS_DIR/auth-load-summary.json" \
  > "$LOGS_DIR/auth-load.log" 2>&1

echo "===== Cenário: carga na criação de OS ====="
k6 run "$SCRIPT_DIR/os-criacao-load.js" \
  --summary-export="$LOGS_DIR/os-criacao-load-summary.json" \
  > "$LOGS_DIR/os-criacao-load.log" 2>&1

echo "===== Cenário: fluxo de alocação ====="
k6 run "$SCRIPT_DIR/fluxo-alocacao.js" \
  --summary-export="$LOGS_DIR/fluxo-alocacao-summary.json" \
  > "$LOGS_DIR/fluxo-alocacao.log" 2>&1

echo "===== Cenário: fluxo de pendência ====="
k6 run "$SCRIPT_DIR/fluxo-pendencia.js" \
  --summary-export="$LOGS_DIR/fluxo-pendencia-summary.json" \
  > "$LOGS_DIR/fluxo-pendencia.log" 2>&1

echo "===== Gerando resultado unificado ====="
jq -s '{
  auth_load: .[0],
  os_criacao_load: .[1],
  fluxo_alocacao: .[2],
  fluxo_pendencia: .[3]
}' \
  "$LOGS_DIR/auth-load-summary.json" \
  "$LOGS_DIR/os-criacao-load-summary.json" \
  "$LOGS_DIR/fluxo-alocacao-summary.json" \
  "$LOGS_DIR/fluxo-pendencia-summary.json" \
  > "$UNIFIED_LOG"

echo "Resultados individuais em: $LOGS_DIR/"
echo "Resultado unificado em: $UNIFIED_LOG"
