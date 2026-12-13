// Recalculates every actor's Reliability Score with the current settings, stores
// it on the profile and writes each change to the platform ledger (Module 4).
// Run once after upgrading, and after changing the score settings if you want
// every score updated at once. Usage: npm run rescore
import mongoose from "mongoose";
import { connectDB } from "../lib/db.js";
import { Actor } from "../lib/models.js";
import { refreshScores } from "../lib/reliability.js";

await connectDB();
const actors = await Actor.find({ role: { $ne: "admin" } }, { actorId: 1 }).lean();
const changes = await refreshScores(Object.fromEntries(actors.map((a) => [a.actorId, { kind: "rescore" }])));
for (const c of changes) console.log(`${c.actorId.padEnd(16)} ${c.from ?? "none"} -> ${c.to}`);
console.log(`${actors.length} accounts checked, ${changes.length} scores changed. Each change is in the platform ledger.`);
await mongoose.disconnect();
