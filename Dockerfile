# Reproducible, non-root Next.js production image. The index digest is pinned;
# update it deliberately when taking a reviewed Node.js base-image refresh.
FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS deps
WORKDIR /app
ENV HUSKY=0
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
ARG NEXT_PUBLIC_APP_URL=https://app.example.invalid
ARG NEXT_PUBLIC_BASE_URL=/
ARG NEXT_PUBLIC_KEYCLOAK_URL=https://auth.example.invalid
ARG NEXT_PUBLIC_GRAPH_EXPLORER_ENABLED=false
ARG NEXT_PUBLIC_GRAPH_EVIDENCE_ENABLED=false
ARG NEXT_PUBLIC_M02_TIMING_ENABLED=false
ENV NEXT_PUBLIC_APP_URL=${NEXT_PUBLIC_APP_URL} \
    NEXT_PUBLIC_BASE_URL=${NEXT_PUBLIC_BASE_URL} \
    NEXT_PUBLIC_KEYCLOAK_URL=${NEXT_PUBLIC_KEYCLOAK_URL} \
    NEXT_PUBLIC_GRAPH_EXPLORER_ENABLED=${NEXT_PUBLIC_GRAPH_EXPLORER_ENABLED} \
    NEXT_PUBLIC_GRAPH_EVIDENCE_ENABLED=${NEXT_PUBLIC_GRAPH_EVIDENCE_ENABLED} \
    NEXT_PUBLIC_M02_TIMING_ENABLED=${NEXT_PUBLIC_M02_TIMING_ENABLED}
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS runner
WORKDIR /app
ARG NEXT_PUBLIC_APP_URL=https://app.example.invalid
ARG NEXT_PUBLIC_BASE_URL=/
ARG NEXT_PUBLIC_KEYCLOAK_URL=https://auth.example.invalid
ARG NEXT_PUBLIC_GRAPH_EXPLORER_ENABLED=false
ARG NEXT_PUBLIC_GRAPH_EVIDENCE_ENABLED=false
ARG NEXT_PUBLIC_M02_TIMING_ENABLED=false
LABEL com.chefkix.public-app-url=${NEXT_PUBLIC_APP_URL} \
      com.chefkix.public-api-url=${NEXT_PUBLIC_BASE_URL} \
      com.chefkix.public-auth-url=${NEXT_PUBLIC_KEYCLOAK_URL} \
      com.chefkix.graph-explorer-enabled=${NEXT_PUBLIC_GRAPH_EXPLORER_ENABLED} \
      com.chefkix.graph-evidence-enabled=${NEXT_PUBLIC_GRAPH_EVIDENCE_ENABLED} \
      com.chefkix.m02-timing-enabled=${NEXT_PUBLIC_M02_TIMING_ENABLED}
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3000
RUN addgroup -S -g 1001 nodejs \
    && adduser -S -u 1001 -G nodejs nextjs
COPY --from=build --chown=1001:1001 /app/public ./public
COPY --from=build --chown=1001:1001 /app/.next/standalone ./
COPY --from=build --chown=1001:1001 /app/.next/static ./.next/static
USER 1001:1001
EXPOSE 3000
CMD ["node", "server.js"]
