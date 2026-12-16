import "server-only";
import mongoose from "mongoose";

// Cached on globalThis so dev hot reloads and serverless instances reuse one connection.
const g = globalThis as unknown as { _mongo?: Promise<typeof mongoose> };

export function connectDb() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");
  g._mongo ??= mongoose.connect(uri, { serverSelectionTimeoutMS: 10000, autoIndex: true });
  return g._mongo;
}
