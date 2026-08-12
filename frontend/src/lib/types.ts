export type DeliveryStatus =
  | "in_transit"
  | "delayed"
  | "delivered"
  | "at_hub"
  | "critical";

export type AlertSeverity = "info" | "warning" | "critical";

export interface GeoPoint {
  lat: number;
  lng: number;
  label: string;
}

export interface ShipmentRoute {
  id: string;
  trackingId: string;
  origin: GeoPoint;
  destination: GeoPoint;
  progress: number;
  status: DeliveryStatus;
  carrier: string;
  etaMinutes: number;
}

export interface TelemetryHit {
  id: string;
  shipmentId: string;
  trackingId: string;
  timestamp: string;
  temperatureC: number;
  humidityPct: number;
  latencyMs: number;
  throughputUnits: number;
  status: DeliveryStatus;
  lat: number;
  lng: number;
  sensorId: string;
}

export interface AlertEvent {
  id: string;
  timestamp: string;
  severity: AlertSeverity;
  code: string;
  message: string;
  shipmentId?: string;
  trackingId?: string;
  metric?: string;
  value?: number;
  threshold?: number;
}

export interface AnalyticsSnapshot {
  timestamp: string;
  throughput: number;
  avgLatencyMs: number;
  avgTemperatureC: number;
  statusCounts: Record<DeliveryStatus, number>;
  activeShipments: number;
  criticalAlerts: number;
}

export interface SeriesPoint {
  t: string;
  throughput: number;
  latency: number;
  temperature: number;
}

export interface DashboardBootstrap {
  routes: ShipmentRoute[];
  analytics: AnalyticsSnapshot;
  recentTelemetry: TelemetryHit[];
  alerts: AlertEvent[];
}
