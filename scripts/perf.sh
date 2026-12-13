#!/usr/bin/env bash
# Gate de performance/SLO: sobe o stack, roda 2m de carga e falha se os
# thresholds do k6 forem violados. Uso: pnpm perf (KEEP=1 mantém o stack).
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [[ -f .env ]]; then
  set -a; . ./.env; set +a
fi

cleanup() {
  if [[ "${KEEP:-0}" != "1" ]]; then
    docker compose down
  fi
}
trap cleanup EXIT

if [[ "${RESET:-1}" == "1" ]]; then
  echo "==> Resetando volumes para um gate determinístico"
  docker compose down -v
fi

echo "==> Subindo stack"
docker compose up -d --build --wait

echo "==> Carga: VUS=${VUS:-3} DURATION=${DURATION:-2m}"
docker compose --profile loadtest run --rm \
  -e VUS="${VUS:-3}" \
  -e DURATION="${DURATION:-2m}" \
  -e SLEEP="${SLEEP:-8}" \
  k6-load

echo "==> Gate de performance concluído."
