#!/bin/sh
# Spec 7 §7.3: wait implícito via compose healthcheck; migrations+seed idempotentes → start
set -e
echo "[entrypoint] migrations + seed (ms-estoque)..."
node dist/apps/ms-estoque/src/infrastructure/scripts/seed-perfis.js
echo "[entrypoint] iniciando app..."
exec node dist/apps/ms-estoque/src/main.js
