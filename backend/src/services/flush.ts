import { AnalyticsHourlyModel, TelemetryModel } from "../models/schemas.js";
import { redisCache } from "../cache/redis.js";
import type { TelemetryHit } from "../types.js";

/**
 * Periodically drains Redis telemetry buffer → MongoDB,
 * then runs aggregation pipelines for hourly analytics rollups.
 */
export class FlushService {
  private timer: NodeJS.Timeout | null = null;

  start(intervalMs: number): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.flush().catch((err) =>
        console.error("[flush] failed:", err)
      );
    }, intervalMs);
    console.log(`[flush] scheduled every ${intervalMs}ms`);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async flush(): Promise<{ inserted: number }> {
    const hits = await redisCache.drainTelemetryBuffer(250);
    if (hits.length === 0) return { inserted: 0 };

    const docs = hits.map(toTelemetryDoc);
    const result = await TelemetryModel.insertMany(docs, { ordered: false });
    await this.rollupHourly(hits);
    console.log(`[flush] inserted ${result.length} telemetry docs`);
    return { inserted: result.length };
  }

  /**
   * Aggregation pipeline: bucket by hour, compute averages & status counts,
   * upsert into AnalyticsHourly collection.
   */
  private async rollupHourly(hits: TelemetryHit[]): Promise<void> {
    if (hits.length === 0) return;

    const ids = hits.map((h) => h.id);
    // Re-aggregate from recently flushed window using pipeline on Mongo
    const since = new Date(Date.now() - 2 * 60 * 60 * 1000);

    const pipeline = [
      { $match: { timestamp: { $gte: since } } },
      {
        $group: {
          _id: {
            $dateTrunc: { date: "$timestamp", unit: "hour" },
          },
          sampleCount: { $sum: 1 },
          avgThroughput: { $avg: "$throughputUnits" },
          avgLatencyMs: { $avg: "$latencyMs" },
          avgTemperatureC: { $avg: "$temperatureC" },
          maxTemperatureC: { $max: "$temperatureC" },
          in_transit: {
            $sum: { $cond: [{ $eq: ["$status", "in_transit"] }, 1, 0] },
          },
          delayed: {
            $sum: { $cond: [{ $eq: ["$status", "delayed"] }, 1, 0] },
          },
          delivered: {
            $sum: { $cond: [{ $eq: ["$status", "delivered"] }, 1, 0] },
          },
          at_hub: {
            $sum: { $cond: [{ $eq: ["$status", "at_hub"] }, 1, 0] },
          },
          critical: {
            $sum: { $cond: [{ $eq: ["$status", "critical"] }, 1, 0] },
          },
        },
      },
      {
        $project: {
          _id: 0,
          hourBucket: "$_id",
          sampleCount: 1,
          avgThroughput: { $round: ["$avgThroughput", 2] },
          avgLatencyMs: { $round: ["$avgLatencyMs", 1] },
          avgTemperatureC: { $round: ["$avgTemperatureC", 2] },
          maxTemperatureC: { $round: ["$maxTemperatureC", 2] },
          statusCounts: {
            in_transit: "$in_transit",
            delayed: "$delayed",
            delivered: "$delivered",
            at_hub: "$at_hub",
            critical: "$critical",
          },
        },
      },
    ];

    const buckets = await TelemetryModel.aggregate(pipeline);

    for (const b of buckets) {
      await AnalyticsHourlyModel.findOneAndUpdate(
        { hourBucket: b.hourBucket },
        { $set: b },
        { upsert: true, new: true }
      );
    }

    void ids;
  }
}

function toTelemetryDoc(hit: TelemetryHit) {
  return {
    shipmentId: hit.shipmentId,
    trackingId: hit.trackingId,
    timestamp: new Date(hit.timestamp),
    temperatureC: hit.temperatureC,
    humidityPct: hit.humidityPct,
    latencyMs: hit.latencyMs,
    throughputUnits: hit.throughputUnits,
    status: hit.status,
    lat: hit.lat,
    lng: hit.lng,
    sensorId: hit.sensorId,
  };
}

export const flushService = new FlushService();
