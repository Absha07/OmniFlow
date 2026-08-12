import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { fetchDashboard } from "@/lib/api";
import type { DashboardBootstrap } from "@/lib/types";

export const dynamic = "force-dynamic";

const fallback: DashboardBootstrap = {
  routes: [],
  analytics: {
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
    activeShipments: 0,
    criticalAlerts: 0,
  },
  recentTelemetry: [],
  alerts: [],
};

export default async function HomePage() {
  let initial = fallback;
  try {
    initial = await fetchDashboard();
  } catch {
    // API may be warming up — client WS will hydrate
  }

  return <DashboardShell initial={initial} />;
}
