import cors from "cors";
import express from "express";
import http from "http";
import { config } from "./config.js";
import { redisCache } from "./cache/redis.js";
import { connectMongo } from "./db/mongo.js";
import { apiRouter } from "./routes/api.js";
import { flushService } from "./services/flush.js";
import { telemetryGenerator } from "./services/telemetry.js";
import { telemetryHub } from "./ws/hub.js";

async function main() {
  let mongoReady = false;
  try {
    await connectMongo();
    mongoReady = true;
  } catch (err) {
    console.warn(
      "[mongo] unavailable — running without persistence:",
      (err as Error).message
    );
  }

  try {
    await redisCache.connect();
  } catch (err) {
    console.warn(
      "[redis] connect failed — API will run with degraded cache:",
      err
    );
  }

  const app = express();
  app.use(cors({ origin: config.corsOrigin }));
  app.use(express.json({ limit: "1mb" }));

  app.get("/", (_req, res) => {
    res.json({
      name: "OmniFlow API",
      version: "1.0.0",
      docs: "/api/v1/health",
      websocket: `ws://localhost:${config.port}/ws`,
      mongo: mongoReady,
      cache: redisCache.isMemory ? "memory" : "redis",
    });
  });

  app.use("/api/v1", apiRouter);

  app.use(
    (
      err: Error,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      console.error("[api] error:", err);
      res.status(500).json({ error: "internal_error", message: err.message });
    }
  );

  const server = http.createServer(app);
  telemetryHub.attach(server);

  telemetryGenerator.setBroadcaster((event, payload) =>
    telemetryHub.broadcast(event, payload)
  );
  await telemetryGenerator.seed(mongoReady);
  telemetryGenerator.start(config.telemetryIntervalMs);
  if (mongoReady) flushService.start(config.flushIntervalMs);

  server.listen(config.port, () => {
    console.log(`[api] OmniFlow listening on http://localhost:${config.port}`);
  });

  const shutdown = async () => {
    console.log("[api] shutting down…");
    telemetryGenerator.stop();
    flushService.stop();
    telemetryHub.close();
    await redisCache.disconnect().catch(() => undefined);
    server.close();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());
}

main().catch((err) => {
  console.error("[api] fatal:", err);
  process.exit(1);
});
