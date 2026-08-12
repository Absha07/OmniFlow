"use client";

import dynamic from "next/dynamic";
import { Activity, Radio, Satellite } from "lucide-react";
import { AnalyticsPanel } from "@/components/analytics/AnalyticsPanel";
import { AlertFeed } from "@/components/alerts/AlertFeed";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useTelemetrySocket } from "@/hooks/useTelemetrySocket";
import type { DashboardBootstrap } from "@/lib/types";
import { formatTime } from "@/lib/utils";

const GlobeCanvas = dynamic(
  () =>
    import("@/components/globe/GlobeCanvas").then((m) => m.GlobeCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full min-h-[360px] items-center justify-center rounded-xl panel-glass">
        <p className="font-mono text-xs tracking-widest text-signal-cyan animate-pulse">
          INITIALIZING TWIN…
        </p>
      </div>
    ),
  }
);

export function DashboardShell({ initial }: { initial: DashboardBootstrap }) {
  const live = useTelemetrySocket({
    routes: initial.routes,
    analytics: initial.analytics,
    alerts: initial.alerts,
  });

  const routes = live.routes.length ? live.routes : initial.routes;
  const analytics = live.analytics ?? initial.analytics;
  const alerts = live.alerts.length ? live.alerts : initial.alerts;

  return (
    <div className="relative mx-auto min-h-screen max-w-[1600px] px-4 py-6 md:px-8 md:py-8">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4 animate-fade-up">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.35em] text-signal-cyan">
            Logistics telemetry
          </p>
          <h1 className="mt-1 font-display text-4xl tracking-tight text-foreground md:text-5xl">
            OmniFlow
          </h1>
          <p className="mt-2 max-w-xl text-sm text-signal-mist">
            Interactive digital twin of global shipping lanes with live sensor
            health, Redis-hot telemetry, and threshold alerts.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Badge variant={live.connected ? "default" : "warning"}>
            <Radio className="mr-1 h-3 w-3" />
            {live.connected ? "WS live" : "reconnecting"}
          </Badge>
          <Badge variant="muted">
            <Satellite className="mr-1 h-3 w-3" />
            {analytics.activeShipments} active
          </Badge>
        </div>
      </header>

      <div className="grid gap-4 xl:grid-cols-12">
        <section className="xl:col-span-7">
          <Card className="overflow-hidden">
            <CardHeader className="flex-row items-center justify-between space-y-0 border-b border-white/5">
              <CardTitle>3D globe · shipment arcs</CardTitle>
              <span className="flex items-center gap-1 font-mono text-[10px] text-signal-mist">
                <Activity className="h-3 w-3 text-signal-cyan" />
                drag to orbit
              </span>
            </CardHeader>
            <CardContent className="h-[420px] p-0 md:h-[520px]">
              <GlobeCanvas routes={routes} />
            </CardContent>
          </Card>

          <div className="mt-4">
            <ShipmentTable routes={routes} />
          </div>
        </section>

        <section className="flex flex-col gap-4 xl:col-span-5">
          <AnalyticsPanel analytics={analytics} series={live.series} />
          <AlertFeed alerts={alerts} />
          {live.latest && (
            <Card>
              <CardContent className="flex items-center justify-between gap-3 p-4">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.2em] text-signal-mist">
                    Last sensor hit
                  </p>
                  <p className="mt-1 font-mono text-sm text-signal-cyan">
                    {live.latest.sensorId} · {live.latest.trackingId}
                  </p>
                </div>
                <div className="text-right font-mono text-xs text-signal-mist">
                  <div>{live.latest.temperatureC}°C</div>
                  <div>{live.latest.latencyMs}ms</div>
                  <div>{formatTime(live.latest.timestamp)}</div>
                </div>
              </CardContent>
            </Card>
          )}
        </section>
      </div>
    </div>
  );
}

function ShipmentTable({
  routes,
}: {
  routes: DashboardBootstrap["routes"];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Route manifest</CardTitle>
      </CardHeader>
      <CardContent className="overflow-x-auto p-0">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="border-y border-white/5 text-[10px] uppercase tracking-wider text-signal-mist">
            <tr>
              <th className="px-4 py-2 font-medium">Tracking</th>
              <th className="px-4 py-2 font-medium">Lane</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2 font-medium">Progress</th>
              <th className="px-4 py-2 font-medium">ETA</th>
            </tr>
          </thead>
          <tbody>
            {routes.slice(0, 8).map((r) => (
              <tr
                key={r.id}
                className="border-b border-white/5 hover:bg-white/[0.03]"
              >
                <td className="px-4 py-2.5 font-mono text-xs text-signal-cyan">
                  {r.trackingId}
                </td>
                <td className="px-4 py-2.5 text-xs">
                  {r.origin.label} → {r.destination.label}
                </td>
                <td className="px-4 py-2.5">
                  <Badge
                    variant={
                      r.status === "critical"
                        ? "critical"
                        : r.status === "delayed"
                          ? "warning"
                          : "default"
                    }
                  >
                    {r.status}
                  </Badge>
                </td>
                <td className="px-4 py-2.5">
                  <div className="h-1.5 w-24 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-signal-cyan transition-all duration-500"
                      style={{ width: `${Math.round(r.progress * 100)}%` }}
                    />
                  </div>
                </td>
                <td className="px-4 py-2.5 font-mono text-xs text-signal-mist">
                  {r.etaMinutes}m
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}
