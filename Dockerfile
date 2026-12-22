# Build stage: dev dependencies (Vite, TypeScript) never reach the runtime image.
FROM node:26-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# Runtime: production dependencies, server sources and the built PWA only.
FROM node:26-alpine
ENV NODE_ENV=production \
    FH_HOST=0.0.0.0 \
    FH_PORT=3000 \
    FH_DATA_DIR=/data \
    FH_WEB_DIR=/app/dist/web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server ./server
COPY modules ./modules
COPY --from=build /app/dist/web ./dist/web
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/healthz || exit 1
CMD ["node", "server/main.ts"]
