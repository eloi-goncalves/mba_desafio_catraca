# deps: dependências completas (lint, tipos, testes)
FROM node:24.23.0-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# dev: usado pelos gates (compose.gates.yaml)
FROM deps AS dev
COPY . .

# runtime: usado pelo compose.yaml; executa os .ts direto (type stripping do Node 24)
FROM node:24.23.0-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY src ./src
COPY migrations ./migrations
USER node
EXPOSE 8080
CMD ["node", "src/main.ts"]
