FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends chromium fonts-liberation ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY src ./src
COPY public ./public
RUN npm run build && chown -R node:node /app
USER node
ENV NODE_ENV=production CHROME_PATH=/usr/bin/chromium
CMD ["node", "src/server.mjs"]
