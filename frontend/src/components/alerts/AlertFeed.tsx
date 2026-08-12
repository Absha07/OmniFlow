"use client";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { AlertEvent, AlertSeverity } from "@/lib/types";
import { formatTime } from "@/lib/utils";

const severityVariant: Record<
  AlertSeverity,
  "default" | "warning" | "critical" | "muted"
> = {
  info: "muted",
  warning: "warning",
  critical: "critical",
};

export function AlertFeed({ alerts }: { alerts: AlertEvent[] }) {
  return (
    <Card className="flex h-full min-h-[320px] flex-col animate-fade-up">
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle>Live alert log</CardTitle>
        <Badge variant="critical">{alerts.filter((a) => a.severity === "critical").length} critical</Badge>
      </CardHeader>
      <CardContent className="flex-1 p-0">
        <ScrollArea className="h-[340px] px-4 pb-4">
          <ul className="relative space-y-0 border-l border-white/10 pl-4">
            {alerts.length === 0 && (
              <li className="py-6 text-sm text-signal-mist">
                Monitoring thresholds — no alerts yet.
              </li>
            )}
            {alerts.map((alert, i) => (
              <li
                key={alert.id}
                className="relative py-3 animate-fade-up"
                style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}
              >
                <span
                  className={`absolute -left-[21px] top-4 h-2.5 w-2.5 rounded-full ${
                    alert.severity === "critical"
                      ? "bg-signal-red shadow-[0_0_10px_#e76f51]"
                      : alert.severity === "warning"
                        ? "bg-signal-amber"
                        : "bg-signal-cyan"
                  }`}
                />
                <div className="flex items-start justify-between gap-2">
                  <Badge variant={severityVariant[alert.severity]}>
                    {alert.code}
                  </Badge>
                  <time className="font-mono text-[10px] text-signal-mist">
                    {formatTime(alert.timestamp)}
                  </time>
                </div>
                <p className="mt-1.5 text-sm leading-snug text-foreground/90">
                  {alert.message}
                </p>
                {alert.trackingId && (
                  <p className="mt-1 font-mono text-[11px] text-signal-mist">
                    {alert.trackingId}
                    {alert.value != null &&
                      ` · ${alert.metric}=${alert.value} (thr ${alert.threshold})`}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
