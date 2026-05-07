FROM mcr.microsoft.com/devcontainers/base:trixie

RUN apt-get update && export DEBIAN_FRONTEND=noninteractive \
  && apt-get -y install --no-install-recommends \
  curl \
  ca-certificates \
  build-essential \
  python3 \
  && rm -rf /var/lib/apt/lists/*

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

USER root
