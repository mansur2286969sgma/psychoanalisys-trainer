FROM node:22-bookworm-slim

WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm ci

COPY prisma ./prisma
RUN npx prisma generate

COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npx next build

RUN mkdir -p /app/data
EXPOSE 3000

CMD ["sh", "-c", "npx prisma db push --skip-generate && node --experimental-strip-types prisma/seed.ts && node scripts/create-admin.mjs && exec npx next start -H 0.0.0.0 -p 3000"]
