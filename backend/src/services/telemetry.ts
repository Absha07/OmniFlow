import { randomUUID } from "crypto";
import { redisCache } from "../cache/redis.js";
import { AlertModel, ShipmentModel } from "../models/schemas.js";
import type {
  AlertEvent,
  AnalyticsSnapshot,
  DeliveryStatus,
  GeoPoint,
  ShipmentRoute,
  TelemetryHit,
} from "../types.js";

const HUBS: GeoPoint[] = [
  { lat: 40.6413, lng: -73.7781, label: "JFK" },
  { lat: 51.47, lng: -0.4543, label: "LHR" },
  { lat: 25.2532, lng: 55.3657, label: "DXB" },
  { lat: 1.3644, lng: 103.9915, label: "SIN" },
  { lat: 35.5494, lng: 139.7798, label: "HND" },
  { lat: -33.9399, lng: 151.1753, label: "SYD" },
  { lat: 33.9416, lng: -118.4085, label: "LAX" },
  { lat: 52.31, lng: 4.7681, label: "AMS" },
  { lat: 19.0896, lng: 72.8656, label: "BOM" },
  { lat: -23.4356, lng: -46.4731, label: "GRU" },
];

const CARRIERS = ["OmniAir", "GridFreight", "PolarLane", "NexusCargo"];

const TEMP_CRITICAL = 8;
const TEMP_WARN = 5;
const LATENCY_CRITICAL = 450;
const LATENCY_WARN = 280;

type Broadcaster = (event: string, payload: unknown) => void;

export class TelemetryGenerator {
  private routes: ShipmentRoute[] = [];
  private timer: NodeJS.Timeout | null = null;
  private broadcast: Broadcaster = () => undefined;
  private series: Array<{
    t: string;
    throughput: number;
    latency: number;
    temperature: number;
  }> = [];

  setBroadcaster(fn: Broadcaster): void {
    this.broadcast = fn;
  }

  async seed(persist = true): Promise<void> {
    if (persist) {
      try {
        const existing = await ShipmentModel.find().limit(24).lean();
        if (existing.length > 0) {
          this.routes = existing.map((s) => ({
            id: String(s._id),
            trackingId: s.trackingId,
            origin: s.origin,
            destination: s.destination,
            progress: s.progress,
            status: s.status as DeliveryStatus,
            carrier: s.carrier,
            etaMinutes: s.etaMinutes,
          }));
        } else {
          this.routes = Array.from({ length: 14 }, () => this.createRoute());
          await ShipmentModel.insertMany(
            this.routes.map((r) => ({
              trackingId: r.trackingId,
              origin: r.origin,
              destination: r.destination,
              progress: r.progress,
              status: r.status,
              carrier: r.carrier,
              etaMinutes: r.etaMinutes,
            }))
          );
          const saved = await ShipmentModel.find().lean();
          this.routes = saved.map((s) => ({
            id: String(s._id),
            trackingId: s.trackingId,
            origin: s.origin,
            destination: s.destination,
            progress: s.progress,
            status: s.status as DeliveryStatus,
            carrier: s.carrier,
            etaMinutes: s.etaMinutes,
          }));
        }
      } catch (err) {
        console.warn("[telemetry] mongo seed failed, using memory:", err);
        this.routes = Array.from({ length: 14 }, () => this.createRoute());
      }
    } else {
      this.routes = Array.from({ length: 14 }, () => this.createRoute());
    }

    await redisCache.setRoutes(JSON.stringify(this.routes));
    console.log(`[telemetry] seeded ${this.routes.length} shipments`);
  }

  start(intervalMs: number): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick().catch((err) =>
        console.error("[telemetry] tick failed:", err)
      );
    }, intervalMs);
    console.log(`[telemetry] mock generator every ${intervalMs}ms`);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  getRoutes(): ShipmentRoute[] {
    return this.routes;
  }

  getSeries() {
    return this.series.slice(-60);
  }

  private createRoute(): ShipmentRoute {
    const origin = pick(HUBS);
    let destination = pick(HUBS);
    while (destination.label === origin.label) destination = pick(HUBS);
    return {
      id: randomUUID(),
      trackingId: `OF-${Math.floor(100000 + Math.random() * 900000)}`,
      origin,
      destination,
      progress: Math.random() * 0.7,
      status: "in_transit",
      carrier: pick(CARRIERS),
      etaMinutes: Math.floor(90 + Math.random() * 1400),
    };
  }

  private async tick(): Promise<void> {
    const hit = this.generateHit();
    await redisCache.ingestTelemetry(hit);

    const alerts = this.evaluateAlerts(hit);
    for (const alert of alerts) {
      await redisCache.pushAlert(alert);
      void AlertModel.create({
        timestamp: new Date(alert.timestamp),
        severity: alert.severity,
        code: alert.code,
        message: alert.message,
        shipmentId: alert.shipmentId,
        trackingId: alert.trackingId,
        metric: alert.metric,
        value: alert.value,
        threshold: alert.threshold,
      }).catch(() => undefined);
      this.broadcast("alert", alert);
    }

    this.advanceRoutes();
    await redisCache.setRoutes(JSON.stringify(this.routes));

    const analytics = await this.buildAnalytics();
    await redisCache.setAnalytics(analytics);

    this.series.push({
      t: hit.timestamp,
      throughput: hit.throughputUnits,
      latency: hit.latencyMs,
      temperature: hit.temperatureC,
    });
    if (this.series.length > 120) this.series.shift();

    this.broadcast("telemetry", hit);
    this.broadcast("routes", this.routes);
    this.broadcast("analytics", {
      ...analytics,
      series: this.getSeries(),
    });
  }

  private generateHit(): TelemetryHit {
    const route = pick(this.routes);
    const tempBase = 2 + Math.random() * 3;
    const spike = Math.random() < 0.08 ? 4 + Math.random() * 6 : 0;
    const temperatureC = Number((tempBase + spike).toFixed(2));
    const latencyMs = Math.floor(
      40 + Math.random() * 200 + (Math.random() < 0.1 ? 250 : 0)
    );
    const pos = lerpGeo(route.origin, route.destination, route.progress);

    let status: DeliveryStatus = route.status;
    if (temperatureC >= TEMP_CRITICAL) status = "critical";
    else if (route.progress > 0.95) status = "delivered";
    else if (latencyMs > LATENCY_CRITICAL || Math.random() < 0.05)
      status = "delayed";
    else if (route.progress < 0.08) status = "at_hub";
    else status = "in_transit";

    route.status = status;

    return {
      id: randomUUID(),
      shipmentId: route.id,
      trackingId: route.trackingId,
      timestamp: new Date().toISOString(),
      temperatureC,
      humidityPct: Number((35 + Math.random() * 40).toFixed(1)),
      latencyMs,
      throughputUnits: Math.floor(80 + Math.random() * 220),
      status,
      lat: pos.lat,
      lng: pos.lng,
      sensorId: `SNS-${route.origin.label}-${Math.floor(Math.random() * 40)}`,
    };
  }

  private evaluateAlerts(hit: TelemetryHit): AlertEvent[] {
    const alerts: AlertEvent[] = [];
    const ts = hit.timestamp;

    if (hit.temperatureC >= TEMP_CRITICAL) {
      alerts.push({
        id: randomUUID(),
        timestamp: ts,
        severity: "critical",
        code: "TEMP_SPIKE",
        message: `Critical temperature ${hit.temperatureC}°C on ${hit.trackingId}`,
        shipmentId: hit.shipmentId,
        trackingId: hit.trackingId,
        metric: "temperatureC",
        value: hit.temperatureC,
        threshold: TEMP_CRITICAL,
      });
    } else if (hit.temperatureC >= TEMP_WARN) {
      alerts.push({
        id: randomUUID(),
        timestamp: ts,
        severity: "warning",
        code: "TEMP_ELEVATED",
        message: `Elevated temperature ${hit.temperatureC}°C on ${hit.trackingId}`,
        shipmentId: hit.shipmentId,
        trackingId: hit.trackingId,
        metric: "temperatureC",
        value: hit.temperatureC,
        threshold: TEMP_WARN,
      });
    }

    if (hit.latencyMs >= LATENCY_CRITICAL) {
      alerts.push({
        id: randomUUID(),
        timestamp: ts,
        severity: "critical",
        code: "LATENCY_CRITICAL",
        message: `Sensor latency ${hit.latencyMs}ms exceeds SLA on ${hit.trackingId}`,
        shipmentId: hit.shipmentId,
        trackingId: hit.trackingId,
        metric: "latencyMs",
        value: hit.latencyMs,
        threshold: LATENCY_CRITICAL,
      });
    } else if (hit.latencyMs >= LATENCY_WARN) {
      alerts.push({
        id: randomUUID(),
        timestamp: ts,
        severity: "warning",
        code: "LATENCY_HIGH",
        message: `High latency ${hit.latencyMs}ms on ${hit.trackingId}`,
        shipmentId: hit.shipmentId,
        trackingId: hit.trackingId,
        metric: "latencyMs",
        value: hit.latencyMs,
        threshold: LATENCY_WARN,
      });
    }

    if (hit.status === "delayed") {
      alerts.push({
        id: randomUUID(),
        timestamp: ts,
        severity: "warning",
        code: "CARGO_DELAYED",
        message: `Delayed cargo ${hit.trackingId} — ETA slip detected`,
        shipmentId: hit.shipmentId,
        trackingId: hit.trackingId,
      });
    }

    return alerts;
  }

  private advanceRoutes(): void {
    for (const route of this.routes) {
      if (route.status === "delivered") {
        // recycle delivered routes
        if (Math.random() < 0.15) {
          const fresh = this.createRoute();
          route.origin = fresh.origin;
          route.destination = fresh.destination;
          route.trackingId = fresh.trackingId;
          route.progress = 0;
          route.status = "at_hub";
          route.etaMinutes = fresh.etaMinutes;
          route.carrier = fresh.carrier;
        }
        continue;
      }
      route.progress = Math.min(1, route.progress + 0.008 + Math.random() * 0.012);
      route.etaMinutes = Math.max(5, route.etaMinutes - Math.floor(1 + Math.random() * 3));
      if (route.progress >= 1) route.status = "delivered";
    }
  }

  private async buildAnalytics(): Promise<AnalyticsSnapshot> {
    const recent = await redisCache.getRecentTelemetry(40);
    const statusCounts: Record<DeliveryStatus, number> = {
      in_transit: 0,
      delayed: 0,
      delivered: 0,
      at_hub: 0,
      critical: 0,
    };
    for (const r of this.routes) statusCounts[r.status] += 1;

    const avg = (nums: number[]) =>
      nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0;

    const alerts = await redisCache.getAlerts(30);
    const criticalAlerts = alerts.filter((a) => a.severity === "critical").length;

    return {
      timestamp: new Date().toISOString(),
      throughput: Math.round(avg(recent.map((r) => r.throughputUnits))),
      avgLatencyMs: Number(avg(recent.map((r) => r.latencyMs)).toFixed(1)),
      avgTemperatureC: Number(avg(recent.map((r) => r.temperatureC)).toFixed(2)),
      statusCounts,
      activeShipments: this.routes.filter((r) => r.status !== "delivered").length,
      criticalAlerts,
    };
  }
}

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)]!;
}

function lerpGeo(a: GeoPoint, b: GeoPoint, t: number): { lat: number; lng: number } {
  return {
    lat: a.lat + (b.lat - a.lat) * t,
    lng: a.lng + (b.lng - a.lng) * t,
  };
}

export const telemetryGenerator = new TelemetryGenerator();
