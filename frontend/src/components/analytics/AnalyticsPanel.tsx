"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { AnalyticsSnapshot, DeliveryStatus, SeriesPoint } from "@/lib/types";
import { formatTime } from "@/lib/utils";

const STATUS_COLORS: Record<DeliveryStatus, string> = {
  in_transit: "#2ec4b6",
  at_hub: "#8ba3c7",
  delayed: "#f4a261",
  critical: "#e76f51",
  delivered: "#5c7a6e",
};

const tooltipStyle = {
  background: "#121a28",
  border: "1px solid rgba(139,163,199,0.2)",
  borderRadius: 8,
  fontSize: 12,
};

export function AnalyticsPanel({
  analytics,
  series,
}: {
  analytics?: AnalyticsSnapshot;
  series: SeriesPoint[];
}) {
  const chartData = series.map((s) => ({
    ...s,
    label: formatTime(s.t),
  }));

  const statusData = analytics
    ? (Object.entries(analytics.statusCounts) as [DeliveryStatus, number][]).map(
        ([name, value]) => ({ name, value })
      )
    : [];

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric
          label="Throughput"
          value={analytics?.throughput ?? "—"}
          unit="u/min"
          accent="text-signal-cyan"
        />
        <Metric
          label="Avg latency"
          value={analytics?.avgLatencyMs ?? "—"}
          unit="ms"
          accent="text-signal-amber"
        />
        <Metric
          label="Avg temp"
          value={analytics?.avgTemperatureC ?? "—"}
          unit="°C"
          accent="text-signal-mist"
        />
        <Metric
          label="Active"
          value={analytics?.activeShipments ?? "—"}
          unit="ships"
          accent="text-signal-cyan"
        />
      </div>

      <Card className="animate-fade-up" style={{ animationDelay: "80ms" }}>
        <CardHeader>
          <CardTitle>Throughput & latency</CardTitle>
        </CardHeader>
        <CardContent className="h-44">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData}>
              <defs>
                <linearGradient id="tp" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2ec4b6" stopOpacity={0.45} />
                  <stop offset="100%" stopColor="#2ec4b6" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="rgba(139,163,199,0.08)" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: "#8ba3c7", fontSize: 10 }}
                axisLine={false}
                tickLine={false}
                minTickGap={28}
              />
              <YAxis
                yAxisId="l"
                tick={{ fill: "#8ba3c7", fontSize: 10 }}
                axisLine={false}
                tickLine={false}
                width={36}
              />
              <YAxis
                yAxisId="r"
                orientation="right"
                tick={{ fill: "#f4a261", fontSize: 10 }}
                axisLine={false}
                tickLine={false}
                width={36}
              />
              <Tooltip contentStyle={tooltipStyle} />
              <Area
                yAxisId="l"
                type="monotone"
                dataKey="throughput"
                stroke="#2ec4b6"
                fill="url(#tp)"
                strokeWidth={2}
                name="Throughput"
              />
              <Line
                yAxisId="r"
                type="monotone"
                dataKey="latency"
                stroke="#f4a261"
                strokeWidth={1.5}
                dot={false}
                name="Latency"
              />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="animate-fade-up" style={{ animationDelay: "140ms" }}>
          <CardHeader>
            <CardTitle>Temperature telemetry</CardTitle>
          </CardHeader>
          <CardContent className="h-40">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid stroke="rgba(139,163,199,0.08)" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#8ba3c7", fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={32}
                />
                <YAxis
                  tick={{ fill: "#8ba3c7", fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                  width={32}
                  domain={["auto", "auto"]}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Line
                  type="monotone"
                  dataKey="temperature"
                  stroke="#e76f51"
                  strokeWidth={2}
                  dot={false}
                  name="°C"
                />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="animate-fade-up" style={{ animationDelay: "180ms" }}>
          <CardHeader>
            <CardTitle>Delivery status</CardTitle>
          </CardHeader>
          <CardContent className="flex h-40 items-center gap-2">
            <ResponsiveContainer width="45%" height="100%">
              <PieChart>
                <Pie
                  data={statusData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={36}
                  outerRadius={58}
                  paddingAngle={2}
                >
                  {statusData.map((d) => (
                    <Cell key={d.name} fill={STATUS_COLORS[d.name]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={tooltipStyle} />
              </PieChart>
            </ResponsiveContainer>
            <ResponsiveContainer width="55%" height="100%">
              <BarChart data={statusData} layout="vertical" margin={{ left: 8 }}>
                <XAxis type="number" hide />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={72}
                  tick={{ fill: "#8ba3c7", fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Bar dataKey="value" radius={[0, 4, 4, 0]}>
                  {statusData.map((d) => (
                    <Cell key={d.name} fill={STATUS_COLORS[d.name]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Metric({
  label,
  value,
  unit,
  accent,
}: {
  label: string;
  value: string | number;
  unit: string;
  accent: string;
}) {
  return (
    <Card>
      <CardContent className="p-3">
        <p className="text-[10px] uppercase tracking-[0.2em] text-signal-mist">
          {label}
        </p>
        <p className={`mt-1 font-display text-2xl ${accent}`}>
          {value}
          <span className="ml-1 font-sans text-xs text-signal-mist">{unit}</span>
        </p>
      </CardContent>
    </Card>
  );
}
