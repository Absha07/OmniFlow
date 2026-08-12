import Redis from "ioredis";
import { config } from "../config.js";
import type { AlertEvent, AnalyticsSnapshot, TelemetryHit } from "../types.js";

const KEYS = {
  telemetryBuffer: "omniflow:telemetry:buffer",
  telemetryLatest: "omniflow:telemetry:latest",
  analyticsHot: "omniflow:analytics:hot",
  alertsFeed: "omniflow:alerts:feed",
  routesSnapshot: "omniflow:routes:snapshot",
  hitCounter: "omniflow:telemetry:hits",
} as const;

/** Minimal in-memory stand-in when Redis is unavailable. */
class MemoryStore {
  private strings = new Map<string, string>();
  private lists = new Map<string, string[]>();
  private counters = new Map<string, number>();

  async get(key: string) {
    return this.strings.get(key) ?? null;
  }
  async set(key: string, value: string, _ex?: string, _ttl?: number) {
    this.strings.set(key, value);
    return "OK";
  }
  async lpush(key: string, value: string) {
    const list = this.lists.get(key) ?? [];
    list.unshift(value);
    this.lists.set(key, list);
    return list.length;
  }
  async ltrim(key: string, start: number, stop: number) {
    const list = this.lists.get(key) ?? [];
    const end = stop < 0 ? list.length + stop + 1 : stop + 1;
    this.lists.set(key, list.slice(start, end));
    return "OK";
  }
  async lrange(key: string, start: number, stop: number) {
    const list = this.lists.get(key) ?? [];
    const end = stop < 0 ? undefined : stop + 1;
    return list.slice(start, end);
  }
  async incr(key: string) {
    const n = (this.counters.get(key) ?? Number(this.strings.get(key) ?? 0)) + 1;
    this.counters.set(key, n);
    this.strings.set(key, String(n));
    return n;
  }
  async expire(_key: string, _ttl: number) {
    return 1;
  }
  async ping() {
    return "PONG";
  }
  pipeline() {
    const ops: Array<() => Promise<unknown>> = [];
    const api = {
      lpush: (k: string, v: string) => {
        ops.push(() => this.lpush(k, v));
        return api;
      },
      ltrim: (k: string, s: number, e: number) => {
        ops.push(() => this.ltrim(k, s, e));
        return api;
      },
      set: (k: string, v: string, ex?: string, ttl?: number) => {
        ops.push(() => this.set(k, v, ex, ttl));
        return api;
      },
      incr: (k: string) => {
        ops.push(() => this.incr(k));
        return api;
      },
      expire: (k: string, t: number) => {
        ops.push(() => this.expire(k, t));
        return api;
      },
      exec: async () => {
        const results: Array<[null, unknown]> = [];
        for (const op of ops) results.push([null, await op()]);
        return results;
      },
    };
    return api;
  }
  async quit() {
    return "OK";
  }
  async connect() {
    return;
  }
}

type CacheClient = Redis | MemoryStore;

export class RedisCache {
  client: CacheClient;
  private mode: "redis" | "memory" = "redis";

  constructor(url = config.redisUrl) {
    this.client = new Redis(url, {
      maxRetriesPerRequest: 1,
      lazyConnect: true,
      enableOfflineQueue: false,
      retryStrategy: () => null,
    });
    this.client.on("error", () => {
      /* swallowed — connect() handles fallback */
    });
  }

  async connect(): Promise<void> {
    try {
      await (this.client as Redis).connect();
      const pong = await this.client.ping();
      if (pong !== "PONG") throw new Error("no pong");
      this.mode = "redis";
      console.log(`[redis] connected → ${urlSafe(config.redisUrl)}`);
    } catch (err) {
      console.warn(
        "[redis] unavailable — using in-memory cache fallback:",
        (err as Error).message
      );
      this.client = new MemoryStore();
      this.mode = "memory";
    }
  }

  get isMemory(): boolean {
    return this.mode === "memory";
  }

  async disconnect(): Promise<void> {
    await this.client.quit();
  }

  async ingestTelemetry(hit: TelemetryHit): Promise<number> {
    const pipe = this.client.pipeline();
    pipe.lpush(KEYS.telemetryBuffer, JSON.stringify(hit));
    pipe.ltrim(KEYS.telemetryBuffer, 0, 499);
    pipe.set(
      KEYS.telemetryLatest,
      JSON.stringify(hit),
      "EX",
      config.cacheTtlSeconds
    );
    pipe.incr(KEYS.hitCounter);
    pipe.expire(KEYS.hitCounter, config.cacheTtlSeconds * 5);
    const results = await pipe.exec();
    return Number(results?.[3]?.[1] ?? 0);
  }

  async drainTelemetryBuffer(limit = 200): Promise<TelemetryHit[]> {
    const raw = await this.client.lrange(KEYS.telemetryBuffer, 0, limit - 1);
    if (raw.length === 0) return [];
    await this.client.ltrim(KEYS.telemetryBuffer, raw.length, -1);
    return raw
      .map((r) => {
        try {
          return JSON.parse(r) as TelemetryHit;
        } catch {
          return null;
        }
      })
      .filter((x): x is TelemetryHit => x !== null)
      .reverse();
  }

  async setAnalytics(snapshot: AnalyticsSnapshot): Promise<void> {
    await this.client.set(
      KEYS.analyticsHot,
      JSON.stringify(snapshot),
      "EX",
      config.cacheTtlSeconds
    );
  }

  async getAnalytics(): Promise<AnalyticsSnapshot | null> {
    const raw = await this.client.get(KEYS.analyticsHot);
    return raw ? (JSON.parse(raw) as AnalyticsSnapshot) : null;
  }

  async pushAlert(alert: AlertEvent): Promise<void> {
    const pipe = this.client.pipeline();
    pipe.lpush(KEYS.alertsFeed, JSON.stringify(alert));
    pipe.ltrim(KEYS.alertsFeed, 0, 99);
    await pipe.exec();
  }

  async getAlerts(limit = 50): Promise<AlertEvent[]> {
    const raw = await this.client.lrange(KEYS.alertsFeed, 0, limit - 1);
    return raw.map((r) => JSON.parse(r) as AlertEvent);
  }

  async setRoutes(routesJson: string): Promise<void> {
    await this.client.set(
      KEYS.routesSnapshot,
      routesJson,
      "EX",
      config.cacheTtlSeconds * 2
    );
  }

  async getRoutes(): Promise<string | null> {
    return this.client.get(KEYS.routesSnapshot);
  }

  async getHitCount(): Promise<number> {
    const raw = await this.client.get(KEYS.hitCounter);
    return Number(raw ?? 0);
  }

  async getRecentTelemetry(limit = 40): Promise<TelemetryHit[]> {
    const raw = await this.client.lrange(KEYS.telemetryBuffer, 0, limit - 1);
    return raw.map((r) => JSON.parse(r) as TelemetryHit);
  }
}

function urlSafe(url: string): string {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}`;
  } catch {
    return url;
  }
}

export const redisCache = new RedisCache();
