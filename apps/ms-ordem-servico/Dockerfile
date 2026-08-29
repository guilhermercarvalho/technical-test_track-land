# ms-ordem-servico — build multi-estágio
FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@11 --activate
WORKDIR /app

FROM base AS deps
COPY pnpm-workspace.yaml pnpm-lock.yaml turbo.json package.json ./
COPY apps/ms-ordem-servico/package.json ./apps/ms-ordem-servico/
COPY packages/contracts/package.json ./packages/contracts/
RUN pnpm install --frozen-lockfile --filter ms-ordem-servico...

FROM base AS build
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/apps/ms-ordem-servico/node_modules ./apps/ms-ordem-servico/node_modules
COPY --from=deps /app/packages/contracts ./packages/contracts
COPY . .
RUN pnpm --filter ms-ordem-servico build

FROM node:22-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/apps/ms-ordem-servico/dist ./dist
COPY --from=build /app/apps/ms-ordem-servico/package.json ./package.json
EXPOSE 3000
CMD ["node", "dist/main.js"]
