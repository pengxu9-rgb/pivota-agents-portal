# syntax=docker/dockerfile:1
# agents.pivota.cc + developer.pivota.cc (Next.js 15) on Cloud Run. Node 22 matches Vercel.

FROM node:22-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-slim AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# NEXT_PUBLIC_API_URL is needed at BUILD time: next.config.ts computes the
# /developers/docs rewrite destinations from it and bakes them into the routes
# manifest, and it is inlined into the client bundle. The default IS the production
# value, so the deploy workflow, the PR build and a hand-run build all agree.
ARG NEXT_PUBLIC_API_URL=https://api.pivota.cc
# Portal v2 (the redesigned shell and pages) is a BUILD-time flag: next build inlines it,
# so it is fixed per image. Default off; only the literal string "true" turns it on.
ARG NEXT_PUBLIC_FEATURE_PORTAL_V2=false
ARG NEXT_PUBLIC_FEATURE_SANDBOX=false
ARG NEXT_PUBLIC_SANDBOX_BROWSER_SEARCH=false
# The Go live status page (lib/features.ts GO_LIVE_ENABLED). Default off.
ARG NEXT_PUBLIC_FEATURE_GO_LIVE=false
ENV NEXT_PUBLIC_FEATURE_SANDBOX=$NEXT_PUBLIC_FEATURE_SANDBOX NEXT_PUBLIC_SANDBOX_BROWSER_SEARCH=$NEXT_PUBLIC_SANDBOX_BROWSER_SEARCH \
    NEXT_PUBLIC_FEATURE_GO_LIVE=$NEXT_PUBLIC_FEATURE_GO_LIVE
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL NEXT_TELEMETRY_DISABLED=1 \
    NEXT_PUBLIC_FEATURE_PORTAL_V2=$NEXT_PUBLIC_FEATURE_PORTAL_V2
RUN npm run build

FROM node:22-slim AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
RUN groupadd -g 1001 nodejs && useradd -u 1001 -g nodejs -m nextjs
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
RUN mkdir -p /app/.next/cache && chown -R nextjs:nodejs /app/.next
USER nextjs
ENV PORT=8080 HOSTNAME=0.0.0.0
EXPOSE 8080
CMD ["node", "server.js"]
