# Build stage
FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json ./
COPY svelte.config.js ./
RUN npm ci
COPY . .
# Plugins from the installation's plugins/ folder (compose additional context);
# the app resolves them as ../plugins
COPY --from=plugins . /plugins
RUN npm run build
RUN npm prune --omit=dev --ignore-scripts

# Runtime stage
FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
# adapter-node rejects bodies over 512K by default. Allow the 200 MiB per-file
# upload limit (api/assets) plus multipart overhead; Caddy caps at 210MB.
ENV BODY_SIZE_LIMIT=201M
COPY --from=builder /app/build ./build
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/package.json .
COPY --from=builder /app/drizzle ./drizzle
COPY entrypoint.sh .
RUN chmod +x entrypoint.sh
EXPOSE 3000
ENTRYPOINT ["./entrypoint.sh"]
