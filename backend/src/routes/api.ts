import { Router } from "express";
import { redisCache } from "../cache/redis.js";
import { cacheKey, cacheMiddleware } from "../middleware/cache.js";
import {
  AlertModel,
  AnalyticsHourlyModel,
  ShipmentModel,
  TelemetryModel,
} from "../models/schemas.js";
import { flushService } from "../services/flush.js";
import { telemetryGenerator } from "../services/telemetry.js";
import type { DashboardBootstrap } from "../types.js";
import { config } from "../config.js";

export const apiRouter = Router();

/** Health / readiness */
apiRouter.get("/health", async (_req, res) => {
  let redisOk = false;
  try {
    redisOk = (await redisCache.client.ping()) === "PONG";
  } catch {
    redisOk = false;
  }
  res.json({
    status: redisOk ? "ok" : "degraded",
    service: "omniflow-api",
    redis: redisOk,
    uptimeSec: Math.floor(process.uptime()),
  });
});

/**
 * GET /api/v1/dashboard
 * Bootstrap payload for the Next.js shell (cache-backed).
 */
apiRouter.get(
  "/dashboard",
  cacheMiddleware(() => cacheKey("dashboard", "bootstrap"), 5),
  async (_req, res) => {
    const [analytics, alerts, recentTelemetry, routesRaw] = await Promise.all([
      redisCache.getAnalytics(),
      redisCache.getAlerts(40),
      redisCache.getRecentTelemetry(40),
      redisCache.getRoutes(),
    ]);

    const routes =
      routesRaw != null
        ? JSON.parse(routesRaw)
        : telemetryGenerator.getRoutes();

    const body: DashboardBootstrap = {
      routes,
      analytics: analytics ?? {
        timestamp: new Date().toISOString(),
        throughput: 0,
        avgLatencyMs: 0,
        avgTemperatureC: 0,
        statusCounts: {
          in_transit: 0,
          delayed: 0,
          delivered: 0,
          at_hub: 0,
          critical: 0,
        },
        activeShipments: routes.length,
        criticalAlerts: 0,
      },
      recentTelemetry,
      alerts,
    };

    res.json(body);
  }
);

/** Live shipment routes for the 3D globe */
apiRouter.get(
  "/shipments/routes",
  cacheMiddleware(() => cacheKey("shipments", "routes"), 3),
  async (_req, res) => {
    const cached = await redisCache.getRoutes();
    if (cached) return res.type("json").send(cached);
    res.json(telemetryGenerator.getRoutes());
  }
);

apiRouter.get("/shipments", async (_req, res) => {
  try {
    const shipments = await ShipmentModel.find().sort({ updatedAt: -1 }).lean();
    res.json(shipments);
  } catch {
    res.json(telemetryGenerator.getRoutes());
  }
});

/** Telemetry series + latest hits */
apiRouter.get("/telemetry/latest", async (_req, res) => {
  const hits = await redisCache.getRecentTelemetry(50);
  res.json({
    hits,
    series: telemetryGenerator.getSeries(),
    hitCount: await redisCache.getHitCount(),
  });
});

apiRouter.get(
  "/telemetry/history",
  cacheMiddleware((req) => cacheKey("telemetry", "history", String(req.query.hours ?? 6)), 20),
  async (req, res) => {
    const hours = Math.min(48, Math.max(1, Number(req.query.hours ?? 6)));
    const since = new Date(Date.now() - hours * 60 * 60 * 1000);

    try {
      const pipeline = [
        { $match: { timestamp: { $gte: since } } },
        {
          $group: {
            _id: {
              $dateTrunc: { date: "$timestamp", unit: "minute", binSize: 5 },
            },
            avgTemperatureC: { $avg: "$temperatureC" },
            avgLatencyMs: { $avg: "$latencyMs" },
            avgThroughput: { $avg: "$throughputUnits" },
            count: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 as const } },
        {
          $project: {
            _id: 0,
            bucket: "$_id",
            avgTemperatureC: { $round: ["$avgTemperatureC", 2] },
            avgLatencyMs: { $round: ["$avgLatencyMs", 1] },
            avgThroughput: { $round: ["$avgThroughput", 1] },
            count: 1,
          },
        },
      ];

      const history = await TelemetryModel.aggregate(pipeline);
      res.json({ hours, history });
    } catch {
      res.json({ hours, history: [], degraded: true });
    }
  }
);

/** Analytics snapshot + hourly rollups */
apiRouter.get("/analytics/snapshot", async (_req, res) => {
  const hot = await redisCache.getAnalytics();
  res.json({
    hot,
    series: telemetryGenerator.getSeries(),
  });
});

apiRouter.get(
  "/analytics/hourly",
  cacheMiddleware(() => cacheKey("analytics", "hourly"), 30),
  async (_req, res) => {
    try {
      const rows = await AnalyticsHourlyModel.find()
        .sort({ hourBucket: -1 })
        .limit(48)
        .lean();
      res.json(rows.reverse());
    } catch {
      res.json([]);
    }
  }
);

/** Alert feed */
apiRouter.get("/alerts", async (req, res) => {
  const limit = Math.min(100, Number(req.query.limit ?? 40));
  const severity = req.query.severity as string | undefined;

  if (!severity) {
    const hot = await redisCache.getAlerts(limit);
    return res.json(hot);
  }

  const docs = await AlertModel.find({ severity })
    .sort({ timestamp: -1 })
    .limit(limit)
    .lean()
    .catch(() => []);
  res.json(docs);
});

/** Manual flush trigger (ops) */
apiRouter.post("/admin/flush", async (_req, res) => {
  const result = await flushService.flush();
  res.json({ ok: true, ...result, ttl: config.cacheTtlSeconds });
});
