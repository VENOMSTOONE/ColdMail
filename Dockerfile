# syntax=docker/dockerfile:1

# Stage 1: Build React/Vite frontend
FROM node:22-bookworm-slim AS frontend-builder
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# Stage 2: Build Express/Prisma backend
FROM node:22-bookworm-slim AS backend-builder
WORKDIR /app/backend
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY backend/package*.json ./
RUN npm ci
COPY backend/prisma ./prisma
RUN npx prisma generate
COPY backend/tsconfig.json ./
COPY backend/src ./src
RUN npm run build

# Stage 3: Production runner (serves both API and built frontend)
FROM node:22-bookworm-slim AS runner
WORKDIR /app/backend
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3001
ENV DATABASE_URL=file:/data/coldmail.db
ENV RESUME_STORAGE_DIR=/data/resumes
ENV FRONTEND_DIST_DIR=/app/frontend/dist

COPY backend/package*.json ./
COPY --from=backend-builder /app/backend/node_modules ./node_modules
COPY --from=backend-builder /app/backend/prisma ./prisma
COPY --from=backend-builder /app/backend/dist ./dist
COPY --from=frontend-builder /app/frontend/dist /app/frontend/dist

RUN mkdir -p /data/resumes

EXPOSE 3001

CMD ["sh", "-c", "mkdir -p /data/resumes && npx prisma db push --skip-generate && node dist/index.js"]
