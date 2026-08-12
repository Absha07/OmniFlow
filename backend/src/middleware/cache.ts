import type { NextFunction, Request, Response } from "express";
import { redisCache } from "../cache/redis.js";

declare global {
  namespace Express {
    interface Request {
      cacheHit?: boolean;
    }
  }
}

/**
 * Redis-first cache middleware.
 * On HIT: short-circuit with cached JSON.
 * On MISS: continue; handlers may call `res.cacheWrite(key, body, ttl)`.
 */
export function cacheMiddleware(keyBuilder: (req: Request) => string, ttlSeconds = 30) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const key = keyBuilder(req);

    try {
      const cached = await redisCache.client.get(key);
      if (cached) {
        req.cacheHit = true;
        res.setHeader("X-Cache", "HIT");
        res.setHeader("Content-Type", "application/json");
        return res.status(200).send(cached);
      }
    } catch (err) {
      console.warn("[cache] read failed, bypassing:", err);
    }

    req.cacheHit = false;
    res.setHeader("X-Cache", "MISS");

    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      const payload = JSON.stringify(body);
      void redisCache.client
        .set(key, payload, "EX", ttlSeconds)
        .catch((err) => console.warn("[cache] write failed:", err));
      return originalJson(body);
    }) as Response["json"];

    return next();
  };
}

export function cacheKey(prefix: string, ...parts: Array<string | number>) {
  return `omniflow:http:${prefix}:${parts.join(":")}`;
}
