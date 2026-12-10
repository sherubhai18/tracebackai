# Unified Cloud Run Dockerfile (serves backend API + built React SPA)
FROM node:22-alpine AS builder
WORKDIR /workspace

# Build backend
COPY backend/package.json backend/package-lock.json* ./backend/
RUN cd backend && (npm ci || npm install)
COPY backend/tsconfig.json ./backend/
COPY backend/src ./backend/src
RUN cd backend && npm run build

# Build frontend with public VITE_* build args if supplied
ARG VITE_SUPABASE_URL=""
ARG VITE_SUPABASE_ANON_KEY=""
ARG VITE_API_BASE_URL=""
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL
ENV VITE_SUPABASE_ANON_KEY=$VITE_SUPABASE_ANON_KEY
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL

COPY frontend/package.json frontend/package-lock.json* ./frontend/
RUN cd frontend && (npm ci || npm install)
COPY frontend/index.html frontend/tsconfig.json frontend/vite.config.ts ./frontend/
COPY frontend/public ./frontend/public
COPY frontend/src ./frontend/src
RUN cd frontend && npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080
ENV SERVE_STATIC_FRONTEND=true
ENV STATIC_FRONTEND_DIR=/app/public

COPY backend/package.json backend/package-lock.json* ./
RUN npm ci --omit=dev || npm install --omit=dev

COPY --from=builder /workspace/backend/dist ./dist
COPY --from=builder /workspace/frontend/dist ./public

EXPOSE 8080
CMD ["node", "dist/server.js"]
