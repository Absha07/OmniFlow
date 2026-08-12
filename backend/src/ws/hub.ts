import type { Server } from "http";
import { WebSocketServer, type WebSocket } from "ws";

type ClientMsg = { type: string; payload?: unknown };

/**
 * Lightweight pub/sub hub for live dashboard clients.
 * Events: telemetry | routes | analytics | alert | ping
 */
export class TelemetryHub {
  private wss: WebSocketServer | null = null;
  private clients = new Set<WebSocket>();

  attach(server: Server): void {
    this.wss = new WebSocketServer({ server, path: "/ws" });

    this.wss.on("connection", (socket) => {
      this.clients.add(socket);
      socket.send(
        JSON.stringify({
          type: "hello",
          payload: { clients: this.clients.size, ts: new Date().toISOString() },
        })
      );

      socket.on("message", (data) => {
        try {
          const msg = JSON.parse(String(data)) as ClientMsg;
          if (msg.type === "ping") {
            socket.send(
              JSON.stringify({ type: "pong", payload: { ts: Date.now() } })
            );
          }
        } catch {
          /* ignore malformed */
        }
      });

      socket.on("close", () => this.clients.delete(socket));
    });

    console.log("[ws] listening on /ws");
  }

  broadcast(type: string, payload: unknown): void {
    const frame = JSON.stringify({ type, payload });
    for (const client of this.clients) {
      if (client.readyState === client.OPEN) client.send(frame);
    }
  }

  close(): void {
    for (const c of this.clients) c.close();
    this.wss?.close();
  }
}

export const telemetryHub = new TelemetryHub();
