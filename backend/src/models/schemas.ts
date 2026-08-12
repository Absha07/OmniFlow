import mongoose, { Schema, type InferSchemaType } from "mongoose";

const geoPointSchema = new Schema(
  {
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    label: { type: String, required: true },
  },
  { _id: false }
);

const shipmentSchema = new Schema(
  {
    trackingId: { type: String, required: true, unique: true, index: true },
    origin: { type: geoPointSchema, required: true },
    destination: { type: geoPointSchema, required: true },
    progress: { type: Number, default: 0, min: 0, max: 1 },
    status: {
      type: String,
      enum: ["in_transit", "delayed", "delivered", "at_hub", "critical"],
      default: "in_transit",
      index: true,
    },
    carrier: { type: String, required: true },
    etaMinutes: { type: Number, required: true },
  },
  { timestamps: true }
);

const telemetrySchema = new Schema(
  {
    shipmentId: { type: String, required: true, index: true },
    trackingId: { type: String, required: true, index: true },
    timestamp: { type: Date, required: true, index: true },
    temperatureC: { type: Number, required: true },
    humidityPct: { type: Number, required: true },
    latencyMs: { type: Number, required: true },
    throughputUnits: { type: Number, required: true },
    status: {
      type: String,
      enum: ["in_transit", "delayed", "delivered", "at_hub", "critical"],
      required: true,
    },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    sensorId: { type: String, required: true, index: true },
  },
  { timestamps: true }
);

telemetrySchema.index({ timestamp: -1, trackingId: 1 });
telemetrySchema.index({ temperatureC: 1, timestamp: -1 });

const alertSchema = new Schema(
  {
    timestamp: { type: Date, required: true, index: true },
    severity: {
      type: String,
      enum: ["info", "warning", "critical"],
      required: true,
      index: true,
    },
    code: { type: String, required: true },
    message: { type: String, required: true },
    shipmentId: { type: String },
    trackingId: { type: String, index: true },
    metric: { type: String },
    value: { type: Number },
    threshold: { type: Number },
  },
  { timestamps: true }
);

const analyticsHourlySchema = new Schema(
  {
    hourBucket: { type: Date, required: true, unique: true, index: true },
    sampleCount: { type: Number, required: true },
    avgThroughput: { type: Number, required: true },
    avgLatencyMs: { type: Number, required: true },
    avgTemperatureC: { type: Number, required: true },
    maxTemperatureC: { type: Number, required: true },
    statusCounts: {
      in_transit: { type: Number, default: 0 },
      delayed: { type: Number, default: 0 },
      delivered: { type: Number, default: 0 },
      at_hub: { type: Number, default: 0 },
      critical: { type: Number, default: 0 },
    },
  },
  { timestamps: true }
);

export type ShipmentDoc = InferSchemaType<typeof shipmentSchema> & {
  _id: mongoose.Types.ObjectId;
};
export type TelemetryDoc = InferSchemaType<typeof telemetrySchema> & {
  _id: mongoose.Types.ObjectId;
};
export type AlertDoc = InferSchemaType<typeof alertSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const ShipmentModel = mongoose.model("Shipment", shipmentSchema);
export const TelemetryModel = mongoose.model("Telemetry", telemetrySchema);
export const AlertModel = mongoose.model("Alert", alertSchema);
export const AnalyticsHourlyModel = mongoose.model(
  "AnalyticsHourly",
  analyticsHourlySchema
);
