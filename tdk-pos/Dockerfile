FROM node:22-bookworm-slim AS build

WORKDIR /app
COPY package.json package-lock.json ./
COPY scripts/patch-next-devtools-pointer-lifecycle.mjs ./scripts/
RUN npm ci --no-audit --no-fund --foreground-scripts --fetch-retries=5 --fetch-timeout=120000
COPY . .
ARG NEXT_PUBLIC_DEVICE_AGENT_URL=http://127.0.0.1:5168
ENV NEXT_PUBLIC_DEVICE_AGENT_URL=$NEXT_PUBLIC_DEVICE_AGENT_URL
RUN npm run build && npm prune --omit=dev

FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production \
    PORT=3000
WORKDIR /app

COPY --from=build --chown=node:node /app/package.json ./package.json
COPY --from=build --chown=node:node /app/server.cjs ./server.cjs
COPY --from=build --chown=node:node /app/kds-ingress.cjs ./kds-ingress.cjs
COPY --from=build --chown=node:node /app/src/lib/owner-setup-mode.cjs ./src/lib/owner-setup-mode.cjs
COPY --from=build --chown=node:node /app/scripts/recover-owner-program-password.cjs ./scripts/recover-owner-program-password.cjs
COPY --from=build --chown=node:node /app/next.config.ts ./next.config.ts
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/.next ./.next
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build /app/scripts/verify-runtime-files.cjs /tmp/verify-runtime-files.cjs

# Fail the image build if a server entrypoint's local or package dependency is
# missing from the final runtime filesystem. The checker is removed afterward.
RUN node /tmp/verify-runtime-files.cjs /app \
    && rm /tmp/verify-runtime-files.cjs

RUN mkdir -p /app/public/uploads/menu /app/storage/receipt-logo /app/storage/tdktv-images \
    && chown -R node:node /app/public/uploads /app/storage /app/.next

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://' + (process.env.TDK_APP_BIND_HOST || '127.0.0.1') + ':3000/api/pos-settings/login-mode').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["npm", "run", "start"]
