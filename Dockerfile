# Production full-stack container for MAGIC CHAT (Express + WebSockets + SQLite + Vite SPA)
FROM node:22-slim

WORKDIR /app

# Install dependencies cleanly
COPY package.json ./
COPY bun.lock* package-lock.json* ./
RUN npm install --no-audit --no-fund

# Copy application source and existing SQLite classroom database
COPY . .

# Build frontend assets into /app/dist
RUN npm run build

# Ensure non-root node user owns writable SQLite directory and app files
RUN mkdir -p /app/data && chown -R node:node /app

USER node

ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

CMD ["npm", "start"]
