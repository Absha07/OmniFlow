import mongoose from "mongoose";
import { config } from "../config.js";

export async function connectMongo(): Promise<typeof mongoose> {
  mongoose.set("strictQuery", true);
  const conn = await mongoose.connect(config.mongoUri);
  console.log(`[mongo] connected → ${redactMongoUri(config.mongoUri)}`);
  return conn;
}

function redactMongoUri(uri: string): string {
  try {
    const u = new URL(uri);
    if (u.password) u.password = "***";
    return u.toString();
  } catch {
    return uri.replace(/\/\/([^:]+):([^@]+)@/, "//$1:***@");
  }
}
