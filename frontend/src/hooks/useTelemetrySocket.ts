"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AlertEvent,
  AnalyticsSnapshot,
  SeriesPoint,
  ShipmentRoute,
  TelemetryHit,
} from "@/lib/types";

const WS_URL = process.env.NEXT_PUBLIC_WS_URL ?? "ws://localhost:4000/ws";

export interface LiveState {
  connected: boolean;
  routes: ShipmentRoute[];
  latest?: TelemetryHit;
  analytics?: AnalyticsSnapshot;
  series: SeriesPoint[];
  alerts: AlertEvent[];
}

const empty: LiveState = {
  connected: false,
  routes: [],
  series: [],
  alerts: [],
};

export function useTelemetrySocket(initial?: Partial<LiveState>) {
  const [state, setState] = useState<LiveState>({
    ...empty,
    ...initial,
    alerts: initial?.alerts ?? [],
    routes: initial?.routes ?? [],
    series: initial?.series ?? [],
  });
  const wsRef = useRef<WebSocket | null>(null);
  const retryRef = useRef(0);

  const connect = useCallback(() => {
    if (typeof window === "undefined") return;
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      retryRef.current = 0;
      setState((s) => ({ ...s, connected: true }));
    };

    ws.onclose = () => {
      setState((s) => ({ ...s, connected: false }));
      const delay = Math.min(8000, 800 * 2 ** retryRef.current);
      retryRef.current += 1;
      window.setTimeout(connect, delay);
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as {
          type: string;
          payload: unknown;
        };
        setState((prev) => {
          switch (msg.type) {
            case "telemetry":
              return { ...prev, latest: msg.payload as TelemetryHit };
            case "routes":
              return { ...prev, routes: msg.payload as ShipmentRoute[] };
            case "analytics": {
              const p = msg.payload as AnalyticsSnapshot & {
                series?: SeriesPoint[];
              };
              return {
                ...prev,
                analytics: p,
                series: p.series ?? prev.series,
              };
            }
            case "alert": {
              const alert = msg.payload as AlertEvent;
              return {
                ...prev,
                alerts: [alert, ...prev.alerts].slice(0, 80),
              };
            }
            default:
              return prev;
          }
        });
      } catch {
        /* ignore */
      }
    };
  }, []);

  useEffect(() => {
    connect();
    const ping = window.setInterval(() => {
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: "ping" }));
      }
    }, 15000);
    return () => {
      window.clearInterval(ping);
      wsRef.current?.close();
    };
  }, [connect]);

  return state;
}
