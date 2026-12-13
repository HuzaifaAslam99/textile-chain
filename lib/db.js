import mongoose from "mongoose";
import { resolveMongoUri } from "./mongo-uri.js";

const cached = globalThis._mongoose || (globalThis._mongoose = { conn: null, promise: null });

export async function connectDB() {
  if (cached.conn) return cached.conn;
  cached.promise ??= resolveMongoUri(process.env.MONGODB_URI)
    .then((uri) => mongoose.connect(uri, { serverSelectionTimeoutMS: 30000, connectTimeoutMS: 30000 }));
  try {
    cached.conn = await cached.promise;
  } catch (e) {
    cached.promise = null; // don't reuse a failed attempt: retry on the next request
    throw e;
  }
  return cached.conn;
}
