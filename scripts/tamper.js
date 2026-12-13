// Demo only: edits a stored ledger entry directly in MongoDB WITHOUT
// recomputing its hash, the way someone with database access might.
// Usage: npm run tamper -- <batchId> [seq] [field] [value]
//   e.g. npm run tamper -- TC-20261201-AB12C 0 grade A
import mongoose from "mongoose";
import { resolveMongoUri } from "../lib/mongo-uri.js";
import { LedgerEntry } from "../lib/models.js";

const [batchId, seq = "0", field = "quantityKg", value] = process.argv.slice(2);
if (!batchId) { console.error("Usage: npm run tamper -- <batchId> [seq] [field] [value]"); process.exit(1); }

await mongoose.connect(await resolveMongoUri(process.env.MONGODB_URI));
const entry = await LedgerEntry.findOne({ batchId, seq: Number(seq) }).lean();
if (!entry) { console.error("Entry not found"); process.exit(1); }
const newValue = value ?? (typeof entry[field] === "number" ? entry[field] * 1.5 : "A");
await LedgerEntry.collection.updateOne({ _id: entry._id }, { $set: { [field]: isNaN(newValue) ? newValue : Number(newValue) } });
console.log(`Changed ${batchId} entry #${seq} ${field}: ${entry[field]} → ${newValue}. Now click "Verify chain".`);
await mongoose.disconnect();
