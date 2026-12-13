#!/usr/bin/env bash
# Sobe o stack completo, espera os healthchecks e roda os cenários funcionais.
# Uso: pnpm e2e   (defina KEEP=1 para manter o stack no final)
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

echo "==> Resetando stack (volumes incluídos) para um e2e determinístico"
if [[ "${RESET:-1}" == "1" ]]; then
  docker compose down -v
fi

echo "==> Subindo stack (build + healthchecks)"
docker compose up -d --build --wait

wait_http() {
  local url="$1"
  for _ in $(seq 1 30); do
    if curl -fsS "$url" >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  echo "timeout aguardando $url" >&2
  return 1
}

echo "==> Healthchecks de aplicação e observabilidade"
wait_http "http://localhost:${OS_PORT:-3000}/health/ready"
wait_http "http://localhost:${ESTOQUE_PORT:-3001}/health/ready"
wait_http "http://localhost:${PROMETHEUS_PORT:-9090}/-/healthy"
wait_http "http://localhost:9093/-/healthy"
wait_http "http://localhost:3100/metrics"
wait_http "http://localhost:3200/metrics"

echo "==> Fluxo feliz (ALOCADA)"
docker compose --profile loadtest run --rm k6-fluxo

echo "==> Pendência (PENDENTE)"
docker compose --profile loadtest run --rm k6-pendencia

echo "==> Cancelamento (CANCELADA)"
docker compose --profile loadtest run --rm k6-cancelamento

echo "==> Rate limit (observacional)"
docker compose --profile loadtest run --rm k6-rate

echo "==> E2E concluído."
echo "    API OS:      http://localhost:${OS_PORT:-3000}"
echo "    API Estoque: http://localhost:${ESTOQUE_PORT:-3001}"
echo "    Grafana:     http://localhost:${GRAFANA_PORT:-3002} (admin/admin por padrão no .env)"
