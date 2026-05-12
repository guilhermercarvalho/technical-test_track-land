#!/bin/bash
# Ajusta permissões do Docker socket e inicia o comando original

# Executa nosso script de ajuste de grupo Docker
if [ -f /usr/local/share/docker-init/ensure-docker-group.sh ]; then
    /usr/local/share/docker-init/ensure-docker-group.sh
fi

# Executa o comando original (CMD)
exec "$@"
