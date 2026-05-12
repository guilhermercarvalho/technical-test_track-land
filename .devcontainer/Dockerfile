FROM mcr.microsoft.com/devcontainers/base:trixie

# Instala dependências essenciais (inclui sudo, curl, etc.)
RUN apt-get update && export DEBIAN_FRONTEND=noninteractive \
    && apt-get -y install --no-install-recommends \
    curl \
    ca-certificates \
    build-essential \
    python3 \
    gpg \
    && rm -rf /var/lib/apt/lists/*

# ------------------------------------------------------------
# Instala o k6 (ferramenta de testes de carga/aceitação)
# Utiliza o método recomendado com gpg --dearmor
# Documentação: https://grafana.com/docs/k6/latest/get-started/installation/
# ------------------------------------------------------------
RUN curl -fsSL https://dl.k6.io/key.gpg | \
    gpg --dearmor -o /usr/share/keyrings/k6-archive-keyring.gpg \
    && echo "deb [signed-by=/usr/share/keyrings/k6-archive-keyring.gpg] https://dl.k6.io/deb stable main" \
    | tee /etc/apt/sources.list.d/k6.list \
    && apt-get update \
    && apt-get install -y k6 \
    && rm -rf /var/lib/apt/lists/*

# ------------------------------------------------------------
# 🔧 Prepara o usuário 'vscode' para acessar o socket Docker
# que será montado em /var/run/docker.sock no runtime.
#
# Como o socket pertence ao grupo 'docker' no host (GID pode variar),
# precisamos descobrir esse GID no momento da execução e adicionar
# o usuário 'vscode' a um grupo com o mesmo GID.
#
# A solução utiliza um script de entrada (entrypoint) que ajusta
# os grupos após o container iniciar, mas antes do VS Code conectar.
# No Dockerfile, podemos garantir que o script exista.
# ------------------------------------------------------------

# Cria um script que será executado antes de iniciar a sessão
RUN mkdir -p /usr/local/share/docker-init \
    && echo '#!/bin/bash' > /usr/local/share/docker-init/ensure-docker-group.sh \
    && echo 'DOCKER_SOCKET=/var/run/docker.sock' >> /usr/local/share/docker-init/ensure-docker-group.sh \
    && echo 'if [ -S "$DOCKER_SOCKET" ]; then' >> /usr/local/share/docker-init/ensure-docker-group.sh \
    && echo '    DOCKER_GID=$(stat -c "%g" $DOCKER_SOCKET 2>/dev/null || echo "")' >> /usr/local/share/docker-init/ensure-docker-group.sh \
    && echo '    if [ -n "$DOCKER_GID" ] && [ "$DOCKER_GID" != "0" ]; then' >> /usr/local/share/docker-init/ensure-docker-group.sh \
    && echo '        # Cria um grupo com o GID do docker do host' >> /usr/local/share/docker-init/ensure-docker-group.sh \
    && echo '        sudo groupadd --gid $DOCKER_GID docker-host 2>/dev/null || true' >> /usr/local/share/docker-init/ensure-docker-group.sh \
    && echo '        # Adiciona o usuário vscode a esse grupo' >> /usr/local/share/docker-init/ensure-docker-group.sh \
    && echo '        sudo usermod -aG $DOCKER_GID vscode 2>/dev/null || true' >> /usr/local/share/docker-init/ensure-docker-group.sh \
    && echo '        echo "Usuário vscode adicionado ao grupo docker-host (GID: $DOCKER_GID)"' >> /usr/local/share/docker-init/ensure-docker-group.sh \
    && echo '    fi' >> /usr/local/share/docker-init/ensure-docker-group.sh \
    && echo 'fi' >> /usr/local/share/docker-init/ensure-docker-group.sh \
    && chmod +x /usr/local/share/docker-init/ensure-docker-group.sh

# -------------------------------------------------------------------
# Instala Node.js via NVM como o usuário 'vscode'
# -------------------------------------------------------------------
USER vscode
ENV NVM_DIR /home/vscode/.nvm
RUN curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash

RUN bash -c "source $NVM_DIR/nvm.sh \
    && nvm install 20.18.0 \
    && nvm use 20.18.0 \
    && nvm alias default 20.18.0 \
    && npm install -g npm@10.8.2"

RUN echo 'source $NVM_DIR/nvm.sh' >> /home/vscode/.bashrc \
    && echo 'source $NVM_DIR/nvm.sh' >> /home/vscode/.profile

# -------------------------------------------------------------------
# Ajusta o entrypoint para rodar nosso script de permissão Docker
# -------------------------------------------------------------------
USER root
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["sleep", "infinity"]
