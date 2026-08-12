import dotenv from "dotenv";

dotenv.config();

export const config = {
  port: Number(process.env.PORT ?? 4000),
  mongoUri: process.env.MONGODB_URI ?? "mongodb://localhost:27017/omniflow",
  redisUrl: process.env.REDIS_URL ?? "redis://localhost:6379",
  corsOrigin: process.env.CORS_ORIGIN ?? "http://localhost:3000",
  telemetryIntervalMs: Number(process.env.TELEMETRY_INTERVAL_MS ?? 1500),
  flushIntervalMs: Number(process.env.FLUSH_INTERVAL_MS ?? 10000),
  cacheTtlSeconds: Number(process.env.CACHE_TTL_SECONDS ?? 60),
} as const;
