# ms-ordem-servico — build multi-estágio (monorepo pnpm)
FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@11.0.0 --activate
WORKDIR /repo

FROM base AS build
COPY .npmrc pnpm-workspace.yaml pnpm-lock.yaml package.json turbo.json ./
COPY packages ./packages
COPY apps ./apps
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @trackland/contracts build \
  && pnpm --filter @trackland/shared build \
  && pnpm --filter ms-ordem-servico build
# Pacote autocontido: dist + dependências de produção + workspace packages.
RUN pnpm --filter ms-ordem-servico deploy --prod --legacy /prod/app

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /prod/app ./
USER node
EXPOSE 3000
CMD ["node", "dist/main.js"]
