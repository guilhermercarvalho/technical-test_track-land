#!/bin/sh
# Spec 7 §7.3: wait implícito via compose healthcheck; migrations+seed idempotentes → start
set -e
echo "[entrypoint] migrations + seed (ms-ordem-servico)..."
node dist/apps/ms-ordem-servico/src/infrastructure/scripts/seed-default-user.js
echo "[entrypoint] iniciando app..."
exec node dist/apps/ms-ordem-servico/src/main.js
