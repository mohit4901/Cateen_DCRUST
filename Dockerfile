# Production container image for Night Canteen API & Worker processes
FROM node:22-alpine AS base
WORKDIR /app

# Install production deps for server workspace only
COPY package.json package-lock.json ./
COPY server/package.json ./server/package.json
RUN npm ci --workspace=server --omit=dev && npm cache clean --force

# Copy server source
COPY server/ ./server/

# Non-root runtime user
RUN addgroup -S appgroup && adduser -S appuser -G appgroup \
  && mkdir -p /app/server/uploads \
  && chown -R appuser:appgroup /app

USER appuser
WORKDIR /app/server

ENV NODE_ENV=production
EXPOSE 5000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 5000) + '/api/health/db').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
