# Spec 7 §7.3 — multi-stage, node:22-alpine, non-root
FROM node:22-alpine AS build
RUN apk add --no-cache python3 make g++ \
    && corepack enable && corepack prepare pnpm@11.23.0 --activate
WORKDIR /repo
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json tsconfig.base.json nest-cli.json ./
COPY libs ./libs
COPY apps ./apps
RUN pnpm install --frozen-lockfile \
    && pnpm run build \
    && pnpm --filter ms-ordem-servico --prod deploy --legacy /out

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY --from=build /out/package.json ./
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /out/dist ./dist
COPY apps/ms-ordem-servico/docker-entrypoint.sh ./docker-entrypoint.sh
RUN chmod +x docker-entrypoint.sh && chown -R node:node /app
USER node
EXPOSE 3000
ENTRYPOINT ["./docker-entrypoint.sh"]
