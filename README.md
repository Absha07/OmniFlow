# OmniFlow

Enterprise logistics telemetry dashboard with an interactive 3D digital twin — live shipping arcs on a glowing globe, Redis-hot sensor cache, MongoDB aggregation rollups, and a critical alert feed.

## Directory layout

```
OmniFlow/
├── docker-compose.yml          # MongoDB 7 + Redis 7
├── package.json                # npm workspaces root
├── backend/
│   ├── .env / .env.example
│   ├── package.json
│   └── src/
│       ├── index.ts            # Express + WS bootstrap
│       ├── config.ts
│       ├── types.ts            # Shared API DTOs
│       ├── cache/redis.ts      # Hot cache + memory fallback
│       ├── db/mongo.ts
│       ├── middleware/cache.ts # Redis-first HTTP cache
│       ├── models/schemas.ts   # Mongoose schemas
│       ├── routes/api.ts       # /api/v1/* contract
│       ├── services/
│       │   ├── telemetry.ts    # Mock WS telemetry generator
│       │   └── flush.ts        # Redis → Mongo flush + aggregations
│       └── ws/hub.ts           # WebSocket pub/sub
└── frontend/
    ├── .env.local
    ├── package.json
    └── src/
        ├── app/                # Next.js App Router
        ├── components/
        │   ├── globe/          # R3F 3D Earth + bezier arcs
        │   ├── analytics/      # Recharts panels
        │   ├── alerts/         # Live alert log
        │   ├── dashboard/      # Shell composition
        │   └── ui/             # Shadcn-style primitives
        ├── hooks/useTelemetrySocket.ts
        └── lib/                # API client + types
```

## API contract

Base URL: `http://localhost:4000`  
WebSocket: `ws://localhost:4000/ws`

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/v1/health` | Liveness + Redis status |
| `GET` | `/api/v1/dashboard` | Bootstrap: routes, analytics, alerts, recent telemetry (`X-Cache`) |
| `GET` | `/api/v1/shipments` | Persisted shipment documents |
| `GET` | `/api/v1/shipments/routes` | Live globe arcs (cached) |
| `GET` | `/api/v1/telemetry/latest` | Hot buffer hits + series |
| `GET` | `/api/v1/telemetry/history?hours=6` | 5-min Mongo aggregation buckets |
| `GET` | `/api/v1/analytics/snapshot` | Redis-hot KPI snapshot |
| `GET` | `/api/v1/analytics/hourly` | Hourly rollup collection |
| `GET` | `/api/v1/alerts?limit=40&severity=` | Alert feed (Redis-first) |
| `POST` | `/api/v1/admin/flush` | Force Redis → Mongo flush |

### WebSocket frames

```json
{ "type": "telemetry" | "routes" | "analytics" | "alert" | "hello" | "pong", "payload": {} }
```

Client may send `{ "type": "ping" }`.

### Core DTOs

- **ShipmentRoute** — `id`, `trackingId`, `origin/destination {lat,lng,label}`, `progress`, `status`, `carrier`, `etaMinutes`
- **TelemetryHit** — sensor sample (`temperatureC`, `latencyMs`, `throughputUnits`, geo, status)
- **AlertEvent** — `severity: info|warning|critical`, `code`, `message`, optional metric/threshold
- **AnalyticsSnapshot** — throughput, latency, temp, statusCounts, activeShipments, criticalAlerts

## Data flow

```
Mock generator (1.5s)
    → Redis LPUSH buffer + hot keys
    → WebSocket broadcast (telemetry / routes / analytics / alert)
    → Flush worker (10s) insertMany → MongoDB
    → Aggregation pipeline → AnalyticsHourly rollups
```

**Alert thresholds:** temp ≥ 5°C warn / ≥ 8°C critical · latency ≥ 280ms warn / ≥ 450ms critical · delayed cargo events.

## Quick start

```bash
# 1) Infrastructure (optional but recommended)
npm run infra:up

# 2) Install
npm install

# 3) Run API + Next.js
npm run dev
```

- Dashboard: http://localhost:3000  
- API: http://localhost:4000  
- If Redis/Mongo are down, the API falls back to in-memory cache and will retry Mongo on start (Mongo is required for persistence/seed).

## Stack

| Layer | Tech |
|-------|------|
| UI | Next.js 15, TypeScript, Tailwind, Shadcn-style UI |
| 3D | Three.js, @react-three/fiber, drei |
| Charts | Recharts |
| API | Express, WebSocket (`ws`) |
| Cache | Redis (ioredis) + TTL HTTP middleware |
| Store | MongoDB + Mongoose aggregation pipelines |
