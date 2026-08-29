#!/usr/bin/env bash
# pnpm e2e — garante que o sistema funciona integralmente.
# Sobra: infra + apps → roda k6 (MODE=e2e, /k6/e2e/aceite.js) → verifica exit code.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

export COMPOSE_PROFILES="${COMPOSE_PROFILES:-loadtest e2e}"

echo "==> [e2e] subindo a stack completa..."
docker compose up -d --build --wait

echo "==> [e2e] executando cenário de aceite integral (k6)..."
set +e
docker compose run --rm k6-e2e
E2E_EXIT=$?
set -e

echo "==> [e2e] limpeza da stack (mantém volumes p/ debug)..."
# mantém a stack de pé por padrão; logs ficam disponíveis

if [ "$E2E_EXIT" -ne 0 ]; then
  echo "==> [e2e] FALHOU (exit $E2E_EXIT)"
  exit "$E2E_EXIT"
fi

echo "==> [e2e] OK — sistema integralmente funcional."
